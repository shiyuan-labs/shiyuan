using System.Collections.Concurrent;
using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Security;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Platform.Verification;

public sealed class VerificationEmailUnavailableException(string message) : Exception(message);

/// <summary>
/// Sends verification emails through the database-backed relay pool, falling
/// back to the environment configuration until the pool has been seeded.
/// Every attempt is recorded and failures disable a provider until the next
/// local-day reset.
/// </summary>
public sealed class SmtpVerificationCodeSender(
    EmailRelayTransport transport,
    IServiceScopeFactory scopeFactory,
    IOptions<VerificationCodeOptions> options,
    SecurityAlertService? alerts,
    ILogger<SmtpVerificationCodeSender> logger) : IVerificationCodeSender
{
    public SmtpVerificationCodeSender(
        EmailRelayTransport transport,
        IServiceScopeFactory scopeFactory,
        IOptions<VerificationCodeOptions> options,
        ILogger<SmtpVerificationCodeSender> logger)
        : this(transport, scopeFactory, options, null, logger)
    {
    }

    private const int MaxProviderAttempts = 3;
    private static readonly ConcurrentGateRegistry SendGates = new();

    public async Task SendAsync(string destination, string code, string purpose, CancellationToken cancellationToken)
    {
        var smtp = options.Value.Smtp;
        var now = DateTime.UtcNow;
        var zone = EmailRelayPolicy.ResolveTimeZone(smtp.ResetTimeZone);
        var dayStart = EmailRelayPolicy.GetDayStartUtc(now, zone);

        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        List<EmailRelayProvider> providers;
        Dictionary<int, int> todayCounts;
        try
        {
            providers = await db.EmailRelayProviders.AsNoTracking()
                .OrderBy(provider => provider.Id)
                .ToListAsync(cancellationToken);
            todayCounts = providers.Count == 0
                ? new Dictionary<int, int>()
                : await db.EmailSendLogs.AsNoTracking()
                    .Where(log => log.Success && log.ProviderId != null && log.CreatedAt >= dayStart)
                    .GroupBy(log => log.ProviderId!.Value)
                    .Select(group => new { ProviderId = group.Key, Count = group.Count() })
                    .ToDictionaryAsync(item => item.ProviderId, item => item.Count, cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Failed to load email relay providers from the database; falling back to configuration");
            providers = [];
            todayCounts = new Dictionary<int, int>();
        }

        if (providers.Count == 0)
        {
            if (!smtp.Enabled)
            {
                logger.LogInformation(
                    "Verification code generated for {Destination} ({Purpose}); SMTP is disabled",
                    destination,
                    purpose);
                return;
            }

            providers = BuildConfigurationProviders(smtp);
        }

        if (providers.Count == 0)
        {
            logger.LogInformation(
                "Verification code generated for {Destination} ({Purpose}); no email relay provider is configured",
                destination,
                purpose);
            return;
        }

        var enabled = providers.Where(provider => provider.IsEnabled).ToList();
        if (enabled.Count == 0)
        {
            throw new VerificationEmailUnavailableException("今日验证码邮件通道已全部停用，请明天再试");
        }

        var candidates = enabled
            .Where(provider => IsAvailable(provider, CountFor(provider, todayCounts), now))
            .ToList();
        if (candidates.Count == 0)
        {
            var allAtLimit = enabled.All(provider =>
                EmailRelayPolicy.IsAtDailyLimit(provider, CountFor(provider, todayCounts)));
            throw new VerificationEmailUnavailableException(
                allAtLimit
                    ? "今日验证码邮件发送量已达上限，请明天再试"
                    : "今日验证码邮件通道已全部停用，请明天再试");
        }

        Shuffle(candidates);
        var attempts = Math.Min(Math.Min(MaxProviderAttempts, Math.Max(1, smtp.MaxAttempts)), candidates.Count);
        var failures = new List<string>();

        for (var index = 0; index < attempts; index++)
        {
            var provider = candidates[index];
            var gate = SendGates.Get(ProviderKey(provider));
            await gate.WaitAsync(cancellationToken);
            try
            {
                if (provider.Id > 0)
                {
                    var currentCount = await db.EmailSendLogs.CountAsync(
                        log => log.ProviderId == provider.Id && log.Success && log.CreatedAt >= dayStart,
                        cancellationToken);
                    if (EmailRelayPolicy.IsAtDailyLimit(provider, currentCount))
                    {
                        failures.Add($"{provider.Name} (daily limit)");
                        logger.LogWarning("Email relay provider {Provider} reached its daily limit", provider.Name);
                        continue;
                    }
                }

                var started = Stopwatch.GetTimestamp();
                try
                {
                    var purposeText = PurposeText(purpose);
                    var subject = $"拾源{purposeText}验证码";
                    var text = $"你正在进行{purposeText}。\n\n验证码：{code}\n\n验证码 {options.Value.CodeTtlMinutes} 分钟内有效，请勿转发给他人。\n如果这不是你本人操作，请忽略此邮件。";
                    var html = BuildHtml(purposeText, code, options.Value.CodeTtlMinutes);
                    await transport.SendAsync(
                        provider,
                        smtp,
                        destination,
                        subject,
                        text,
                        html,
                        cancellationToken);
                    var durationMs = ElapsedMilliseconds(started);
                    await EmailRelayAttemptRecorder.RecordAsync(
                        db,
                        provider,
                        destination,
                        purpose,
                        success: true,
                        error: string.Empty,
                        durationMs,
                        zone,
                        logger);
                    logger.LogInformation(
                        "Verification email sent via {Provider} to {Destination} ({Purpose})",
                        provider.Name,
                        destination,
                        purpose);
                    return;
                }
                catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception exception)
                {
                    var durationMs = ElapsedMilliseconds(started);
                    await EmailRelayAttemptRecorder.RecordAsync(
                        db,
                        provider,
                        destination,
                        purpose,
                        success: false,
                        error: exception.Message,
                        durationMs,
                        zone,
                        logger);
                    failures.Add(provider.Name);
                    logger.LogWarning(
                        exception,
                        "Verification email provider {Provider} failed; disabled until tomorrow",
                        provider.Name);
                }
            }
            finally
            {
                gate.Release();
            }
        }

        if (alerts is not null)
        {
            await alerts.AlertAsync(
                "EmailRelayFailure",
            "Critical",
            "验证码邮件中继连续失败",
            $"发送 {purpose} 验证码到 {destination} 时，所有候选中继均失败：{string.Join(", ", failures)}",
                "EmailRelay",
                destination);
        }
        throw new InvalidOperationException($"All verification email attempts failed: {string.Join(", ", failures)}");
    }

    private static bool IsAvailable(EmailRelayProvider provider, int todaySent, DateTime utcNow)
        => provider.IsEnabled
            && (!provider.DisabledUntil.HasValue || provider.DisabledUntil.Value <= utcNow)
            && !EmailRelayPolicy.IsAtDailyLimit(provider, todaySent);

    private static int CountFor(EmailRelayProvider provider, IReadOnlyDictionary<int, int> todayCounts)
        => provider.Id > 0 && todayCounts.TryGetValue(provider.Id, out var count) ? count : 0;

    private static string ProviderKey(EmailRelayProvider provider)
        => provider.Id > 0 ? $"id:{provider.Id}" : $"name:{provider.Name}";

    private static int ElapsedMilliseconds(long started)
        => (int)Math.Clamp(Stopwatch.GetElapsedTime(started).TotalMilliseconds, 0, int.MaxValue);

    private static List<EmailRelayProvider> BuildConfigurationProviders(SmtpVerificationOptions smtp)
    {
        var now = DateTime.UtcNow;
        return smtp.Providers
            .Where(provider => !string.IsNullOrWhiteSpace(provider.Name))
            .Select(provider => new EmailRelayProvider
            {
                Name = provider.Name.Trim(),
                Mode = string.Equals(provider.Mode?.Trim(), "MailtrapApi", StringComparison.OrdinalIgnoreCase)
                    ? "MailtrapApi"
                    : string.Equals(provider.Mode?.Trim(), "ResendApi", StringComparison.OrdinalIgnoreCase)
                        ? "ResendApi"
                        : "Smtp",
                IsEnabled = provider.Enabled,
                Host = provider.Host.Trim(),
                Port = provider.Port > 0 ? provider.Port : 587,
                Security = string.IsNullOrWhiteSpace(provider.Security) ? "starttls" : provider.Security.Trim(),
                Username = provider.Username.Trim(),
                Password = provider.Password,
                ApiToken = provider.ApiToken,
                Endpoint = string.IsNullOrWhiteSpace(provider.Endpoint) ? "https://send.api.mailtrap.io/api/send" : provider.Endpoint.Trim(),
                FromAddress = FirstNonEmpty(provider.FromAddress, smtp.FromAddress),
                FromName = FirstNonEmpty(provider.FromName, smtp.FromName),
                CreatedAt = now,
                UpdatedAt = now
            })
            .ToList();
    }

    private static void Shuffle<T>(IList<T> items)
    {
        for (var index = items.Count - 1; index > 0; index--)
        {
            var swapIndex = Random.Shared.Next(index + 1);
            (items[index], items[swapIndex]) = (items[swapIndex], items[index]);
        }
    }

    private static string FirstNonEmpty(params string?[] values)
        => values.FirstOrDefault(value => !string.IsNullOrWhiteSpace(value))?.Trim() ?? string.Empty;

    private static string PurposeText(string purpose) => purpose.Trim().ToLowerInvariant() switch
    {
        "register" => "注册",
        "reset" => "重置密码",
        "admin_login" => "管理员登录",
        _ => "身份"
    };

    private static string BuildHtml(string purposeText, string code, int ttlMinutes) => $"""
        <div style="margin:0 auto;max-width:520px;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#171716;">
          <p style="margin:0 0 8px;color:#c41628;font-size:13px;font-weight:600;">拾源 SRC.BEST</p>
          <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;">拾源{purposeText}验证码</h1>
          <p style="margin:0;color:#5f5f5b;font-size:14px;line-height:1.7;">你正在进行{purposeText}，请使用下面的验证码：</p>
          <p style="margin:20px 0;padding:16px 20px;border-radius:12px;background:#f2f2ef;color:#171716;font-size:30px;font-weight:700;letter-spacing:8px;text-align:center;">{code}</p>
          <p style="margin:0;color:#5f5f5b;font-size:14px;line-height:1.7;">验证码 {ttlMinutes} 分钟内有效，请勿转发给他人。</p>
          <p style="margin:20px 0 0;color:#6c6c66;font-size:12px;line-height:1.6;">如果这不是你本人操作，请忽略此邮件。</p>
        </div>
        """;

}

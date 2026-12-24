using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Cache;
using Shiyuan.Api.Platform.Verification;

namespace Shiyuan.Api.Platform.Security;

/// <summary>
/// Sends operational/security alerts to a generic webhook (Slack, DingTalk,
/// Feishu or enterprise WeChat) and falls back to emailing every active super
/// administrator. Repeated identical alerts are suppressed by a short TTL to
/// avoid mail storms during an incident.
/// </summary>
public sealed class SecurityAlertService(
    IConfiguration configuration,
    IHttpClientFactory httpClientFactory,
    IServiceScopeFactory scopeFactory,
    ICacheService cache,
    ILogger<SecurityAlertService> logger)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public Task AlertAsync(
        string eventType,
        string severity,
        string summary,
        string detail,
        string sourceType = "System",
        string sourceId = "")
    {
        if (!configuration.GetValue("Security:Alerts:Enabled", true))
        {
            return Task.CompletedTask;
        }

        var dedupSeconds = Math.Clamp(configuration.GetValue("Security:Alerts:DedupSeconds", 600), 30, 86400);
        var digest = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(summary)))[..16];
        var dedupKey = $"security:alert:{eventType}:{sourceType}:{sourceId}:{digest}";
        if (cache.TryGet<bool>(dedupKey, out _))
        {
            return Task.CompletedTask;
        }
        cache.Set(dedupKey, true, TimeSpan.FromSeconds(dedupSeconds));

        _ = Task.Run(() => DeliverAsync(eventType, severity, summary, detail, sourceType, sourceId));
        return Task.CompletedTask;
    }

    private async Task DeliverAsync(
        string eventType,
        string severity,
        string summary,
        string detail,
        string sourceType,
        string sourceId)
    {
        try
        {
            var message = $"[拾源安全告警][{severity}] {summary}\n{detail}\n事件：{eventType} / {sourceType} / {sourceId}\n时间：{DateTime.UtcNow:yyyy-MM-dd HH:mm:ss} UTC";
            var webhookUrl = configuration["Security:Alerts:WebhookUrl"]
                ?? configuration["ALERT_WEBHOOK_URL"]
                ?? string.Empty;
            if (!string.IsNullOrWhiteSpace(webhookUrl))
            {
                await SendWebhookAsync(webhookUrl, message);
                return;
            }

            await SendEmailToSuperAdminsAsync(eventType, severity, summary, detail);
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Failed to deliver security alert {EventType}", eventType);
        }
    }

    private async Task SendWebhookAsync(string webhookUrl, string message)
    {
        var client = httpClientFactory.CreateClient("security-alert");
        var payload = JsonSerializer.Serialize(new
        {
            text = message,
            msgtype = "text",
            msg_type = "text",
            content = new { text = message, content = message }
        }, JsonOptions);
        using var request = new HttpRequestMessage(HttpMethod.Post, webhookUrl)
        {
            Content = new StringContent(payload, Encoding.UTF8, "application/json")
        };
        using var response = await client.SendAsync(request, CancellationToken.None);
        if (!response.IsSuccessStatusCode)
        {
            logger.LogWarning("Security alert webhook returned {StatusCode}", (int)response.StatusCode);
        }
    }

    private async Task SendEmailToSuperAdminsAsync(
        string eventType,
        string severity,
        string summary,
        string detail)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var superRoleIds = await db.AdminRoles.AsNoTracking()
            .Where(role => role.IsActive && role.IsSuperAdmin)
            .Select(role => role.Id)
            .ToListAsync();
        if (superRoleIds.Count == 0)
        {
            logger.LogWarning("Security alert {EventType} has no webhook and no active super administrator recipients", eventType);
            return;
        }

        var recipients = await db.Users.AsNoTracking()
            .Where(user => user.Role == UserRole.Admin
                && user.DisabledAt == null
                && user.AdminRoleId.HasValue
                && superRoleIds.Contains(user.AdminRoleId.Value))
            .Select(user => user.Email)
            .Distinct()
            .ToListAsync();
        if (recipients.Count == 0)
        {
            logger.LogWarning("Security alert {EventType} has no active super administrator recipients", eventType);
            return;
        }

        var provider = await db.EmailRelayProviders.AsNoTracking()
            .Where(item => item.IsEnabled)
            .OrderBy(item => item.Id)
            .FirstOrDefaultAsync();
        if (provider is null)
        {
            logger.LogWarning("Security alert {EventType} cannot be emailed: no email relay provider is configured", eventType);
            return;
        }

        var options = scope.ServiceProvider.GetRequiredService<Microsoft.Extensions.Options.IOptions<VerificationCodeOptions>>().Value;
        var transport = scope.ServiceProvider.GetRequiredService<EmailRelayTransport>();
        var subject = $"[拾源] {severity} 安全告警：{summary}";
        var text = $"安全告警\n\n{summary}\n\n{detail}\n\n事件类型：{eventType}\n时间：{DateTime.UtcNow:yyyy-MM-dd HH:mm:ss} UTC";
        var html = $"""
            <div style="margin:0 auto;max-width:560px;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#171716;">
              <p style="margin:0 0 8px;color:#c41628;font-size:13px;font-weight:600;">拾源 SRC.BEST 安全告警</p>
              <h2 style="margin:0 0 16px;font-size:20px;">{WebUtility.HtmlEncode(summary)}</h2>
              <p style="margin:0 0 12px;line-height:1.7;white-space:pre-wrap;">{WebUtility.HtmlEncode(detail)}</p>
              <p style="margin:0;color:#6c6c66;font-size:12px;">事件：{WebUtility.HtmlEncode(eventType)}<br />时间：{DateTime.UtcNow:yyyy-MM-dd HH:mm:ss} UTC</p>
            </div>
            """;

        foreach (var recipient in recipients)
        {
            try
            {
                await transport.SendAsync(provider, options.Smtp, recipient, subject, text, html, CancellationToken.None);
            }
            catch (Exception exception)
            {
                logger.LogWarning(exception, "Failed to email security alert {EventType} to {Recipient}", eventType, recipient);
            }
        }
    }
}

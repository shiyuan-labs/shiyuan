using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Verification;

public sealed record EmailRelayTestResult(bool Success, string Message, int DurationMs);

/// <summary>
/// Sends an admin-triggered test message through one explicit provider,
/// bypassing the daily cap and enabled flag so a stored configuration can be
/// verified at any time. The attempt is still recorded in the send history.
/// </summary>
public sealed class EmailRelayTestService(
    AppDbContext db,
    EmailRelayTransport transport,
    IOptions<VerificationCodeOptions> options,
    ILogger<EmailRelayTestService> logger)
{
    public async Task<EmailRelayTestResult?> SendAsync(
        int providerId,
        string recipient,
        string? subject,
        string? body,
        CancellationToken cancellationToken)
    {
        var provider = await db.EmailRelayProviders.FirstOrDefaultAsync(
            item => item.Id == providerId,
            cancellationToken);
        if (provider is null)
        {
            return null;
        }

        var smtp = options.Value.Smtp;
        var zone = EmailRelayPolicy.ResolveTimeZone(smtp.ResetTimeZone);
        var now = DateTime.UtcNow;
        var savedTemplate = await db.EmailTestTemplateSettings.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == 1, cancellationToken);
        var effectiveSubject = string.IsNullOrWhiteSpace(subject)
            ? (string.IsNullOrWhiteSpace(savedTemplate?.Subject) ? EmailRelayTestTemplate.DefaultSubject : savedTemplate!.Subject)
            : subject.Trim();
        var effectiveBody = string.IsNullOrWhiteSpace(body)
            ? (string.IsNullOrWhiteSpace(savedTemplate?.Body) ? EmailRelayTestTemplate.DefaultBody : savedTemplate!.Body)
            : body;
        var renderedSubject = EmailRelayTestTemplate.Render(effectiveSubject, provider, recipient, now, zone);
        var renderedBody = EmailRelayTestTemplate.Render(effectiveBody, provider, recipient, now, zone);
        var html = EmailRelayTestTemplate.BuildHtml(renderedBody);

        var started = Stopwatch.GetTimestamp();
        try
        {
            await transport.SendAsync(
                provider,
                smtp,
                recipient,
                renderedSubject,
                renderedBody,
                html,
                cancellationToken);
            var durationMs = ElapsedMilliseconds(started);
            await EmailRelayAttemptRecorder.RecordAsync(
                db,
                provider,
                recipient,
                "test",
                success: true,
                error: string.Empty,
                durationMs,
                zone,
                logger);
            logger.LogInformation(
                "Test email sent via {Provider} to {Recipient}",
                provider.Name,
                recipient);
            return new EmailRelayTestResult(true, "测试邮件已发送", durationMs);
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
                recipient,
                "test",
                success: false,
                error: exception.Message,
                durationMs,
                zone,
                logger);
            logger.LogWarning(
                exception,
                "Test email via {Provider} to {Recipient} failed",
                provider.Name,
                recipient);
            return new EmailRelayTestResult(false, exception.Message, durationMs);
        }
    }

    private static int ElapsedMilliseconds(long started)
        => (int)Math.Clamp(Stopwatch.GetElapsedTime(started).TotalMilliseconds, 0, int.MaxValue);
}

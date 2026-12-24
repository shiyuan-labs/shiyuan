using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Verification;

public static class EmailRelayAttemptRecorder
{
    public static async Task RecordAsync(
        AppDbContext db,
        EmailRelayProvider provider,
        string destination,
        string purpose,
        bool success,
        string error,
        int durationMs,
        TimeZoneInfo zone,
        ILogger logger)
    {
        try
        {
            var now = DateTime.UtcNow;
            db.EmailSendLogs.Add(new EmailSendLog
            {
                ProviderId = provider.Id > 0 ? provider.Id : null,
                ProviderName = provider.Name,
                ProviderMode = provider.Mode,
                Destination = Trim(destination, 320),
                Purpose = Trim(purpose, 40),
                Success = success,
                ErrorMessage = Trim(error, 1000),
                DurationMs = durationMs,
                CreatedAt = now
            });

            if (provider.Id > 0)
            {
                var entity = await db.EmailRelayProviders.FindAsync([provider.Id]);
                if (entity is not null)
                {
                    entity.UpdatedAt = now;
                    if (success)
                    {
                        entity.LastSuccessAt = now;
                        entity.LastError = string.Empty;
                        entity.DisabledUntil = null;
                        entity.DisabledReason = string.Empty;
                    }
                    else
                    {
                        entity.LastFailureAt = now;
                        entity.LastError = Trim(error, 1000);
                        entity.DisabledUntil = EmailRelayPolicy.NextDailyResetUtc(now, zone);
                        entity.DisabledReason = Trim(error, 1000);
                    }
                }
            }

            await db.SaveChangesAsync();
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Failed to persist email attempt for {Provider}", provider.Name);
        }
    }

    private static string Trim(string value, int length)
        => value.Length <= length ? value : value[..length];
}

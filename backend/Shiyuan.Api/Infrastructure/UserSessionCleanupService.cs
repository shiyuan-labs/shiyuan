using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Infrastructure;

/// <summary>
/// Removes expired refresh sessions and sessions revoked more than seven days
/// ago. Per-user cleanup also happens at login; this keeps dormant accounts
/// from growing the table indefinitely.
/// </summary>
public sealed class UserSessionCleanupService(
    IServiceScopeFactory scopeFactory,
    ILogger<UserSessionCleanupService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var now = DateTime.UtcNow;
                var revokedCutoff = now.AddDays(-7);
                var removed = await db.UserSessions
                    .Where(session => session.ExpiresAt <= now
                        || (session.RevokedAt != null && session.RevokedAt < revokedCutoff))
                    .ExecuteDeleteAsync(stoppingToken);
                if (removed > 0)
                {
                    logger.LogInformation("Removed {Count} expired user sessions", removed);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception exception)
            {
                logger.LogWarning(exception, "User session cleanup failed");
            }

            try
            {
                await Task.Delay(TimeSpan.FromHours(24), stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }
}

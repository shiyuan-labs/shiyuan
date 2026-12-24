using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Platform.Growth;

/// <summary>
/// Recalculates cached levels from existing experience after launch or after
/// a database import. It is idempotent and safe to run on every startup.
/// </summary>
public sealed class GrowthBackfillService(
    IServiceScopeFactory scopeFactory,
    ILogger<GrowthBackfillService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var users = await db.Users
                .Where(x => x.Experience > 0 || x.Level > 1)
                .ToListAsync(stoppingToken);
            var changed = 0;
            foreach (var user in users)
            {
                var level = UserLeveling.LevelForExperience(user.Experience);
                if (user.Level == level) continue;
                user.Level = level;
                changed += 1;
            }

            if (changed > 0)
            {
                await db.SaveChangesAsync(stoppingToken);
                logger.LogInformation("Recalculated growth levels for {Count} users", changed);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Shutdown.
        }
        catch (Exception exception)
        {
            logger.LogWarning(exception, "Growth level backfill failed");
        }
    }
}

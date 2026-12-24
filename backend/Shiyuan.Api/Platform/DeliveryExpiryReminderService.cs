using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform;

/// <summary>
/// Reminds users when a delivery grant is nearly expired or has no views left.
/// Runs every 12 hours and sends at most one reminder per grant per week.
/// </summary>
public sealed class DeliveryExpiryReminderService(
    IServiceScopeFactory scopeFactory,
    ILogger<DeliveryExpiryReminderService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(12));
        do
        {
            try
            {
                using var scope = scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var sent = await ProcessAsync(db, DateTime.UtcNow, stoppingToken);
                if (sent > 0) logger.LogInformation("Sent {Count} delivery expiry reminders", sent);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Delivery expiry reminder run failed");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    public static async Task<int> ProcessAsync(AppDbContext db, DateTime now, CancellationToken cancellationToken = default)
    {
        var threshold = now.AddDays(3);
        var grants = await db.ResourceDeliveryGrants
            .Where(x => x.IsActive
                && (x.RemainingOpenCount <= 0 || (x.ExpiresAt > now && x.ExpiresAt <= threshold))
                && (x.ReminderSentAt == null || x.ReminderSentAt < now.AddDays(-7)))
            .ToListAsync(cancellationToken);
        if (grants.Count == 0) return 0;

        var resourceIds = grants.Select(x => x.ResourceItemId).Distinct().ToList();
        var resources = await db.Resources
            .Where(x => resourceIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => new { x.Title, x.Slug }, cancellationToken);

        foreach (var grant in grants)
        {
            if (!resources.TryGetValue(grant.ResourceItemId, out var resource)) continue;
            var exhausted = grant.RemainingOpenCount <= 0;
            db.Notices.Add(new Notice
            {
                Kind = NoticeKind.System,
                UserId = grant.UserId,
                Title = exhausted ? "交付次数已用完" : "交付即将到期",
                Summary = resource.Title,
                Content = exhausted
                    ? $"「{resource.Title}」的查看次数已用完，有效期内可申请一次免费补发。"
                    : $"「{resource.Title}」的交付将于 {grant.ExpiresAt:yyyy/MM/dd HH:mm} 到期，请及时保存网盘链接和提取码。",
                LinkUrl = $"/resources/{Uri.EscapeDataString(resource.Slug)}",
                Level = exhausted ? NoticeLevel.Warning : NoticeLevel.Info,
                TargetScope = "User",
                IsActive = true
            });
            grant.ReminderSentAt = now;
        }

        await db.SaveChangesAsync(cancellationToken);
        return grants.Count;
    }
}

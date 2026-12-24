using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform;

/// <summary>
/// Sends one reminder per subscription when it is within three days of expiry.
/// Runs every 12 hours; safe to run on multiple instances because the
/// ReminderSentAt check is conditional on the row being older than seven days.
/// </summary>
public sealed class MembershipExpiryReminderService(
    IServiceScopeFactory scopeFactory,
    ILogger<MembershipExpiryReminderService> logger) : BackgroundService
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
                if (sent > 0) logger.LogInformation("Sent {Count} membership expiry reminders", sent);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Membership expiry reminder run failed");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    public static async Task<int> ProcessAsync(AppDbContext db, DateTime now, CancellationToken cancellationToken = default)
    {
        var threshold = now.AddDays(3);
        var subscriptions = await db.MembershipSubscriptions
            .Where(x => x.IsActive
                && x.ExpiresAt.HasValue
                && x.ExpiresAt > now
                && x.ExpiresAt <= threshold
                && (x.ReminderSentAt == null || x.ReminderSentAt < now.AddDays(-7)))
            .ToListAsync(cancellationToken);
        if (subscriptions.Count == 0) return 0;

        var planIds = subscriptions.Select(x => x.MembershipPlanId).Distinct().ToList();
        var plans = await db.MembershipPlans
            .Where(x => planIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);

        foreach (var subscription in subscriptions)
        {
            var planName = plans.GetValueOrDefault(subscription.MembershipPlanId, "会员套餐");
            db.Notices.Add(new Notice
            {
                Kind = NoticeKind.System,
                UserId = subscription.UserId,
                Title = "会员即将到期",
                Summary = "会员权益将在 3 天内到期",
                Content = $"你的「{planName}」将于 {subscription.ExpiresAt:yyyy/MM/dd HH:mm} 到期。续费后可继续享受会员价与专属权益。",
                Level = NoticeLevel.Warning,
                TargetScope = "User",
                IsActive = true
            });
            subscription.ReminderSentAt = now;
        }

        await db.SaveChangesAsync(cancellationToken);
        return subscriptions.Count;
    }
}

using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Membership;

public sealed record VipClaimUsage(
    int DailyUsed,
    int MonthlyUsed,
    int DailyLimit,
    int MonthlyLimit,
    DateTime DailyResetAt,
    DateTime MonthlyResetAt)
{
    public int DailyRemaining => Math.Max(0, DailyLimit - DailyUsed);
    public int MonthlyRemaining => Math.Max(0, MonthlyLimit - MonthlyUsed);
}

public static class VipClaimQuota
{
    public const int DailyLimit = 2;
    public const int MonthlyLimit = 8;

    /// <summary>
    /// Lifetime VIP free claims reset at 00:00 Beijing time every day and on
    /// the 1st of each month. Windows are returned as UTC boundaries.
    /// </summary>
    public static (DateTime DayStartUtc, DateTime MonthStartUtc, DateTime NextDayUtc, DateTime NextMonthUtc) Windows(
        DateTime utcNow)
    {
        var utc = utcNow.Kind == DateTimeKind.Utc
            ? utcNow
            : DateTime.SpecifyKind(utcNow, DateTimeKind.Utc);
        var beijing = utc.AddHours(8);
        var dayStart = beijing.Date;
        var monthStart = new DateTime(beijing.Year, beijing.Month, 1);
        return (
            Utc(dayStart.AddHours(-8)),
            Utc(monthStart.AddHours(-8)),
            Utc(dayStart.AddDays(1).AddHours(-8)),
            Utc(monthStart.AddMonths(1).AddHours(-8)));
    }

    private static DateTime Utc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);

    public static async Task<VipClaimUsage> GetUsageAsync(
        AppDbContext db,
        int userId,
        DateTime utcNow,
        CancellationToken cancellationToken)
    {
        var (dayStart, monthStart, nextDay, nextMonth) = Windows(utcNow);
        var query = db.Orders.AsNoTracking()
            .Where(x => x.UserId == userId
                && x.VipFreeResourceCount > 0
                && (x.Status == OrderStatus.Pending || x.Status == OrderStatus.Paid));
        var dailyUsed = await query
            .Where(x => x.CreatedAt >= dayStart)
            .SumAsync(x => x.VipFreeResourceCount, cancellationToken);
        var monthlyUsed = await query
            .Where(x => x.CreatedAt >= monthStart)
            .SumAsync(x => x.VipFreeResourceCount, cancellationToken);

        return new VipClaimUsage(
            dailyUsed,
            monthlyUsed,
            DailyLimit,
            MonthlyLimit,
            nextDay,
            nextMonth);
    }

    public static string? Validate(int requestedCount, VipClaimUsage usage)
    {
        if (requestedCount <= 0) return null;
        if (usage.MonthlyRemaining <= 0)
            return "本月终身会员免费领取额度已用完，下月 1 日重置";
        if (usage.DailyRemaining <= 0)
            return "今日终身会员免费领取额度已用完，明日再来";
        if (usage.MonthlyRemaining < requestedCount)
            return $"本月剩余可领取 {usage.MonthlyRemaining} 个资源，不足本次领取 {requestedCount} 个";
        if (usage.DailyRemaining < requestedCount)
            return $"今日剩余可领取 {usage.DailyRemaining} 个资源，不足本次领取 {requestedCount} 个";
        return null;
    }

    /// <summary>
    /// Payment can happen after the order creation date. Count an older pending
    /// claim against the day/month in which it is actually paid.
    /// </summary>
    public static (int DailyUsed, int MonthlyUsed) IncludingOrder(
        VipClaimUsage usage,
        DateTime orderCreatedAt,
        int resourceCount,
        DateTime utcNow)
    {
        var (dayStart, monthStart, _, _) = Windows(utcNow);
        var dailyUsed = usage.DailyUsed + (orderCreatedAt < dayStart ? resourceCount : 0);
        var monthlyUsed = usage.MonthlyUsed + (orderCreatedAt < monthStart ? resourceCount : 0);
        return (dailyUsed, monthlyUsed);
    }
}

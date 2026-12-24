using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Data;

public static class OrderLifecycle
{
    public const int PaymentWindowMinutes = 30;

    public static DateTime GetExpiresAt(Order order) => order.CreatedAt.AddMinutes(PaymentWindowMinutes);

    public static bool IsExpired(Order order, DateTime now) => order.Status == OrderStatus.Pending && GetExpiresAt(order) <= now;

    public static async Task<int> CancelExpiredAsync(AppDbContext db, int? userId = null, CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;
        var query = db.Orders.Where(x => x.Status == OrderStatus.Pending && x.CreatedAt <= now.AddMinutes(-PaymentWindowMinutes));
        if (userId.HasValue) query = query.Where(x => x.UserId == userId.Value);

        // Conditional update avoids overwriting an order that was paid while cleanup was running.
        return await query.ExecuteUpdateAsync(
            setters => setters.SetProperty(x => x.Status, OrderStatus.Cancelled),
            cancellationToken);
    }

    /// <summary>
    /// Cancel pending orders that can no longer be fulfilled: membership orders for
    /// users who already have an active membership, and resource orders for resources
    /// that already have a paid order.
    /// </summary>
    public static async Task<int> CancelRedundantAsync(AppDbContext db, int? userId = null, CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;
        var pendingQuery = db.Orders.Include(x => x.Items).Where(x => x.Status == OrderStatus.Pending);
        if (userId.HasValue) pendingQuery = pendingQuery.Where(x => x.UserId == userId.Value);

        var pendingOrders = await pendingQuery.AsNoTracking().ToListAsync(cancellationToken);
        if (pendingOrders.Count == 0) return 0;

        var userIds = pendingOrders.Select(x => x.UserId).Distinct().ToList();
        var activeVipUserIds = (await db.MembershipSubscriptions
                .Where(x => x.IsActive && x.StartsAt <= now && (x.ExpiresAt == null || x.ExpiresAt > now) && userIds.Contains(x.UserId))
                .Select(x => x.UserId)
                .Distinct()
                .ToListAsync(cancellationToken))
            .ToHashSet();

        var paidOrders = await db.Orders
            .Where(x => x.Status == OrderStatus.Paid && x.Type == OrderType.Resource && userIds.Contains(x.UserId))
            .Select(x => new { x.Id, x.UserId })
            .ToListAsync(cancellationToken);
        var paidOrderIds = paidOrders.Select(x => x.Id).ToList();
        var paidItems = await db.OrderItems
            .Where(x => paidOrderIds.Contains(x.OrderId) && x.ResourceItemId.HasValue)
            .Select(x => new { x.OrderId, ResourceItemId = x.ResourceItemId!.Value })
            .Distinct()
            .ToListAsync(cancellationToken);
        var orderUsers = paidOrders.ToDictionary(x => x.Id, x => x.UserId);

        var paidByUser = paidItems
            .GroupBy(x => orderUsers[x.OrderId])
            .ToDictionary(x => x.Key, x => x.Select(item => item.ResourceItemId).ToHashSet());

        var redundantIds = pendingOrders
            .Where(order => order.Type == OrderType.Membership
                ? activeVipUserIds.Contains(order.UserId)
                : order.Items.Any(item => item.ResourceItemId.HasValue
                    && paidByUser.TryGetValue(order.UserId, out var paidIds)
                    && paidIds.Contains(item.ResourceItemId.Value)))
            .Select(order => order.Id)
            .ToList();

        if (redundantIds.Count == 0) return 0;

        // Conditional update protects orders that become paid between the read and the write.
        return await db.Orders
            .Where(x => redundantIds.Contains(x.Id) && x.Status == OrderStatus.Pending)
            .ExecuteUpdateAsync(
                setters => setters.SetProperty(x => x.Status, OrderStatus.Cancelled),
                cancellationToken);
    }
}

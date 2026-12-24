using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Growth;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private const int DeliveryGraceMinutes = 5;

    private static async Task<bool> IsWalletChannelEnabledAsync(AppDbContext db, OrderType orderType)
    {
        var channel = await db.PaymentChannels.FirstOrDefaultAsync(x => x.Code == "wallet" && x.IsActive);
        if (channel is null)
        {
            return false;
        }

        return orderType == OrderType.Resource ? channel.SupportsResource : channel.SupportsMembership;
    }

    private sealed record OrderLinkInfo(string OrderNo, string? ResourceSlug, string? ResourceTitle);

    private static async Task<Dictionary<int, OrderLinkInfo>> LoadOrderNumberMapAsync(AppDbContext db, IEnumerable<int> orderIds)
    {
        var ids = orderIds.Distinct().ToArray();
        if (ids.Length == 0)
        {
            return new Dictionary<int, OrderLinkInfo>();
        }

        var orders = await db.Orders.AsNoTracking().Include(x => x.Items).Where(x => ids.Contains(x.Id)).ToListAsync();
        var resourceIds = orders.SelectMany(x => x.Items)
            .Where(x => x.ResourceItemId.HasValue)
            .Select(x => x.ResourceItemId!.Value)
            .Distinct()
            .ToArray();
        var resources = resourceIds.Length == 0
            ? new Dictionary<int, ResourceItem>()
            : await db.Resources.AsNoTracking().Where(x => resourceIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id);

        return orders.ToDictionary(
            order => order.Id,
            order =>
            {
                var item = order.Items.FirstOrDefault(x => x.ResourceItemId.HasValue);
                var resource = item is not null && resources.TryGetValue(item.ResourceItemId!.Value, out var found) ? found : null;
                return new OrderLinkInfo(order.OrderNo, resource?.Slug, resource?.Title ?? item?.SnapshotTitle);
            });
    }

    private static bool TryParseTicketCategory(string? value, out TicketCategory category)
        => Enum.TryParse(value?.Trim(), true, out category);

    private static bool TryParseTicketPriority(string? value, out TicketPriority priority)
    {
        var normalized = value?.Trim();
        if (string.Equals(normalized, "Normal", StringComparison.OrdinalIgnoreCase))
        {
            priority = TicketPriority.Medium;
            return true;
        }

        return Enum.TryParse(normalized, true, out priority);
    }

    private static bool TryParseTicketStatus(string? value, out TicketStatus status)
        => Enum.TryParse(value?.Trim(), true, out status);

    private static bool TryParseRefundStatus(string? value, out RefundStatus status)
        => Enum.TryParse(value?.Trim(), true, out status);

    private static async Task<CustomerServiceTicket> GetOrCreateRefundTicketAsync(AppDbContext db, int userId, Order order, string reason, string detail)
    {
        var ticket = await db.CustomerServiceTickets
            .Where(x => x.UserId == userId && x.OrderId == order.Id && x.RefundRequestId == null)
            .OrderByDescending(x => x.CreatedAt)
            .FirstOrDefaultAsync();

        if (ticket is not null)
        {
            ticket.Category = TicketCategory.Refund;
            ticket.Priority = TicketPriority.High;
            ticket.Status = TicketStatus.Processing;
            ticket.UpdatedAt = DateTime.UtcNow;
            return ticket;
        }

        ticket = new CustomerServiceTicket
        {
            UserId = userId,
            OrderId = order.Id,
            Subject = $"退款申请：{order.Title}",
            Category = TicketCategory.Refund,
            Priority = TicketPriority.High,
            Status = TicketStatus.Processing,
            Content = string.Join("\n", new[]
            {
                "系统自动创建退款售后工单。",
                $"退款原因：{reason.Trim()}",
                string.IsNullOrWhiteSpace(detail) ? string.Empty : $"补充说明：{detail.Trim()}"
            }.Where(x => !string.IsNullOrWhiteSpace(x))),
            UpdatedAt = DateTime.UtcNow
        };
        db.CustomerServiceTickets.Add(ticket);
        await db.SaveChangesAsync();
        return ticket;
    }

    private sealed record RefundApplicationResult(
        bool Success,
        string? ErrorMessage,
        decimal BalanceAfter,
        decimal CheckInCoinBalanceAfter,
        decimal CheckInCoinAmount,
        string OrderNo);

    private static async Task<RefundApplicationResult> ApplyApprovedRefundAsync(
        AppDbContext db,
        RefundRequest refund,
        UserGrowthService growthService)
    {
        var order = await db.Orders.Include(x => x.Items).FirstOrDefaultAsync(x => x.Id == refund.OrderId);
        if (order is null)
            return new(false, "退款关联订单不存在", 0m, 0m, 0m, string.Empty);
        if (order.Status != OrderStatus.Paid)
            return new(false, "仅已支付订单可审批退款", 0m, 0m, 0m, string.Empty);

        var user = await db.Users.FindAsync(refund.UserId);
        if (user is null)
            return new(false, "退款关联用户不存在", 0m, 0m, 0m, string.Empty);

        user.WalletBalance += refund.Amount;
        user.CheckInCoinBalance += refund.CheckInCoinAmount;

        var revoke = await RevokePaidOrderBenefitsAsync(db, order, refund, user, growthService);
        if (!revoke.Success)
            return new(false, revoke.ErrorMessage, user.WalletBalance, user.CheckInCoinBalance,
                refund.CheckInCoinAmount, order.OrderNo);

        return new(true, null, user.WalletBalance, user.CheckInCoinBalance,
            refund.CheckInCoinAmount, order.OrderNo);
    }

    private static async Task<bool> IsExternalRefundAsync(AppDbContext db, int orderId)
        => await db.PaymentAttempts.AnyAsync(x =>
            x.OrderId == orderId
            && x.Status == PaymentAttemptStatus.Succeeded
            && x.Provider != "wallet");

    /// <summary>
    /// Reverses the paid order's entitlements and growth without touching the
    /// star wallet. Used for both wallet refunds and externally settled
    /// refunds; the caller decides whether the wallet should be credited.
    /// </summary>
    private static async Task<(bool Success, string? ErrorMessage)> RevokePaidOrderBenefitsAsync(
        AppDbContext db,
        Order order,
        RefundRequest refund,
        User user,
        UserGrowthService growthService)
    {
        if (order.Status == OrderStatus.Refunded)
            return (true, null);
        if (order.Status != OrderStatus.Paid)
            return (false, "仅已支付订单可退款");

        order.Status = OrderStatus.Refunded;
        await growthService.ApplyAsync(
            db,
            user,
            -(refund.Amount + refund.CheckInCoinAmount),
            "Refund",
            "Order",
            order.Id.ToString(),
            $"order:{order.Id}:xp-refund",
            $"订单 {order.OrderNo} 退款扣除经验");

        if (order.Type == OrderType.Resource)
        {
            var resourceIds = order.Items.Where(x => x.ResourceItemId.HasValue).Select(x => x.ResourceItemId!.Value).Distinct().ToArray();
            var resources = await db.Resources.Where(x => resourceIds.Contains(x.Id)).ToListAsync();
            foreach (var resource in resources)
            {
                if (resource.Sales > 0)
                {
                    resource.Sales -= 1;
                }
            }

            var grants = await db.ResourceDeliveryGrants.Where(x => x.OrderId == order.Id).ToListAsync();
            foreach (var grant in grants)
            {
                grant.IsActive = false;
                grant.RemainingOpenCount = 0;
                grant.GraceUntil = null;
            }
        }
        else if (order.Type == OrderType.Membership)
        {
            var planIds = order.Items.Where(x => x.MembershipPlanId.HasValue).Select(x => x.MembershipPlanId!.Value).Distinct().ToArray();
            var subscriptions = await db.MembershipSubscriptions
                .Where(x => x.UserId == refund.UserId && x.IsActive && planIds.Contains(x.MembershipPlanId))
                .OrderByDescending(x => x.CreatedAt)
                .ToListAsync();
            foreach (var subscription in subscriptions)
            {
                subscription.IsActive = false;
                subscription.ExpiresAt = DateTime.UtcNow;
            }

            // An upgrade may have carried the refunded plan's remaining term
            // into the higher plan. Remove that inherited term when the base
            // plan is refunded; otherwise the user keeps a refunded benefit.
            var upgraded = await db.MembershipSubscriptions
                .Where(x => x.UserId == refund.UserId && x.IsActive && !planIds.Contains(x.MembershipPlanId))
                .OrderByDescending(x => x.CreatedAt)
                .FirstOrDefaultAsync();
            if (upgraded is not null)
            {
                var upgradedPlan = await db.MembershipPlans.FindAsync(upgraded.MembershipPlanId);
                if (upgradedPlan is { IsLifetime: false })
                {
                    upgraded.ExpiresAt = upgraded.StartsAt.AddDays(upgradedPlan.DurationDays);
                }
            }
        }
        else if (order.Type == OrderType.Recharge)
        {
            var rechargeError = await RevokeRechargeBenefitsAsync(db, order, refund, user);
            if (rechargeError is not null) return (false, rechargeError);
        }

        if (refund.TicketId.HasValue)
        {
            var ticket = await db.CustomerServiceTickets.FindAsync(refund.TicketId.Value);
            if (ticket is not null)
            {
                ticket.Status = TicketStatus.Resolved;
                ticket.AdminReply = string.IsNullOrWhiteSpace(refund.AdminNote) ? ticket.AdminReply : refund.AdminNote;
                ticket.UpdatedAt = DateTime.UtcNow;
                ticket.ResolvedAt = DateTime.UtcNow;
            }
        }

        return (true, null);
    }

    private static int GetInventoryAvailable(ResourceItem resource)
        => Math.Max(0, resource.InventoryCapacity - resource.Sales);

    private static string BuildDeliveryDescription(ResourceItem resource, ResourceDeliveryGrant grant)
    {
        var watermark = string.IsNullOrWhiteSpace(resource.DeliveryWatermarkText) ? string.Empty : $" · 水印 {resource.DeliveryWatermarkText}";
        var validity = grant.ExpiresAt < DateTime.UtcNow
            ? "交付已过期"
            : $"有效期至 {grant.ExpiresAt:yyyy/MM/dd HH:mm}";
        return $"{validity} · 剩余 {Math.Max(0, grant.RemainingOpenCount)} 次查看{watermark}";
    }

    private static bool IsDeliveryGraceActive(ResourceDeliveryGrant grant)
    {
        var now = DateTime.UtcNow;
        return grant.IsActive
            && grant.ExpiresAt >= now
            && grant.GraceUntil.HasValue
            && grant.GraceUntil.Value >= now;
    }

    private static string GetDeliveryStatus(ResourceDeliveryGrant grant)
    {
        if (!grant.IsActive) return "inactive";
        if (grant.ExpiresAt < DateTime.UtcNow) return "expired";
        if (IsDeliveryGraceActive(grant)) return "available";
        if (grant.RemainingOpenCount <= 0) return "exhausted";
        return "available";
    }

    private static ResourceDeliveryGrant NewDeliveryGrant(int userId, ResourceItem resource, int? orderId)
    {
        var now = DateTime.UtcNow;
        return new ResourceDeliveryGrant
        {
            UserId = userId,
            ResourceItemId = resource.Id,
            OrderId = orderId,
            ExpiresAt = now.AddDays(resource.DeliveryExpireDays),
            RemainingOpenCount = resource.DeliveryMaxOpenCount,
            ReissueCount = 0,
            LastOpenedAt = null,
            GraceUntil = null,
            IsActive = true,
            CreatedAt = now
        };
    }

    // Called after a successful purchase/claim. A new paid order always starts a fresh delivery window.
    private static async Task<ResourceDeliveryGrant> EnsureDeliveryGrantAsync(AppDbContext db, int userId, ResourceItem resource, int? orderId)
    {
        var grant = await db.ResourceDeliveryGrants.FirstOrDefaultAsync(x => x.UserId == userId && x.ResourceItemId == resource.Id);
        if (grant is null)
        {
            grant = NewDeliveryGrant(userId, resource, orderId);
            db.ResourceDeliveryGrants.Add(grant);
            return grant;
        }

        if (orderId.HasValue) grant.OrderId = orderId;
        grant.ExpiresAt = DateTime.UtcNow.AddDays(resource.DeliveryExpireDays);
        grant.RemainingOpenCount = resource.DeliveryMaxOpenCount;
        grant.LastOpenedAt = null;
        grant.ReissueCount = 0;
        grant.GraceUntil = null;
        grant.IsActive = true;
        return grant;
    }

    // Read/open path: create a missing grant for legacy purchases, but never silently renew an expired one.
    private static async Task<ResourceDeliveryGrant> GetOrCreateDeliveryGrantAsync(AppDbContext db, int userId, ResourceItem resource, int? orderId)
    {
        var grant = await db.ResourceDeliveryGrants.FirstOrDefaultAsync(x => x.UserId == userId && x.ResourceItemId == resource.Id);
        if (grant is not null) return grant;

        grant = NewDeliveryGrant(userId, resource, orderId);
        db.ResourceDeliveryGrants.Add(grant);
        await db.SaveChangesAsync();
        return grant;
    }

}

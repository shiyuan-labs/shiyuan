using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Recharge;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static readonly JsonSerializerOptions RechargeRefundJsonOptions = new(JsonSerializerDefaults.Web);

    private static RechargeSnapshot? GetRechargeSnapshot(Order order)
    {
        if (string.IsNullOrWhiteSpace(order.RechargeSnapshot)) return null;
        try
        {
            return JsonSerializer.Deserialize<RechargeSnapshot>(order.RechargeSnapshot, RechargeRefundJsonOptions);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>
    /// Total stars credited by the recharge order (base + bonus). Refunds
    /// reverse the full credit so bonus stars cannot be farmed by recharging
    /// and immediately refunding.
    /// </summary>
    private static decimal GetRechargeCreditStars(Order order)
    {
        var snapshot = GetRechargeSnapshot(order);
        return snapshot is null ? order.PayableAmount : snapshot.TotalStars;
    }

    private static async Task<string?> ValidateRechargeRefundBalanceAsync(
        AppDbContext db,
        RefundRequest refund)
    {
        var order = await db.Orders.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == refund.OrderId);
        if (order is null || order.Type != OrderType.Recharge) return null;

        var user = await db.Users.AsNoTracking()
            .Where(x => x.Id == refund.UserId)
            .Select(x => new { x.WalletBalance })
            .FirstOrDefaultAsync();
        if (user is null) return "退款关联用户不存在";

        var creditStars = GetRechargeCreditStars(order);
        if (user.WalletBalance < creditStars)
        {
            return $"账户星币余额不足：当前 {user.WalletBalance:F2} 星币，退款需扣除 {creditStars:F2} 星币（充值赠送星币也需退回）";
        }
        return null;
    }

    private static async Task<string?> RevokeRechargeBenefitsAsync(
        AppDbContext db,
        Order order,
        RefundRequest refund,
        User user)
    {
        var creditStars = GetRechargeCreditStars(order);
        if (user.WalletBalance < creditStars)
        {
            return $"账户星币余额不足：当前 {user.WalletBalance:F2} 星币，退款需扣除 {creditStars:F2} 星币";
        }

        user.WalletBalance -= creditStars;
        db.WalletTransactions.Add(new WalletTransaction
        {
            UserId = user.Id,
            Amount = -creditStars,
            BalanceAfter = user.WalletBalance,
            CheckInCoinAmount = 0m,
            CheckInCoinBalanceAfter = user.CheckInCoinBalance,
            Type = WalletTransactionType.RechargeRefund,
            ReferenceType = "Refund",
            ReferenceId = refund.Id.ToString(),
            ReferenceNo = order.OrderNo,
            IdempotencyKey = $"refund:{refund.Id}:recharge-reverse",
            Note = $"充值订单退款扣除 {creditStars:F2} 星币（含赠送星币）"
        });

        var grants = await db.ResourceDeliveryGrants
            .Where(x => x.OrderId == order.Id)
            .ToListAsync();
        foreach (var grant in grants)
        {
            grant.IsActive = false;
            grant.RemainingOpenCount = 0;
            grant.GraceUntil = null;
        }

        var snapshot = GetRechargeSnapshot(order);
        var subscriptions = await db.MembershipSubscriptions
            .Where(x => x.UserId == user.Id && x.IsActive && x.SourceOrderId == order.Id)
            .ToListAsync();
        if (subscriptions.Count == 0 && snapshot?.BonusMembershipPlanId is int planId)
        {
            var grantedAt = order.PaidAt ?? order.CreatedAt;
            subscriptions = await db.MembershipSubscriptions
                .Where(x => x.UserId == user.Id
                    && x.IsActive
                    && x.MembershipPlanId == planId
                    && x.CreatedAt >= grantedAt.AddMinutes(-2))
                .ToListAsync();
        }

        foreach (var subscription in subscriptions)
        {
            subscription.IsActive = false;
            subscription.ExpiresAt = DateTime.UtcNow;
        }
        return null;
    }
}

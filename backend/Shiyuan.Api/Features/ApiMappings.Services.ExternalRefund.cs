using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Orders;
using Shiyuan.Api.Platform.Growth;
using Shiyuan.Api.Platform.Notifications;
using Shiyuan.Api.Platform.Payments;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private sealed record YipayRefundExecution(
        bool Attempted,
        bool Success,
        bool OutcomeUnknown,
        string Message,
        string ProviderRefundNo);

    private static async Task<YipayRefundExecution> TryExecuteYipayRefundAsync(
        AppDbContext db,
        RefundRequest refund,
        string orderNo,
        IYipayRefundService yipayRefund,
        CancellationToken cancellationToken)
    {
        var attempt = await db.PaymentAttempts.AsNoTracking()
            .Where(x => x.OrderId == refund.OrderId
                && x.Status == PaymentAttemptStatus.Succeeded
                && x.Provider != "wallet")
            .OrderByDescending(x => x.CompletedAt ?? x.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);
        if (attempt is null)
        {
            return new YipayRefundExecution(false, false, false,
                "未找到成功的支付记录，请手动登记渠道退款单号", string.Empty);
        }
        if (!string.Equals(attempt.Provider, "Yipay", StringComparison.OrdinalIgnoreCase))
        {
            return new YipayRefundExecution(false, false, false,
                "该支付渠道暂不支持自动退款，请手动登记渠道退款单号", string.Empty);
        }
        if (!yipayRefund.IsConfigured)
        {
            return new YipayRefundExecution(false, false, false,
                "易支付退款接口未配置，请手动登记渠道退款单号", string.Empty);
        }

        var providerRefundNo = string.IsNullOrWhiteSpace(attempt.ProviderReference)
            ? orderNo
            : attempt.ProviderReference;
        var amountCny = refund.RefundCny > 0m
            ? refund.RefundCny
            : StarCurrency.ToCny(refund.Amount);
        var result = await yipayRefund.RefundAsync(orderNo, attempt.ProviderReference, amountCny, cancellationToken);
        return new YipayRefundExecution(true, result.Success, result.OutcomeUnknown,
            result.Message, providerRefundNo);
    }

    /// <summary>
    /// Marks that the provider accepted the refund before local entitlements are
    /// revoked. If the completion transaction then fails, a retry can reuse this
    /// reference and will not call the provider a second time.
    /// </summary>
    private static async Task MarkExternalRefundProviderSucceededAsync(
        AppDbContext db,
        int refundId,
        string providerRefundNo,
        string note,
        CancellationToken cancellationToken)
    {
        var snapshot = await db.RefundRequests.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == refundId, cancellationToken);
        if (snapshot is null) return;
        var combinedNote = string.IsNullOrWhiteSpace(snapshot.AdminNote)
            ? note
            : $"{snapshot.AdminNote}；{note}";
        var now = DateTime.UtcNow;
        await db.RefundRequests
            .Where(x => x.Id == refundId
                && (x.Status == RefundStatus.AwaitingExternalRefund || x.Status == RefundStatus.ExternalRefundFailed))
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(x => x.ProviderRefundNo, providerRefundNo)
                .SetProperty(x => x.AdminNote, combinedNote)
                .SetProperty(x => x.UpdatedAt, now), cancellationToken);
    }

    private static async Task<(bool Success, string? ErrorMessage, RefundRequest? Refund)> CompleteExternalRefundAsync(
        AppDbContext db,
        HttpContext context,
        IOrderLock orderLock,
        UserGrowthService growthService,
        int refundId,
        string providerRefundNo,
        string adminNote,
        CancellationToken cancellationToken)
    {
        var snapshot = await db.RefundRequests.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == refundId, cancellationToken);
        if (snapshot is null) return (false, "退款记录不存在", null);

        await using var orderGuard = await orderLock.AcquireAsync(
            $"user:{snapshot.UserId}:payment", cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (db.Database.IsNpgsql())
        {
            var lockKey = $"payment:user:{snapshot.UserId}";
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT pg_advisory_xact_lock(hashtextextended({lockKey}, 0))",
                cancellationToken);
        }

        var completedNote = string.IsNullOrWhiteSpace(snapshot.AdminNote)
            ? adminNote
            : $"{snapshot.AdminNote}；{adminNote}";
        var now = DateTime.UtcNow;
        var claimed = await db.RefundRequests
            .Where(x => x.Id == refundId
                && (x.Status == RefundStatus.AwaitingExternalRefund || x.Status == RefundStatus.ExternalRefundFailed))
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(x => x.Status, RefundStatus.ExternalRefunded)
                .SetProperty(x => x.ProviderRefundNo, providerRefundNo)
                .SetProperty(x => x.ExternalRefundedAt, now)
                .SetProperty(x => x.ProcessedAt, now)
                .SetProperty(x => x.AdminNote, completedNote)
                .SetProperty(x => x.UpdatedAt, now), cancellationToken);
        if (claimed == 0)
        {
            await transaction.RollbackAsync(cancellationToken);
            var current = await db.RefundRequests.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == refundId, cancellationToken);
            if (current is null) return (false, "退款记录不存在", null);
            if (current.Status == RefundStatus.ExternalRefunded)
                return (true, null, current);
            return (false, "退款状态已变化，请刷新后重试", current);
        }

        var trackedRefund = await db.RefundRequests
            .FirstAsync(x => x.Id == refundId, cancellationToken);
        var order = await db.Orders.Include(x => x.Items)
            .FirstOrDefaultAsync(x => x.Id == trackedRefund.OrderId, cancellationToken);
        var user = await db.Users.FindAsync(new object?[] { trackedRefund.UserId }, cancellationToken);
        if (order is null || user is null)
        {
            await transaction.RollbackAsync(cancellationToken);
            db.ChangeTracker.Clear();
            return (false, "退款关联订单或用户不存在", null);
        }

        if (trackedRefund.CheckInCoinAmount > 0m)
        {
            user.CheckInCoinBalance += trackedRefund.CheckInCoinAmount;
            db.WalletTransactions.Add(new WalletTransaction
            {
                UserId = trackedRefund.UserId,
                Amount = 0m,
                BalanceAfter = user.WalletBalance,
                CheckInCoinAmount = trackedRefund.CheckInCoinAmount,
                CheckInCoinBalanceAfter = user.CheckInCoinBalance,
                Type = WalletTransactionType.Refund,
                ReferenceType = "Refund",
                ReferenceId = trackedRefund.Id.ToString(),
                ReferenceNo = order.OrderNo,
                IdempotencyKey = $"refund:{trackedRefund.Id}:checkin-coin",
                Note = "外部退款退回签到币"
            });
        }

        var revoke = await RevokePaidOrderBenefitsAsync(db, order, trackedRefund, user, growthService);
        if (!revoke.Success)
        {
            await transaction.RollbackAsync(cancellationToken);
            db.ChangeTracker.Clear();
            return (false, revoke.ErrorMessage, null);
        }

        db.Notices.Add(new Notice
        {
            Kind = NoticeKind.System,
            UserId = trackedRefund.UserId,
            Title = "退款已完成",
            Summary = "外部支付退款已完成",
            Content = $"订单 {order.OrderNo} 的退款已按原支付渠道处理，到账时间以支付平台为准。",
            Level = NoticeLevel.Success,
            TargetScope = "User",
            IsActive = true
        });

        await WriteAuditLogAsync(
            db,
            context,
            "ExternalRefundCompleted",
            "RefundRequest",
            trackedRefund.Id.ToString(),
            $"完成外部退款：渠道退款单号 {providerRefundNo}，退款金额 {trackedRefund.RefundCny:F2} CNY，备注：{completedNote}");

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return (true, null, trackedRefund);
    }

    private static async Task<RefundRequest?> MarkExternalRefundFailedAsync(
        AppDbContext db,
        HttpContext context,
        IOrderLock orderLock,
        int refundId,
        string adminNote,
        CancellationToken cancellationToken)
    {
        var snapshot = await db.RefundRequests.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == refundId, cancellationToken);
        if (snapshot is null) return null;

        await using var orderGuard = await orderLock.AcquireAsync(
            $"user:{snapshot.UserId}:payment", cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (db.Database.IsNpgsql())
        {
            var lockKey = $"payment:user:{snapshot.UserId}";
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT pg_advisory_xact_lock(hashtextextended({lockKey}, 0))",
                cancellationToken);
        }

        var failedNote = string.IsNullOrWhiteSpace(snapshot.AdminNote)
            ? adminNote
            : $"{snapshot.AdminNote}；{adminNote}";
        var now = DateTime.UtcNow;
        var claimed = await db.RefundRequests
            .Where(x => x.Id == refundId
                && (x.Status == RefundStatus.AwaitingExternalRefund || x.Status == RefundStatus.ExternalRefundFailed))
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(x => x.Status, RefundStatus.ExternalRefundFailed)
                .SetProperty(x => x.AdminNote, failedNote)
                .SetProperty(x => x.UpdatedAt, now), cancellationToken);
        if (claimed == 0)
        {
            await transaction.RollbackAsync(cancellationToken);
            return await db.RefundRequests.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == refundId, cancellationToken);
        }

        await WriteAuditLogAsync(
            db,
            context,
            "ExternalRefundFailed",
            "RefundRequest",
            refundId.ToString(),
            $"外部退款失败：{failedNote}");
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return await db.RefundRequests.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == refundId, cancellationToken);
    }
}

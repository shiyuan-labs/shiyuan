using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Reconciliation;

public sealed record ReconciliationIssue(string Code, string Message, int Count = 0);

/// <summary>
/// Consistency checks for wallet/order/refund ledgers. This is intentionally
/// read-only: it reports discrepancies, it does not repair them automatically.
/// </summary>
public sealed class ReconciliationService(AppDbContext db)
{
    public async Task<IReadOnlyList<ReconciliationIssue>> CheckAsync(CancellationToken cancellationToken = default)
    {
        var issues = new List<ReconciliationIssue>();
        var settledStatuses = new[] { OrderStatus.Paid, OrderStatus.Refunded };

        var missingPaymentLedgers = await db.Orders
            .Where(order => settledStatuses.Contains(order.Status)
                && !db.WalletTransactions.Any(entry =>
                    entry.ReferenceType == "Order"
                    && entry.ReferenceId == order.Id.ToString()
                    && entry.Type == WalletTransactionType.Payment)
                && !db.PaymentAttempts.Any(attempt =>
                    attempt.OrderId == order.Id
                    && attempt.Status == PaymentAttemptStatus.Succeeded
                    && attempt.Provider != "wallet"))
            .Select(order => order.OrderNo)
            .Take(50)
            .ToListAsync(cancellationToken);
        if (missingPaymentLedgers.Count > 0)
        {
            issues.Add(new ReconciliationIssue(
                "payment_ledger_missing",
                $"已支付/已退款订单缺少支付流水：{string.Join(", ", missingPaymentLedgers)}",
                missingPaymentLedgers.Count));
        }

        // External payments are refunded by the provider and never produce a
        // star-wallet refund ledger. They are reconciled against the recorded
        // provider refund reference instead.
        var refundedWithoutLedger = await db.Orders
            .Where(order => order.Status == OrderStatus.Refunded
                && !db.WalletTransactions.Any(entry =>
                    entry.ReferenceType == "Refund"
                    && entry.ReferenceNo == order.OrderNo
                    && entry.Type == WalletTransactionType.Refund)
                && !db.RefundRequests.Any(refund =>
                    refund.OrderId == order.Id
                    && refund.RefundMethod == RefundMethod.External
                    && refund.Status == RefundStatus.ExternalRefunded
                    && refund.ProviderRefundNo != ""))
            .Select(order => order.OrderNo)
            .Take(50)
            .ToListAsync(cancellationToken);
        if (refundedWithoutLedger.Count > 0)
        {
            issues.Add(new ReconciliationIssue(
                "refund_ledger_missing",
                $"已退款订单缺少退款流水：{string.Join(", ", refundedWithoutLedger)}",
                refundedWithoutLedger.Count));
        }

        // 拼团未成团的支付/退款暂不属于订单账本；成团后流水会改挂到订单。
        var walletPaymentTotal = await db.WalletTransactions
            .Where(entry => entry.Type == WalletTransactionType.Payment && entry.ReferenceType != "GroupBuyTeam")
            .SumAsync(entry => -entry.Amount, cancellationToken);
        var externalPaymentTotal = await db.PaymentAttempts
            .Where(attempt => attempt.Status == PaymentAttemptStatus.Succeeded && attempt.Provider != "wallet")
            .GroupBy(attempt => attempt.OrderId)
            .Select(group => group.Max(attempt => attempt.Amount))
            .SumAsync(cancellationToken);
        var checkInCoinPaymentTotal = await db.Orders
            .Where(order => settledStatuses.Contains(order.Status))
            .SumAsync(order => order.CheckInCoinUsed, cancellationToken);
        var ledgerPaymentTotal = walletPaymentTotal + externalPaymentTotal + checkInCoinPaymentTotal;
        var orderPaymentTotal = await db.Orders
            .Where(order => settledStatuses.Contains(order.Status))
            .SumAsync(order => order.PayableAmount, cancellationToken);
        if (ledgerPaymentTotal != orderPaymentTotal)
        {
            issues.Add(new ReconciliationIssue(
                "payment_total_mismatch",
                $"支付流水合计 {ledgerPaymentTotal:F2} 与订单应付合计 {orderPaymentTotal:F2} 不一致"));
        }

        var ledgerRefundTotal = await db.WalletTransactions
            .Where(entry => entry.Type == WalletTransactionType.Refund && entry.ReferenceType != "GroupBuyTeam")
            .SumAsync(entry => entry.Amount, cancellationToken);
        var approvedRefundTotal = await db.RefundRequests
            .Where(refund => refund.Status == RefundStatus.Approved)
            .SumAsync(refund => refund.Amount, cancellationToken);
        if (ledgerRefundTotal != approvedRefundTotal)
        {
            issues.Add(new ReconciliationIssue(
                "refund_total_mismatch",
                $"星币退款流水合计 {ledgerRefundTotal:F2} 与已审批退款合计 {approvedRefundTotal:F2} 不一致"));
        }

        var ledgerCheckInCoinRefundTotal = await db.WalletTransactions
            .Where(entry => entry.Type == WalletTransactionType.Refund && entry.ReferenceType != "GroupBuyTeam")
            .SumAsync(entry => entry.CheckInCoinAmount, cancellationToken);
        var approvedCheckInCoinRefundTotal = await db.RefundRequests
            .Where(refund => refund.Status == RefundStatus.Approved
                || refund.Status == RefundStatus.ExternalRefunded)
            .SumAsync(refund => refund.CheckInCoinAmount, cancellationToken);
        if (ledgerCheckInCoinRefundTotal != approvedCheckInCoinRefundTotal)
        {
            issues.Add(new ReconciliationIssue(
                "refund_checkin_coin_total_mismatch",
                $"签到币退款流水合计 {ledgerCheckInCoinRefundTotal:F2} 与已审批退款合计 {approvedCheckInCoinRefundTotal:F2} 不一致"));
        }

        return issues;
    }
}

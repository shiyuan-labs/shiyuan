using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminFinanceOperationsApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/wallet-transactions", async (
            string? search,
            string? type,
            int? userId,
            DateTime? from,
            DateTime? to,
            int? page,
            int? pageSize,
            AppDbContext db) =>
        {
            var query = from transaction in db.WalletTransactions.AsNoTracking()
                        join user in db.Users on transaction.UserId equals user.Id
                        select new
                        {
                            transaction.Id,
                            transaction.UserId,
                            UserName = user.Name,
                            UserEmail = user.Email,
                            transaction.Amount,
                            transaction.BalanceAfter,
                            transaction.CheckInCoinAmount,
                            transaction.CheckInCoinBalanceAfter,
                            Type = transaction.Type.ToString(),
                            transaction.ReferenceType,
                            transaction.ReferenceId,
                            transaction.ReferenceNo,
                            transaction.IdempotencyKey,
                            transaction.Note,
                            transaction.CreatedAt
                        };

            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.UserName.Contains(keyword)
                    || x.UserEmail.Contains(keyword)
                    || x.ReferenceNo.Contains(keyword)
                    || x.ReferenceId.Contains(keyword)
                    || x.IdempotencyKey.Contains(keyword)
                    || x.Note.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(type) && Enum.TryParse<WalletTransactionType>(type, true, out var walletType))
                query = query.Where(x => x.Type == walletType.ToString());
            if (userId.HasValue) query = query.Where(x => x.UserId == userId.Value);
            if (from.HasValue) query = query.Where(x => x.CreatedAt >= from.Value);
            if (to.HasValue) query = query.Where(x => x.CreatedAt <= to.Value);

            var ordered = query.OrderByDescending(x => x.Id);
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await ordered.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items, total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapGet("/payment-attempts", async (
            string? search,
            string? status,
            string? provider,
            string? orderNo,
            int? page,
            int? pageSize,
            AppDbContext db) =>
        {
            var query = from attempt in db.PaymentAttempts.AsNoTracking()
                        join order in db.Orders on attempt.OrderId equals order.Id
                        join user in db.Users on attempt.UserId equals user.Id
                        select new
                        {
                            attempt.Id,
                            attempt.OrderId,
                            OrderNo = order.OrderNo,
                            UserName = user.Name,
                            UserEmail = user.Email,
                            attempt.Provider,
                            attempt.ProviderReference,
                            attempt.Amount,
                            Status = attempt.Status.ToString(),
                            attempt.IdempotencyKey,
                            attempt.ErrorCode,
                            attempt.ErrorMessage,
                            attempt.CreatedAt,
                            attempt.CompletedAt
                        };

            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.OrderNo.Contains(keyword)
                    || x.UserName.Contains(keyword)
                    || x.UserEmail.Contains(keyword)
                    || x.Provider.Contains(keyword)
                    || x.ProviderReference.Contains(keyword)
                    || x.IdempotencyKey.Contains(keyword)
                    || x.ErrorMessage.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<PaymentAttemptStatus>(status, true, out var attemptStatus))
                query = query.Where(x => x.Status == attemptStatus.ToString());
            if (!string.IsNullOrWhiteSpace(provider)) query = query.Where(x => x.Provider == provider.Trim());
            if (!string.IsNullOrWhiteSpace(orderNo)) query = query.Where(x => x.OrderNo == orderNo.Trim());

            var ordered = query.OrderByDescending(x => x.Id);
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await ordered.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items, total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapGet("/coupons/{id:int}/usages", async (int id, int? page, int? pageSize, AppDbContext db) =>
        {
            var coupon = await db.Coupons.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
            if (coupon is null) return Results.NotFound();

            var usageQuery = from order in db.Orders.AsNoTracking()
                             join user in db.Users on order.UserId equals user.Id
                             where order.CouponCode == coupon.Code
                             select new
                             {
                                 order.Id,
                                 order.OrderNo,
                                 order.UserId,
                                 UserName = user.Name,
                                 UserEmail = user.Email,
                                 order.Type,
                                 order.Status,
                                 order.OriginalAmount,
                                 order.DiscountAmount,
                                 order.CouponDiscountAmount,
                                 order.PayableAmount,
                                 order.CreatedAt,
                                 order.PaidAt
                             };

            var allUsages = await usageQuery.OrderByDescending(x => x.CreatedAt).ToListAsync();
            var paidUsages = allUsages.Where(x => x.Status == OrderStatus.Paid).ToList();
            var claimedCount = await db.UserCoupons.CountAsync(x => x.CouponId == id);
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = allUsages.Count;
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = allUsages.Skip((safePage - 1) * safePageSize).Take(safePageSize).Select(x => new
            {
                x.Id,
                x.OrderNo,
                x.UserId,
                x.UserName,
                x.UserEmail,
                type = x.Type.ToString(),
                status = x.Status.ToString(),
                x.OriginalAmount,
                x.DiscountAmount,
                x.CouponDiscountAmount,
                x.PayableAmount,
                x.CreatedAt,
                x.PaidAt
            });

            return Results.Ok(new
            {
                coupon = new
                {
                    coupon.Id,
                    coupon.Name,
                    coupon.Code,
                    coupon.TotalQuantity,
                    coupon.PerUserLimit,
                    coupon.IsActive,
                    coupon.StartsAt,
                    coupon.ExpiresAt
                },
                usedCount = paidUsages.Count,
                usedAmount = paidUsages.Sum(x => x.CouponDiscountAmount),
                remaining = coupon.TotalQuantity > 0 ? Math.Max(0, coupon.TotalQuantity - claimedCount) : (int?)null,
                items,
                total,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            });
        });
    }
}

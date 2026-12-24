using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAccountCouponsApi(RouteGroupBuilder account)
    {
        account.MapGet("/coupons", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var items = await LoadUserCouponDtosAsync(db, userId, context.RequestAborted);
            return Results.Ok(new
            {
                items,
                total = items.Count,
                availableCount = items.Count(item => item.GetType().GetProperty("available")?.GetValue(item) is true)
            });
        });

        account.MapPost("/coupons/redeem", async (RedeemCouponRequest request, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var code = NormalizeCouponCode(request.Code);
            if (string.IsNullOrWhiteSpace(code))
                return Results.BadRequest(new { message = "请输入优惠券兑换码" });

            var coupon = await db.Coupons.FirstOrDefaultAsync(x => x.Code.ToLower() == code.ToLower(), context.RequestAborted);
            if (coupon is null) return Results.BadRequest(new { message = "优惠券兑换码不存在" });
            if (!coupon.IsActive) return Results.BadRequest(new { message = "优惠券已停用" });

            await using var claimTransaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
            if (db.Database.ProviderName?.Contains("Npgsql", StringComparison.OrdinalIgnoreCase) == true)
            {
                var lockKey = $"coupon:claim:{coupon.Id}";
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT pg_advisory_xact_lock(hashtextextended({lockKey}, 0))",
                    context.RequestAborted);
            }

            var now = DateTime.UtcNow;
            if (coupon.StartsAt.HasValue && coupon.StartsAt.Value > now)
                return Results.BadRequest(new { message = "优惠券尚未开始兑换" });
            if (coupon.ExpiresAt.HasValue && coupon.ExpiresAt.Value < now)
                return Results.BadRequest(new { message = "优惠券已过期" });

            if (coupon.TotalQuantity > 0)
            {
                var claimed = await db.UserCoupons.CountAsync(x => x.CouponId == coupon.Id, context.RequestAborted);
                if (claimed >= coupon.TotalQuantity)
                    return Results.BadRequest(new { message = "优惠券已被领完" });
            }
            if (coupon.PerUserLimit > 0)
            {
                var claimedByUser = await db.UserCoupons.CountAsync(x => x.CouponId == coupon.Id && x.UserId == userId, context.RequestAborted);
                if (claimedByUser >= coupon.PerUserLimit)
                    return Results.BadRequest(new { message = $"该优惠券每人最多兑换 {coupon.PerUserLimit} 张" });
            }

            var userCoupon = new UserCoupon
            {
                UserId = userId,
                CouponId = coupon.Id,
                Status = UserCouponStatus.Available,
                ClaimedAt = now,
                ExpiresAt = coupon.ExpiresAt
            };
            db.UserCoupons.Add(userCoupon);
            await db.SaveChangesAsync(context.RequestAborted);
            await claimTransaction.CommitAsync(context.RequestAborted);

            var scopeNames = await LoadCouponScopeNamesAsync(db, new[] { coupon }, context.RequestAborted);
            var item = await ToUserCouponDtoAsync(db, userCoupon, coupon, now, scopeNames.Categories, scopeNames.Resources);
            return Results.Ok(new { message = "优惠券已放入券包", item });
        });

        account.MapGet("/coupons/checkout", async (
            string? orderType,
            decimal? amount,
            int? resourceId,
            int? bundleId,
            int? planId,
            HttpContext context,
            AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var type = ParseOrderTypeOrNull(orderType) ?? OrderType.Resource;
            var resources = new List<ResourceItem>();
            var baseAmount = Math.Max(0m, amount ?? 0m);

            if (type == OrderType.Resource && bundleId is > 0)
            {
                var bundle = await db.ResourceBundles.AsNoTracking()
                    .FirstOrDefaultAsync(x => x.Id == bundleId.Value && x.IsActive, context.RequestAborted);
                if (bundle is null) return Results.NotFound();
                var quote = await GetBundleQuoteAsync(db, userId, bundle);
                if (quote.Resources.Count == 0) return Results.NotFound();
                resources = quote.RemainingResources;
                baseAmount = quote.RemainingPrice;
            }
            else if (type == OrderType.Resource && resourceId is > 0)
            {
                var resource = await db.Resources.AsNoTracking()
                    .FirstOrDefaultAsync(x => x.Id == resourceId.Value && x.IsActive && x.PublishedAt <= DateTime.UtcNow, context.RequestAborted);
                if (resource is null) return Results.NotFound();
                var vip = await GetActiveVipAsync(db, userId);
                resources = [resource];
                baseAmount = IsVipFree(resource, vip) ? 0m : CalculatePriceForVip(resource, vip);
            }
            else if (type == OrderType.Membership && planId is > 0)
            {
                var plan = await db.MembershipPlans.AsNoTracking()
                    .FirstOrDefaultAsync(x => x.Id == planId.Value, context.RequestAborted);
                if (plan is null) return Results.NotFound();
                baseAmount = plan.Price;
            }

            await CleanupUserCouponsAsync(db, userId, context.RequestAborted);
            var now = DateTime.UtcNow;
            var userCoupons = await db.UserCoupons.AsNoTracking()
                .Where(x => x.UserId == userId)
                .OrderByDescending(x => x.ClaimedAt)
                .ToListAsync(context.RequestAborted);
            var couponIds = userCoupons.Select(x => x.CouponId).Distinct().ToList();
            var coupons = await db.Coupons.AsNoTracking()
                .Where(x => couponIds.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, context.RequestAborted);
            var scopeNames = await LoadCouponScopeNamesAsync(db, coupons.Values, context.RequestAborted);

            var items = new List<object>();
            foreach (var userCoupon in userCoupons)
            {
                if (!coupons.TryGetValue(userCoupon.CouponId, out var coupon)) continue;
                var state = GetCouponState(userCoupon, coupon, now);
                var evaluation = state == "available"
                    ? EvaluateCouponForOrder(coupon, baseAmount, type, resources, now)
                    : new CouponEvaluation(false, GetCouponStateReason(userCoupon, coupon, state), 0m, baseAmount);
                items.Add(new
                {
                    id = userCoupon.Id,
                    couponId = coupon.Id,
                    coupon.Name,
                    coupon.Code,
                    discountType = coupon.DiscountType.ToString(),
                    coupon.DiscountValue,
                    discountLabel = GetCouponDiscountLabel(coupon),
                    coupon.MinimumOrderAmount,
                    applicableOrderType = coupon.ApplicableOrderType?.ToString(),
                    applicableCategoryId = coupon.ApplicableCategoryId,
                    applicableResourceIds = ParseCouponResourceIds(coupon),
                    scopeText = BuildCouponScopeText(coupon, scopeNames.Categories, scopeNames.Resources),
                    startsAt = coupon.StartsAt,
                    expiresAt = userCoupon.ExpiresAt,
                    claimedAt = userCoupon.ClaimedAt,
                    usedAt = userCoupon.UsedAt,
                    usedOrderNo = userCoupon.UsedOrderNo,
                    status = state,
                    available = evaluation.Available,
                    unavailableReason = evaluation.Available
                        ? null
                        : (string.IsNullOrWhiteSpace(evaluation.Reason) ? GetCouponStateReason(userCoupon, coupon, state) : evaluation.Reason),
                    discountAmount = evaluation.DiscountAmount,
                    payableAmount = evaluation.PayableAmount
                });
            }

            var ordered = items
                .OrderBy(item => item.GetType().GetProperty("available")?.GetValue(item) is true ? 0 : 1)
                .ThenBy(item => item.GetType().GetProperty("expiresAt")?.GetValue(item) as DateTime? ?? DateTime.MaxValue)
                .ToList();
            return Results.Ok(new
            {
                orderType = type.ToString(),
                baseAmount,
                items = ordered,
                totalCount = ordered.Count,
                availableCount = ordered.Count(item => item.GetType().GetProperty("available")?.GetValue(item) is true),
                hasAnyCoupons = ordered.Count > 0
            });
        });
    }
}

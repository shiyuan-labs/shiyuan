using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private const int UserCouponCleanupDays = 3;

    private sealed record CouponEvaluation(bool Available, string Reason, decimal DiscountAmount, decimal PayableAmount);

    private static string NormalizeCouponCode(string? code)
        => (code ?? string.Empty).Trim();

    private static async Task<string> GenerateCouponCodeAsync(AppDbContext db)
    {
        for (var attempt = 0; attempt < 20; attempt++)
        {
            var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(6)).ToLowerInvariant();
            var code = $"dis-{token[..4]}-{token[4..8]}-{token[8..12]}";
            if (!await db.Coupons.AnyAsync(x => x.Code.ToLower() == code))
            {
                return code;
            }
        }

        return $"dis-{Guid.NewGuid():N}"[..19];
    }

    private static int[] ParseCouponResourceIds(Coupon coupon)
    {
        var ids = new HashSet<int>();
        if (!string.IsNullOrWhiteSpace(coupon.ApplicableResourceIds))
        {
            foreach (var part in coupon.ApplicableResourceIds.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (int.TryParse(part, out var id) && id > 0) ids.Add(id);
            }
        }
        if (coupon.ApplicableResourceId is > 0) ids.Add(coupon.ApplicableResourceId.Value);
        return ids.OrderBy(x => x).ToArray();
    }

    private static string SerializeCouponResourceIds(IEnumerable<int>? ids)
        => string.Join(',', (ids ?? Array.Empty<int>()).Where(x => x > 0).Distinct().OrderBy(x => x));

    private static async Task CleanupUserCouponsAsync(AppDbContext db, int userId, CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;
        var expiredCutoff = now.AddDays(-UserCouponCleanupDays);
        var activeCouponIds = await db.Coupons
            .Where(x => x.IsActive)
            .Select(x => x.Id)
            .ToListAsync(cancellationToken);
        // Never delete Used rows: they are the durable history behind the
        // per-user and total issuance caps. Expired Available rows are only
        // removed when their coupon is inactive, so cleanup cannot reset a cap
        // on a coupon that is still redeemable.
        await db.UserCoupons
            .Where(x => x.UserId == userId
                && x.Status == UserCouponStatus.Available
                && x.ExpiresAt != null
                && x.ExpiresAt < expiredCutoff
                && !activeCouponIds.Contains(x.CouponId))
            .ExecuteDeleteAsync(cancellationToken);
    }

    private static string GetCouponState(UserCoupon userCoupon, Coupon coupon, DateTime now)
    {
        if (userCoupon.Status == UserCouponStatus.Used) return "used";
        if (userCoupon.ExpiresAt.HasValue && userCoupon.ExpiresAt.Value < now) return "expired";
        if (!coupon.IsActive) return "disabled";
        if (coupon.StartsAt.HasValue && coupon.StartsAt.Value > now) return "notStarted";
        return "available";
    }

    private static string GetCouponStateReason(UserCoupon userCoupon, Coupon coupon, string state)
        => state switch
        {
            "used" => userCoupon.UsedAt.HasValue
                ? $"已于 {userCoupon.UsedAt.Value.ToLocalTime():yyyy-MM-dd HH:mm} 使用"
                : "已使用",
            "expired" => userCoupon.ExpiresAt.HasValue
                ? $"已于 {userCoupon.ExpiresAt.Value.ToLocalTime():yyyy-MM-dd HH:mm} 过期"
                : "已过期",
            "disabled" => "优惠券已停用",
            "notStarted" => coupon.StartsAt.HasValue
                ? $"将于 {coupon.StartsAt.Value.ToLocalTime():yyyy-MM-dd HH:mm} 开始可用"
                : "优惠券尚未开始",
            _ => string.Empty
        };

    private static CouponEvaluation EvaluateCouponForOrder(
        Coupon coupon,
        decimal amount,
        OrderType orderType,
        IReadOnlyCollection<ResourceItem> resources,
        DateTime now)
    {
        if (!coupon.IsActive) return new(false, "优惠券已停用", 0m, amount);
        if (coupon.StartsAt.HasValue && coupon.StartsAt.Value > now) return new(false, "优惠券尚未开始使用", 0m, amount);
        if (coupon.ExpiresAt.HasValue && coupon.ExpiresAt.Value < now) return new(false, "优惠券已过期", 0m, amount);
        if (coupon.ApplicableOrderType.HasValue && coupon.ApplicableOrderType.Value != orderType)
        {
            return new(false, orderType == OrderType.Membership ? "该优惠券不适用于会员订单" : "该优惠券不适用于资源订单", 0m, amount);
        }

        var resourceIds = ParseCouponResourceIds(coupon);
        if (coupon.ApplicableCategoryId.HasValue)
        {
            if (orderType != OrderType.Resource || resources.Count == 0)
                return new(false, "该优惠券仅适用于指定分类的资源", 0m, amount);
            if (resources.Any(resource => resource.CategoryId != coupon.ApplicableCategoryId.Value))
                return new(false, "订单中包含不在优惠券适用分类内的资源", 0m, amount);
        }
        else if (resourceIds.Length > 0)
        {
            if (orderType != OrderType.Resource || resources.Count == 0)
                return new(false, "该优惠券仅适用于指定资源", 0m, amount);
            if (resources.Any(resource => !resourceIds.Contains(resource.Id)))
                return new(false, "订单中包含不在优惠券适用范围内的资源", 0m, amount);
        }

        if (amount < coupon.MinimumOrderAmount)
        {
            return new(false, $"订单金额未达到满减门槛：{coupon.MinimumOrderAmount:0.##} 星币", 0m, amount);
        }

        var discount = coupon.DiscountType == CouponDiscountType.Percentage
            ? decimal.Round(amount * coupon.DiscountValue, 2)
            : coupon.DiscountValue;
        discount = Math.Clamp(discount, 0m, amount);
        var payable = Math.Max(0m, decimal.Round(amount - discount, 2));
        return new(true, string.Empty, discount, payable);
    }

    private static string GetCouponDiscountLabel(Coupon coupon)
        => coupon.DiscountType == CouponDiscountType.Percentage
            ? $"减免 {coupon.DiscountValue * 100:0.#}%"
            : $"减 {coupon.DiscountValue:0.##} 星币";

    private static string BuildCouponScopeText(
        Coupon coupon,
        IReadOnlyDictionary<int, string> categoryNames,
        IReadOnlyDictionary<int, string> resourceTitles)
    {
        var parts = new List<string>();
        if (coupon.ApplicableOrderType == OrderType.Membership) parts.Add("会员订单");
        else if (coupon.ApplicableOrderType == OrderType.Resource) parts.Add("资源订单");
        else parts.Add("全部订单");

        if (coupon.ApplicableCategoryId.HasValue)
        {
            var name = categoryNames.GetValueOrDefault(coupon.ApplicableCategoryId.Value, $"分类 #{coupon.ApplicableCategoryId.Value}");
            parts.Add($"仅限分类：{name}");
        }
        else
        {
            var resourceIds = ParseCouponResourceIds(coupon);
            if (resourceIds.Length > 0)
            {
                var names = resourceIds
                    .Select(id => resourceTitles.GetValueOrDefault(id, $"资源 #{id}"))
                    .ToArray();
                var shown = string.Join("、", names.Take(3));
                if (names.Length > 3) shown += $" 等 {names.Length} 个资源";
                parts.Add($"仅限资源：{shown}");
            }
            else
            {
                parts.Add("全部资源");
            }
        }

        if (coupon.MinimumOrderAmount > 0) parts.Add($"满 {coupon.MinimumOrderAmount:0.##} 星币可用");
        return string.Join(" · ", parts);
    }

    private static async Task<(Dictionary<int, string> Categories, Dictionary<int, string> Resources)> LoadCouponScopeNamesAsync(
        AppDbContext db,
        IEnumerable<Coupon> coupons,
        CancellationToken cancellationToken = default)
    {
        var list = coupons.ToList();
        var categoryIds = list.Where(x => x.ApplicableCategoryId.HasValue).Select(x => x.ApplicableCategoryId!.Value).Distinct().ToList();
        var resourceIds = list.SelectMany(ParseCouponResourceIds).Distinct().ToList();
        var categories = await db.Categories.AsNoTracking()
            .Where(x => categoryIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.Name, cancellationToken);
        var resources = await db.Resources.AsNoTracking()
            .Where(x => resourceIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.Title, cancellationToken);
        return (categories, resources);
    }

    private static async Task<(bool Success, decimal PayableAmount, decimal CouponDiscountAmount, string CouponCode, int? UserCouponId, string? ErrorMessage)>
        ValidateAndApplyCouponAsync(
            AppDbContext db,
            string? couponCode,
            OrderType orderType,
            decimal baseAmount,
            int userId,
            IReadOnlyCollection<ResourceItem> resources,
            CancellationToken cancellationToken = default)
    {
        var normalizedCode = NormalizeCouponCode(couponCode);
        if (string.IsNullOrWhiteSpace(normalizedCode))
            return (true, baseAmount, 0m, string.Empty, null, null);

        var coupon = await db.Coupons.FirstOrDefaultAsync(x => x.Code.ToLower() == normalizedCode.ToLower(), cancellationToken);
        if (coupon is null)
            return (false, 0m, 0m, string.Empty, null, "优惠券不存在，请先到个人中心券包兑换");

        var now = DateTime.UtcNow;
        var userCoupons = await db.UserCoupons
            .Where(x => x.UserId == userId && x.CouponId == coupon.Id)
            .OrderBy(x => x.ClaimedAt)
            .ToListAsync(cancellationToken);
        if (userCoupons.Count == 0)
            return (false, 0m, 0m, string.Empty, null, "该优惠券还未兑换到券包，请先兑换");

        var userCoupon = userCoupons.FirstOrDefault(x => GetCouponState(x, coupon, now) == "available");
        if (userCoupon is null)
        {
            var state = userCoupons.Select(x => GetCouponState(x, coupon, now)).FirstOrDefault() ?? "used";
            return (false, 0m, 0m, string.Empty, null, GetCouponStateReason(userCoupons[0], coupon, state));
        }

        var evaluation = EvaluateCouponForOrder(coupon, baseAmount, orderType, resources, now);
        if (!evaluation.Available)
            return (false, 0m, 0m, string.Empty, null, evaluation.Reason);

        return (true, evaluation.PayableAmount, evaluation.DiscountAmount, coupon.Code, userCoupon.Id, null);
    }

    private static async Task<object> ToUserCouponDtoAsync(
        AppDbContext db,
        UserCoupon userCoupon,
        Coupon coupon,
        DateTime now,
        IReadOnlyDictionary<int, string> categoryNames,
        IReadOnlyDictionary<int, string> resourceTitles)
    {
        var state = GetCouponState(userCoupon, coupon, now);
        var scopeText = BuildCouponScopeText(coupon, categoryNames, resourceTitles);
        return new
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
            scopeText,
            startsAt = coupon.StartsAt,
            expiresAt = userCoupon.ExpiresAt,
            claimedAt = userCoupon.ClaimedAt,
            usedAt = userCoupon.UsedAt,
            usedOrderNo = userCoupon.UsedOrderNo,
            status = state,
            available = state == "available",
            unavailableReason = state == "available" ? null : GetCouponStateReason(userCoupon, coupon, state)
        };
    }

    private static async Task<List<object>> LoadUserCouponDtosAsync(
        AppDbContext db,
        int userId,
        CancellationToken cancellationToken = default)
    {
        await CleanupUserCouponsAsync(db, userId, cancellationToken);
        var now = DateTime.UtcNow;
        var userCoupons = await db.UserCoupons.AsNoTracking()
            .Where(x => x.UserId == userId)
            .OrderByDescending(x => x.ClaimedAt)
            .ToListAsync(cancellationToken);
        var couponIds = userCoupons.Select(x => x.CouponId).Distinct().ToList();
        var coupons = await db.Coupons.AsNoTracking()
            .Where(x => couponIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, cancellationToken);
        var scopeNames = await LoadCouponScopeNamesAsync(db, coupons.Values, cancellationToken);

        var items = new List<object>();
        foreach (var userCoupon in userCoupons)
        {
            if (!coupons.TryGetValue(userCoupon.CouponId, out var coupon)) continue;
            items.Add(await ToUserCouponDtoAsync(db, userCoupon, coupon, now, scopeNames.Categories, scopeNames.Resources));
        }

        static int StateOrder(object item)
        {
            var status = item.GetType().GetProperty("status")?.GetValue(item)?.ToString();
            return status switch
            {
                "available" => 0,
                "notStarted" => 1,
                "disabled" => 2,
                "expired" => 3,
                "used" => 4,
                _ => 5
            };
        }

        return items.OrderBy(StateOrder).ThenByDescending(item => item.GetType().GetProperty("expiresAt")?.GetValue(item)).ToList();
    }
}

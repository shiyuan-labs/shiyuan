using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Membership;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static async Task<AdminRole?> FindAdminRoleAsync(AppDbContext db, int? adminRoleId)
        => adminRoleId.HasValue ? await db.AdminRoles.FirstOrDefaultAsync(x => x.Id == adminRoleId.Value) : null;

    private static string NormalizeAdminRoleCode(string code)
        => code.Trim().ToLowerInvariant();

    private static string NormalizeOrganizationCode(string code)
        => code.Trim().ToLowerInvariant();

    private static string NormalizeDepartmentCode(string code)
        => code.Trim().ToLowerInvariant();

    private static async Task<string?> ResolveUserNameAsync(AppDbContext db, int? userId)
        => userId.HasValue ? await db.Users.Where(x => x.Id == userId.Value).Select(x => x.Name).FirstOrDefaultAsync() : null;

    private static string[] NormalizeMenuPermissions(IEnumerable<string>? permissions)
        => permissions?
            .Select(x => x?.Trim() ?? string.Empty)
            .Where(x => !string.IsNullOrWhiteSpace(x))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray()
           ?? Array.Empty<string>();

    private static string[] GetMenuPermissions(AdminRole? adminRole)
        => adminRole is null ? Array.Empty<string>() : NormalizeMenuPermissions(adminRole.MenuPermissions.Split(','));

    private static UserRole ParseRole(string role)
        => Enum.TryParse<UserRole>(role, true, out var parsed) ? parsed : UserRole.User;

    private static ArticleType ParseArticleType(string type)
        => Enum.TryParse<ArticleType>(type, true, out var parsed) ? parsed : ArticleType.Guide;

    private static OrderType? ParseOrderTypeOrNull(string? type)
        => string.IsNullOrWhiteSpace(type) ? null : Enum.TryParse<OrderType>(type, true, out var parsed) ? parsed : null;

    private static async Task<bool> HasPurchasedResourceAsync(AppDbContext db, int userId, int resourceId)
        => await db.Orders.AnyAsync(x => x.UserId == userId && x.Status == OrderStatus.Paid && x.Items.Any(i => i.ResourceItemId == resourceId));

    private static async Task<HashSet<int>> GetPurchasedResourceIdsAsync(AppDbContext db, int userId)
    {
        if (userId <= 0) return new HashSet<int>();

        var ids = await db.Orders
            .Where(x => x.UserId == userId && x.Status == OrderStatus.Paid)
            .SelectMany(x => x.Items)
            .Where(x => x.ResourceItemId.HasValue)
            .Select(x => x.ResourceItemId!.Value)
            .Distinct()
            .ToListAsync();
        return ids.ToHashSet();
    }

    private static async Task<bool> HasPurchasedBundleResources(AppDbContext db, int userId, ResourceBundle bundle)
    {
        var resourceIds = ParseBundleResourceIds(bundle.ResourceIds);
        if (resourceIds.Length == 0) return false;
        foreach (var resourceId in resourceIds)
        {
            if (!await HasPurchasedResourceAsync(db, userId, resourceId))
            {
                return false;
            }
        }

        return true;
    }

    private static async Task<bool> HasAnyPurchasedBundleResourceAsync(AppDbContext db, int userId, ResourceBundle bundle)
    {
        var resourceIds = ParseBundleResourceIds(bundle.ResourceIds);
        if (resourceIds.Length == 0) return false;
        return await db.Orders.AnyAsync(x => x.UserId == userId && x.Status == OrderStatus.Paid && x.Items.Any(i => i.ResourceItemId.HasValue && resourceIds.Contains(i.ResourceItemId.Value)));
    }

    private static async Task<(MembershipSubscription subscription, MembershipPlan plan)?> GetActiveVipAsync(AppDbContext db, int userId)
    {
        var now = DateTime.UtcNow;
        var subscription = await db.MembershipSubscriptions
            .Where(x => x.UserId == userId
                && x.IsActive
                && x.StartsAt <= now
                && (x.ExpiresAt == null || x.ExpiresAt >= now))
            .OrderByDescending(x => x.CreatedAt)
            .FirstOrDefaultAsync();
        if (subscription is null) return null;

        var plan = await db.MembershipPlans.FindAsync(subscription.MembershipPlanId);
        return plan is null ? null : (subscription, plan);
    }

    private static async Task<bool> HasActiveVipAsync(AppDbContext db, int userId) => await GetActiveVipAsync(db, userId) is not null;

    private static async Task<HashSet<int>> GetActiveVipUserIdsAsync(AppDbContext db, IReadOnlyCollection<int> userIds)
    {
        if (userIds.Count == 0) return [];
        var now = DateTime.UtcNow;
        var ids = await db.MembershipSubscriptions
            .Where(x => userIds.Contains(x.UserId)
                && x.IsActive
                && x.StartsAt <= now
                && (x.ExpiresAt == null || x.ExpiresAt >= now))
            .Select(x => x.UserId)
            .Distinct()
            .ToListAsync();
        return ids.ToHashSet();
    }

    private static bool IsConsignment(ResourceItem resource)
        => SplitTags(resource.Tags).Any(tag => string.Equals(tag, "寄售", StringComparison.OrdinalIgnoreCase));

    private static bool IsVipFree(ResourceItem resource, (MembershipSubscription subscription, MembershipPlan plan)? vip)
        => vip is not null
            && vip.Value.plan.IsLifetime
            && resource.VipIncluded
            && !IsConsignment(resource);

    private static object ToVipClaimQuotaDto(VipClaimUsage usage) => new
    {
        dailyLimit = usage.DailyLimit,
        monthlyLimit = usage.MonthlyLimit,
        dailyUsed = usage.DailyUsed,
        monthlyUsed = usage.MonthlyUsed,
        dailyRemaining = usage.DailyRemaining,
        monthlyRemaining = usage.MonthlyRemaining,
        dailyResetAt = usage.DailyResetAt,
        monthlyResetAt = usage.MonthlyResetAt
    };

    /// <summary>
    /// 会员折扣力度以“减免比例”表示：0 表示不打折，0.15 表示减免 15%。
    /// 三档套餐允许的最高减免比例：体验 15%、包月 25%、终身 40%。
    /// 兼容历史数据中按“折扣乘数”保存的值（例如 0.85 表示 85 折），运行时自动换算。
    /// </summary>
    private static decimal GetMaxVipDiscountRate(MembershipPlan plan)
        => plan.IsLifetime ? 0.40m : plan.DurationDays <= 7 ? 0.15m : plan.DurationDays <= 31 ? 0.25m : 0.40m;

    private static decimal NormalizeVipDiscountRate(MembershipPlan plan)
    {
        var rate = plan.DiscountRate;
        if (rate >= 1m) rate = 0m;                       // 历史默认值 1 表示不打折
        else if (rate > 0.40m) rate = 1m - rate;          // 历史折扣乘数，例如 0.85 => 减免 15%
        return Math.Clamp(rate, 0m, GetMaxVipDiscountRate(plan));
    }

    private static decimal ApplyVipDiscount(decimal listPrice, decimal memberPriceFloor, MembershipPlan plan)
    {
        if (listPrice <= 0m) return 0m;
        var rate = NormalizeVipDiscountRate(plan);
        // 会员价统一向下取整，与前台展示的“真实购买价”保持一致。
        var discounted = rate > 0m
            ? decimal.Floor(listPrice * (1m - rate))
            : listPrice;
        // 后台会员价是“最低成交价”：折扣计算价低于该值时按该值成交；未设置（0）则直接用计算价。
        var payable = memberPriceFloor > 0m ? Math.Max(discounted, decimal.Floor(memberPriceFloor)) : discounted;
        return Math.Clamp(decimal.Floor(payable), 0m, listPrice);
    }

    private static decimal CalculatePriceForVip(ResourceItem resource, (MembershipSubscription subscription, MembershipPlan plan)? vip)
    {
        if (vip is null) return resource.Price;

        // 寄售商品永远不参与会员折扣和会员免费。
        if (IsConsignment(resource)) return resource.Price;

        // 终身 VIP 的 VIP 专区资源仍然免费；其它资源与体验/包月一样享受套餐折扣。
        if (vip.Value.plan.IsLifetime && resource.VipIncluded) return 0m;

        return ApplyVipDiscount(resource.Price, resource.MemberPrice, vip.Value.plan);
    }

    private static async Task<decimal> CalculatePriceAsync(AppDbContext db, int userId, ResourceItem resource)
    {
        var vip = userId > 0 ? await GetActiveVipAsync(db, userId) : null;
        return CalculatePriceForVip(resource, vip);
    }

    private static async Task<decimal> CalculateBundlePriceAsync(AppDbContext db, int userId, ResourceBundle bundle)
    {
        if (userId <= 0) return bundle.Price;
        var vip = await GetActiveVipAsync(db, userId);
        if (vip is null) return bundle.Price;

        // 含寄售资源的组合包不参与会员价。
        var resources = await GetBundleResourcesAsync(db, bundle);
        if (resources.Any(IsConsignment)) return bundle.Price;

        // 组合包不是 VIP 专区资源，终身 VIP 同样按折扣计算，会员价只作为最低成交价。
        return ApplyVipDiscount(bundle.Price, bundle.MemberPrice, vip.Value.plan);
    }

    private static decimal CalculateBundleSavings(ResourceBundle bundle, decimal? currentPrice = null)
    {
        var payable = currentPrice ?? (bundle.MemberPrice > 0 ? bundle.MemberPrice : bundle.Price);
        return Math.Max(0m, decimal.Round(bundle.Price - payable, 2));
    }
}

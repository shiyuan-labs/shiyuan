using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private sealed record BundleQuote(
        List<ResourceItem> Resources,
        List<ResourceItem> RemainingResources,
        List<ResourceItem> ChargeableResources,
        HashSet<int> OwnedIds,
        HashSet<int> VipFreeIds,
        decimal FullPrice,
        decimal RemainingPrice,
        decimal RegularRemainingPrice,
        decimal VipFreeDeductedAmount)
    {
        public int OwnedCount => OwnedIds.Count;
        public int VipFreeCount => VipFreeIds.Count;
        public int ChargeableCount => ChargeableResources.Count;
        public bool HasPurchasedResource => OwnedIds.Count > 0;
        public bool HasVipFreeDeduction => VipFreeIds.Count > 0;
        public bool Purchased => Resources.Count > 0 && RemainingResources.Count == 0;
    }

    private static async Task<BundleQuote> GetBundleQuoteAsync(AppDbContext db, int userId, ResourceBundle bundle)
    {
        var resources = await GetBundleResourcesAsync(db, bundle);
        var purchasedIds = userId > 0 ? await GetPurchasedResourceIdsAsync(db, userId) : new HashSet<int>();
        var ownedIds = resources.Where(x => purchasedIds.Contains(x.Id)).Select(x => x.Id).ToHashSet();
        var vip = userId > 0 ? await GetActiveVipAsync(db, userId) : null;
        var vipFreeIds = resources
            .Where(x => !ownedIds.Contains(x.Id) && IsVipFree(x, vip))
            .Select(x => x.Id)
            .ToHashSet();

        var remaining = resources.Where(x => !ownedIds.Contains(x.Id)).ToList();
        var chargeable = remaining.Where(x => !vipFreeIds.Contains(x.Id)).ToList();
        var vipFreeResources = resources.Where(x => vipFreeIds.Contains(x.Id)).ToList();
        var fullPrice = userId > 0 ? await CalculateBundlePriceAsync(db, userId, bundle) : bundle.Price;
        var remainingPrice = ProrateBundleAmount(fullPrice, chargeable, resources);
        var regularRemainingPrice = ProrateBundleAmount(bundle.Price, chargeable, resources);
        var vipFreeDeductedAmount = ProrateBundleAmount(fullPrice, vipFreeResources, resources);

        return new BundleQuote(
            resources,
            remaining,
            chargeable,
            ownedIds,
            vipFreeIds,
            fullPrice,
            remainingPrice,
            regularRemainingPrice,
            vipFreeDeductedAmount);
    }

    private static decimal ProrateBundleAmount(decimal amount, IReadOnlyCollection<ResourceItem> selected, IReadOnlyCollection<ResourceItem> all)
    {
        if (amount <= 0m || selected.Count == 0) return 0m;
        if (selected.Count == all.Count) return decimal.Round(amount, 2);

        var totalWeight = all.Sum(x => Math.Max(0m, x.Price));
        if (totalWeight > 0m)
        {
            var selectedWeight = selected.Sum(x => Math.Max(0m, x.Price));
            return decimal.Round(amount * selectedWeight / totalWeight, 2);
        }

        return decimal.Round(amount * selected.Count / all.Count, 2);
    }
}

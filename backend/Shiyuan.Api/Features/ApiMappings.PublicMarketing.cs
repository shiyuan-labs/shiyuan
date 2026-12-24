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
    private static void MapPublicMarketingApi(RouteGroupBuilder api)
    {
        api.MapGet("/campaigns", async (AppDbContext db, string? placement, string? topicSlug) =>
        {
            var query = GetActiveCampaignsQuery(db);
            if (!string.IsNullOrWhiteSpace(placement))
            {
                query = query.Where(x => x.Placement == placement.Trim());
            }
            if (!string.IsNullOrWhiteSpace(topicSlug))
            {
                var slug = topicSlug.Trim();
                query = query.Where(x => x.TopicSlug == slug);
            }

            var items = await query.OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt).ToListAsync();
            return Results.Ok(items.Select(x => ToCampaignDto(x)));
        });

        api.MapGet("/bundles", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.Identity?.IsAuthenticated == true ? context.User.GetUserId() : 0;
            var favoriteIds = userId > 0
                ? (await db.BundleFavorites.Where(x => x.UserId == userId).Select(x => x.ResourceBundleId).ToListAsync()).ToHashSet()
                : new HashSet<int>();
            var items = await db.ResourceBundles.Where(x => x.IsActive).OrderByDescending(x => x.IsFeatured).ThenBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt).ToListAsync();
            var payload = new List<object>();
            foreach (var item in items)
            {
                var quote = await GetBundleQuoteAsync(db, userId, item);
                if (quote.Resources.Count == 0) continue;
                payload.Add(ToBundleDto(
                    item,
                    false,
                    quote.Purchased,
                    quote.FullPrice,
                    CalculateBundleSavings(item, quote.FullPrice),
                    favoriteIds.Contains(item.Id),
                    quote.HasPurchasedResource,
                    quote.RemainingPrice,
                    quote.RemainingResources.Count,
                    quote.OwnedCount,
                    quote.VipFreeCount,
                    quote.ChargeableCount,
                    quote.VipFreeDeductedAmount));
            }
            return Results.Ok(payload);
        });

        api.MapGet("/bundles/{slug}", async (string slug, HttpContext context, AppDbContext db) =>
        {
            var bundle = await db.ResourceBundles.FirstOrDefaultAsync(x => x.Slug == slug && x.IsActive);
            if (bundle is null) return Results.NotFound();

            var userId = context.User.Identity?.IsAuthenticated == true ? context.User.GetUserId() : 0;
            var vip = userId > 0 ? await GetActiveVipAsync(db, userId) : null;
            var quote = await GetBundleQuoteAsync(db, userId, bundle);
            if (quote.Resources.Count == 0) return Results.NotFound();
            var vipClaimUsage = vip?.plan.IsLifetime == true && userId > 0
                ? await VipClaimQuota.GetUsageAsync(db, userId, DateTime.UtcNow, context.RequestAborted)
                : null;
            var favorite = userId > 0 && await db.BundleFavorites.AnyAsync(x => x.UserId == userId && x.ResourceBundleId == bundle.Id);
            return Results.Ok(new
            {
                bundle = ToBundleDto(
                    bundle,
                    true,
                    quote.Purchased,
                    quote.FullPrice,
                    CalculateBundleSavings(bundle, quote.FullPrice),
                    favorite,
                    quote.HasPurchasedResource,
                    quote.RemainingPrice,
                    quote.RemainingResources.Count,
                    quote.OwnedCount,
                    quote.VipFreeCount,
                    quote.ChargeableCount,
                    quote.VipFreeDeductedAmount),
                hasPurchasedResource = quote.HasPurchasedResource,
                remainingPrice = quote.RemainingPrice,
                remainingResourceCount = quote.RemainingResources.Count,
                ownedResourceCount = quote.OwnedCount,
                vipFreeResourceCount = quote.VipFreeCount,
                chargeableResourceCount = quote.ChargeableCount,
                vipFreeDeductedAmount = quote.VipFreeDeductedAmount,
                vipClaimQuota = vipClaimUsage is null ? null : ToVipClaimQuotaDto(vipClaimUsage),
                resources = quote.Resources.Select(x => ToResourceCardDto(
                    x,
                    false,
                    false,
                    GetInventoryAvailable(x),
                    CalculatePriceForVip(x, vip),
                    IsVipFree(x, vip),
                    IsConsignment(x),
                    quote.OwnedIds.Contains(x.Id)))
            });
        });

        api.MapPost("/bundles/{id:int}/favorite", [Authorize] async (int id, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var bundle = await db.ResourceBundles.FirstOrDefaultAsync(x => x.Id == id && x.IsActive);
            if (bundle is null) return Results.NotFound();

            var favorite = await db.BundleFavorites.FirstOrDefaultAsync(x => x.UserId == userId && x.ResourceBundleId == id);
            if (favorite is null)
            {
                db.BundleFavorites.Add(new BundleFavorite { UserId = userId, ResourceBundleId = id });
                await db.SaveChangesAsync();
                return Results.Ok(new { favorited = true });
            }

            db.BundleFavorites.Remove(favorite);
            await db.SaveChangesAsync();
            return Results.Ok(new { favorited = false });
        });

        api.MapGet("/payment-channels", async (AppDbContext db, string? orderType) =>
        {
            var query = db.PaymentChannels.Where(x => x.IsActive);
            if (string.Equals(orderType, "Resource", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(x => x.SupportsResource);
            }
            else if (string.Equals(orderType, "Membership", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(x => x.SupportsMembership);
            }
            else if (string.Equals(orderType, "Recharge", StringComparison.OrdinalIgnoreCase))
            {
                // Recharge is external-payment only; never offer the wallet channel.
                query = query.Where(x => x.Provider.ToLower() != "wallet");
            }

            var items = await query.OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt).ToListAsync();
            return Results.Ok(items.Select(x => ToPaymentChannelDto(x)));
        });
    }

}

using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using System.Security;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Cache;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapPublicHomeCatalogApi(RouteGroupBuilder api)
    {
        api.MapGet("/home", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.Identity?.IsAuthenticated == true ? context.User.GetUserId() : 0;
            var vip = userId > 0 ? await GetActiveVipAsync(db, userId) : null;
            var siteSettings = await GetSiteSettingsAsync(db);
            var now = DateTime.UtcNow;
            var resources = await db.Resources
                .Where(x => x.IsActive && x.PublishedAt <= now)
                .Include(x => x.Category)
                .OrderByDescending(x => x.IsFeatured)
                .ThenByDescending(x => x.PublishedAt)
                .Take(8)
                .ToListAsync();
            var categories = await db.Categories.OrderBy(x => x.Id).ToListAsync();
            var guides = await db.Articles.Where(x => x.Type == ArticleType.Guide).OrderByDescending(x => x.IsPinned).ThenByDescending(x => x.CreatedAt).Take(4).ToListAsync();
            var announcements = await db.Articles.Where(x => x.Type == ArticleType.Announcement).OrderByDescending(x => x.IsPinned).ThenByDescending(x => x.CreatedAt).Take(4).ToListAsync();
            var banners = await db.Banners.Where(x => x.IsActive).OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt).ToListAsync();
            var topics = await db.Topics.Where(x => x.IsActive && x.IsFeatured).OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt).Take(4).ToListAsync();
            var campaigns = await GetActiveCampaignsQuery(db).Where(x => x.Placement == "HomeHero").OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt).Take(4).ToListAsync();
            var bundles = await db.ResourceBundles.Where(x => x.IsActive && x.IsFeatured).OrderBy(x => x.CarouselSortOrder).ThenBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt).Take(20).ToListAsync();
            var bundlePayload = new List<object>();
            foreach (var bundle in bundles)
            {
                var quote = await GetBundleQuoteAsync(db, userId, bundle);
                if (quote.Resources.Count == 0) continue;
                bundlePayload.Add(ToBundleDto(
                    bundle,
                    false,
                    quote.Purchased,
                    quote.FullPrice,
                    CalculateBundleSavings(bundle, quote.FullPrice),
                    hasPurchasedResource: quote.HasPurchasedResource,
                    remainingPrice: quote.RemainingPrice,
                    remainingResourceCount: quote.RemainingResources.Count,
                    ownedResourceCount: quote.OwnedCount,
                    vipFreeResourceCount: quote.VipFreeCount,
                    chargeableResourceCount: quote.ChargeableCount,
                    vipFreeDeductedAmount: quote.VipFreeDeductedAmount));
            }

            return Results.Ok(new
            {
                brand = new
                {
                    name = siteSettings.SiteName,
                    slogan = siteSettings.SiteDescription,
                    heroTitle = siteSettings.HeroTitle,
                    heroSubtitle = siteSettings.HeroSubtitle
                },
                siteSettings = ToPublicSiteSettingsDto(siteSettings),
                stats = new
                {
                    resources = await db.Resources.CountAsync(x => x.IsActive && x.PublishedAt <= now),
                    categories = await db.Categories.CountAsync(),
                    articles = await db.Articles.CountAsync(),
                    members = await db.Users.CountAsync()
                },
                banners = banners.Select(ToBannerDto),
                categories = categories.Select(ToCategoryDto),
                featuredResources = resources.Select(r => ToResourceCardDto(
                    r,
                    false,
                    false,
                    GetInventoryAvailable(r),
                    CalculatePriceForVip(r, vip),
                    IsVipFree(r, vip),
                    IsConsignment(r))),
                guides = guides.Select(x => ToArticleDto(x)),
                announcements = announcements.Select(x => ToArticleDto(x)),
                topics = topics.Select(x => ToTopicDto(x)),
                campaigns = campaigns.Select(x => ToCampaignDto(x)),
                bundles = bundlePayload
            });
        });

        api.MapGet("/site-settings", async (AppDbContext db) =>
            Results.Ok(ToPublicSiteSettingsDto(await GetSiteSettingsAsync(db))));

        api.MapGet("/robots.txt", async (AppDbContext db) =>
        {
            var settings = await GetSiteSettingsAsync(db);
            var baseUrl = settings.CanonicalBaseUrl.TrimEnd('/');
            var sitemapUrl = string.IsNullOrWhiteSpace(settings.SitemapUrl)
                ? $"{baseUrl}/sitemap.xml"
                : settings.SitemapUrl.Trim();
            var robots = string.IsNullOrWhiteSpace(settings.Robots) ? "index,follow" : settings.Robots.Trim();
            var body = robots.Contains("noindex", StringComparison.OrdinalIgnoreCase)
                ? "User-agent: *\nDisallow: /\n"
                : $"""
                  User-agent: *
                  Allow: /
                  Disallow: /admin/
                  Disallow: /api/
                  Disallow: /account/
                  Disallow: /dashboard
                  Disallow: /library
                  Disallow: /favorites
                  Disallow: /orders/
                  Disallow: /pay/
                  Disallow: /payment/
                  Disallow: /login
                  Disallow: /forgot-password
                  Disallow: /search
                  Disallow: /recharge
                  Sitemap: {sitemapUrl}
                  """;
            body = body.Replace("\r\n", "\n");
            return Results.Text(body, "text/plain; charset=utf-8");
        });

        api.MapGet("/sitemap.xml", async (AppDbContext db) =>
        {
            var settings = await GetSiteSettingsAsync(db);
            var baseUrl = settings.CanonicalBaseUrl.TrimEnd('/');
            var resources = await db.Resources.AsNoTracking()
                .Where(x => x.IsActive && x.PublishedAt <= DateTime.UtcNow)
                .Select(x => new { x.Slug, LastModified = x.UpdatedAt ?? x.CreatedAt })
                .ToListAsync();
            var articles = await db.Articles.AsNoTracking()
                .Where(x => x.Status == ArticleStatus.Published)
                .Select(x => new { x.Slug, LastModified = x.PublishedAt ?? x.CreatedAt })
                .ToListAsync();
            var topics = await db.Topics.AsNoTracking()
                .Where(x => x.IsActive)
                .Select(x => new { x.Slug, LastModified = x.CreatedAt })
                .ToListAsync();
            var bundles = await db.ResourceBundles.AsNoTracking()
                .Where(x => x.IsActive)
                .Select(x => new { x.Slug, LastModified = x.CreatedAt })
                .ToListAsync();

            var categories = await db.Categories.AsNoTracking()
                .OrderBy(x => x.Id)
                .Select(x => new { x.Slug, x.Name, x.Description })
                .ToListAsync();

            var builder = new StringBuilder();
            builder.AppendLine("<?xml version=\"1.0\" encoding=\"UTF-8\"?>");
            builder.AppendLine("<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">");
            void AddUrl(string path, DateTime? lastModified, string changeFrequency = "weekly", decimal priority = 0.7m)
            {
                builder.Append("  <url><loc>").Append(SecurityElement.Escape($"{baseUrl}{path}")).Append("</loc>");
                if (lastModified.HasValue)
                {
                    builder.Append("<lastmod>").Append(lastModified.Value.ToUniversalTime().ToString("yyyy-MM-dd")).Append("</lastmod>");
                }
                builder.Append("<changefreq>").Append(changeFrequency).Append("</changefreq>");
                builder.Append("<priority>").Append(priority.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture)).Append("</priority></url>");
                builder.AppendLine();
            }

            AddUrl("/", null, "daily", 1.0m);
            AddUrl("/resources", null, "daily", 0.9m);
            AddUrl("/categories", null, "weekly", 0.8m);
            AddUrl("/bundles", null, "weekly", 0.8m);
            AddUrl("/vip", null, "weekly", 0.8m);
            AddUrl("/articles", null, "weekly", 0.7m);
            AddUrl("/topics", null, "weekly", 0.7m);
            AddUrl("/qa", null, "weekly", 0.6m);
            AddUrl("/legal/about", null, "monthly", 0.3m);
            AddUrl("/legal/contact", null, "monthly", 0.3m);
            AddUrl("/legal/terms", null, "yearly", 0.2m);
            AddUrl("/legal/privacy", null, "yearly", 0.2m);
            foreach (var resource in resources) AddUrl($"/resources/{Uri.EscapeDataString(resource.Slug)}", resource.LastModified, "weekly", 0.8m);
            foreach (var article in articles) AddUrl($"/articles/{Uri.EscapeDataString(article.Slug)}", article.LastModified, "monthly", 0.6m);
            foreach (var topic in topics) AddUrl($"/topics/{Uri.EscapeDataString(topic.Slug)}", topic.LastModified, "weekly", 0.6m);
            foreach (var bundle in bundles) AddUrl($"/bundles/{Uri.EscapeDataString(bundle.Slug)}", bundle.LastModified, "weekly", 0.7m);
            foreach (var category in categories)
            {
                AddUrl($"/categories/{Uri.EscapeDataString(category.Slug)}", null, "weekly", 0.7m);
            }
            builder.AppendLine("</urlset>");
            return Results.Text(builder.ToString(), "application/xml; charset=utf-8");
        });

        api.MapGet("/seo/route-check", async (
            string? path,
            AppDbContext db,
            ICacheService cache,
            CancellationToken cancellationToken) =>
        {
            if (string.IsNullOrWhiteSpace(path)) return Results.BadRequest();

            var decoded = Uri.UnescapeDataString(path.Trim());
            var clean = decoded.Split('?')[0].TrimEnd('/');
            if (!clean.StartsWith('/')) return Results.BadRequest();
            if (clean.Count(c => c == '/') != 2)
                return Results.StatusCode(StatusCodes.Status403Forbidden);

            var parts = clean.Split('/', StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length != 2) return Results.StatusCode(StatusCodes.Status403Forbidden);
            var type = parts[0].ToLowerInvariant();
            var slug = parts[1];
            var now = DateTime.UtcNow;

            var exists = await cache.GetOrCreateAsync(
                $"seo:route:{clean}",
                async token => type switch
                {
                    "resources" => await db.Resources.AsNoTracking()
                        .AnyAsync(x => x.Slug == slug && x.IsActive && x.PublishedAt <= now, token)
                        || await (from alias in db.ResourceSlugAliases.AsNoTracking()
                                  join resource in db.Resources.AsNoTracking() on alias.ResourceItemId equals resource.Id
                                  where alias.Slug == slug && resource.IsActive && resource.PublishedAt <= now
                                  select resource.Id).AnyAsync(token),
                    "articles" => await db.Articles.AsNoTracking().AnyAsync(x => x.Slug == slug, token),
                    "topics" => await db.Topics.AsNoTracking().AnyAsync(x => x.Slug == slug && x.IsActive, token),
                    "bundles" => await db.ResourceBundles.AsNoTracking().AnyAsync(x => x.Slug == slug && x.IsActive, token),
                    "categories" => await db.Categories.AsNoTracking().AnyAsync(x => x.Slug == slug, token),
                    "activities" => await db.Campaigns.AsNoTracking()
                        .AnyAsync(x => x.Slug == slug && x.IsActive && x.StartsAt <= now && (x.EndsAt == null || x.EndsAt >= now), token),
                    _ => false
                },
                TimeSpan.FromMinutes(2),
                cancellationToken);

            return exists
                ? Results.Ok(new { exists = true })
                : Results.StatusCode(StatusCodes.Status403Forbidden);
        });

        api.MapGet("/seo/resolve", async (
            string? path,
            AppDbContext db,
            ICacheService cache,
            CancellationToken cancellationToken) =>
        {
            if (string.IsNullOrWhiteSpace(path)) return Results.BadRequest();
            var decoded = Uri.UnescapeDataString(path.Trim());
            var clean = decoded.Split('?')[0].TrimEnd('/');
            if (!clean.StartsWith("/resources/", StringComparison.Ordinal))
                return Results.Ok(new { redirect = (string?)null });

            var slug = clean["/resources/".Length..];
            var current = await cache.GetOrCreateAsync(
                $"seo:resolve:{clean}",
                async token =>
                {
                    var direct = await db.Resources.AsNoTracking()
                        .Where(x => x.Slug == slug && x.IsActive && x.PublishedAt <= DateTime.UtcNow)
                        .Select(x => x.Slug)
                        .FirstOrDefaultAsync(token);
                    if (direct is not null) return string.Empty;

                    return await (from alias in db.ResourceSlugAliases.AsNoTracking()
                                  join resource in db.Resources.AsNoTracking() on alias.ResourceItemId equals resource.Id
                                  where alias.Slug == slug
                                      && resource.IsActive
                                      && resource.PublishedAt <= DateTime.UtcNow
                                  select resource.Slug).FirstOrDefaultAsync(token) ?? string.Empty;
                },
                TimeSpan.FromMinutes(2),
                cancellationToken);

            return Results.Ok(new
            {
                redirect = string.IsNullOrWhiteSpace(current)
                    ? null
                    : $"/resources/{Uri.EscapeDataString(current)}"
            });
        });

        api.MapGet("/categories", async (AppDbContext db, ICacheService cache, CancellationToken cancellationToken) =>
        {
            var categories = await cache.GetOrCreateAsync(
                CacheKeys.PublicCategories,
                token => db.Categories.AsNoTracking().OrderBy(x => x.Id).ToListAsync(token),
                TimeSpan.FromMinutes(5),
                cancellationToken);

            return Results.Ok(categories.Select(ToCategoryDto));
        });

        api.MapGet("/membership/plans", async (AppDbContext db) =>
            Results.Ok((await db.MembershipPlans.ToListAsync()).OrderBy(x => x.Price).Select(ToMembershipPlanDto)));
    }

}

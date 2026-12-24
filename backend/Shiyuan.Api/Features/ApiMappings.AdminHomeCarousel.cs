using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminHomeCarouselApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/home-carousel", async (AppDbContext db) => Results.Ok(await BuildHomeCarouselPayloadAsync(db)));

        admin.MapPut("/home-carousel/order", async (AdminHomeCarouselOrderRequest request, HttpContext context, AppDbContext db) =>
        {
            var items = request.Items ?? [];
            if (items.Count == 0)
                return Results.BadRequest(new { message = "排序内容不能为空" });

            var normalized = items
                .Select(item => new { Type = (item.Type ?? string.Empty).Trim().ToLowerInvariant(), item.Id })
                .ToList();
            if (normalized.Any(item => item.Type is not ("banner" or "bundle")))
                return Results.BadRequest(new { message = "排序类型只能是轮播图或组合包" });
            if (normalized.Any(item => item.Id <= 0))
                return Results.BadRequest(new { message = "排序内容 ID 无效" });
            if (normalized.GroupBy(item => new { item.Type, item.Id }).Any(group => group.Count() > 1))
                return Results.BadRequest(new { message = "排序内容不能重复" });

            var bannerIds = normalized.Where(item => item.Type == "banner").Select(item => item.Id).ToList();
            var bundleIds = normalized.Where(item => item.Type == "bundle").Select(item => item.Id).ToList();
            var banners = await db.Banners.Where(item => bannerIds.Contains(item.Id)).ToListAsync();
            var bundles = await db.ResourceBundles.Where(item => bundleIds.Contains(item.Id)).ToListAsync();
            if (banners.Count != bannerIds.Count || bundles.Count != bundleIds.Count)
                return Results.BadRequest(new { message = "部分轮播内容不存在，请刷新后重试" });

            for (var index = 0; index < items.Count; index++)
            {
                var sortOrder = index + 1;
                var item = normalized[index];
                if (item.Type == "banner")
                    banners.Single(banner => banner.Id == item.Id).SortOrder = sortOrder;
                else
                    bundles.Single(bundle => bundle.Id == item.Id).CarouselSortOrder = sortOrder;
            }

            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "HomeCarouselReordered", "HomeCarousel", "home", $"调整首页编辑精选排序：{string.Join(" > ", normalized.Select(item => $"{item.Type}:{item.Id}"))}");
            return Results.Ok(await BuildHomeCarouselPayloadAsync(db));
        });
    }

    private static async Task<object> BuildHomeCarouselPayloadAsync(AppDbContext db)
    {
        var banners = await db.Banners.AsNoTracking().ToListAsync();
        var bundles = await db.ResourceBundles.AsNoTracking()
            .Where(item => item.IsFeatured)
            .ToListAsync();

        var items = banners
            .Select(item => new
            {
                type = "banner",
                item.Id,
                title = item.Title,
                subtitle = item.Subtitle,
                imageUrl = item.ImageUrl,
                sortOrder = item.SortOrder,
                item.IsActive
            })
            .Concat(bundles.Select(item => new
            {
                type = "bundle",
                item.Id,
                title = item.Title,
                subtitle = item.Summary,
                imageUrl = item.CoverImage,
                sortOrder = item.CarouselSortOrder,
                item.IsActive
            }))
            .OrderBy(item => item.sortOrder)
            .ThenBy(item => item.type == "banner" ? 0 : 1)
            .ThenBy(item => item.Id)
            .ToList();

        return new { items };
    }
}

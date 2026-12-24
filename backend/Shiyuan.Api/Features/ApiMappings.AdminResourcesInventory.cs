using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Resources;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminResourcesInventoryApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/resources", async (string? search, int? categoryId, bool? isActive, string? sortBy, string? sortDirection, int? page, int? pageSize, AppDbContext db) =>
        {
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            IQueryable<ResourceItem> query = db.Resources.AsNoTracking().Include(x => x.Category);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Title.Contains(keyword) || x.Slug.Contains(keyword) || x.Tags.Contains(keyword));
            }
            if (categoryId.HasValue) query = query.Where(x => x.CategoryId == categoryId.Value);
            if (isActive.HasValue) query = query.Where(x => x.IsActive == isActive.Value);

            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);

            var ascending = string.Equals(sortDirection, "asc", StringComparison.OrdinalIgnoreCase);
            IOrderedQueryable<ResourceItem> ordered = (sortBy ?? "createdAt").Trim().ToLowerInvariant() switch
            {
                "title" or "name" => ascending ? query.OrderBy(x => x.Title) : query.OrderByDescending(x => x.Title),
                "updatedat" or "updated" => ascending ? query.OrderBy(x => x.UpdatedAt) : query.OrderByDescending(x => x.UpdatedAt),
                "publishedat" or "published" => ascending ? query.OrderBy(x => x.PublishedAt) : query.OrderByDescending(x => x.PublishedAt),
                "price" => ascending ? query.OrderBy(x => x.Price) : query.OrderByDescending(x => x.Price),
                "memberprice" or "member" => ascending ? query.OrderBy(x => x.MemberPrice) : query.OrderByDescending(x => x.MemberPrice),
                "sales" or "sold" => ascending ? query.OrderBy(x => x.Sales) : query.OrderByDescending(x => x.Sales),
                "views" or "view" => ascending ? query.OrderBy(x => x.Views) : query.OrderByDescending(x => x.Views),
                "inventory" or "stock" or "available" => ascending
                    ? query.OrderBy(x => x.InventoryCapacity - x.Sales)
                    : query.OrderByDescending(x => x.InventoryCapacity - x.Sales),
                "id" => ascending ? query.OrderBy(x => x.Id) : query.OrderByDescending(x => x.Id),
                _ => ascending ? query.OrderBy(x => x.CreatedAt) : query.OrderByDescending(x => x.CreatedAt)
            };

            var items = await ordered.ThenByDescending(x => x.Id)
                .Skip((safePage - 1) * safePageSize)
                .Take(safePageSize)
                .ToListAsync();

            return Results.Ok(new
            {
                items = items.Select(x => ToResourceCardDto(x, true, false, GetInventoryAvailable(x))),
                total,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            });
        });

        admin.MapGet("/resources/options", async (AppDbContext db) =>
            Results.Ok(await db.Resources.AsNoTracking()
                .OrderByDescending(x => x.CreatedAt)
                .Take(500)
                .Select(x => new { x.Id, x.Title, x.Slug, x.IsActive })
                .ToListAsync()));

        admin.MapPut("/resources/{id:int}/delivery-policy", async (int id, AdminUpdateDeliveryPolicyRequest request, HttpContext context, AppDbContext db) =>
        {
            var resource = await db.Resources.FindAsync(id);
            if (resource is null) return Results.NotFound();
            if (request.InventoryCapacity < 0) return Results.BadRequest(new { message = "库存上限不能小于 0" });
            if (request.DeliveryExpireDays < 1) return Results.BadRequest(new { message = "交付有效天数不能小于 1" });
            if (request.DeliveryMaxOpenCount < 1) return Results.BadRequest(new { message = "重新查看次数不能小于 1" });

            var before = $"库存={resource.InventoryCapacity}, 有效期={resource.DeliveryExpireDays}, 查看次数={resource.DeliveryMaxOpenCount}, 水印={resource.DeliveryWatermarkText}";
            resource.InventoryCapacity = request.InventoryCapacity;
            resource.DeliveryExpireDays = request.DeliveryExpireDays;
            resource.DeliveryMaxOpenCount = request.DeliveryMaxOpenCount;
            resource.DeliveryWatermarkText = request.DeliveryWatermarkText?.Trim() ?? string.Empty;
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "ResourceDeliveryPolicyUpdated", "ResourceItem", resource.Id.ToString(), $"更新交付策略；之前：{before}；之后：库存={resource.InventoryCapacity}, 有效期={resource.DeliveryExpireDays}, 查看次数={resource.DeliveryMaxOpenCount}, 水印={resource.DeliveryWatermarkText}");
            return Results.Ok(new
            {
                resource.Id,
                inventoryCapacity = resource.InventoryCapacity,
                inventoryAvailable = GetInventoryAvailable(resource),
                deliveryExpireDays = resource.DeliveryExpireDays,
                deliveryMaxOpenCount = resource.DeliveryMaxOpenCount,
                deliveryWatermarkText = resource.DeliveryWatermarkText
            });
        });

        admin.MapPut("/resources/{id:int}/status", async (int id, AdminResourceStatusRequest request, HttpContext context, AppDbContext db) =>
        {
            var resource = await db.Resources.FindAsync(id);
            if (resource is null) return Results.NotFound();
            var before = resource.IsActive;
            resource.IsActive = request.IsActive;
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "ResourceStatusUpdated", "ResourceItem", resource.Id.ToString(), $"资源上下架：{resource.Title}，{before} -> {resource.IsActive}");
            return Results.Ok(new { resource.Id, resource.IsActive });
        });

        admin.MapPost("/resources", async (AdminUpsertResourceRequest request, HttpContext context, AppDbContext db) =>
        {
            if (request.Price < 0 || request.MemberPrice < 0) return Results.BadRequest(new { message = "资源价格不能小于 0" });
            if (request.InventoryCapacity is < 0) return Results.BadRequest(new { message = "库存上限不能小于 0" });
            if (request.DeliveryExpireDays is < 1) return Results.BadRequest(new { message = "交付有效天数不能小于 1" });
            if (request.DeliveryMaxOpenCount is < 1) return Results.BadRequest(new { message = "重新查看次数不能小于 1" });
            if (!IsValidHttpUrl(request.PanUrl) || !IsValidHttpUrl(request.DemoUrl))
                return Results.BadRequest(new { message = "网盘链接和演示链接必须是 http/https 地址" });
            if (!await db.Categories.AnyAsync(x => x.Id == request.CategoryId)) return Results.BadRequest(new { message = "分类不存在" });
            var resource = new ResourceItem();
            ApplyResource(resource, request);
            if (string.IsNullOrWhiteSpace(resource.Slug) || ResourceSlugService.IsUuidLike(resource.Slug))
            {
                resource.Slug = ResourceSlugService.FromTitle(resource.Title);
            }
            db.Resources.Add(resource);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "ResourceCreated", "ResourceItem", resource.Id.ToString(), $"创建资源：{resource.Title}，价格={resource.Price}，上架时间={resource.PublishedAt:O}");
            resource = await db.Resources.Include(x => x.Category).FirstAsync(x => x.Id == resource.Id);
            return Results.Ok(new { resource.Id, resource.Slug, resource.Title, category = resource.Category is null ? null : ToCategoryDto(resource.Category) });
        });

        admin.MapPut("/resources/{id:int}", async (int id, AdminUpsertResourceRequest request, HttpContext context, AppDbContext db) =>
        {
            if (request.Price < 0 || request.MemberPrice < 0) return Results.BadRequest(new { message = "资源价格不能小于 0" });
            if (request.InventoryCapacity is < 0) return Results.BadRequest(new { message = "库存上限不能小于 0" });
            if (request.DeliveryExpireDays is < 1) return Results.BadRequest(new { message = "交付有效天数不能小于 1" });
            if (request.DeliveryMaxOpenCount is < 1) return Results.BadRequest(new { message = "重新查看次数不能小于 1" });
            if (!IsValidHttpUrl(request.PanUrl) || !IsValidHttpUrl(request.DemoUrl))
                return Results.BadRequest(new { message = "网盘链接和演示链接必须是 http/https 地址" });
            if (!await db.Categories.AnyAsync(x => x.Id == request.CategoryId)) return Results.BadRequest(new { message = "分类不存在" });
            var resource = await db.Resources.FindAsync(id);
            if (resource is null) return Results.NotFound();
            var before = $"标题={resource.Title}, 价格={resource.Price}, 会员价={resource.MemberPrice}, 推荐={resource.IsFeatured}, 库存上限={resource.InventoryCapacity}, 交付有效期={resource.DeliveryExpireDays}, 查看次数={resource.DeliveryMaxOpenCount}, 上架时间={resource.PublishedAt:O}";
            var previousSlug = resource.Slug;
            ApplyResource(resource, request);
            if (!string.Equals(previousSlug, resource.Slug, StringComparison.Ordinal)
                && !await db.ResourceSlugAliases.AnyAsync(x => x.Slug == previousSlug))
            {
                db.ResourceSlugAliases.Add(new ResourceSlugAlias
                {
                    ResourceItemId = resource.Id,
                    Slug = previousSlug
                });
            }
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "ResourceUpdated", "ResourceItem", resource.Id.ToString(), $"更新资源；之前：{before}；之后：标题={resource.Title}, 价格={resource.Price}, 会员价={resource.MemberPrice}, 推荐={resource.IsFeatured}, 库存上限={resource.InventoryCapacity}, 交付有效期={resource.DeliveryExpireDays}, 查看次数={resource.DeliveryMaxOpenCount}, 上架时间={resource.PublishedAt:O}");
            return Results.Ok(new { resource.Id, resource.Slug });
        });

        admin.MapDelete("/resources/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            var resource = await db.Resources.FindAsync(id);
            if (resource is null) return Results.NotFound();

            var hasOpenGroupBuy = await db.GroupBuyTeams.AnyAsync(
                x => x.ResourceItemId == id && x.Status == GroupBuyTeamStatus.Open,
                context.RequestAborted);
            if (hasOpenGroupBuy)
            {
                return Results.BadRequest(new { message = "该资源有进行中的拼团，请先处理拼团后再删除" });
            }

            var title = resource.Title;
            var slug = resource.Slug;
            var dependentCounts = new Dictionary<string, int>();

            await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
            try
            {
                dependentCounts["orderItems"] = await db.OrderItems
                    .Where(x => x.ResourceItemId == id)
                    .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.ResourceItemId, (int?)null), context.RequestAborted);
                dependentCounts["questions"] = await db.Questions
                    .Where(x => x.ResourceItemId == id)
                    .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.ResourceItemId, (int?)null), context.RequestAborted);
                dependentCounts["favorites"] = await db.Favorites
                    .Where(x => x.ResourceItemId == id)
                    .ExecuteDeleteAsync(context.RequestAborted);
                dependentCounts["comments"] = await db.Comments
                    .Where(x => x.ResourceItemId == id)
                    .ExecuteDeleteAsync(context.RequestAborted);
                dependentCounts["deliveryGrants"] = await db.ResourceDeliveryGrants
                    .Where(x => x.ResourceItemId == id)
                    .ExecuteDeleteAsync(context.RequestAborted);
                dependentCounts["deliveryOpenLogs"] = await db.ResourceDeliveryOpenLogs
                    .Where(x => x.ResourceItemId == id)
                    .ExecuteDeleteAsync(context.RequestAborted);

                var bundles = await db.ResourceBundles.ToListAsync(context.RequestAborted);
                foreach (var bundle in bundles)
                {
                    var before = ParseBundleResourceIds(bundle.ResourceIds);
                    if (!before.Contains(id)) continue;
                    var after = before.Where(x => x != id).ToArray();
                    bundle.ResourceIds = string.Join(',', after);
                    if (after.Length == 0 && bundle.IsActive) bundle.IsActive = false;
                    dependentCounts["bundles"] = dependentCounts.GetValueOrDefault("bundles") + 1;
                }

                var coupons = await db.Coupons.ToListAsync(context.RequestAborted);
                foreach (var coupon in coupons)
                {
                    var before = ParseCouponResourceIds(coupon);
                    if (!before.Contains(id)) continue;
                    var after = before.Where(x => x != id).ToArray();
                    if (coupon.ApplicableResourceId == id) coupon.ApplicableResourceId = null;
                    coupon.ApplicableResourceIds = string.Join(',', after);
                    if (after.Length == 0 && coupon.IsActive) coupon.IsActive = false;
                    dependentCounts["coupons"] = dependentCounts.GetValueOrDefault("coupons") + 1;
                }

                var campaigns = await db.Campaigns.ToListAsync(context.RequestAborted);
                foreach (var campaign in campaigns)
                {
                    var before = ParseCampaignResourceIds(campaign);
                    if (!before.Contains(id)) continue;
                    if (campaign.TargetResourceId == id) campaign.TargetResourceId = null;
                    campaign.TargetResourceIds = string.Join(',', before.Where(x => x != id));
                    dependentCounts["campaigns"] = dependentCounts.GetValueOrDefault("campaigns") + 1;
                }

                var articles = await db.Articles.ToListAsync(context.RequestAborted);
                foreach (var article in articles)
                {
                    var before = ParseArticleResourceIds(article.ResourceIds);
                    if (!before.Contains(id)) continue;
                    article.ResourceIds = string.Join(',', before.Where(x => x != id));
                    dependentCounts["articles"] = dependentCounts.GetValueOrDefault("articles") + 1;
                }

                var topics = await db.Topics.ToListAsync(context.RequestAborted);
                foreach (var topic in topics)
                {
                    var before = ParseTopicResourceIds(topic.ResourceIds);
                    if (!before.Contains(id)) continue;
                    topic.ResourceIds = string.Join(',', before.Where(x => x != id));
                    dependentCounts["topics"] = dependentCounts.GetValueOrDefault("topics") + 1;
                }

                var rechargePackages = await db.RechargePackages.ToListAsync(context.RequestAborted);
                foreach (var package in rechargePackages)
                {
                    var before = ParseRechargeBonusResourceIds(package.BonusResourceIds);
                    if (!before.Contains(id)) continue;
                    package.BonusResourceIds = string.Join(',', before.Where(x => x != id));
                    package.UpdatedAt = DateTime.UtcNow;
                    dependentCounts["rechargePackages"] = dependentCounts.GetValueOrDefault("rechargePackages") + 1;
                }

                db.Resources.Remove(resource);
                await db.SaveChangesAsync(context.RequestAborted);

                var cleanupSummary = dependentCounts.Count == 0
                    ? "无关联数据"
                    : string.Join("，", dependentCounts.Select(pair => $"{pair.Key}={pair.Value}"));
                await WriteAuditLogAsync(
                    db,
                    context,
                    "ResourceDeleted",
                    "ResourceItem",
                    id.ToString(),
                    $"删除资源：{title}（{slug}）；关联清理：{cleanupSummary}");

                await transaction.CommitAsync(context.RequestAborted);
                return Results.Ok(new { deleted = true, id, title });
            }
            catch
            {
                await transaction.RollbackAsync(context.RequestAborted);
                throw;
            }
        });
    }

}

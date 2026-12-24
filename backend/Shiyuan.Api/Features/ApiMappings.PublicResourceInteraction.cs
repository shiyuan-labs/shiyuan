using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Cache;
using Shiyuan.Api.Platform.Growth;
using Shiyuan.Api.Platform.Moderation;
using Shiyuan.Api.Platform.Notifications;
using Shiyuan.Api.Platform.Recommendations;
using Shiyuan.Api.Platform.Outbox;
using Shiyuan.Api.Platform.Membership;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapPublicResourceInteractionApi(RouteGroupBuilder api)
    {
        api.MapGet("/resources", async (
            HttpContext context,
            AppDbContext db,
            string? category,
            string? search,
            string? tag,
            string? sort,
            decimal? minPrice,
            decimal? maxPrice,
            bool? vipOnly,
            bool? inStock,
            string? excludeIds,
            int? maxItems,
            int? page,
            int? pageSize) =>
        {
            var userId = context.User.Identity?.IsAuthenticated == true ? context.User.GetUserId() : 0;
            var vip = userId > 0 ? await GetActiveVipAsync(db, userId) : null;
            var purchasedIds = await GetPurchasedResourceIdsAsync(db, userId);
            var now = DateTime.UtcNow;

            IQueryable<ResourceItem> query = db.Resources
                .AsNoTracking()
                .Where(x => x.IsActive && x.PublishedAt <= now)
                .Include(x => x.Category);

            if (!string.IsNullOrWhiteSpace(category))
            {
                query = query.Where(x => x.Category != null && x.Category.Slug == category);
            }

            var keyword = search?.Trim() ?? string.Empty;
            if (keyword.Length > InputLimits.SearchKeyword) keyword = keyword[..InputLimits.SearchKeyword];
            if (!string.IsNullOrWhiteSpace(keyword))
            {
                var synonym = ResolveSearchSynonym(keyword);
                query = synonym is null
                    ? query.Where(x => x.Title.Contains(keyword) || x.Summary.Contains(keyword) || x.Tags.Contains(keyword))
                    : query.Where(x =>
                        x.Title.Contains(keyword) || x.Summary.Contains(keyword) || x.Tags.Contains(keyword) ||
                        x.Title.Contains(synonym) || x.Summary.Contains(synonym) || x.Tags.Contains(synonym));
            }

            var selectedTag = tag?.Trim() ?? string.Empty;
            if (!string.IsNullOrWhiteSpace(selectedTag))
            {
                // Tags are stored comma-separated; normalize spaces and require an exact tag match.
                var paddedTag = $",{selectedTag},";
                query = query.Where(x => ("," + x.Tags.Replace(" ", "") + ",").Contains(paddedTag));
            }
            if (minPrice.HasValue) query = query.Where(x => x.Price >= minPrice.Value);
            if (maxPrice.HasValue) query = query.Where(x => x.Price <= maxPrice.Value);
            if (vipOnly == true) query = query.Where(x => x.VipIncluded || x.Price == 0);
            if (inStock == true) query = query.Where(x => x.InventoryCapacity - x.Sales > 0);
            var excludedIds = (excludeIds ?? string.Empty)
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Select(value => int.TryParse(value, out var id) ? id : 0)
                .Where(id => id > 0)
                .Take(100)
                .ToHashSet();
            if (excludedIds.Count > 0) query = query.Where(x => !excludedIds.Contains(x.Id));

            var hasCap = maxItems is > 0;
            var fullQuery = query;
            if (hasCap)
            {
                var cappedItems = Math.Min(maxItems!.Value, 100);
                var latestIds = query
                    .OrderByDescending(x => x.PublishedAt)
                    .Take(cappedItems)
                    .Select(x => x.Id);
                query = query.Where(x => latestIds.Contains(x.Id));
            }

            IQueryable<ResourceItem> ordered = sort?.ToLowerInvariant() switch
            {
                "price" or "price_asc" => query.OrderBy(x => x.Price),
                "price_desc" => query.OrderByDescending(x => x.Price),
                "sales" => query.OrderByDescending(x => x.Sales),
                "views" => query.OrderByDescending(x => x.Views),
                "latest" => query.OrderByDescending(x => x.PublishedAt),
                "popular" => query.OrderByDescending(x => x.IsFeatured).ThenByDescending(x => x.Sales).ThenByDescending(x => x.Views),
                "relevance" => query.OrderByDescending(x => x.Title.Contains(keyword)).ThenByDescending(x => x.IsFeatured).ThenByDescending(x => x.Sales),
                _ => string.IsNullOrWhiteSpace(keyword)
                    ? query.OrderByDescending(x => x.IsFeatured).ThenByDescending(x => x.CreatedAt)
                    : query.OrderByDescending(x => x.Title.Contains(keyword)).ThenByDescending(x => x.IsFeatured).ThenByDescending(x => x.Sales)
            };

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await ordered.CountAsync();
            var totalAvailable = hasCap ? await fullQuery.CountAsync() : total;
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);

            var items = await ordered
                .Skip((safePage - 1) * safePageSize)
                .Take(safePageSize)
                .ToListAsync();

            var cards = items.Select(x => ToResourceCardDto(
                x,
                false,
                false,
                GetInventoryAvailable(x),
                CalculatePriceForVip(x, vip),
                IsVipFree(x, vip),
                IsConsignment(x),
                purchasedIds.Contains(x.Id))).ToList();

            var suggestion = total == 0 && !string.IsNullOrWhiteSpace(keyword)
                ? await BuildSearchSuggestionAsync(db, keyword)
                : null;

            return Results.Ok(new
            {
                items = cards,
                total,
                totalAvailable,
                page = safePage,
                pageSize = safePageSize,
                totalPages,
                suggestion
            });
        });

        api.MapGet("/resources/by-slugs", async (string slugs, HttpContext context, AppDbContext db) =>
        {
            var slugList = slugs
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Take(100)
                .ToArray();

            if (slugList.Length == 0)
            {
                return Results.Ok(Array.Empty<object>());
            }

            var userId = context.User.Identity?.IsAuthenticated == true ? context.User.GetUserId() : 0;
            if (userId > 0 && await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted))
                return Results.Ok(Array.Empty<object>());
            var vip = userId > 0 ? await GetActiveVipAsync(db, userId) : null;
            var purchasedIds = await GetPurchasedResourceIdsAsync(db, userId);
            var items = await db.Resources
                .AsNoTracking()
                .Include(x => x.Category)
                .Where(x => x.IsActive && x.PublishedAt <= DateTime.UtcNow && slugList.Contains(x.Slug))
                .ToListAsync();

            return Results.Ok(items.Select(x => ToResourceCardDto(
                x,
                false,
                false,
                GetInventoryAvailable(x),
                CalculatePriceForVip(x, vip),
                IsVipFree(x, vip),
                IsConsignment(x),
                purchasedIds.Contains(x.Id))));
        });

        api.MapGet("/resources/options", async (string? search, AppDbContext db) =>
        {
            var now = DateTime.UtcNow;
            IQueryable<ResourceItem> query = db.Resources.AsNoTracking()
                .Where(x => x.IsActive && x.PublishedAt <= now);
            var keyword = search?.Trim() ?? string.Empty;
            if (keyword.Length > InputLimits.SearchKeyword) keyword = keyword[..InputLimits.SearchKeyword];
            if (!string.IsNullOrWhiteSpace(keyword))
            {
                query = query.Where(x => x.Title.Contains(keyword) || x.Summary.Contains(keyword) || x.Tags.Contains(keyword));
            }

            var items = await query
                .OrderByDescending(x => x.Sales)
                .ThenByDescending(x => x.CreatedAt)
                .Take(20)
                .Select(x => new { x.Id, x.Title, x.Slug })
                .ToListAsync();
            return Results.Ok(items);
        });

        api.MapGet("/resources/{slug}", async (string slug, HttpContext context, AppDbContext db) =>
        {
            var resource = await db.Resources.Include(x => x.Category)
                .FirstOrDefaultAsync(x => x.Slug == slug && x.IsActive && x.PublishedAt <= DateTime.UtcNow);
            if (resource is null)
            {
                var alias = await db.ResourceSlugAliases.AsNoTracking()
                    .FirstOrDefaultAsync(x => x.Slug == slug);
                if (alias is not null)
                {
                    resource = await db.Resources.Include(x => x.Category)
                        .FirstOrDefaultAsync(x => x.Id == alias.ResourceItemId
                            && x.IsActive
                            && x.PublishedAt <= DateTime.UtcNow);
                }
            }
            if (resource is null) return Results.NotFound();

            resource.Views += 1;
            await db.SaveChangesAsync();

            var userId = context.User.Identity?.IsAuthenticated == true ? context.User.GetUserId() : 0;
            var vip = userId > 0 ? await GetActiveVipAsync(db, userId) : null;
            var purchasedIds = userId > 0 ? await GetPurchasedResourceIdsAsync(db, userId) : new HashSet<int>();
            var isBanned = userId > 0 && await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted);
            var purchased = !isBanned && purchasedIds.Contains(resource.Id);
            var vipFree = IsVipFree(resource, vip);
            var vipClaimUsage = vip?.plan.IsLifetime == true && userId > 0
                ? await VipClaimQuota.GetUsageAsync(db, userId, DateTime.UtcNow, context.RequestAborted)
                : null;
            var unlocked = purchased;
            var comments = await db.Comments.Where(x => x.ResourceItemId == resource.Id && !x.IsHidden && x.ModerationStatus == ModerationStatus.Approved).OrderByDescending(x => x.CreatedAt).Take(100)
                .Join(db.Users, c => c.UserId, u => u.Id, (c, u) => new { c, u }).ToListAsync();
            var commentUserIds = comments.Select(x => x.u.Id).Distinct().ToArray();
            var commentVipUserIds = await GetActiveVipUserIdsAsync(db, commentUserIds);
            var ratings = comments.Where(x => x.c.Rating.HasValue).Select(x => x.c.Rating!.Value).ToList();
            var questions = await db.Questions.Where(x => x.ResourceItemId == resource.Id && x.IsPublic).OrderByDescending(x => x.CreatedAt).Take(100)
                .Join(db.Users, q => q.UserId, u => u.Id, (q, u) => new { q, u }).ToListAsync();
            var candidatePool = await db.Resources
                .AsNoTracking()
                .Include(x => x.Category)
                .Where(x => x.IsActive && x.PublishedAt <= DateTime.UtcNow && x.Id != resource.Id)
                .OrderByDescending(x => x.Sales)
                .ThenByDescending(x => x.CreatedAt)
                .Take(200)
                .ToListAsync();
            var candidateIds = candidatePool.Select(x => x.Id).ToArray();
            var ratingMap = candidateIds.Length == 0
                ? new Dictionary<int, ResourceRating>()
                : (await db.Comments
                    .AsNoTracking()
                    .Where(x => candidateIds.Contains(x.ResourceItemId) && !x.IsHidden && x.Rating != null)
                    .GroupBy(x => x.ResourceItemId)
                    .Select(g => new { Id = g.Key, Average = g.Average(x => x.Rating!.Value), Count = g.Count() })
                    .ToListAsync())
                    .ToDictionary(x => x.Id, x => new ResourceRating(x.Average, x.Count));
            var related = ResourceRecommender.Rank(resource, candidatePool, ratingMap, purchasedIds, 3);
            var price = CalculatePriceForVip(resource, vip);
            var inventoryAvailable = GetInventoryAvailable(resource);
            var deliveryGrant = purchased && userId > 0
                ? await GetOrCreateDeliveryGrantAsync(db, userId, resource, null)
                : null;
            var deliveryStatus = deliveryGrant is null ? null : GetDeliveryStatus(deliveryGrant);
            var canSelfReissue = deliveryGrant is not null
                && deliveryStatus != "available"
                && deliveryGrant.ReissueCount < 1;
            var delivery = deliveryGrant is null
                ? null
                : new
                {
                    status = deliveryStatus,
                    remainingOpenCount = deliveryGrant.RemainingOpenCount,
                    expiresAt = deliveryGrant.ExpiresAt,
                    firstOpenFree = deliveryGrant.LastOpenedAt is null,
                    graceActive = IsDeliveryGraceActive(deliveryGrant),
                    graceUntil = deliveryGrant.GraceUntil,
                    freeWithinMinutes = DeliveryGraceMinutes,
                    canOpen = deliveryStatus == "available",
                    canSelfReissue,
                    reissueCount = deliveryGrant.ReissueCount,
                    maxOpenCount = resource.DeliveryMaxOpenCount,
                    expireDays = resource.DeliveryExpireDays,
                    description = BuildDeliveryDescription(resource, deliveryGrant)
                };

            return Results.Ok(new
            {
                resource = new
                {
                    resource.Id,
                    resource.Title,
                    resource.Slug,
                    resource.Summary,
                    resource.Description,
                    resource.CoverImage,
                    resource.Version,
                    resource.Compatibility,
                    resource.Changelog,
                    resource.UpdatedAt,
                    fileList = SplitMultiValue(resource.FileList),
                    previewImages = SplitMultiValue(resource.PreviewImages),
                    resource.Price,
                    resource.MemberPrice,
                    seoTitle = string.IsNullOrWhiteSpace(resource.SeoTitle) ? null : resource.SeoTitle,
                    seoDescription = string.IsNullOrWhiteSpace(resource.SeoDescription) ? null : resource.SeoDescription,
                    focusKeyword = string.IsNullOrWhiteSpace(resource.FocusKeyword) ? null : resource.FocusKeyword,
                    faqItems = ParseResourceFaq(resource.FaqJson),
                    resource.IsFeatured,
                    resource.VipIncluded,
                    resource.DemoUrl,
                    tags = SplitTags(resource.Tags),
                    resource.Views,
                    resource.Sales,
                    category = resource.Category is null ? null : ToCategoryDto(resource.Category),
                    currentPrice = price,
                    purchased,
                    vipFree,
                    vipClaimable = vipFree && !purchased && !isBanned,
                    vipClaimQuota = vipClaimUsage is null ? null : ToVipClaimQuotaDto(vipClaimUsage),
                    isConsignment = IsConsignment(resource),
                    unlockedByVip = vipFree && !purchased && !isBanned,
                    unlocked = purchased,
                    canPurchase = !purchased && !isBanned,
                    restricted = isBanned,
                    inventory = new { capacity = resource.InventoryCapacity, available = inventoryAvailable },
                    delivery
                },
                rating = new
                {
                    count = ratings.Count,
                    average = ratings.Count == 0 ? 0 : Math.Round(ratings.Average(), 1)
                },
                comments = comments.Select(x => new
                {
                    x.c.Id,
                    x.c.Content,
                    x.c.Rating,
                    x.c.VerifiedPurchase,
                    FollowUpContent = x.c.FollowUpModerationStatus == ModerationStatus.Approved ? x.c.FollowUpContent : string.Empty,
                    FollowUpAt = x.c.FollowUpModerationStatus == ModerationStatus.Approved ? x.c.FollowUpAt : null,
                    x.c.CreatedAt,
                    isMine = userId > 0 && x.c.UserId == userId,
                    user = new
                    {
                        x.u.Name,
                        x.u.AvatarUrl,
                        x.u.Level,
                        avatarType = x.u.AvatarType.ToString(),
                        x.u.AvatarKey,
                        isVip = commentVipUserIds.Contains(x.u.Id),
                        avatarFrameKey = AvatarCatalog.ResolveFrameKey(x.u.AvatarFrameKey, x.u.Level, commentVipUserIds.Contains(x.u.Id))
                    }
                }),
                questions = questions.Select(x => new { x.q.Id, x.q.Content, x.q.Reply, x.q.CreatedAt, user = new { x.u.Name } }),
                related = related.Select(x => ToResourceCardDto(
                    x,
                    false,
                    false,
                    GetInventoryAvailable(x),
                    CalculatePriceForVip(x, vip),
                    IsVipFree(x, vip),
                    IsConsignment(x)))
            });
        });

        api.MapPost("/resources/{slug}/delivery-open", [Authorize] async (string slug, HttpContext context, AppDbContext db, IEventBus events) =>
        {
            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted))
                return Results.BadRequest(new { message = "账号封禁期间不能访问已购资源" });
            var resource = await db.Resources.FirstOrDefaultAsync(x => x.Slug == slug);
            if (resource is null) return Results.NotFound();
            var purchased = await HasPurchasedResourceAsync(db, userId, resource.Id);
            if (!purchased) return Results.BadRequest(new { message = "当前资源尚未购买或领取，无法打开网盘交付链接" });

            var grant = await GetOrCreateDeliveryGrantAsync(db, userId, resource, null);
            var now = DateTime.UtcNow;
            var nextGrace = now.AddMinutes(DeliveryGraceMinutes);
            var baseQuery = db.ResourceDeliveryGrants.Where(item =>
                item.Id == grant.Id
                && item.IsActive
                && item.ExpiresAt >= now);

            // Claiming is done with conditional UPDATE statements so multiple
            // API instances cannot spend the same open slot.
            var firstOpenFree = await baseQuery
                .Where(item => item.LastOpenedAt == null)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(item => item.GraceUntil, nextGrace)
                    .SetProperty(item => item.LastOpenedAt, now),
                    context.RequestAborted) > 0;

            var graceFree = false;
            var claimed = firstOpenFree;
            if (!claimed)
            {
                graceFree = await baseQuery
                    .Where(item => item.LastOpenedAt != null
                        && item.GraceUntil != null
                        && item.GraceUntil >= now)
                    .ExecuteUpdateAsync(
                        setters => setters.SetProperty(item => item.LastOpenedAt, now),
                        context.RequestAborted) > 0;
                claimed = graceFree;
            }

            if (!claimed)
            {
                claimed = await baseQuery
                    .Where(item => (item.GraceUntil == null || item.GraceUntil < now)
                        && item.RemainingOpenCount > 0)
                    .ExecuteUpdateAsync(
                        setters => setters
                            .SetProperty(item => item.RemainingOpenCount, item => item.RemainingOpenCount - 1)
                            .SetProperty(item => item.GraceUntil, nextGrace)
                            .SetProperty(item => item.LastOpenedAt, now),
                        context.RequestAborted) > 0;
            }

            await db.Entry(grant).ReloadAsync(context.RequestAborted);
            if (!claimed)
            {
                var status = GetDeliveryStatus(grant);
                if (status == "inactive")
                {
                    await RecordDeliveryOpenAsync(db, grant, context, "Failed", "当前交付已停用");
                    return Results.BadRequest(new { message = "当前交付已停用，请联系客服处理", code = "delivery_inactive" });
                }
                if (status == "expired")
                {
                    await RecordDeliveryOpenAsync(db, grant, context, "Failed", "当前交付已过期");
                    return Results.BadRequest(new { message = "当前交付已过期，可申请补发", code = "delivery_expired" });
                }
                await RecordDeliveryOpenAsync(db, grant, context, "Failed", "查看次数已用完");
                return Results.BadRequest(new { message = "查看次数已用完，可申请补发", code = "delivery_exhausted" });
            }

            if (firstOpenFree)
            {
                await events.PublishAsync(
                    NotificationEventTypes.DeliveryOpened,
                    new DeliveryOpenedNotification(userId, resource.Slug, resource.Title),
                    context.RequestAborted);
            }
            await RecordDeliveryOpenAsync(db, grant, context, "Success", "打开成功");
            return Results.Ok(new
            {
                panUrl = resource.PanUrl,
                extractionCode = resource.ExtractionCode,
                remainingOpenCount = grant.RemainingOpenCount,
                firstOpenFree,
                graceFree,
                freeReason = firstOpenFree ? "first" : graceFree ? "grace" : null,
                graceUntil = grant.GraceUntil,
                freeWithinMinutes = DeliveryGraceMinutes,
                expiresAt = grant.ExpiresAt,
                delivery = BuildDeliveryDescription(resource, grant)
            });
        });

        api.MapPost("/resources/{slug}/delivery-reissue", [Authorize] async (string slug, IConfiguration configuration, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted))
                return Results.BadRequest(new { message = "账号封禁期间不能申请补发" });
            var resource = await db.Resources.FirstOrDefaultAsync(x => x.Slug == slug);
            if (resource is null) return Results.NotFound();
            if (!await HasPurchasedResourceAsync(db, userId, resource.Id))
                return Results.BadRequest(new { message = "当前资源尚未购买或领取，无法申请补发" });

            var grant = await GetOrCreateDeliveryGrantAsync(db, userId, resource, null);
            var now = DateTime.UtcNow;
            var nextExpiry = now.AddDays(resource.DeliveryExpireDays);
            var reissued = await db.ResourceDeliveryGrants
                .Where(item => item.Id == grant.Id
                    && item.ReissueCount < 1
                    && (!item.IsActive
                        || item.ExpiresAt < now
                        || ((item.GraceUntil == null || item.GraceUntil < now) && item.RemainingOpenCount <= 0)))
                .ExecuteUpdateAsync(
                    setters => setters
                        .SetProperty(item => item.ExpiresAt, nextExpiry)
                        .SetProperty(item => item.RemainingOpenCount, resource.DeliveryMaxOpenCount)
                        .SetProperty(item => item.LastOpenedAt, (DateTime?)null)
                        .SetProperty(item => item.GraceUntil, (DateTime?)null)
                        .SetProperty(item => item.ReissueCount, item => item.ReissueCount + 1)
                        .SetProperty(item => item.IsActive, true)
                        .SetProperty(item => item.ReminderSentAt, (DateTime?)null),
                    context.RequestAborted);
            if (reissued > 0)
            {
                return Results.Ok(new
                {
                    mode = "reissued",
                    message = "已为你免费补发一次查看次数",
                    remainingOpenCount = resource.DeliveryMaxOpenCount,
                    expiresAt = nextExpiry
                });
            }

            await db.Entry(grant).ReloadAsync(context.RequestAborted);
            var status = GetDeliveryStatus(grant);
            if (status == "available")
                return Results.BadRequest(new { message = "当前交付仍可使用，无需补发" });

            var subject = $"交付补发：{resource.Title}";
            var existingTicket = await db.CustomerServiceTickets
                .Where(x => x.UserId == userId
                    && x.Subject == subject
                    && (x.Status == TicketStatus.Open || x.Status == TicketStatus.Processing))
                .OrderByDescending(x => x.CreatedAt)
                .FirstOrDefaultAsync();
            if (existingTicket is not null)
            {
                return Results.Ok(new
                {
                    mode = "ticket",
                    message = "补发申请已提交，客服会尽快处理",
                    ticketId = existingTicket.Id,
                    remainingOpenCount = grant.RemainingOpenCount,
                    expiresAt = grant.ExpiresAt
                });
            }

            var order = await db.Orders.Include(x => x.Items)
                .Where(x => x.UserId == userId
                    && x.Status == OrderStatus.Paid
                    && x.Items.Any(i => i.ResourceItemId == resource.Id))
                .OrderByDescending(x => x.PaidAt)
                .FirstOrDefaultAsync();
            var applicant = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == userId);
            var ticket = new CustomerServiceTicket
            {
                UserId = userId,
                OrderId = order?.Id,
                Subject = subject,
                Category = TicketCategory.AfterSales,
                Priority = TicketPriority.High,
                Status = TicketStatus.Open,
                Content = string.Join("\n", new[]
                {
                    $"资源：{resource.Title}",
                    $"资源标识：{resource.Slug}",
                    order is null ? string.Empty : $"关联订单：{order.OrderNo}",
                    $"当前状态：{status}",
                    $"剩余查看次数：{grant.RemainingOpenCount}",
                    $"有效期至：{grant.ExpiresAt:yyyy/MM/dd HH:mm}",
                    "用户已使用一次免费自助补发，请人工核实后补发交付次数。"
                }.Where(x => !string.IsNullOrWhiteSpace(x))),
                UpdatedAt = DateTime.UtcNow
            };
            db.CustomerServiceTickets.Add(ticket);
            db.Notices.Add(BuildAdminTaskNotice(
                configuration,
                "新的交付补发工单",
                $"{applicant?.Name ?? "用户"} 申请补发：{resource.Title}",
                string.Join("\n", new[]
                {
                    $"用户：{applicant?.Name ?? "用户"}（{applicant?.Email ?? "—"}）",
                    $"资源：{resource.Title}（{resource.Slug}）",
                    order is null ? string.Empty : $"关联订单：{order.OrderNo}",
                    $"当前交付状态：{status}",
                    "用户已使用一次免费自助补发，请人工核实后补发交付次数。"
                }.Where(x => !string.IsNullOrWhiteSpace(x))),
                "/tickets",
                "Ticket",
                ticket.Id,
                NoticeLevel.Warning));
            await db.SaveChangesAsync();
            return Results.Ok(new
            {
                mode = "ticket",
                message = "补发申请已提交，客服会尽快处理",
                ticketId = ticket.Id,
                remainingOpenCount = grant.RemainingOpenCount,
                expiresAt = grant.ExpiresAt
            });
        });

        api.MapGet("/questions", async (AppDbContext db) =>
        {
            var now = DateTime.UtcNow;
            var questions = await db.Questions.AsNoTracking()
                .Where(x => x.IsPublic)
                .OrderByDescending(x => x.CreatedAt)
                .Take(200)
                .ToListAsync();
            var resourceIds = questions
                .Where(x => x.ResourceItemId.HasValue)
                .Select(x => x.ResourceItemId!.Value)
                .Distinct()
                .ToArray();
            var resources = await db.Resources.AsNoTracking()
                .Where(x => resourceIds.Contains(x.Id) && x.IsActive && x.PublishedAt <= now)
                .Select(x => new { x.Id, x.Title, x.Slug })
                .ToDictionaryAsync(x => x.Id);
            var userIds = questions.Select(x => x.UserId).Distinct().ToArray();
            var users = await db.Users.AsNoTracking()
                .Where(x => userIds.Contains(x.Id))
                .Select(x => new { x.Id, x.Name })
                .ToDictionaryAsync(x => x.Id);

            return Results.Ok(questions.Select(q =>
            {
                resources.TryGetValue(q.ResourceItemId ?? 0, out var resource);
                users.TryGetValue(q.UserId, out var user);
                return new
                {
                    q.Id,
                    q.ResourceItemId,
                    q.Content,
                    q.Reply,
                    q.CreatedAt,
                    resource = resource is null ? null : new { resource.Id, resource.Title, resource.Slug },
                    user = user is null ? null : new { user.Name }
                };
            }));
        });

        api.MapPost("/questions", [Authorize] async (CreateQuestionRequest request, HttpContext context, AppDbContext db, ICacheService cache, IConfiguration configuration) =>
            await CreateQuestionAsync(request.ResourceId, request.Content, context, db, cache, configuration));

        api.MapPost("/resources/{resourceId:int}/questions", [Authorize] async (int resourceId, CreateResourceQuestionRequest request, HttpContext context, AppDbContext db, ICacheService cache, IConfiguration configuration) =>
            await CreateQuestionAsync(resourceId, request.Content, context, db, cache, configuration));

        api.MapGet("/resources/{id:int}/comments", async (int id, HttpContext context, AppDbContext db) =>
        {
            if (!await db.Resources.AnyAsync(x => x.Id == id && x.IsActive && x.PublishedAt <= DateTime.UtcNow)) return Results.NotFound();

            var viewerId = context.User.Identity?.IsAuthenticated == true ? context.User.GetUserId() : 0;
            var comments = await db.Comments
                .Where(x => x.ResourceItemId == id
                    && ((!x.IsHidden && x.ModerationStatus == ModerationStatus.Approved)
                        || (viewerId > 0 && x.UserId == viewerId && x.ModerationStatus == ModerationStatus.PendingReview)))
                .OrderByDescending(x => x.CreatedAt)
                .Take(200)
                .Join(db.Users, c => c.UserId, u => u.Id, (c, u) => new
                {
                    c.Id,
                    c.UserId,
                    c.Content,
                    c.Rating,
                    c.VerifiedPurchase,
                    c.FollowUpContent,
                    c.FollowUpModerationStatus,
                    c.FollowUpAt,
                    c.CreatedAt,
                    c.ModerationStatus,
                    c.ModerationReason,
                    UserName = u.Name,
                    UserAvatarUrl = u.AvatarUrl,
                    u.Level,
                    u.AvatarType,
                    u.AvatarKey,
                    u.AvatarFrameKey
                })
                .ToListAsync();
            var vipUserIds = await GetActiveVipUserIdsAsync(db, comments.Select(x => x.UserId).Distinct().ToArray());
            return Results.Ok(comments.Select(x =>
            {
                var isMine = viewerId > 0 && x.UserId == viewerId;
                var payload = new Dictionary<string, object?>
                {
                    ["id"] = x.Id,
                    ["content"] = x.Content,
                    ["rating"] = x.Rating,
                    ["verifiedPurchase"] = x.VerifiedPurchase,
                    ["followUpContent"] = x.FollowUpModerationStatus == ModerationStatus.Approved ? x.FollowUpContent : string.Empty,
                    ["followUpAt"] = x.FollowUpModerationStatus == ModerationStatus.Approved ? x.FollowUpAt : null,
                    ["createdAt"] = x.CreatedAt,
                    ["authorName"] = x.UserName,
                    ["authorAvatarUrl"] = x.UserAvatarUrl,
                    ["authorLevel"] = x.Level,
                    ["authorAvatarType"] = x.AvatarType.ToString(),
                    ["authorAvatarKey"] = x.AvatarKey,
                    ["authorIsVip"] = vipUserIds.Contains(x.UserId),
                    ["authorAvatarFrameKey"] = AvatarCatalog.ResolveFrameKey(x.AvatarFrameKey, x.Level, vipUserIds.Contains(x.UserId)),
                    ["isMine"] = isMine
                };
                if (isMine)
                {
                    payload["moderationReason"] = x.ModerationReason;
                    payload["pendingReview"] = x.ModerationStatus == ModerationStatus.PendingReview;
                }
                return payload;
            }));
        });

        api.MapPost("/resources/{id:int}/comments", [Authorize] async (int id, CreateCommentRequest request, HttpContext context, AppDbContext db, TextModerationService moderation, IConfiguration configuration) =>
        {
            if (!await db.Resources.AnyAsync(x => x.Id == id && x.IsActive && x.PublishedAt <= DateTime.UtcNow)) return Results.NotFound();
            var rawContent = request.Content?.Trim() ?? string.Empty;
            if (rawContent.Length == 0) return Results.BadRequest(new { message = "评论内容不能为空" });
            if (rawContent.Length > InputLimits.Comment) return Results.BadRequest(new { message = $"评论内容不能超过 {InputLimits.Comment} 字" });
            if (request.Rating is < 1 or > 5)
                return Results.BadRequest(new { message = "评分必须在 1 到 5 星之间" });

            var content = SanitizeCommentText(rawContent);
            if (content.Length == 0) return Results.BadRequest(new { message = "评论内容不能为空" });
            var requiresManualReview = ContainsMarkupOrLink(rawContent);

            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted))
                return Results.BadRequest(new { message = "账号封禁期间不能发表评论" });
            var purchased = await HasPurchasedResourceAsync(db, userId, id);
            if (request.Rating.HasValue && !purchased)
                return Results.BadRequest(new { message = "仅已购用户可以评分" });

            var now = DateTime.UtcNow;
            var cooldownSeconds = Math.Max(0, configuration.GetValue<int?>("Moderation:CommentCooldownSeconds") ?? 30);
            var maxPerDay = Math.Max(1, configuration.GetValue<int?>("Moderation:MaxCommentsPerDay") ?? 20);
            if (cooldownSeconds > 0 && await db.Comments.AnyAsync(
                    x => x.UserId == userId && x.CreatedAt > now.AddSeconds(-cooldownSeconds),
                    context.RequestAborted))
            {
                return Results.BadRequest(new { message = $"评论过于频繁，请 {cooldownSeconds} 秒后再试" });
            }
            if (await db.Comments.AnyAsync(
                    x => x.UserId == userId && x.Content == content && x.CreatedAt > now.AddHours(-24),
                    context.RequestAborted))
            {
                return Results.BadRequest(new { message = "请勿重复发布相同评论" });
            }
            if (await db.Comments.CountAsync(
                    x => x.UserId == userId && x.CreatedAt > now.AddDays(-1),
                    context.RequestAborted) >= maxPerDay)
            {
                return Results.BadRequest(new { message = "今日评论次数已达上限，请明天再试" });
            }

            var verdict = moderation.Moderate(content);
            var moderationStatus = requiresManualReview ? ModerationStatus.PendingReview : verdict.Status;
            var moderationReason = requiresManualReview
                ? "包含链接或 HTML 标签，已转人工复核"
                : verdict.Reason;
            var comment = new Comment
            {
                ResourceItemId = id,
                UserId = userId,
                Content = content,
                Rating = request.Rating,
                VerifiedPurchase = request.Rating.HasValue && purchased,
                ModerationStatus = moderationStatus,
                ModerationReason = moderationReason,
                IsHidden = moderationStatus != ModerationStatus.Approved
            };
            db.Comments.Add(comment);
            await db.SaveChangesAsync();
            return Results.Ok(new
            {
                commentId = comment.Id,
                message = moderationStatus == ModerationStatus.Approved ? "评论已发布" : "评论已提交，审核通过后展示",
                moderationStatus = moderationStatus.ToString(),
                moderationReason
            });
        });

        api.MapDelete("/resources/{id:int}/comments/{commentId:int}", [Authorize] async (int id, int commentId, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var comment = await db.Comments.FirstOrDefaultAsync(
                x => x.Id == commentId && x.ResourceItemId == id && x.UserId == userId,
                context.RequestAborted);
            if (comment is null) return Results.NotFound();
            db.Comments.Remove(comment);
            await db.SaveChangesAsync();
            return Results.Ok(new { success = true });
        });

        api.MapPost("/resources/{id:int}/comments/{commentId:int}/follow-up", [Authorize] async (int id, int commentId, FollowUpCommentRequest request, HttpContext context, AppDbContext db, TextModerationService moderation) =>
        {
            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted))
                return Results.BadRequest(new { message = "账号封禁期间不能发表追评" });
            var comment = await db.Comments.FirstOrDefaultAsync(x => x.Id == commentId && x.ResourceItemId == id);
            if (comment is null) return Results.NotFound();
            if (comment.UserId != userId) return Results.Forbid();
            if (string.IsNullOrWhiteSpace(request.Content)) return Results.BadRequest(new { message = "追评内容不能为空" });
            var rawFollowUp = request.Content.Trim();
            if (rawFollowUp.Length > InputLimits.Comment) return Results.BadRequest(new { message = $"追评内容不能超过 {InputLimits.Comment} 字" });
            var followUp = SanitizeCommentText(rawFollowUp);
            if (followUp.Length == 0) return Results.BadRequest(new { message = "追评内容不能为空" });
            var requiresManualReview = ContainsMarkupOrLink(rawFollowUp);

            var verdict = moderation.Moderate(followUp);
            var moderationStatus = requiresManualReview ? ModerationStatus.PendingReview : verdict.Status;
            var moderationReason = requiresManualReview
                ? "包含链接或 HTML 标签，已转人工复核"
                : verdict.Reason;
            comment.FollowUpContent = followUp;
            comment.FollowUpAt = DateTime.UtcNow;
            comment.FollowUpModerationStatus = moderationStatus;
            comment.FollowUpModerationReason = moderationReason;
            if (moderationStatus != ModerationStatus.Approved)
            {
                comment.ModerationStatus = ModerationStatus.PendingReview;
                comment.ModerationReason = $"追评：{moderationReason}";
                comment.IsHidden = true;
            }
            await db.SaveChangesAsync();
            return Results.Ok(new
            {
                comment.Id,
                followUpContent = moderationStatus == ModerationStatus.Approved ? comment.FollowUpContent : string.Empty,
                followUpAt = moderationStatus == ModerationStatus.Approved ? comment.FollowUpAt : null,
                moderationStatus = moderationStatus.ToString(),
                message = moderationStatus == ModerationStatus.Approved ? "追评已发布" : "追评已提交，审核通过后展示"
            });
        });

        api.MapPost("/resources/{id:int}/favorite", [Authorize] async (int id, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted))
                return Results.BadRequest(new { message = "账号封禁期间不能收藏资源" });
            var favorite = await db.Favorites.FirstOrDefaultAsync(x => x.UserId == userId && x.ResourceItemId == id);
            if (favorite is null)
            {
                db.Favorites.Add(new Favorite { UserId = userId, ResourceItemId = id });
                await db.SaveChangesAsync();
                return Results.Ok(new { favorited = true });
            }

            db.Favorites.Remove(favorite);
            await db.SaveChangesAsync();
            return Results.Ok(new { favorited = false });
        });
    }

    private static async Task<IResult> CreateQuestionAsync(
        int? resourceId,
        string? content,
        HttpContext context,
        AppDbContext db,
        ICacheService cache,
        IConfiguration configuration)
    {
        if (string.IsNullOrWhiteSpace(content)) return Results.BadRequest(new { message = "问题内容不能为空" });
        var questionContent = content.Trim();
        if (questionContent.Length > InputLimits.Question) return Results.BadRequest(new { message = $"问题内容不能超过 {InputLimits.Question} 字" });

        var linkedResourceId = resourceId is > 0 ? resourceId : null;
        if (linkedResourceId.HasValue
            && !await db.Resources.AnyAsync(x => x.Id == linkedResourceId.Value && x.IsActive && x.PublishedAt <= DateTime.UtcNow, context.RequestAborted))
            return Results.BadRequest(new { message = "关联资源不存在或已下架" });

        var questionUserId = context.User.GetUserId();
        if (await AccountStatusService.IsBannedAsync(db, questionUserId, context.RequestAborted))
            return Results.BadRequest(new { message = "账号封禁期间不能提问" });

        var questionCooldown = Math.Max(0, configuration.GetValue<int?>("Moderation:QuestionCooldownSeconds") ?? 60);
        var questionCooldownKey = $"question:cooldown:{questionUserId}";
        if (questionCooldown > 0 && cache.TryGet<byte>(questionCooldownKey, out _))
        {
            context.Response.Headers.RetryAfter = questionCooldown.ToString();
            return Results.Json(new
            {
                message = "提问过于频繁，请稍后再试",
                retryAfterSeconds = questionCooldown
            }, statusCode: StatusCodes.Status429TooManyRequests);
        }

        var question = new ResourceQuestion
        {
            ResourceItemId = linkedResourceId,
            Content = questionContent,
            UserId = questionUserId
        };
        db.Questions.Add(question);
        await db.SaveChangesAsync();
        if (questionCooldown > 0)
        {
            cache.Set(questionCooldownKey, (byte)1, TimeSpan.FromSeconds(questionCooldown));
        }
        return Results.Ok(new { message = "提问已提交，等待管理员回复" });
    }

    private static readonly Regex HtmlTagPattern = new("<[^>]+>", RegexOptions.Compiled);
    private static readonly Regex LinkPattern = new(@"(https?://|www\.)", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static string SanitizeCommentText(string value)
    {
        var decoded = WebUtility.HtmlDecode(WebUtility.HtmlDecode(value));
        var stripped = HtmlTagPattern.Replace(decoded, string.Empty);
        return stripped.Trim();
    }

    private static bool ContainsMarkupOrLink(string value)
        => HtmlTagPattern.IsMatch(value) || LinkPattern.IsMatch(value);

    private static async Task RecordDeliveryOpenAsync(AppDbContext db, ResourceDeliveryGrant grant, HttpContext context, string result, string message)
    {
        db.ResourceDeliveryOpenLogs.Add(new ResourceDeliveryOpenLog
        {
            GrantId = grant.Id,
            UserId = grant.UserId,
            ResourceItemId = grant.ResourceItemId,
            OrderId = grant.OrderId,
            Result = result,
            Message = message,
            IpAddress = context.Connection.RemoteIpAddress?.ToString() ?? string.Empty,
            UserAgent = context.Request.Headers.UserAgent.ToString(),
            CreatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync();
    }
}

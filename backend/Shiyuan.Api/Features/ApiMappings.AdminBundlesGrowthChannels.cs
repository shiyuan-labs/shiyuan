using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminBundlesGrowthChannelsApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/bundles", async (string? search, bool? isActive, int? page, int? pageSize, AppDbContext db) =>
        {
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var query = db.ResourceBundles.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Title.Contains(keyword) || x.Slug.Contains(keyword));
            }
            if (isActive.HasValue) query = query.Where(x => x.IsActive == isActive.Value);

            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var bundles = await query.OrderByDescending(x => x.IsFeatured).ThenBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt)
                .Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new
            {
                items = bundles.Select(x => ToBundleDto(x, true, false, x.Price, CalculateBundleSavings(x))),
                total,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            });
        });

        admin.MapPost("/bundles", async (AdminUpsertBundleRequest request, HttpContext context, AppDbContext db) =>
        {
            var validation = await ValidateBundleRequestAsync(db, request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var slugResult = await ResolveBundleSlugAsync(db, request.Slug);
            if (!slugResult.Success) return Results.BadRequest(new { message = slugResult.ErrorMessage });
            var bundle = new ResourceBundle();
            ApplyBundle(bundle, request, slugResult.Slug);
            db.ResourceBundles.Add(bundle);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "BundleCreated", "ResourceBundle", bundle.Id.ToString(), $"创建组合包：{bundle.Title}，价格={bundle.Price}，资源数={ParseBundleResourceIds(bundle.ResourceIds).Length}");
            return Results.Ok(ToBundleDto(bundle, true, false, bundle.Price, CalculateBundleSavings(bundle)));
        });

        admin.MapPut("/bundles/{id:int}", async (int id, AdminUpsertBundleRequest request, HttpContext context, AppDbContext db) =>
        {
            var bundle = await db.ResourceBundles.FindAsync(id);
            if (bundle is null) return Results.NotFound();
            var validation = await ValidateBundleRequestAsync(db, request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var slugResult = await ResolveBundleSlugAsync(db, request.Slug, id, bundle.Slug);
            if (!slugResult.Success) return Results.BadRequest(new { message = slugResult.ErrorMessage });
            var before = $"{bundle.Title}，价格={bundle.Price}，上架={bundle.IsActive}，资源数={ParseBundleResourceIds(bundle.ResourceIds).Length}";
            ApplyBundle(bundle, request, slugResult.Slug);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "BundleUpdated", "ResourceBundle", bundle.Id.ToString(), $"更新组合包；之前：{before}；之后：{bundle.Title}，价格={bundle.Price}，上架={bundle.IsActive}，资源数={ParseBundleResourceIds(bundle.ResourceIds).Length}");
            return Results.Ok(ToBundleDto(bundle, true, false, bundle.Price, CalculateBundleSavings(bundle)));
        });

        admin.MapDelete("/bundles/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            var bundle = await db.ResourceBundles.FindAsync(id);
            if (bundle is null) return Results.NotFound();
            var title = bundle.Title;
            db.ResourceBundles.Remove(bundle);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "BundleDeleted", "ResourceBundle", id.ToString(), $"删除组合包：{title}");
            return Results.Ok(new { deleted = true });
        });

        admin.MapGet("/payment-channels", async (string? search, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.PaymentChannels.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Name.Contains(keyword) || x.Code.Contains(keyword) || x.Provider.Contains(keyword));
            }
            var ordered = query.OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt);
            if (!page.HasValue && !pageSize.HasValue)
                return Results.Ok((await ordered.ToListAsync()).Select(x => ToPaymentChannelDto(x)));

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items = items.Select(x => ToPaymentChannelDto(x)), total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/payment-channels", async (AdminUpsertPaymentChannelRequest request, HttpContext context, AppDbContext db) =>
        {
            var validation = ValidatePaymentChannelRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            if (await db.PaymentChannels.AnyAsync(x => x.Code == request.Code.Trim().ToLowerInvariant())) return Results.BadRequest(new { message = "支付通道编码已存在" });
            var channel = new PaymentChannel();
            ApplyPaymentChannel(channel, request);
            db.PaymentChannels.Add(channel);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "PaymentChannelCreated", "PaymentChannel", channel.Id.ToString(), $"创建支付通道：{channel.Name} ({channel.Code})");
            return Results.Ok(ToPaymentChannelDto(channel));
        });

        admin.MapPut("/payment-channels/{id:int}", async (int id, AdminUpsertPaymentChannelRequest request, HttpContext context, AppDbContext db) =>
        {
            var channel = await db.PaymentChannels.FindAsync(id);
            if (channel is null) return Results.NotFound();
            var validation = ValidatePaymentChannelRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            if (await db.PaymentChannels.AnyAsync(x => x.Code == request.Code.Trim().ToLowerInvariant() && x.Id != id)) return Results.BadRequest(new { message = "支付通道编码已存在" });
            var before = $"{channel.Name} / {channel.Code} / active={channel.IsActive}";
            ApplyPaymentChannel(channel, request);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "PaymentChannelUpdated", "PaymentChannel", channel.Id.ToString(), $"更新支付通道；之前：{before}；之后：{channel.Name} / {channel.Code} / active={channel.IsActive}");
            return Results.Ok(ToPaymentChannelDto(channel));
        });

        admin.MapDelete("/payment-channels/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            var channel = await db.PaymentChannels.FindAsync(id);
            if (channel is null) return Results.NotFound();
            var name = channel.Name;
            db.PaymentChannels.Remove(channel);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "PaymentChannelDeleted", "PaymentChannel", id.ToString(), $"删除支付通道：{name}");
            return Results.Ok(new { deleted = true });
        });

        admin.MapGet("/notices", async (string? search, string? level, bool? isActive, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.Notices.AsNoTracking().Where(x => x.Kind == NoticeKind.Announcement);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Title.Contains(keyword) || x.Content.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(level) && Enum.TryParse<NoticeLevel>(level, true, out var noticeLevel))
                query = query.Where(x => x.Level == noticeLevel);
            if (isActive.HasValue) query = query.Where(x => x.IsActive == isActive.Value);
            var ordered = query.OrderByDescending(x => x.IsPinned).ThenBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt);
            if (!page.HasValue && !pageSize.HasValue)
                return Results.Ok((await ordered.ToListAsync()).Select(x => ToNoticeDto(x, false)));

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items = items.Select(x => ToNoticeDto(x, false)), total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/notices", async (AdminUpsertNoticeRequest request, AppDbContext db) =>
        {
            var validation = ValidateNoticeRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var notice = new Notice();
            ApplyNotice(notice, request);
            db.Notices.Add(notice);
            await db.SaveChangesAsync();
            return Results.Ok(ToNoticeDto(notice, false));
        });

        admin.MapPut("/notices/{id:int}", async (int id, AdminUpsertNoticeRequest request, AppDbContext db) =>
        {
            var notice = await db.Notices.FindAsync(id);
            if (notice is null) return Results.NotFound();
            var validation = ValidateNoticeRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            ApplyNotice(notice, request);
            await db.SaveChangesAsync();
            return Results.Ok(ToNoticeDto(notice, false));
        });

        admin.MapDelete("/notices/{id:int}", async (int id, AppDbContext db) =>
        {
            var notice = await db.Notices.FindAsync(id);
            if (notice is null) return Results.NotFound();
            var reads = await db.UserNoticeReads.Where(x => x.NoticeId == id).ToListAsync();
            if (reads.Count > 0) db.UserNoticeReads.RemoveRange(reads);
            db.Notices.Remove(notice);
            await db.SaveChangesAsync();
            return Results.Ok(new { deleted = true });
        });

    }
}

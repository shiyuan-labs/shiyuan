using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Moderation;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminCommentsApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/comments", async (
            string? search,
            int? resourceId,
            int? rating,
            bool? hidden,
            string? status,
            int? page,
            int? pageSize,
            AppDbContext db) =>
        {
            var query = from comment in db.Comments.AsNoTracking()
                        join user in db.Users on comment.UserId equals user.Id
                        join resource in db.Resources on comment.ResourceItemId equals resource.Id
                        join category in db.Categories on resource.CategoryId equals category.Id
                        select new
                        {
                            comment.Id,
                            comment.ResourceItemId,
                            resource.Slug,
                            ResourceTitle = resource.Title,
                            ResourceSummary = resource.Summary,
                            ResourceCoverImage = resource.CoverImage,
                            ResourcePrice = resource.Price,
                            ResourceMemberPrice = resource.MemberPrice,
                            ResourceTags = resource.Tags,
                            ResourceIsActive = resource.IsActive,
                            ResourceVipIncluded = resource.VipIncluded,
                            ResourceInventoryCapacity = resource.InventoryCapacity,
                            ResourceSales = resource.Sales,
                            ResourceCategoryId = resource.CategoryId,
                            ResourceCategoryName = category.Name,
                            ResourceCreatedAt = resource.CreatedAt,
                            comment.UserId,
                            UserName = user.Name,
                            UserEmail = user.Email,
                            comment.Content,
                            comment.Rating,
                            comment.VerifiedPurchase,
                            comment.FollowUpContent,
                            comment.FollowUpAt,
                            comment.FollowUpModerationStatus,
                            comment.FollowUpModerationReason,
                            comment.IsHidden,
                            comment.HiddenReason,
                            comment.HiddenAt,
                            ModerationStatus = comment.ModerationStatus.ToString(),
                            comment.ModerationReason,
                            comment.ModeratedAt,
                            comment.CreatedAt
                        };

            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Content.Contains(keyword)
                    || x.FollowUpContent.Contains(keyword)
                    || x.ResourceTitle.Contains(keyword)
                    || x.UserName.Contains(keyword)
                    || x.UserEmail.Contains(keyword));
            }
            if (resourceId.HasValue) query = query.Where(x => x.ResourceItemId == resourceId.Value);
            if (rating.HasValue) query = query.Where(x => x.Rating == rating.Value);
            if (hidden.HasValue) query = query.Where(x => x.IsHidden == hidden.Value);
            if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<ModerationStatus>(status, true, out var moderationStatus))
                query = query.Where(x => x.ModerationStatus == moderationStatus.ToString());

            var ordered = query.OrderByDescending(x => x.CreatedAt);
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(1, page ?? 1);
            var total = await ordered.CountAsync();
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items, total, page = safePage, pageSize = safePageSize });
        });

        admin.MapPut("/comments/{id:int}/visibility", async (int id, AdminCommentVisibilityRequest request, HttpContext context, AppDbContext db) =>
        {
            var comment = await db.Comments.FirstOrDefaultAsync(x => x.Id == id);
            if (comment is null) return Results.NotFound();
            if (comment.IsHidden == request.Hidden)
                return Results.Ok(new { comment.Id, comment.IsHidden, comment.HiddenReason, comment.HiddenAt });

            comment.IsHidden = request.Hidden;
            comment.HiddenAt = request.Hidden ? DateTime.UtcNow : null;
            comment.HiddenReason = request.Hidden ? (request.Reason?.Trim() ?? string.Empty) : string.Empty;
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(
                db,
                context,
                request.Hidden ? "CommentHidden" : "CommentRestored",
                "Comment",
                comment.Id.ToString(),
                request.Hidden
                    ? $"隐藏评论 #{comment.Id}，原因：{(string.IsNullOrWhiteSpace(request.Reason) ? "未填写" : request.Reason.Trim())}"
                    : $"恢复评论 #{comment.Id} 的公开展示");

            return Results.Ok(new { comment.Id, comment.IsHidden, comment.HiddenReason, comment.HiddenAt });
        });

        admin.MapPut("/comments/{id:int}/moderation", async (int id, AdminCommentModerationRequest request, HttpContext context, AppDbContext db) =>
        {
            if (!Enum.TryParse<ModerationStatus>(request.Status, true, out var status) || status == ModerationStatus.PendingReview)
                return Results.BadRequest(new { message = "审核状态无效" });
            var comment = await db.Comments.FirstOrDefaultAsync(x => x.Id == id);
            if (comment is null) return Results.NotFound();

            var reason = request.Reason?.Trim() ?? string.Empty;
            if (status == ModerationStatus.Rejected && string.IsNullOrWhiteSpace(reason))
                return Results.BadRequest(new { message = "驳回评论时必须填写原因" });

            var operatorUserId = context.User.GetUserId();
            comment.ModerationStatus = status;
            comment.ModerationReason = reason;
            comment.ModeratedAt = DateTime.UtcNow;
            comment.ModeratedByUserId = operatorUserId;
            comment.IsHidden = status != ModerationStatus.Approved;
            comment.HiddenAt = status == ModerationStatus.Approved ? null : DateTime.UtcNow;
            comment.HiddenReason = status == ModerationStatus.Approved ? string.Empty : reason;
            if (status == ModerationStatus.Approved && comment.FollowUpModerationStatus == ModerationStatus.PendingReview)
            {
                comment.FollowUpModerationStatus = ModerationStatus.Approved;
                comment.FollowUpModerationReason = string.Empty;
            }
            await db.SaveChangesAsync();

            await WriteAuditLogAsync(db, context,
                status == ModerationStatus.Approved ? "CommentApproved" : "CommentRejected",
                "Comment",
                comment.Id.ToString(),
                status == ModerationStatus.Approved
                    ? $"审核通过评论 #{comment.Id}"
                    : $"审核驳回评论 #{comment.Id}，原因：{reason}");

            if (status == ModerationStatus.Rejected)
            {
                await ModerationViolationService.RecordAsync(db, comment.UserId, "Comment", "Comment", comment.Id.ToString(), reason, operatorUserId, context.RequestAborted);
            }

            return Results.Ok(new
            {
                comment.Id,
                moderationStatus = comment.ModerationStatus.ToString(),
                comment.ModerationReason,
                comment.IsHidden,
                comment.ModeratedAt
            });
        });

        admin.MapDelete("/comments/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            var comment = await db.Comments.FirstOrDefaultAsync(x => x.Id == id);
            if (comment is null) return Results.NotFound();
            var summary = comment.Content.Length > 80 ? comment.Content[..80] : comment.Content;
            db.Comments.Remove(comment);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "CommentDeleted", "Comment", id.ToString(), $"删除评论 #{id}：{summary}");
            return Results.Ok(new { deleted = true });
        });
    }
}

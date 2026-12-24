using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Moderation;
using Shiyuan.Api.Platform.Storage;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminModerationApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/avatar-reviews", async (
            string? search,
            string? status,
            int? page,
            int? pageSize,
            AppDbContext db) =>
        {
            var query = db.Users.AsNoTracking()
                .Where(x => x.PendingAvatarUrl != "" || x.AvatarReviewStatus != ModerationStatus.Approved);
            if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<ModerationStatus>(status, true, out var reviewStatus))
                query = query.Where(x => x.AvatarReviewStatus == reviewStatus);
            else
                query = query.Where(x => x.AvatarReviewStatus == ModerationStatus.PendingReview);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Name.Contains(keyword) || x.Email.Contains(keyword));
            }

            var ordered = query.OrderByDescending(x => x.AvatarSubmittedAt).ThenByDescending(x => x.Id);
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(1, page ?? 1);
            var total = await ordered.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize)
                .Select(x => new
                {
                    x.Id,
                    x.Name,
                    x.Email,
                    avatarUrl = x.AvatarUrl,
                    pendingAvatarUrl = x.PendingAvatarUrl,
                    status = x.AvatarReviewStatus.ToString(),
                    reason = x.AvatarReviewReason,
                    submittedAt = x.AvatarSubmittedAt,
                    violationCount = x.ViolationCount,
                    banned = x.BannedAt != null
                })
                .ToListAsync();
            return Results.Ok(new { items, total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/avatar-reviews/{userId:int}/approve", async (int userId, HttpContext context, AppDbContext db, IStorageService storage) =>
        {
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == userId);
            if (user is null) return Results.NotFound();
            if (string.IsNullOrWhiteSpace(user.PendingAvatarUrl))
                return Results.BadRequest(new { message = "该用户没有待审核头像" });

            if (!string.Equals(user.AvatarUrl, user.PendingAvatarUrl, StringComparison.Ordinal))
                await DeleteStoredFileAsync(storage, user.AvatarUrl, context.RequestAborted);
            user.AvatarUrl = user.PendingAvatarUrl;
            user.AvatarType = UserAvatarType.Uploaded;
            user.AvatarKey = string.Empty;
            user.PendingAvatarUrl = string.Empty;
            user.PendingAvatarHash = string.Empty;
            user.AvatarReviewStatus = ModerationStatus.Approved;
            user.AvatarReviewReason = string.Empty;
            user.AvatarSubmittedAt = null;
            await db.SaveChangesAsync();
            db.Notices.Add(new Notice
            {
                Kind = NoticeKind.System,
                UserId = user.Id,
                Title = "头像审核通过",
                Summary = "你上传的头像已通过审核",
                Content = "你上传的头像已通过审核，现在会展示给其他用户。",
                LinkUrl = "/dashboard",
                Level = NoticeLevel.Success,
                TargetScope = "User",
                IsActive = true
            });
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "AvatarApproved", "User", user.Id.ToString(), $"审核通过用户头像：{user.Email}");
            return Results.Ok(new { success = true });
        });

        admin.MapPost("/avatar-reviews/{userId:int}/reject", async (int userId, AdminAvatarModerationRequest request, HttpContext context, AppDbContext db, IStorageService storage) =>
        {
            var reason = request.Reason?.Trim() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(reason)) return Results.BadRequest(new { message = "驳回头像时必须填写原因" });
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == userId);
            if (user is null) return Results.NotFound();
            if (user.AvatarReviewStatus != ModerationStatus.PendingReview)
                return Results.BadRequest(new { message = "该头像不在待审核状态" });

            var rejectedAvatarUrl = user.PendingAvatarUrl;
            user.AvatarReviewStatus = ModerationStatus.Rejected;
            user.AvatarReviewReason = reason;
            if (!string.IsNullOrWhiteSpace(user.PendingAvatarHash)
                && !await db.ImageHashBlocklist.AnyAsync(x => x.Hash == user.PendingAvatarHash))
            {
                db.ImageHashBlocklist.Add(new ImageHashBlocklist
                {
                    Hash = user.PendingAvatarHash,
                    Reason = reason
                });
            }
            await db.SaveChangesAsync();
            await DeleteStoredFileAsync(storage, rejectedAvatarUrl, context.RequestAborted);
            user.PendingAvatarUrl = string.Empty;
            user.PendingAvatarHash = string.Empty;
            user.AvatarSubmittedAt = null;
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "AvatarRejected", "User", user.Id.ToString(), $"驳回头像：{user.Email}，原因：{reason}");
            await ModerationViolationService.RecordAsync(db, user.Id, "Avatar", "Avatar", string.IsNullOrWhiteSpace(rejectedAvatarUrl) ? user.Id.ToString() : rejectedAvatarUrl, reason, context.User.GetUserId(), context.RequestAborted);
            return Results.Ok(new { success = true });
        });

        admin.MapGet("/unban-appeals", async (
            string? search,
            string? status,
            int? page,
            int? pageSize,
            AppDbContext db) =>
        {
            var query = from appeal in db.UnbanAppeals.AsNoTracking()
                        join user in db.Users on appeal.UserId equals user.Id
                        select new
                        {
                            appeal.Id,
                            appeal.UserId,
                            UserName = user.Name,
                            UserEmail = user.Email,
                            user.BannedAt,
                            user.BanReason,
                            user.ViolationCount,
                            appeal.RealName,
                            appeal.IdCardMasked,
                            appeal.AgreementVersion,
                            status = appeal.Status.ToString(),
                            appeal.ReviewNote,
                            appeal.CreatedAt,
                            appeal.ReviewedAt
                        };
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.UserName.Contains(keyword) || x.UserEmail.Contains(keyword) || x.RealName.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<UnbanAppealStatus>(status, true, out var appealStatus))
                query = query.Where(x => x.status == appealStatus.ToString());

            var ordered = query.OrderByDescending(x => x.CreatedAt);
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(1, page ?? 1);
            var total = await ordered.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items, total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPut("/unban-appeals/{id:int}", async (int id, AdminReviewUnbanAppealRequest request, HttpContext context, AppDbContext db) =>
        {
            if (!Enum.TryParse<UnbanAppealStatus>(request.Status, true, out var status) || status == UnbanAppealStatus.Pending)
                return Results.BadRequest(new { message = "审核状态无效" });
            var appeal = await db.UnbanAppeals.FirstOrDefaultAsync(x => x.Id == id);
            if (appeal is null) return Results.NotFound();
            if (appeal.Status != UnbanAppealStatus.Pending)
                return Results.BadRequest(new { message = "该申请已处理" });
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == appeal.UserId);
            if (user is null) return Results.NotFound();

            appeal.Status = status;
            appeal.ReviewNote = request.Note?.Trim() ?? string.Empty;
            appeal.ReviewedAt = DateTime.UtcNow;
            var operatorUserId = context.User.GetUserId();
            appeal.ReviewedByUserId = operatorUserId;
            var operatorName = await db.Users.AsNoTracking()
                .Where(x => x.Id == operatorUserId)
                .Select(x => x.Name)
                .FirstOrDefaultAsync() ?? "管理员";
            var adminNotice = await db.Notices.FirstOrDefaultAsync(x =>
                x.TargetScope == "Admin"
                && x.ReferenceType == "UnbanAppeal"
                && x.ReferenceId == appeal.Id
                && x.ProcessingStatus == "Pending");
            if (adminNotice is null)
            {
                // Backfill older admin notices that predate ReferenceType/ReferenceId.
                adminNotice = await db.Notices
                    .Where(x => x.TargetScope == "Admin"
                        && x.ProcessingStatus == "Pending"
                        && x.Title == "新的解封申请"
                        && x.Content.Contains(user.Email))
                    .OrderByDescending(x => x.Id)
                    .FirstOrDefaultAsync();
            }
            if (adminNotice is not null)
            {
                adminNotice.ProcessingStatus = "Processed";
                adminNotice.ProcessedBy = operatorName;
                adminNotice.ProcessResult = status == UnbanAppealStatus.Approved
                    ? $"已通过{(string.IsNullOrWhiteSpace(appeal.ReviewNote) ? string.Empty : $"：{appeal.ReviewNote}")}"
                    : $"已驳回{(string.IsNullOrWhiteSpace(appeal.ReviewNote) ? string.Empty : $"：{appeal.ReviewNote}")}";
                adminNotice.ProcessedAt = appeal.ReviewedAt;
                adminNotice.ReferenceType = "UnbanAppeal";
                adminNotice.ReferenceId = appeal.Id;
            }
            if (status == UnbanAppealStatus.Approved)
            {
                user.BannedAt = null;
                user.BanReason = string.Empty;
                user.ViolationCount = 0;
            }
            await db.SaveChangesAsync();
            db.Notices.Add(new Notice
            {
                Kind = NoticeKind.System,
                UserId = user.Id,
                Title = status == UnbanAppealStatus.Approved ? "解封申请已通过" : "解封申请未通过",
                Summary = status == UnbanAppealStatus.Approved ? "账号已恢复正常" : "解封申请审核结果",
                Content = status == UnbanAppealStatus.Approved
                    ? "你的解封申请已通过，账号已恢复正常，可以继续购买和访问已购资源。请遵守用户协议与内容规范。"
                    : $"你的解封申请未通过。{appeal.ReviewNote}",
                LinkUrl = "/dashboard",
                Level = status == UnbanAppealStatus.Approved ? NoticeLevel.Success : NoticeLevel.Warning,
                TargetScope = "User",
                IsActive = true
            });
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, status == UnbanAppealStatus.Approved ? "UnbanAppealApproved" : "UnbanAppealRejected", "UnbanAppeal", appeal.Id.ToString(), $"审核解封申请：{user.Email}，结果={status}，备注={appeal.ReviewNote}");
            return Results.Ok(new { success = true, status = status.ToString() });
        });
    }
}

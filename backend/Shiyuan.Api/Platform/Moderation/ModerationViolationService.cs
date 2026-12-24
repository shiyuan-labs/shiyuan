using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Moderation;

public static class ModerationViolationService
{
    public const int AutoBanThreshold = 3;

    public static async Task<UserViolation?> RecordAsync(
        AppDbContext db,
        int userId,
        string type,
        string targetType,
        string targetId,
        string reason,
        int? operatorUserId,
        CancellationToken cancellationToken = default)
    {
        var user = await db.Users.FirstOrDefaultAsync(x => x.Id == userId, cancellationToken);
        if (user is null) return null;

        var exists = await db.UserViolations.AnyAsync(
            x => x.UserId == userId && x.TargetType == targetType && x.TargetId == targetId,
            cancellationToken);
        if (exists) return null;

        user.ViolationCount += 1;
        var violation = new UserViolation
        {
            UserId = userId,
            Type = type,
            TargetType = targetType,
            TargetId = targetId,
            Reason = reason.Trim(),
            ViolationNumber = user.ViolationCount,
            OperatorUserId = operatorUserId
        };
        db.UserViolations.Add(violation);

        db.Notices.Add(new Notice
        {
            Kind = NoticeKind.System,
            UserId = userId,
            Title = "违规警告",
            Summary = $"账号收到第 {user.ViolationCount} 次违规警告",
            Content = $"你的{TypeLabel(type)}经人工审核被判定违规，原因：{reason.Trim()}。累计 {user.ViolationCount}/{AutoBanThreshold} 次违规将自动封禁账号。封禁后仅可浏览内容，已购买资源不可访问，且不能继续购买。",
            LinkUrl = "/dashboard",
            Level = NoticeLevel.Warning,
            TargetScope = "User",
            IsActive = true
        });

        if (user.ViolationCount >= AutoBanThreshold && user.BannedAt is null)
        {
            user.BannedAt = DateTime.UtcNow;
            user.BanReason = $"累计 {AutoBanThreshold} 次违规，系统自动封禁";
            db.Notices.Add(new Notice
            {
                Kind = NoticeKind.System,
                UserId = userId,
                Title = "账号已被封禁",
                Summary = "累计三次违规，账号已自动封禁",
                Content = "你的账号因累计三次违规已被封禁。封禁期间仅可浏览内容，已购买资源不可访问，也不能继续购买资源。你可以在个人中心提交一次解封申请，填写真实姓名、身份证号并签署保证协议。",
                LinkUrl = "/account/unban",
                Level = NoticeLevel.Warning,
                TargetScope = "User",
                IsActive = true
            });
        }

        await db.SaveChangesAsync(cancellationToken);
        return violation;
    }

    private static string TypeLabel(string type) => type switch
    {
        "Avatar" => "头像",
        "Comment" => "评论",
        _ => "内容"
    };
}

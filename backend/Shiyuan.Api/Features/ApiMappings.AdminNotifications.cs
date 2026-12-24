using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static Notice BuildAdminTaskNotice(
        IConfiguration configuration,
        string title,
        string summary,
        string content,
        string path,
        string referenceType,
        int? referenceId,
        NoticeLevel level = NoticeLevel.Info)
    {
        return new Notice
        {
            Kind = NoticeKind.System,
            Title = title,
            Summary = summary,
            Content = content,
            LinkUrl = BuildAdminBaseUrl(configuration) + path,
            Level = level,
            TargetScope = "Admin",
            ProcessingStatus = "Pending",
            ReferenceType = referenceType,
            ReferenceId = referenceId,
            IsActive = true
        };
    }

    private static async Task MarkAdminTaskProcessedAsync(
        AppDbContext db,
        string referenceType,
        int? referenceId,
        string processedBy,
        string processResult,
        DateTime? processedAt = null)
    {
        if (!referenceId.HasValue)
        {
            return;
        }

        var notice = await db.Notices.FirstOrDefaultAsync(x =>
            x.TargetScope == "Admin"
            && x.ReferenceType == referenceType
            && x.ReferenceId == referenceId
            && x.ProcessingStatus == "Pending");
        if (notice is null)
        {
            return;
        }

        notice.ProcessingStatus = "Processed";
        notice.ProcessedBy = processedBy;
        notice.ProcessResult = processResult.Length > 500 ? processResult[..500] : processResult;
        notice.ProcessedAt = processedAt ?? DateTime.UtcNow;
    }

    private static async Task<string> GetOperatorNameAsync(AppDbContext db, HttpContext context)
    {
        var userId = context.User.GetUserId();
        if (userId > 0)
        {
            var name = await db.Users.AsNoTracking()
                .Where(x => x.Id == userId)
                .Select(x => x.Name)
                .FirstOrDefaultAsync();
            if (!string.IsNullOrWhiteSpace(name))
            {
                return name;
            }
        }

        return string.IsNullOrWhiteSpace(context.User.Identity?.Name)
            ? "管理员"
            : context.User.Identity!.Name!;
    }
}

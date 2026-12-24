using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Moderation;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private const string UnbanAgreementVersion = "2026-11-01";

    private static void MapAccountUnbanApi(RouteGroupBuilder account)
    {
        account.MapGet("/unban", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == userId);
            if (user is null) return Results.NotFound();
            var appeal = await db.UnbanAppeals.AsNoTracking()
                .Where(x => x.UserId == userId)
                .OrderByDescending(x => x.Id)
                .FirstOrDefaultAsync();
            return Results.Ok(new
            {
                banned = user.BannedAt.HasValue,
                banReason = user.BanReason,
                violationCount = user.ViolationCount,
                canAppeal = user.BannedAt.HasValue && appeal is null,
                agreementVersion = UnbanAgreementVersion,
                appeal = appeal is null ? null : new
                {
                    appeal.Id,
                    status = appeal.Status.ToString(),
                    appeal.RealName,
                    appeal.IdCardMasked,
                    appeal.ReviewNote,
                    appeal.CreatedAt,
                    appeal.ReviewedAt
                }
            });
        });

        account.MapPost("/unban-appeal", async (UnbanAppealRequest request, HttpContext context, AppDbContext db, IConfiguration configuration) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == userId);
            if (user is null) return Results.NotFound();
            if (!user.BannedAt.HasValue)
                return Results.BadRequest(new { message = "当前账号未被封禁，无需申请解封" });
            if (!request.AcceptedAgreement)
                return Results.BadRequest(new { message = "请先阅读并同意解封保证协议" });

            var realName = request.RealName?.Trim() ?? string.Empty;
            if (!Regex.IsMatch(realName, @"^[\p{L}·\s]{2,30}$"))
                return Results.BadRequest(new { message = "请输入 2-30 个字的真实姓名" });
            if (!IdCardValidator.TryNormalize(request.IdCardNumber, out var idCard, out var idError))
                return Results.BadRequest(new { message = idError });
            if (await db.UnbanAppeals.AnyAsync(x => x.UserId == userId))
                return Results.BadRequest(new { message = "每个账号仅支持一次解封申请" });

            var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(idCard))).ToLowerInvariant();
            var appeal = new UnbanAppeal
            {
                UserId = userId,
                RealName = realName,
                IdCardHash = hash,
                IdCardMasked = IdCardValidator.Mask(idCard),
                AgreementVersion = UnbanAgreementVersion,
                Status = UnbanAppealStatus.Pending
            };
            db.UnbanAppeals.Add(appeal);
            await db.SaveChangesAsync();
            db.Notices.Add(new Notice
            {
                Kind = NoticeKind.System,
                Title = "新的解封申请",
                Summary = $"{user.Name} 提交了解封申请",
                Content = $"用户 {user.Name}（{user.Email}）提交了解封申请，真实姓名：{realName}，身份证号：{appeal.IdCardMasked}。请前往后台审核。",
                LinkUrl = BuildAdminBaseUrl(configuration) + "/unban-appeals",
                Level = NoticeLevel.Info,
                TargetScope = "Admin",
                ProcessingStatus = "Pending",
                ReferenceType = "UnbanAppeal",
                ReferenceId = appeal.Id,
                IsActive = true
            });
            await db.SaveChangesAsync();
            return Results.Ok(new
            {
                message = "解封申请已提交，请等待人工审核",
                appeal.Id,
                status = appeal.Status.ToString(),
                appeal.IdCardMasked
            });
        });
    }
    private static string BuildAdminBaseUrl(IConfiguration configuration)
    {
        var configured = configuration["Admin:BaseUrl"]?.Trim();
        return string.IsNullOrWhiteSpace(configured) ? "http://127.0.0.1:8082" : configured.TrimEnd('/');
    }

}

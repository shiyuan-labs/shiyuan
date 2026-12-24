using System.Net.Mail;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Cache;
using Shiyuan.Api.Platform.Verification;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAuthVerificationApi(RouteGroupBuilder auth)
    {
        auth.MapPost("/admin-verification-code", async (
            VerificationCodeRequest request,
            VerificationCodeService service,
            IOptions<VerificationCodeOptions> options,
            AppDbContext db,
            CancellationToken cancellationToken) =>
        {
            var email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty;
            if (email.Length > InputLimits.Email) return Results.BadRequest(new { message = "邮箱地址过长" });
            if (!IsValidEmail(email))
            {
                return Results.BadRequest(new { message = "请输入有效的管理员邮箱" });
            }

            var adminExists = await db.Users.AnyAsync(x => x.Email == email && x.Role == UserRole.Admin && x.DisabledAt == null, cancellationToken);
            if (!adminExists)
            {
                // Keep the response indistinguishable from an existing admin.
                return Results.Ok(new { sent = true, expiresInSeconds = 600, cooldownSeconds = 60, devCode = (string?)null });
            }

            // Admin second-factor codes are rate-limited per destination.
            var result = await service.IssueAsync("admin_login", email, cancellationToken, cooldownSeconds: 60);
            if (!result.Success)
            {
                return Results.Json(new { message = result.Error, retryAfterSeconds = result.RetryAfterSeconds }, statusCode: StatusCodes.Status429TooManyRequests);
            }

            return Results.Ok(new
            {
                sent = true,
                expiresInSeconds = result.ExpiresInSeconds,
                cooldownSeconds = 0,
                devCode = options.Value.RevealCode ? result.Code : null
            });
        });

        auth.MapPost("/login-verification-code", async (
            VerificationCodeRequest request,
            VerificationCodeService service,
            IOptions<VerificationCodeOptions> options,
            AppDbContext db,
            CancellationToken cancellationToken) =>
        {
            var email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty;
            if (email.Length > InputLimits.Email) return Results.BadRequest(new { message = "邮箱地址过长" });
            if (!IsValidEmail(email))
            {
                return Results.BadRequest(new { message = "请输入有效的邮箱地址" });
            }

            var loginUser = await db.Users.AsNoTracking().FirstOrDefaultAsync(
                x => x.Email == email && x.DisabledAt == null,
                cancellationToken);
            if (loginUser is null)
            {
                return Results.BadRequest(new { message = "该邮箱尚未注册或账号不可用" });
            }

            if (IsEmailLoginLimitReached(loginUser))
            {
                return Results.BadRequest(new { message = EmailLoginLimitMessage });
            }

            var result = await service.IssueAsync("login", email, cancellationToken);
            if (!result.Success)
            {
                return Results.Json(new
                {
                    message = result.Error,
                    retryAfterSeconds = result.RetryAfterSeconds
                }, statusCode: StatusCodes.Status429TooManyRequests);
            }

            return Results.Ok(new
            {
                sent = true,
                expiresInSeconds = result.ExpiresInSeconds,
                cooldownSeconds = result.CooldownSeconds,
                devCode = options.Value.RevealCode ? result.Code : null
            });
        });

        auth.MapPost("/verification-code", async (
            VerificationCodeRequest request,
            VerificationCodeService service,
            IOptions<VerificationCodeOptions> options,
            HttpContext context,
            ICacheService cache,
            IConfiguration configuration,
            CancellationToken cancellationToken) =>
        {
            var email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty;
            if (email.Length > InputLimits.Email) return Results.BadRequest(new { message = "邮箱地址过长" });
            if (!IsValidEmail(email))
            {
                return Results.BadRequest(new { message = "请输入有效的邮箱地址" });
            }

            var publicDailyLimit = Math.Max(1, configuration.GetValue<int?>("Verification:PublicDailyLimit") ?? 500);
            var ipAddress = context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
            var quotaKey = $"verification:public:{ipAddress}:{DateTime.UtcNow:yyyyMMdd}";
            cache.TryGet<int>(quotaKey, out var usedToday);
            if (usedToday >= publicDailyLimit)
            {
                return Results.Json(new { message = "今日验证码请求次数已达上限，请明天再试" }, statusCode: StatusCodes.Status429TooManyRequests);
            }

            var result = await service.IssueAsync(
                string.IsNullOrWhiteSpace(request.Purpose) ? "register" : request.Purpose,
                email,
                cancellationToken);

            if (!result.Success)
            {
                return Results.Json(new
                {
                    message = result.Error,
                    retryAfterSeconds = result.RetryAfterSeconds
                }, statusCode: StatusCodes.Status429TooManyRequests);
            }

            cache.Set(quotaKey, usedToday + 1, TimeSpan.FromDays(1));
            return Results.Ok(new
            {
                sent = true,
                expiresInSeconds = result.ExpiresInSeconds,
                cooldownSeconds = result.CooldownSeconds,
                // No email provider yet. Remove this field once a real sender is active.
                devCode = options.Value.RevealCode ? result.Code : null
            });
        });
    }

    private static bool IsValidEmail(string email)
        => !string.IsNullOrWhiteSpace(email) && MailAddress.TryCreate(email, out _);
}

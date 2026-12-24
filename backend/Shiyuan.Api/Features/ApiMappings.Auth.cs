using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Moderation;
using Shiyuan.Api.Platform.Verification;
using Shiyuan.Api.Platform.Security;
using Shiyuan.Api.Platform.Geo;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static readonly string[] DefaultAvatarPaths =
    [
        "/avatars/builtin/anime-cat.svg",
        "/avatars/builtin/anime-dog.svg",
        "/avatars/builtin/anime-female-cool.svg",
        "/avatars/builtin/anime-female-sweet.svg",
        "/avatars/builtin/anime-fox.svg",
        "/avatars/builtin/anime-male-cool.svg",
        "/avatars/builtin/anime-male-gentle.svg",
        "/avatars/builtin/anime-neutral.svg",
        "/avatars/builtin/pixel-cat.svg",
        "/avatars/builtin/pixel-dog.svg",
        "/avatars/builtin/pixel-female-green.svg",
        "/avatars/builtin/pixel-female-pink.svg",
        "/avatars/builtin/pixel-male-blue.svg",
        "/avatars/builtin/pixel-male-red.svg",
        "/avatars/builtin/pixel-panda.svg",
        "/avatars/builtin/pixel-penguin.svg"
    ];

    private static string DefaultAvatarFor(string nickname)
    {
        uint hash = 2166136261;
        foreach (var character in nickname)
        {
            hash ^= character;
            hash *= 16777619;
        }
        return DefaultAvatarPaths[hash % (uint)DefaultAvatarPaths.Length];
    }

    private static void MapAuthApi(RouteGroupBuilder auth)
    {
        auth.MapPost("/captcha", (CaptchaChallengeRequest request, HttpContext context, CaptchaService captcha) =>
        {
            if ((request.Scope?.Trim().Length ?? 0) > InputLimits.CaptchaScope || (request.Account?.Trim().Length ?? 0) > InputLimits.CaptchaAccount)
                return Results.BadRequest(new { message = "验证码参数过长" });
            var challenge = captcha.CreateChallenge(
                request.Scope ?? "login",
                request.Account ?? string.Empty,
                context.Connection.RemoteIpAddress?.ToString() ?? string.Empty);
            return challenge is null
                ? Results.Ok(new { enabled = false })
                : Results.Ok(challenge);
        });

        auth.MapPost("/register", async (
            RegisterRequest request,
            HttpContext context,
            AppDbContext db,
            PasswordService passwordService,
            JwtTokenService jwt,
            VerificationCodeService verificationCodes,
            GeoIpLookupService geoIp,
            TextModerationService moderation,
            CaptchaService captcha,
            IConfiguration configuration,
            CancellationToken cancellationToken) =>
        {
            if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Password) || string.IsNullOrWhiteSpace(request.Name))
                return Results.BadRequest(new { message = "请填写完整注册信息" });
            if (request.Email.Trim().Length > InputLimits.Email)
                return Results.BadRequest(new { message = "邮箱地址过长" });
            var passwordError = PasswordPolicy.Validate(request.Password);
            if (passwordError is not null)
                return Results.BadRequest(new { message = passwordError });
            if (!request.AcceptedTerms)
                return Results.BadRequest(new { message = "请先阅读并同意用户协议和隐私政策" });

            if (!captcha.VerifyAndConsume(
                    request.CaptchaChallengeId,
                    request.CaptchaAnswer,
                    "register",
                    request.Email,
                    context.Connection.RemoteIpAddress?.ToString() ?? string.Empty,
                    out var captchaError))
            {
                return Results.BadRequest(new { message = captchaError, captchaRequired = true });
            }

            var nickname = request.Name.Trim();
            var nicknameError = NicknamePolicy.Validate(nickname);
            if (nicknameError is not null)
                return Results.BadRequest(new { message = nicknameError });

            var nicknameVerdict = moderation.Moderate(nickname);
            if (nicknameVerdict.Status != ModerationStatus.Approved)
                return Results.BadRequest(new { message = "昵称包含违规内容，请修改后重试" });

            var email = request.Email.Trim().ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(request.VerificationCode))
                return Results.BadRequest(new { message = "请输入邮箱验证码" });

            var verification = await verificationCodes.VerifyAsync("register", email, request.VerificationCode, cancellationToken);
            if (!verification.Success)
                return Results.BadRequest(new { message = verification.Error, attemptsRemaining = verification.AttemptsRemaining });

            if (await db.Users.AnyAsync(x => x.Email == email))
                return Results.BadRequest(new { message = "邮箱已存在" });

            var ipAddress = context.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
            var userAgent = TrimTo(context.Request.Headers.UserAgent.ToString(), 500);
            var ipCountry = await geoIp.ResolveCountryAsync(ipAddress, context, cancellationToken);
            var registrationBonus = configuration.GetValue<decimal?>("Wallet:RegistrationBonus") ?? 0m;
            var user = new User
            {
                Name = nickname,
                Email = email,
                PasswordHash = passwordService.Hash(request.Password),
                WalletBalance = registrationBonus,
                CheckInCoinBalance = 0m,
                AvatarUrl = DefaultAvatarFor(nickname),
                TermsAcceptedAt = DateTime.UtcNow,
                RegistrationIp = ipAddress,
                RegistrationCountry = ipCountry,
                RegistrationDevice = DetectDeviceModel(userAgent),
                RegistrationUserAgent = userAgent,
                LastLoginAt = DateTime.UtcNow,
                LastLoginIp = ipAddress,
                LastLoginCountry = ipCountry,
                LastLoginDevice = DetectDeviceModel(userAgent),
                LastLoginUserAgent = userAgent
            };
            db.Users.Add(user);
            await db.SaveChangesAsync();
            if (registrationBonus > 0m)
            {
                db.WalletTransactions.Add(new WalletTransaction
                {
                    UserId = user.Id,
                    Amount = registrationBonus,
                    BalanceAfter = registrationBonus,
                    CheckInCoinAmount = 0m,
                    CheckInCoinBalanceAfter = 0m,
                    Type = WalletTransactionType.AdminAdjustment,
                    ReferenceType = "RegistrationBonus",
                    ReferenceId = user.Id.ToString(),
                    IdempotencyKey = $"registration-bonus:{user.Id}",
                    Note = "注册赠送星币"
                });
                await db.SaveChangesAsync();
            }
            return await CompleteLoginAsync(db, jwt, geoIp, context, user, adminPortalVerified: false, cancellationToken);
        });

        auth.MapPost("/password-reset/confirm", async (
            PasswordResetConfirmRequest request,
            AppDbContext db,
            PasswordService passwordService,
            VerificationCodeService verificationCodes,
            CancellationToken cancellationToken) =>
        {
            var email = request.Email.Trim().ToLowerInvariant();
            if (email.Length > InputLimits.Email) return Results.BadRequest(new { message = "邮箱地址过长" });
            var passwordError = PasswordPolicy.Validate(request.NewPassword);
            if (passwordError is not null)
                return Results.BadRequest(new { message = passwordError });

            var verification = await verificationCodes.VerifyAsync("reset", email, request.VerificationCode, cancellationToken);
            if (!verification.Success)
                return Results.BadRequest(new { message = verification.Error, attemptsRemaining = verification.AttemptsRemaining });

            var user = await db.Users.FirstOrDefaultAsync(x => x.Email == email, cancellationToken);
            if (user is null)
                return Results.BadRequest(new { message = "邮箱或验证码不正确" });

            user.PasswordHash = passwordService.Hash(request.NewPassword);
            user.TokenVersion += 1;
            user.FailedLoginAttempts = 0;
            user.LockedUntil = null;
            await UserSessionRevocation.RevokeAllAsync(db, user.Id, cancellationToken);
            await db.SaveChangesAsync(cancellationToken);
            return Results.Ok(new { message = "密码已重置，请重新登录" });
        });

        auth.MapPost("/login", async (
            LoginRequest request,
            HttpContext context,
            AppDbContext db,
            PasswordService passwordService,
            JwtTokenService jwt,
            VerificationCodeService verificationCodes,
            CaptchaService captcha,
            SecurityAlertService alerts,
            IConfiguration configuration,
            GeoIpLookupService geoIp,
            CancellationToken cancellationToken) =>
            await LoginAsync(request, context, db, passwordService, jwt, verificationCodes, captcha, alerts, configuration, geoIp, adminPortal: false, cancellationToken));

        auth.MapPost("/admin-login", async (
            LoginRequest request,
            HttpContext context,
            AppDbContext db,
            PasswordService passwordService,
            JwtTokenService jwt,
            VerificationCodeService verificationCodes,
            CaptchaService captcha,
            SecurityAlertService alerts,
            IConfiguration configuration,
            GeoIpLookupService geoIp,
            CancellationToken cancellationToken) =>
            await LoginAsync(request, context, db, passwordService, jwt, verificationCodes, captcha, alerts, configuration, geoIp, adminPortal: true, cancellationToken));

        auth.MapPost("/login-with-code", async (
            LoginWithCodeRequest request,
            HttpContext context,
            AppDbContext db,
            JwtTokenService jwt,
            VerificationCodeService verificationCodes,
            CaptchaService captcha,
            GeoIpLookupService geoIp,
            CancellationToken cancellationToken) =>
        {
            var email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty;
            if (!IsValidEmail(email) || string.IsNullOrWhiteSpace(request.VerificationCode))
            {
                return Results.BadRequest(new { message = "请输入邮箱和验证码" });
            }

            var user = await db.Users.FirstOrDefaultAsync(x => x.Email == email, cancellationToken);
            if (user is null || user.DisabledAt.HasValue)
            {
                return Results.BadRequest(new { message = "邮箱或验证码不正确" });
            }

            if (user.LockedUntil.HasValue && user.LockedUntil > DateTime.UtcNow)
            {
                return Results.Json(
                    new { message = $"账号已被锁定，请于 {user.LockedUntil.Value.ToLocalTime():yyyy-MM-dd HH:mm} 后再试" },
                    statusCode: StatusCodes.Status423Locked);
            }

            if (IsEmailLoginLimitReached(user))
            {
                return Results.BadRequest(new { message = EmailLoginLimitMessage });
            }

            var codeIpAddress = context.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
            if (captcha.IsRequired("login", email, codeIpAddress)
                && !captcha.VerifyAndConsume(
                    request.CaptchaChallengeId,
                    request.CaptchaAnswer,
                    "login",
                    email,
                    codeIpAddress,
                    out var codeCaptchaError))
            {
                return Results.BadRequest(new { message = codeCaptchaError, captchaRequired = true });
            }

            var verification = await verificationCodes.VerifyAsync("login", email, request.VerificationCode, cancellationToken);
            if (!verification.Success)
            {
                return Results.BadRequest(new
                {
                    message = verification.Error,
                    attemptsRemaining = verification.AttemptsRemaining
                });
            }

            if (!await ConsumeEmailLoginAsync(db, user, cancellationToken))
            {
                return Results.BadRequest(new { message = EmailLoginLimitMessage });
            }

            captcha.ClearRequired("login", email, codeIpAddress);
            return await CompleteLoginAsync(db, jwt, geoIp, context, user, adminPortalVerified: false, cancellationToken);
        });

        auth.MapPost("/logout", async (string? scope, HttpContext context, AppDbContext db, CancellationToken cancellationToken) =>
        {
            var normalizedScope = scope?.Trim().ToLowerInvariant();
            if (normalizedScope is "user" or "admin")
            {
                await RevokeSessionAsync(context, db, normalizedScope == "admin", cancellationToken);
            }
            else
            {
                await RevokeSessionAsync(context, db, adminPortal: false, cancellationToken);
                await RevokeSessionAsync(context, db, adminPortal: true, cancellationToken);
            }

            AuthCookies.Clear(context, scope);
            return Results.Ok(new { success = true });
        });

        auth.MapPost("/refresh", async (string? scope, HttpContext context, AppDbContext db, JwtTokenService jwt, SecurityAlertService alerts, CancellationToken cancellationToken) =>
        {
            var adminPortal = string.Equals(scope?.Trim(), "admin", StringComparison.OrdinalIgnoreCase);
            var cookieName = adminPortal ? AuthCookies.AdminRefreshCookie : AuthCookies.UserRefreshCookie;
            if (!context.Request.Cookies.TryGetValue(cookieName, out var refreshToken)
                || string.IsNullOrWhiteSpace(refreshToken))
            {
                return Results.Unauthorized();
            }

            var now = DateTime.UtcNow;
            var tokenHash = SessionTokens.Hash(refreshToken);
            var session = await db.UserSessions.FirstOrDefaultAsync(
                item => item.RefreshTokenHash == tokenHash,
                cancellationToken);
            if (session is null || session.AdminPortal != adminPortal)
            {
                return Results.Unauthorized();
            }

            if (session.RevokedAt.HasValue)
            {
                // Reuse of a rotated token outside the short race window means
                // the token likely leaked; revoke every session for the user.
                if (session.ReplacedByHash.Length == 0 || session.RevokedAt < now.AddSeconds(-5))
                {
                    context.RequestServices.GetRequiredService<ILoggerFactory>()
                        .CreateLogger("AuthSecurity")
                        .LogWarning("Refresh token reuse detected for user {UserId}", session.UserId);
                    await alerts.AlertAsync(
                        "RefreshTokenReplay",
                        "Critical",
                        "检测到 Refresh Token 重放",
                        $"用户 #{session.UserId} 的已轮换 Refresh Token 被再次使用，已撤销该用户全部会话。来源 IP：{context.Connection.RemoteIpAddress}",
                        "User",
                        session.UserId.ToString());
                    await UserSessionRevocation.RevokeAllAsync(db, session.UserId, cancellationToken);
                }
                return Results.Unauthorized();
            }

            if (session.ExpiresAt <= now)
            {
                return Results.Unauthorized();
            }
            if (adminPortal
                && session.LastUsedAt.HasValue
                && session.LastUsedAt < now.Subtract(AuthCookies.AdminIdleTimeout))
            {
                context.RequestServices.GetRequiredService<ILoggerFactory>()
                    .CreateLogger("AuthSecurity")
                    .LogWarning("Admin refresh session idle timeout for user {UserId}", session.UserId);
                await UserSessionRevocation.RevokeAllAsync(db, session.UserId, cancellationToken);
                return Results.Unauthorized();
            }

            var user = await db.Users.AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == session.UserId, cancellationToken);
            if (user is null || user.DisabledAt.HasValue || session.TokenVersion != user.TokenVersion)
            {
                await UserSessionRevocation.RevokeAllAsync(db, session.UserId, cancellationToken);
                return Results.Unauthorized();
            }

            var nextToken = SessionTokens.CreateRefreshToken();
            var nextHash = SessionTokens.Hash(nextToken);
            var rotated = await db.UserSessions
                .Where(item => item.Id == session.Id
                    && item.RevokedAt == null
                    && item.ExpiresAt > now)
                .ExecuteUpdateAsync(
                    setters => setters
                        .SetProperty(item => item.RevokedAt, now)
                        .SetProperty(item => item.LastUsedAt, now)
                        .SetProperty(item => item.ReplacedByHash, nextHash),
                    cancellationToken);
            if (rotated == 0)
            {
                return Results.Unauthorized();
            }

            var nextSession = new UserSession
            {
                UserId = user.Id,
                RefreshTokenHash = nextHash,
                TokenVersion = user.TokenVersion,
                AdminPortal = adminPortal,
                CreatedAt = now,
                ExpiresAt = now.Add(adminPortal ? AuthCookies.AdminRefreshTokenLifetime : AuthCookies.RefreshTokenLifetime),
                IpAddress = context.Connection.RemoteIpAddress?.ToString() ?? string.Empty,
                UserAgent = TrimTo(context.Request.Headers.UserAgent.ToString(), 500)
            };
            db.UserSessions.Add(nextSession);
            await db.SaveChangesAsync(cancellationToken);

            var adminRole = adminPortal ? await FindAdminRoleAsync(db, user.AdminRoleId) : null;
            var accessToken = jwt.CreateToken(
                user,
                adminPortal ? GetMenuPermissions(adminRole) : null,
                adminPortal,
                nextSession.Id);
            AuthCookies.Append(context, accessToken, adminPortal);
            AuthCookies.AppendRefresh(context, nextToken, adminPortal);
            return Results.Ok(new
            {
                success = true,
                expiresInSeconds = (int)AuthCookies.AccessTokenLifetime.TotalSeconds
            });
        });

        auth.MapGet("/me", [Authorize] async (HttpContext context, AppDbContext db) =>
        {
            var user = await db.Users.FindAsync(context.User.GetUserId());
            if (user is null) return Results.Unauthorized();
            var adminRole = await FindAdminRoleAsync(db, user.AdminRoleId);
            var vip = await GetActiveVipAsync(db, user.Id);
            return Results.Ok(ToUserDto(user, adminRole, isVip: vip is not null));
        });

    }

    private const string EmailLoginLimitMessage = "今日邮箱验证码登录次数已达上限，请使用密码登录或找回密码";

    private static readonly TimeZoneInfo LoginTimeZone = ResolveLoginTimeZone();

    private static async Task<IResult> LoginAsync(
        LoginRequest request,
        HttpContext context,
        AppDbContext db,
        PasswordService passwordService,
        JwtTokenService jwt,
        VerificationCodeService verificationCodes,
        CaptchaService captcha,
        SecurityAlertService alerts,
        IConfiguration configuration,
        GeoIpLookupService geoIp,
        bool adminPortal,
        CancellationToken cancellationToken)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        if (email.Length > InputLimits.Email) return Results.BadRequest(new { message = "邮箱地址过长" });
        var ipAddress = context.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
        var captchaScope = adminPortal ? "admin_login" : "login";
        var loginThrottle = context.RequestServices.GetRequiredService<LoginThrottleService>();
        var (blocked, retryAfterSeconds) = await loginThrottle.CheckAsync(email, ipAddress);
        if (blocked)
        {
            context.RequestServices.GetRequiredService<ILoggerFactory>()
                .CreateLogger("AuthSecurity")
                .LogWarning("Login throttled for {Email} from {IpAddress}; retry after {RetryAfter}s", email, ipAddress, retryAfterSeconds);
            await alerts.AlertAsync(
                "LoginThrottled",
                "Warning",
                "登录请求触发节流",
                $"账号 {email} 从 {ipAddress} 的登录尝试过于频繁，{retryAfterSeconds} 秒后可重试。",
                "User",
                email);
            context.Response.Headers.RetryAfter = retryAfterSeconds.ToString();
            return Results.Json(
                new { message = "登录尝试过于频繁，请稍后再试", retryAfterSeconds },
                statusCode: StatusCodes.Status429TooManyRequests);
        }

        if (captcha.IsRequired(captchaScope, email, ipAddress)
            && !captcha.VerifyAndConsume(
                request.CaptchaChallengeId,
                request.CaptchaAnswer,
                captchaScope,
                email,
                ipAddress,
                out var captchaError))
        {
            return Results.BadRequest(new { message = captchaError, captchaRequired = true });
        }

        var user = await db.Users.FirstOrDefaultAsync(x => x.Email == email);
        if (user is not null && user.DisabledAt.HasValue)
        {
            passwordService.VerifyDummy(request.Password);
            await loginThrottle.RecordFailureAsync(email, ipAddress);
            captcha.MarkRequired(captchaScope, email, ipAddress);
            return Results.BadRequest(new { message = "邮箱或密码错误", captchaRequired = true });
        }

        var settings = await GetLoginSecuritySettingsAsync(db);
        if (user is not null && user.LockedUntil.HasValue && user.LockedUntil > DateTime.UtcNow)
        {
            return Results.Json(new { message = $"账号已被锁定，请于 {user.LockedUntil.Value.ToLocalTime():yyyy-MM-dd HH:mm} 后再试" }, statusCode: StatusCodes.Status423Locked);
        }

        if (user is null)
        {
            passwordService.VerifyDummy(request.Password);
            await loginThrottle.RecordFailureAsync(email, ipAddress);
            captcha.MarkRequired(captchaScope, email, ipAddress);
            return Results.BadRequest(new { message = "邮箱或密码错误", captchaRequired = true });
        }

        if (!passwordService.Verify(request.Password, user.PasswordHash))
        {
            await loginThrottle.RecordFailureAsync(email, ipAddress);
            captcha.MarkRequired(captchaScope, email, ipAddress);
            if (user is not null)
            {
                user.FailedLoginAttempts += 1;
                user.LastFailedLoginAt = DateTime.UtcNow;
                user.LastFailedLoginIp = ipAddress;
                if (user.FailedLoginAttempts >= settings.MaxFailedAttempts)
                {
                    user.LockedUntil = DateTime.UtcNow.AddMinutes(settings.LockoutMinutes);
                    await UpsertRiskEventAsync(db, "AccountLocked", "Warning", $"账号 {user.Email} 因登录失败过多被锁定", $"连续失败 {user.FailedLoginAttempts} 次，锁定 {settings.LockoutMinutes} 分钟", "User", user.Id.ToString());
                    await db.SaveChangesAsync();
                    await alerts.AlertAsync(
                        adminPortal ? "AdminAccountLocked" : "AccountLocked",
                        adminPortal ? "Critical" : "Warning",
                        adminPortal ? "管理员账号因连续登录失败被锁定" : "账号因连续登录失败被锁定",
                        $"账号 {user.Email} 从 {ipAddress} 连续失败 {user.FailedLoginAttempts} 次，已锁定 {settings.LockoutMinutes} 分钟。",
                        "User",
                        user.Id.ToString());
                    return Results.Json(new { message = "账号因连续登录失败已被锁定，请稍后再试", captchaRequired = true }, statusCode: StatusCodes.Status423Locked);
                }

                await db.SaveChangesAsync();
            }

            return Results.BadRequest(new { message = "邮箱或密码错误", captchaRequired = true });
        }

        await loginThrottle.ClearAsync(email, ipAddress);
        if (passwordService.NeedsRehash(user.PasswordHash))
        {
            user.PasswordHash = passwordService.Hash(request.Password);
        }

        if (adminPortal)
        {
            if (user.Role != UserRole.Admin)
            {
                return Results.BadRequest(new { message = "该账号没有管理员权限" });
            }

            var submittedCode = request.SecondaryCode?.Trim();
            if (string.IsNullOrWhiteSpace(submittedCode))
            {
                return Results.BadRequest(new
                {
                    message = "请输入管理员邮箱二次验证码",
                    requiresSecondaryCode = true
                });
            }

            var allowStaticCode = configuration.GetValue<bool>("AdminTwoFactor:AllowStaticCode");
            var staticCodeAccepted = allowStaticCode
                && !string.IsNullOrWhiteSpace(user.TwoFactorCode)
                && string.Equals(submittedCode, user.TwoFactorCode, StringComparison.Ordinal);
            if (!staticCodeAccepted)
            {
                var verification = await verificationCodes.VerifyAsync("admin_login", email, submittedCode, cancellationToken);
                if (!verification.Success)
                {
                    user.LastFailedLoginAt = DateTime.UtcNow;
                    user.LastFailedLoginIp = ipAddress;
                    await UpsertRiskEventAsync(db, "AdminSecondFactorRejected", "Info", $"管理员 {user.Email} 二次验证码校验失败", $"管理员登录时提供了错误、缺失或过期的邮箱二次验证码：{verification.Error}", "User", user.Id.ToString());
                    await db.SaveChangesAsync();
                    return Results.BadRequest(new
                    {
                        message = string.IsNullOrWhiteSpace(verification.Error)
                            ? "管理员二次验证码无效"
                            : $"二次验证码校验失败：{verification.Error}",
                        attemptsRemaining = verification.AttemptsRemaining
                    });
                }
            }
        }

        captcha.ClearRequired(captchaScope, email, ipAddress);
        return await CompleteLoginAsync(db, jwt, geoIp, context, user, adminPortal, cancellationToken);
    }

    private static bool IsEmailLoginLimitReached(User user)
    {
        var today = LoginToday();
        return user.EmailLoginDate == today && user.EmailLoginCount >= 2;
    }

    private static async Task<bool> ConsumeEmailLoginAsync(AppDbContext db, User user, CancellationToken cancellationToken)
    {
        var today = LoginToday();
        var previousDate = user.EmailLoginDate;
        var previousCount = user.EmailLoginCount;
        var updated = await db.Users
            .Where(x => x.Id == user.Id
                && (x.EmailLoginDate == null || x.EmailLoginDate != today || x.EmailLoginCount < 2))
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(x => x.EmailLoginDate, today)
                .SetProperty(x => x.EmailLoginCount, x => x.EmailLoginDate == today ? x.EmailLoginCount + 1 : 1),
                cancellationToken);

        if (updated == 1)
        {
            user.EmailLoginDate = today;
            user.EmailLoginCount = previousDate == today ? previousCount + 1 : 1;
        }

        return updated == 1;
    }

    private static DateOnly LoginToday()
        => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, LoginTimeZone));

    private static TimeZoneInfo ResolveLoginTimeZone()
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById("Asia/Shanghai");
        }
        catch (TimeZoneNotFoundException)
        {
            return TimeZoneInfo.Utc;
        }
        catch (InvalidTimeZoneException)
        {
            return TimeZoneInfo.Utc;
        }
    }

    private static async Task RevokeSessionAsync(
        HttpContext context,
        AppDbContext db,
        bool adminPortal,
        CancellationToken cancellationToken)
    {
        var userId = context.User.GetUserId();
        UserSession? session = null;
        var sessionIdClaim = context.User.FindFirst("sid")?.Value;
        if (userId > 0 && int.TryParse(sessionIdClaim, out var sessionId))
        {
            session = await db.UserSessions.FirstOrDefaultAsync(
                item => item.Id == sessionId && item.UserId == userId && item.AdminPortal == adminPortal,
                cancellationToken);
        }

        if (session is null)
        {
            var cookieName = adminPortal ? AuthCookies.AdminRefreshCookie : AuthCookies.UserRefreshCookie;
            if (context.Request.Cookies.TryGetValue(cookieName, out var refreshToken)
                && !string.IsNullOrWhiteSpace(refreshToken))
            {
                var hash = SessionTokens.Hash(refreshToken);
                session = await db.UserSessions.FirstOrDefaultAsync(
                    item => item.RefreshTokenHash == hash && item.AdminPortal == adminPortal,
                    cancellationToken);
            }
        }

        if (session is not null)
        {
            if (!session.RevokedAt.HasValue)
            {
                session.RevokedAt = DateTime.UtcNow;
                await db.SaveChangesAsync(cancellationToken);
            }
            return;
        }

        // Legacy token without a session row: fall back to invalidating the
        // whole token family so the old browser session cannot continue.
        if (userId > 0)
        {
            var user = await db.Users.FirstOrDefaultAsync(item => item.Id == userId, cancellationToken);
            if (user is not null)
            {
                user.TokenVersion += 1;
                await db.SaveChangesAsync(cancellationToken);
            }
        }
    }

    private static async Task<IResult> CompleteLoginAsync(
        AppDbContext db,
        JwtTokenService jwt,
        GeoIpLookupService geoIp,
        HttpContext context,
        User user,
        bool adminPortalVerified,
        CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;
        var ipAddress = context.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
        user.FailedLoginAttempts = 0;
        user.LockedUntil = null;
        user.LastLoginAt = now;
        user.LastLoginIp = ipAddress;
        user.LastLoginUserAgent = TrimTo(context.Request.Headers.UserAgent.ToString(), 500);
        user.LastLoginDevice = DetectDeviceModel(user.LastLoginUserAgent);
        user.LastLoginCountry = await geoIp.ResolveCountryAsync(ipAddress, context, cancellationToken);
        var adminRole = await FindAdminRoleAsync(db, user.AdminRoleId);
        var vip = await GetActiveVipAsync(db, user.Id);

        await db.UserSessions
            .Where(item => item.UserId == user.Id
                && (item.ExpiresAt <= now
                    || (item.RevokedAt != null && item.RevokedAt < now.AddDays(-7))))
            .ExecuteDeleteAsync(cancellationToken);

        var refreshToken = SessionTokens.CreateRefreshToken();
        var session = new UserSession
        {
            UserId = user.Id,
            RefreshTokenHash = SessionTokens.Hash(refreshToken),
            TokenVersion = user.TokenVersion,
            AdminPortal = adminPortalVerified,
            CreatedAt = now,
            ExpiresAt = now.Add(adminPortalVerified ? AuthCookies.AdminRefreshTokenLifetime : AuthCookies.RefreshTokenLifetime),
            IpAddress = ipAddress,
            UserAgent = user.LastLoginUserAgent
        };
        db.UserSessions.Add(session);
        await db.SaveChangesAsync(cancellationToken);

        var token = jwt.CreateToken(
            user,
            adminPortalVerified ? GetMenuPermissions(adminRole) : null,
            adminPortalVerified,
            session.Id);
        AuthCookies.Append(context, token, adminPortalVerified);
        AuthCookies.AppendRefresh(context, refreshToken, adminPortalVerified);

        var includeTokenInBody = context.RequestServices.GetRequiredService<IConfiguration>()
            .GetValue<bool?>("Auth:ReturnTokenInBody") ?? true;
        var payload = new Dictionary<string, object?>
        {
            ["user"] = ToUserDto(user, adminRole, isVip: vip is not null),
            ["expiresInSeconds"] = (int)AuthCookies.AccessTokenLifetime.TotalSeconds
        };
        if (includeTokenInBody)
        {
            payload["token"] = token;
        }
        return Results.Ok(payload);
    }
}

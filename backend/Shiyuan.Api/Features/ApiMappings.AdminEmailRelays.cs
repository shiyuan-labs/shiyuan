using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Verification;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminEmailRelayApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/email-relays/test-template", async (AppDbContext db) =>
        {
            var template = await db.EmailTestTemplateSettings.AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == 1);
            return Results.Ok(new
            {
                subject = string.IsNullOrWhiteSpace(template?.Subject)
                    ? EmailRelayTestTemplate.DefaultSubject
                    : template!.Subject,
                body = string.IsNullOrWhiteSpace(template?.Body)
                    ? EmailRelayTestTemplate.DefaultBody
                    : template!.Body,
                placeholders = EmailRelayTestTemplate.Placeholders
            });
        });

        admin.MapPut("/email-relays/test-template", async (
            AdminEmailRelayTestTemplateRequest request,
            HttpContext context,
            AppDbContext db) =>
        {
            var subject = request.Subject?.Trim() ?? string.Empty;
            var body = request.Body ?? string.Empty;
            if (string.IsNullOrWhiteSpace(subject))
                return Results.BadRequest(new { message = "邮件标题不能为空" });
            if (subject.Length > 200)
                return Results.BadRequest(new { message = "邮件标题不能超过 200 个字符" });
            if (string.IsNullOrWhiteSpace(body))
                return Results.BadRequest(new { message = "邮件内容不能为空" });
            if (body.Length > 10000)
                return Results.BadRequest(new { message = "邮件内容不能超过 10000 个字符" });

            var template = await db.EmailTestTemplateSettings.FirstOrDefaultAsync(item => item.Id == 1);
            if (template is null)
            {
                template = new EmailTestTemplateSettings { Id = 1 };
                db.EmailTestTemplateSettings.Add(template);
            }
            template.Subject = subject;
            template.Body = body;
            template.UpdatedAt = DateTime.UtcNow;
            template.UpdatedByUserId = context.User.GetUserId();
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "EmailRelayTestTemplateUpdated", "EmailTestTemplate", "1", "更新邮件中继测试模板");
            return Results.Ok(new
            {
                subject = template.Subject,
                body = template.Body,
                placeholders = EmailRelayTestTemplate.Placeholders
            });
        });

        admin.MapPost("/email-relays/{id:int}/test", async (
            int id,
            AdminSendEmailRelayTestRequest request,
            HttpContext context,
            AppDbContext db,
            EmailRelayTestService service,
            CancellationToken cancellationToken) =>
        {
            if (!await IsCurrentUserSuperAdminAsync(db, context)) return Results.Json(new { message = "仅超级管理员可以测试邮件中继" }, statusCode: StatusCodes.Status403Forbidden);
            var recipient = request.Recipient?.Trim() ?? string.Empty;
            if (!IsValidEmail(recipient))
            {
                return Results.BadRequest(new { message = "请输入有效的收件邮箱" });
            }

            var subject = request.Subject?.Trim() ?? string.Empty;
            if (subject.Length > 200)
            {
                return Results.BadRequest(new { message = "邮件标题不能超过 200 个字符" });
            }

            var body = request.Body ?? string.Empty;
            if (body.Length > 10000)
            {
                return Results.BadRequest(new { message = "邮件内容不能超过 10000 个字符" });
            }

            if (!string.IsNullOrWhiteSpace(subject) || !string.IsNullOrWhiteSpace(body))
            {
                var template = await db.EmailTestTemplateSettings.FirstOrDefaultAsync(item => item.Id == 1);
                if (template is null)
                {
                    template = new EmailTestTemplateSettings { Id = 1 };
                    db.EmailTestTemplateSettings.Add(template);
                }
                if (!string.IsNullOrWhiteSpace(subject)) template.Subject = subject;
                if (!string.IsNullOrWhiteSpace(body)) template.Body = body;
                template.UpdatedAt = DateTime.UtcNow;
                template.UpdatedByUserId = context.User.GetUserId();
                await db.SaveChangesAsync(cancellationToken);
            }

            var result = await service.SendAsync(id, recipient, subject, body, cancellationToken);
            if (result is null)
            {
                return Results.NotFound();
            }

            return Results.Ok(new
            {
                success = result.Success,
                message = result.Message,
                durationMs = result.DurationMs
            });
        });

        admin.MapGet("/email-relays", async (AppDbContext db, IOptions<VerificationCodeOptions> options) =>
        {
            var now = DateTime.UtcNow;
            var zone = EmailRelayPolicy.ResolveTimeZone(options.Value.Smtp.ResetTimeZone);
            var dayStart = EmailRelayPolicy.GetDayStartUtc(now, zone);
            var providers = await db.EmailRelayProviders.AsNoTracking()
                .OrderBy(provider => provider.Id)
                .ToListAsync();
            var counts = await GetEmailSendCountsAsync(db, dayStart, providers.Select(provider => provider.Id).ToList());
            var items = providers
                .Select(provider => ToEmailRelayDto(provider, counts.GetValueOrDefault(provider.Id), now))
                .ToList();
            return Results.Ok(new
            {
                items,
                summary = new
                {
                    total = items.Count,
                    available = items.Count(item => item.Status == EmailRelayPolicy.StatusAvailable),
                    disabled = items.Count(item => item.Status == EmailRelayPolicy.StatusDisabled),
                    fault = items.Count(item => item.Status == EmailRelayPolicy.StatusFault),
                    limitReached = items.Count(item => item.Status == EmailRelayPolicy.StatusLimit),
                    todaySent = items.Sum(item => item.TodaySent)
                }
            });
        });

        admin.MapPost("/email-relays", async (
            AdminEmailRelayRequest request,
            HttpContext context,
            AppDbContext db,
            SecretProtector secrets) =>
        {
            if (!await IsCurrentUserSuperAdminAsync(db, context)) return Results.Json(new { message = "仅超级管理员可以创建邮件中继" }, statusCode: StatusCodes.Status403Forbidden);
            var validation = ValidateEmailRelayRequest(request, existing: null);
            if (validation is not null)
            {
                return Results.BadRequest(new { message = validation });
            }

            var name = request.Name.Trim();
            if (await db.EmailRelayProviders.AnyAsync(provider => provider.Name == name))
            {
                return Results.BadRequest(new { message = "邮件中继服务名称已存在" });
            }

            var provider = new EmailRelayProvider();
            ApplyEmailRelayRequest(provider, request, isCreate: true, secrets);
            db.EmailRelayProviders.Add(provider);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(
                db,
                context,
                "EmailRelayCreated",
                "EmailRelayProvider",
                provider.Id.ToString(),
                $"创建邮件中继服务：{provider.Name}（{provider.Mode}）");

            return Results.Ok(ToEmailRelayDto(provider, 0, DateTime.UtcNow));
        });

        admin.MapPut("/email-relays/{id:int}", async (
            int id,
            AdminEmailRelayRequest request,
            HttpContext context,
            AppDbContext db,
            IOptions<VerificationCodeOptions> options,
            SecretProtector secrets) =>
        {
            if (!await IsCurrentUserSuperAdminAsync(db, context)) return Results.Json(new { message = "仅超级管理员可以修改邮件中继" }, statusCode: StatusCodes.Status403Forbidden);
            var provider = await db.EmailRelayProviders.FindAsync(id);
            if (provider is null)
            {
                return Results.NotFound();
            }

            var requestedEndpoint = string.IsNullOrWhiteSpace(request.Endpoint) ? provider.Endpoint : request.Endpoint.Trim();
            var requestedHost = string.IsNullOrWhiteSpace(request.Host) ? provider.Host : request.Host.Trim();
            var destinationChanged = !string.Equals(provider.Endpoint, requestedEndpoint, StringComparison.OrdinalIgnoreCase)
                || !string.Equals(provider.Host, requestedHost, StringComparison.OrdinalIgnoreCase);
            if (destinationChanged && string.IsNullOrWhiteSpace(request.ApiToken) && string.IsNullOrWhiteSpace(request.Password))
            {
                return Results.BadRequest(new { message = "更改中继地址时必须重新输入凭据" });
            }

            var validation = ValidateEmailRelayRequest(request, provider);
            if (validation is not null)
            {
                return Results.BadRequest(new { message = validation });
            }

            var name = request.Name.Trim();
            if (await db.EmailRelayProviders.AnyAsync(item => item.Name == name && item.Id != id))
            {
                return Results.BadRequest(new { message = "邮件中继服务名称已存在" });
            }

            ApplyEmailRelayRequest(provider, request, isCreate: false, secrets);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(
                db,
                context,
                "EmailRelayUpdated",
                "EmailRelayProvider",
                provider.Id.ToString(),
                $"更新邮件中继服务：{provider.Name}（{provider.Mode}，每日上限={(provider.DailyLimit > 0 ? provider.DailyLimit.ToString() : "不限")}）");

            var now = DateTime.UtcNow;
            var zone = EmailRelayPolicy.ResolveTimeZone(options.Value.Smtp.ResetTimeZone);
            var dayStart = EmailRelayPolicy.GetDayStartUtc(now, zone);
            var todaySent = await db.EmailSendLogs.CountAsync(log =>
                log.ProviderId == provider.Id && log.Success && log.CreatedAt >= dayStart);
            return Results.Ok(ToEmailRelayDto(provider, todaySent, now));
        });

        admin.MapDelete("/email-relays/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            if (!await IsCurrentUserSuperAdminAsync(db, context)) return Results.Json(new { message = "仅超级管理员可以删除邮件中继" }, statusCode: StatusCodes.Status403Forbidden);
            var provider = await db.EmailRelayProviders.FindAsync(id);
            if (provider is null)
            {
                return Results.NotFound();
            }

            var name = provider.Name;
            db.EmailRelayProviders.Remove(provider);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(
                db,
                context,
                "EmailRelayDeleted",
                "EmailRelayProvider",
                id.ToString(),
                $"删除邮件中继服务：{name}");
            return Results.Ok(new { success = true });
        });

        admin.MapGet("/email-relays/{id:int}/history", async (
            int id,
            string? range,
            int? page,
            int? pageSize,
            AppDbContext db,
            IOptions<VerificationCodeOptions> options) =>
        {
            var provider = await db.EmailRelayProviders.AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == id);
            if (provider is null)
            {
                return Results.NotFound();
            }

            var now = DateTime.UtcNow;
            var zone = EmailRelayPolicy.ResolveTimeZone(options.Value.Smtp.ResetTimeZone);
            var normalizedRange = NormalizeEmailRelayRange(range);
            var rangeStart = EmailRelayPolicy.GetRangeStartUtc(now, zone, normalizedRange);
            var query = db.EmailSendLogs.AsNoTracking().Where(log => log.ProviderId == id);
            if (rangeStart.HasValue)
            {
                query = query.Where(log => log.CreatedAt >= rangeStart.Value);
            }

            var total = await query.CountAsync();
            var success = await query.CountAsync(log => log.Success);
            var failure = total - success;
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);

            var items = await query
                .OrderByDescending(log => log.CreatedAt)
                .Skip((safePage - 1) * safePageSize)
                .Take(safePageSize)
                .Select(log => new
                {
                    log.Id,
                    log.Destination,
                    log.Purpose,
                    log.Success,
                    log.ErrorMessage,
                    log.DurationMs,
                    log.CreatedAt
                })
                .ToListAsync();

            var todayStart = EmailRelayPolicy.GetDayStartUtc(now, zone);
            var todaySent = await db.EmailSendLogs.CountAsync(log =>
                log.ProviderId == id && log.Success && log.CreatedAt >= todayStart);

            return Results.Ok(new
            {
                provider = ToEmailRelayDto(provider, todaySent, now),
                range = normalizedRange,
                rangeStart,
                totals = new
                {
                    total,
                    success,
                    failure,
                    successRate = total == 0 ? 0 : Math.Round(success * 100d / total, 1)
                },
                items,
                total,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            });
        });
    }

    private static async Task<Dictionary<int, int>> GetEmailSendCountsAsync(
        AppDbContext db,
        DateTime dayStart,
        IReadOnlyCollection<int> providerIds)
    {
        if (providerIds.Count == 0)
        {
            return new Dictionary<int, int>();
        }

        return await db.EmailSendLogs.AsNoTracking()
            .Where(log => log.Success
                && log.ProviderId != null
                && providerIds.Contains(log.ProviderId.Value)
                && log.CreatedAt >= dayStart)
            .GroupBy(log => log.ProviderId!.Value)
            .Select(group => new { ProviderId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(item => item.ProviderId, item => item.Count);
    }

    private static EmailRelayDto ToEmailRelayDto(EmailRelayProvider provider, int todaySent, DateTime utcNow)
    {
        var status = EmailRelayPolicy.GetStatus(provider, todaySent, utcNow);
        return new EmailRelayDto(
            provider.Id,
            provider.Name,
            provider.Mode,
            provider.IsEnabled,
            provider.Host,
            provider.Port,
            provider.Security,
            provider.Username,
            provider.Endpoint,
            provider.FromAddress,
            provider.FromName,
            provider.DailyLimit,
            todaySent,
            provider.DailyLimit > 0 ? Math.Max(0, provider.DailyLimit - todaySent) : null,
            status.Status,
            status.Text,
            !string.IsNullOrWhiteSpace(provider.Password),
            !string.IsNullOrWhiteSpace(provider.ApiToken),
            provider.DisabledUntil,
            provider.DisabledReason,
            provider.LastSuccessAt,
            provider.LastFailureAt,
            provider.LastError,
            provider.CreatedAt,
            provider.UpdatedAt);
    }

    private static string? ValidateEmailRelayRequest(AdminEmailRelayRequest request, EmailRelayProvider? existing)
    {
        var name = request.Name?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(name))
        {
            return "请填写服务名称";
        }
        if (name.Length > 80)
        {
            return "服务名称不能超过 80 个字符";
        }

        var requestedMode = request.Mode?.Trim() ?? string.Empty;
        if (!string.Equals(requestedMode, "Smtp", StringComparison.OrdinalIgnoreCase)
            && !string.Equals(requestedMode, "MailtrapApi", StringComparison.OrdinalIgnoreCase)
            && !string.Equals(requestedMode, "ResendApi", StringComparison.OrdinalIgnoreCase))
        {
            return "请选择有效的服务类型";
        }
        var mode = NormalizeEmailRelayMode(requestedMode);

        if (request.DailyLimit < 0 || request.DailyLimit > 1_000_000)
        {
            return "每日发送上限必须在 0 到 1000000 之间，0 表示不限制";
        }

        if (mode == "Smtp")
        {
            if (string.IsNullOrWhiteSpace(request.Host))
            {
                return "请填写 SMTP 服务器地址";
            }
            if (request.Port < 1 || request.Port > 65535)
            {
                return "SMTP 端口必须在 1 到 65535 之间";
            }
            if (!string.Equals(request.Security?.Trim(), "starttls", StringComparison.OrdinalIgnoreCase))
            {
                return "当前仅支持 STARTTLS 安全连接";
            }
        }
        else if (mode == "ResendApi")
        {
            if (string.IsNullOrWhiteSpace(request.FromAddress) || !IsValidEmail(request.FromAddress.Trim()))
            {
                return "请填写有效的 Resend 发件邮箱";
            }

            var effectiveToken = string.IsNullOrWhiteSpace(request.ApiToken)
                ? existing?.ApiToken
                : request.ApiToken;
            if (string.IsNullOrWhiteSpace(effectiveToken))
            {
                return "请填写 Resend API Token";
            }
        }
        else
        {
            var endpoint = string.IsNullOrWhiteSpace(request.Endpoint)
                ? "https://send.api.mailtrap.io/api/send"
                : request.Endpoint.Trim();
            if (!Uri.TryCreate(endpoint, UriKind.Absolute, out var uri)
                || uri.Scheme != Uri.UriSchemeHttps)
            {
                return "请填写有效的 API 地址";
            }

            var effectiveToken = string.IsNullOrWhiteSpace(request.ApiToken)
                ? existing?.ApiToken
                : request.ApiToken;
            if (string.IsNullOrWhiteSpace(effectiveToken))
            {
                return "请填写 API Token";
            }
        }

        return null;
    }

    private static void ApplyEmailRelayRequest(
        EmailRelayProvider provider,
        AdminEmailRelayRequest request,
        bool isCreate,
        SecretProtector secrets)
    {
        var now = DateTime.UtcNow;
        provider.Name = request.Name.Trim();
        provider.Mode = NormalizeEmailRelayMode(request.Mode);
        provider.IsEnabled = request.IsEnabled;
        if (isCreate || !string.IsNullOrWhiteSpace(request.Host)) provider.Host = request.Host?.Trim() ?? string.Empty;
        provider.Port = request.Port is > 0 and <= 65535 ? request.Port : 587;
        provider.Security = string.IsNullOrWhiteSpace(request.Security) ? "starttls" : request.Security.Trim();
        provider.Username = request.Username?.Trim() ?? string.Empty;
        if (isCreate)
        {
            provider.Endpoint = string.IsNullOrWhiteSpace(request.Endpoint) ? "https://send.api.mailtrap.io/api/send" : request.Endpoint.Trim();
        }
        else if (!string.IsNullOrWhiteSpace(request.Endpoint))
        {
            provider.Endpoint = request.Endpoint.Trim();
        }
        provider.FromAddress = request.FromAddress?.Trim() ?? string.Empty;
        provider.FromName = request.FromName?.Trim() ?? string.Empty;
        provider.DailyLimit = Math.Max(0, request.DailyLimit);

        if (!string.IsNullOrWhiteSpace(request.Password))
        {
            provider.Password = secrets.Protect(request.Password);
        }
        if (!string.IsNullOrWhiteSpace(request.ApiToken))
        {
            provider.ApiToken = secrets.Protect(request.ApiToken);
        }

        provider.DisabledUntil = null;
        provider.DisabledReason = string.Empty;
        provider.LastError = string.Empty;
        provider.UpdatedAt = now;
        if (isCreate)
        {
            provider.CreatedAt = now;
        }
    }

    private static string NormalizeEmailRelayMode(string? mode)
        => string.Equals(mode?.Trim(), "MailtrapApi", StringComparison.OrdinalIgnoreCase)
            ? "MailtrapApi"
            : string.Equals(mode?.Trim(), "ResendApi", StringComparison.OrdinalIgnoreCase)
                ? "ResendApi"
                : "Smtp";

    private static string NormalizeEmailRelayRange(string? range)
        => (range ?? string.Empty).Trim().ToLowerInvariant() switch
        {
            "15" or "15d" => "15",
            "30" or "30d" => "30",
            "all" => "all",
            _ => "7"
        };

    private sealed record EmailRelayDto(
        int Id,
        string Name,
        string Mode,
        bool IsEnabled,
        string Host,
        int Port,
        string Security,
        string Username,
        string Endpoint,
        string FromAddress,
        string FromName,
        int DailyLimit,
        int TodaySent,
        int? Remaining,
        string Status,
        string StatusText,
        bool HasPassword,
        bool HasApiToken,
        DateTime? DisabledUntil,
        string DisabledReason,
        DateTime? LastSuccessAt,
        DateTime? LastFailureAt,
        string LastError,
        DateTime CreatedAt,
        DateTime UpdatedAt);
}

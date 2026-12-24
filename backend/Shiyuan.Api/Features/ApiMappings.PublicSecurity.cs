using System.Security.Cryptography;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Platform.Security;
using Shiyuan.Api.Data;
using Shiyuan.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapPublicSecurityApi(RouteGroupBuilder api)
    {
        api.MapGet("/auth/admin-ip-check", async (HttpContext context, AppDbContext db, IConfiguration configuration) =>
        {
            if (!AdminIpAllowlistPolicy.IsEnabled(configuration))
            {
                return Results.NoContent();
            }

            var settings = await db.LoginSecuritySettings.AsNoTracking()
                .OrderBy(item => item.Id)
                .FirstOrDefaultAsync();
            if (settings is null || !settings.AdminIpAllowlistEnabled)
            {
                return Results.NoContent();
            }

            return AdminIpAllowlistPolicy.IsAllowed(
                context.Connection.RemoteIpAddress?.ToString(),
                settings.AdminIpAllowlistCidrs)
                ? Results.NoContent()
                : Results.StatusCode(StatusCodes.Status403Forbidden);
        });

        api.MapPost("/security/ops-alert", async (
            OpsAlertRequest request,
            HttpContext context,
            IConfiguration configuration,
            SecurityAlertService alerts) =>
        {
            var expected = configuration["Security:OpsAlertToken"] ?? string.Empty;
            var provided = context.Request.Headers["X-Ops-Alert-Token"].ToString();
            if (string.IsNullOrWhiteSpace(expected)
                || !CryptographicOperations.FixedTimeEquals(
                    Encoding.UTF8.GetBytes(expected),
                    Encoding.UTF8.GetBytes(provided)))
            {
                return Results.Unauthorized();
            }

            var summary = (request.Summary ?? "运维告警").Trim();
            if (summary.Length > 200) summary = summary[..200];
            var detail = (request.Detail ?? string.Empty).Trim();
            if (detail.Length > 4000) detail = detail[..4000];
            var severity = (request.Severity ?? "Warning").Trim();
            await alerts.AlertAsync("OpsAlert", severity, summary, detail, "OpsScript", Environment.MachineName);
            return Results.Accepted();
        });

        api.MapPost("/security/csp-report", async (HttpContext context, ILoggerFactory loggerFactory) =>
        {
            const int maxBytes = 16 * 1024;
            if (context.Request.ContentLength is > maxBytes)
            {
                return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
            }

            // Do not trust Content-Length: chunked HTTP/1.1 and HTTP/2 bodies
            // can omit it. Read through a hard byte cap before decoding.
            using var buffer = new MemoryStream(capacity: Math.Min((int)(context.Request.ContentLength ?? 4096), maxBytes));
            var chunk = new byte[4096];
            var total = 0;
            while (true)
            {
                var read = await context.Request.Body.ReadAsync(chunk, context.RequestAborted);
                if (read == 0) break;
                total += read;
                if (total > maxBytes)
                {
                    return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
                }
                buffer.Write(chunk, 0, read);
            }

            var body = Encoding.UTF8.GetString(buffer.GetBuffer(), 0, (int)buffer.Length);
            if (body.Length > 8_000)
            {
                body = body[..8_000];
            }

            // Reports are unauthenticated browser telemetry. Log a bounded copy
            // so a malformed or hostile client cannot flood or bloat the log.
            loggerFactory.CreateLogger("CspReport")
                .LogWarning("CSP violation: {Report}", body);
            return Results.NoContent();
        });
    }
}

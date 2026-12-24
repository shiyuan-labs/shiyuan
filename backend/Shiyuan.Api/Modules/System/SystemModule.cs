using Shiyuan.Api.Data;

namespace Shiyuan.Api.Modules.System;

public sealed class SystemModule : IModule
{
    public void MapEndpoints(WebApplication app)
    {
        app.MapGet("/api/health", () => Results.Ok(new { ok = true, service = "shiyuan-api" }));

        app.MapGet("/health/live", () => Results.Ok(new { ok = true, service = "shiyuan-api" }));

        app.MapGet("/health/ready", async (AppDbContext db) =>
        {
            var canConnect = await db.Database.CanConnectAsync();
            return canConnect
                ? Results.Ok(new { ok = true, database = "ready" })
                : Results.Json(new { ok = false, database = "unavailable" }, statusCode: StatusCodes.Status503ServiceUnavailable);
        });
    }
}

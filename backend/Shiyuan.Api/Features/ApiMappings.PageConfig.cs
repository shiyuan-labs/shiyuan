using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    public static void MapPageConfigEndpoints(RouteGroupBuilder admin)
    {
        // 获取所有页面配置（管理员）：只暴露 PageConfigCatalog 中真实被前台消费的 key。
        admin.MapGet("/page-configs/all", async (AppDbContext db) =>
        {
            var rows = await db.PageConfigs.AsNoTracking().ToListAsync();
            var lookup = rows.ToDictionary(x => $"{x.PageId}:{x.ConfigKey}", StringComparer.OrdinalIgnoreCase);
            var pages = PageConfigCatalog.All
                .GroupBy(x => new { x.PageId, x.PageName })
                .Select(group => new
                {
                    group.Key.PageId,
                    group.Key.PageName,
                    configs = group.ToDictionary(
                        definition => definition.Key,
                        definition =>
                        {
                            lookup.TryGetValue($"{definition.PageId}:{definition.Key}", out var row);
                            return new
                            {
                                value = row?.Value,
                                defaultValue = definition.DefaultValue,
                                description = definition.Description,
                                updatedAt = row?.UpdatedAt,
                                updatedBy = row?.UpdatedBy
                            };
                        })
                })
                .ToList();

            return Results.Ok(new { pages });
        });

        // 更新页面配置（管理员）
        admin.MapPut("/page-configs/{pageId}", async (
            string pageId,
            [FromBody] Dictionary<string, string> updates,
            AppDbContext db,
            HttpContext httpContext
        ) =>
        {
            var definitions = PageConfigCatalog.All
                .Where(x => string.Equals(x.PageId, pageId, StringComparison.OrdinalIgnoreCase))
                .ToDictionary(x => x.Key, x => x, StringComparer.OrdinalIgnoreCase);
            if (definitions.Count == 0)
                return Results.NotFound(new { message = "页面不存在或未开放文案配置" });

            foreach (var (key, value) in updates)
            {
                if (!definitions.TryGetValue(key, out var definition))
                    return Results.BadRequest(new { message = $"配置项 {key} 不在当前页面的可编辑范围内" });

                var normalized = (value ?? string.Empty).Trim();
                if (normalized.Length > 1000)
                    return Results.BadRequest(new { message = $"配置项 {key} 不能超过 1000 个字符" });
                if (normalized.Length == 0 && !string.IsNullOrWhiteSpace(definition.DefaultValue))
                    return Results.BadRequest(new { message = $"配置项 {key} 不能为空" });

                foreach (var placeholder in ExtractPageConfigPlaceholders(definition.DefaultValue))
                {
                    if (!normalized.Contains(placeholder, StringComparison.Ordinal))
                        return Results.BadRequest(new { message = $"配置项 {key} 必须保留占位符 {placeholder}" });
                }
            }

            var userEmail = userFromContext(httpContext);

            foreach (var (key, value) in updates)
            {
                var definition = definitions[key];
                var normalized = (value ?? string.Empty).Trim();
                var existing = await db.PageConfigs
                    .FirstOrDefaultAsync(pc => pc.PageId == pageId && pc.ConfigKey == key);

                if (existing != null)
                {
                    existing.Value = normalized;
                    existing.DefaultValue = definition.DefaultValue;
                    existing.Description = definition.Description;
                    existing.UpdatedAt = DateTime.UtcNow;
                    existing.UpdatedBy = userEmail;
                }
                else
                {
                    db.PageConfigs.Add(new PageConfig
                    {
                        PageId = pageId,
                        ConfigKey = key,
                        Value = normalized,
                        DefaultValue = definition.DefaultValue,
                        Description = definition.Description,
                        CreatedAt = DateTime.UtcNow,
                        UpdatedAt = DateTime.UtcNow,
                        UpdatedBy = userEmail
                    });
                }
            }

            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, httpContext, "PageConfigUpdated", "PageConfig", pageId, $"更新页面配置：{pageId}，共 {updates.Count} 项");
            return Results.Ok(new { message = "配置已更新" });
        });

        // 重置页面配置为默认值（管理员）
        admin.MapPost("/page-configs/{pageId}/reset", async (
            string pageId,
            AppDbContext db,
            HttpContext httpContext
        ) =>
        {
            var editableKeys = PageConfigCatalog.All
                .Where(x => string.Equals(x.PageId, pageId, StringComparison.OrdinalIgnoreCase))
                .Select(x => x.Key)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
            if (editableKeys.Count == 0)
                return Results.NotFound(new { message = "页面不存在或未开放文案配置" });

            var configs = (await db.PageConfigs
                .Where(pc => pc.PageId == pageId)
                .ToListAsync())
                .Where(pc => editableKeys.Contains(pc.ConfigKey))
                .ToList();

            var userEmail = userFromContext(httpContext);

            foreach (var config in configs)
            {
                config.Value = null;
                config.UpdatedAt = DateTime.UtcNow;
                config.UpdatedBy = userEmail;
            }

            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, httpContext, "PageConfigReset", "PageConfig", pageId, $"重置页面配置：{pageId}，共 {configs.Count} 项");
            return Results.Ok(new { message = "配置已重置为默认值" });
        });
    }

    private static string userFromContext(HttpContext httpContext)
    {
        return httpContext.User.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value ?? "admin";
    }

    private static IEnumerable<string> ExtractPageConfigPlaceholders(string value)
    {
        return System.Text.RegularExpressions.Regex
            .Matches(value ?? string.Empty, @"\{[A-Za-z0-9_]+\}")
            .Select(match => match.Value)
            .Distinct(StringComparer.Ordinal);
    }
}

public static partial class ApiMappings
{
    public static void MapPublicPageConfigEndpoints(RouteGroupBuilder api)
    {
        // 获取单个页面的配置（公开）
        api.MapGet("/page-configs/{pageId}", async (string pageId, AppDbContext db) =>
        {
            var definitions = PageConfigCatalog.All
                .Where(x => string.Equals(x.PageId, pageId, StringComparison.OrdinalIgnoreCase))
                .ToList();
            if (definitions.Count == 0)
                return Results.NotFound(new { message = "页面不存在或未开放文案配置" });

            var rows = await db.PageConfigs
                .Where(pc => pc.PageId == pageId)
                .ToListAsync();
            var lookup = rows.ToDictionary(pc => pc.ConfigKey, pc => pc, StringComparer.OrdinalIgnoreCase);

            var configs = definitions.ToDictionary(
                definition => definition.Key,
                definition => lookup.TryGetValue(definition.Key, out var row) && !string.IsNullOrWhiteSpace(row.Value)
                    ? row.Value
                    : definition.DefaultValue,
                StringComparer.OrdinalIgnoreCase);

            return Results.Ok(new { pageId, configs });
        });

        // 获取支持的页面列表（公开）
        api.MapGet("/page-configs/pages", () =>
        {
            var pages = PageConfigCatalog.All
                .GroupBy(x => new { x.PageId, x.PageName })
                .Select(group => new { group.Key.PageId, group.Key.PageName })
                .ToList();
            return Results.Ok(new { pages });
        });
    }
}

using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Data;

public static class PageConfigSeedData
{
    /// <summary>
    /// 以 PageConfigCatalog 为唯一契约：补齐缺失 key、刷新默认值和说明，但保留运营已保存的 Value。
    /// </summary>
    public static void Initialize(AppDbContext db)
    {
        var existing = db.PageConfigs.ToList();
        var changed = false;

        foreach (var definition in PageConfigCatalog.All)
        {
            var config = existing.FirstOrDefault(x =>
                string.Equals(x.PageId, definition.PageId, StringComparison.OrdinalIgnoreCase)
                && string.Equals(x.ConfigKey, definition.Key, StringComparison.OrdinalIgnoreCase));

            if (config is null)
            {
                db.PageConfigs.Add(new PageConfig
                {
                    PageId = definition.PageId,
                    ConfigKey = definition.Key,
                    DefaultValue = definition.DefaultValue,
                    Description = definition.Description,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                });
                changed = true;
                continue;
            }

            if (config.DefaultValue != definition.DefaultValue)
            {
                config.DefaultValue = definition.DefaultValue;
                changed = true;
            }
            if (config.Description != definition.Description)
            {
                config.Description = definition.Description;
                changed = true;
            }
        }

        // Remove legacy/empty rows that are no longer part of the curated catalog.
        // Rows with an operator-saved value are kept for manual review instead of
        // being destructively deleted.
        var validKeys = PageConfigCatalog.All
            .Select(x => $"{x.PageId}:{x.Key}")
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var staleEmptyRows = existing
            .Where(x => string.IsNullOrWhiteSpace(x.Value)
                && !validKeys.Contains($"{x.PageId}:{x.ConfigKey}"))
            .ToList();
        if (staleEmptyRows.Count > 0)
        {
            db.PageConfigs.RemoveRange(staleEmptyRows);
            changed = true;
        }

        if (changed) db.SaveChanges();
    }
}

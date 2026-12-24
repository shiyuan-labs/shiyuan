using System.Globalization;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminResourceBatchApi(RouteGroupBuilder admin)
    {
        admin.MapPost("/resources/batch-status", async (AdminBatchStatusRequest request, HttpContext context, AppDbContext db) =>
        {
            var ids = request.Ids.Distinct().Take(200).ToList();
            if (ids.Count == 0) return Results.BadRequest(new { message = "请选择至少一个资源" });

            var resources = await db.Resources.Where(x => ids.Contains(x.Id)).ToListAsync();
            foreach (var resource in resources)
            {
                var before = resource.IsActive;
                resource.IsActive = request.IsActive;
                await WriteAuditLogAsync(db, context, "ResourceStatusUpdated", "ResourceItem", resource.Id.ToString(), $"批量上下架：{resource.Title}，{before} -> {resource.IsActive}");
            }

            await db.SaveChangesAsync();
            return Results.Ok(new { updated = resources.Count, isActive = request.IsActive });
        });

        admin.MapPost("/resources/batch-price", async (AdminBatchPriceRequest request, HttpContext context, AppDbContext db) =>
        {
            var ids = request.Ids.Distinct().Take(200).ToList();
            if (ids.Count == 0) return Results.BadRequest(new { message = "请选择至少一个资源" });
            if (request.Value < 0) return Results.BadRequest(new { message = "价格不能小于 0" });
            var mode = request.Mode?.Trim().ToLowerInvariant();
            if (mode is not ("set" or "increase_percent" or "decrease_percent"))
                return Results.BadRequest(new { message = "批量改价模式无效" });
            if (mode != "set" && request.Value > 100)
                return Results.BadRequest(new { message = "调整百分比不能超过 100" });

            var resources = await db.Resources.Where(x => ids.Contains(x.Id)).ToListAsync();
            foreach (var resource in resources)
            {
                var beforePrice = resource.Price;
                var beforeMemberPrice = resource.MemberPrice;
                var nextPrice = mode switch
                {
                    "set" => request.Value,
                    "increase_percent" => decimal.Round(resource.Price * (1 + request.Value / 100m), 2),
                    _ => decimal.Round(resource.Price * (1 - request.Value / 100m), 2)
                };
                resource.Price = Math.Max(0, nextPrice);
                if (request.IncludeMemberPrice)
                {
                    var nextMember = mode switch
                    {
                        "set" => request.Value,
                        "increase_percent" => decimal.Round(resource.MemberPrice * (1 + request.Value / 100m), 2),
                        _ => decimal.Round(resource.MemberPrice * (1 - request.Value / 100m), 2)
                    };
                    resource.MemberPrice = Math.Max(0, nextMember);
                }
                await WriteAuditLogAsync(db, context, "ResourcePriceUpdated", "ResourceItem", resource.Id.ToString(), $"批量改价：{resource.Title}，价格 {beforePrice} -> {resource.Price}，会员价 {beforeMemberPrice} -> {resource.MemberPrice}");
            }

            await db.SaveChangesAsync();
            return Results.Ok(new { updated = resources.Count });
        });

        admin.MapGet("/resources/export", async (AppDbContext db) =>
        {
            var resources = await db.Resources.Include(x => x.Category).OrderBy(x => x.Id).ToListAsync();
            var builder = new StringBuilder();
            builder.AppendLine("title,slug,summary,description,coverImage,categoryId,price,memberPrice,vipIncluded,isFeatured,isActive,tags,version,compatibility,fileList,changelog,previewImages,panUrl,extractionCode,demoUrl,publishedAt");
            foreach (var resource in resources)
            {
                builder.AppendLine(string.Join(',', new[]
                {
                    Csv(resource.Title), Csv(resource.Slug), Csv(resource.Summary), Csv(resource.Description),
                    Csv(resource.CoverImage), resource.CategoryId.ToString(), resource.Price.ToString("0.00"),
                    resource.MemberPrice.ToString("0.00"), Csv(resource.VipIncluded.ToString()), Csv(resource.IsFeatured.ToString()),
                    Csv(resource.IsActive.ToString()), Csv(resource.Tags), Csv(resource.Version), Csv(resource.Compatibility),
                    Csv(resource.FileList), Csv(resource.Changelog), Csv(resource.PreviewImages), Csv(resource.PanUrl),
                    Csv(resource.ExtractionCode), Csv(resource.DemoUrl),
                    Csv(resource.PublishedAt.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture))
                }));
            }

            return Results.Text("\uFEFF" + builder, "text/csv; charset=utf-8", Encoding.UTF8);
        });

        admin.MapPost("/resources/import", async (HttpRequest request, HttpContext context, AppDbContext db) =>
        {
            if (!request.HasFormContentType) return Results.BadRequest(new { message = "请上传 CSV 文件" });
            var form = await request.ReadFormAsync(context.RequestAborted);
            var file = form.Files.GetFile("file");
            if (file is null || file.Length == 0) return Results.BadRequest(new { message = "请上传 CSV 文件" });
            if (file.Length > 2 * 1024 * 1024) return Results.BadRequest(new { message = "CSV 文件不能超过 2MB" });

            using var reader = new StreamReader(file.OpenReadStream(), Encoding.UTF8);
            var content = await reader.ReadToEndAsync(context.RequestAborted);
            var lines = content.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
            if (lines.Length < 2) return Results.BadRequest(new { message = "CSV 至少需要表头和一行数据" });

            var headers = ParseCsvLine(lines[0].TrimStart('\uFEFF')).Select(x => x.Trim().ToLowerInvariant()).ToList();
            var categoryIds = await db.Categories.Select(x => x.Id).ToHashSetAsync(context.RequestAborted);
            var slugs = lines.Skip(1).Where(x => !string.IsNullOrWhiteSpace(x)).Select(line =>
            {
                var fields = ParseCsvLine(line);
                var index = headers.IndexOf("slug");
                return index >= 0 && index < fields.Count ? fields[index].Trim() : string.Empty;
            }).Where(x => x.Length > 0).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var existingSlugs = await db.Resources.Where(x => slugs.Contains(x.Slug)).Select(x => x.Slug).ToHashSetAsync(context.RequestAborted);

            var imported = 0;
            var errors = new List<string>();
            var rowNumber = 0;
            foreach (var line in lines.Skip(1))
            {
                rowNumber++;
                if (string.IsNullOrWhiteSpace(line)) continue;
                if (rowNumber > 500) { errors.Add("一次最多导入 500 行"); break; }

                var fields = ParseCsvLine(line);
                string Value(string key)
                {
                    var index = headers.IndexOf(key);
                    return index >= 0 && index < fields.Count ? fields[index].Trim() : string.Empty;
                }

                var title = Value("title");
                var slug = Value("slug");
                if (string.IsNullOrWhiteSpace(title) || string.IsNullOrWhiteSpace(slug))
                {
                    errors.Add($"第 {rowNumber + 1} 行：title/slug 不能为空");
                    continue;
                }
                if (existingSlugs.Contains(slug) || !slugs.Remove(slug))
                {
                    errors.Add($"第 {rowNumber + 1} 行：slug 已存在或重复");
                    continue;
                }
                if (!int.TryParse(Value("categoryid"), out var categoryId) || !categoryIds.Contains(categoryId))
                {
                    errors.Add($"第 {rowNumber + 1} 行：categoryId 无效");
                    continue;
                }
                if (!decimal.TryParse(Value("price"), out var price) || price < 0
                    || !decimal.TryParse(Value("memberprice"), out var memberPrice) || memberPrice < 0)
                {
                    errors.Add($"第 {rowNumber + 1} 行：price/memberPrice 无效");
                    continue;
                }

                DateTime? publishedAt = null;
                var rawPublishedAt = Value("publishedat");
                if (!string.IsNullOrWhiteSpace(rawPublishedAt))
                {
                    if (!TryParseCsvDateTime(rawPublishedAt, out var parsedPublishedAt))
                    {
                        errors.Add($"第 {rowNumber + 1} 行：publishedAt 无效，请使用 ISO 8601 或 yyyy-MM-dd HH:mm:ss（UTC）");
                        continue;
                    }
                    publishedAt = parsedPublishedAt;
                }

                var resource = new ResourceItem();
                var upsertRequest = new AdminUpsertResourceRequest(
                    title, slug, Value("summary"), Value("description"), Value("coverimage"), categoryId,
                    price, memberPrice, ParseBool(Value("isfeatured")), ParseBool(Value("vipincluded")),
                    Value("demourl"), Value("panurl"), Value("extractioncode"), Value("tags"),
                    Value("version"), Value("filelist"), Value("compatibility"), Value("changelog"), Value("previewimages"))
                {
                    PublishedAt = publishedAt
                };
                ApplyResource(resource, upsertRequest);
                resource.IsActive = string.IsNullOrWhiteSpace(Value("isactive")) || ParseBool(Value("isactive"));
                db.Resources.Add(resource);
                imported++;
            }

            if (imported > 0)
            {
                await db.SaveChangesAsync(context.RequestAborted);
                await WriteAuditLogAsync(db, context, "ResourceBatchImported", "ResourceItem", "batch", $"CSV 批量导入 {imported} 个资源，失败 {errors.Count} 行");
            }

            return Results.Ok(new { imported, failed = errors.Count, errors = errors.Take(50) });
        });
    }

    private static bool ParseBool(string value)
        => value.Trim().ToLowerInvariant() is "1" or "true" or "yes" or "是" or "y";

    private static bool TryParseCsvDateTime(string value, out DateTime parsed)
    {
        parsed = default;
        var normalized = value.Trim();
        if (normalized.Length == 0) return false;

        if (DateTimeOffset.TryParse(
                normalized,
                CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal,
                out var offset))
        {
            parsed = offset.UtcDateTime;
            return true;
        }

        return DateTime.TryParseExact(
            normalized,
            ["yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd HH:mm", "yyyy-MM-dd"],
            CultureInfo.InvariantCulture,
            DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal,
            out parsed);
    }

    private static string Csv(string value)
    {
        var normalized = value ?? string.Empty;
        var probe = normalized.TrimStart();
        if (probe.Length > 0 && probe[0] is '=' or '+' or '-' or '@' or '\t' or '\r')
        {
            // Prevent spreadsheet formula execution when the export is opened
            // in Excel/LibreOffice. The leading apostrophe is displayed as text.
            normalized = "'" + normalized;
        }

        var escaped = normalized.Replace("\"", "\"\"");
        return $"\"{escaped}\"";
    }

    private static List<string> ParseCsvLine(string line)
    {
        var result = new List<string>();
        var current = new StringBuilder();
        var inQuotes = false;
        for (var index = 0; index < line.Length; index++)
        {
            var ch = line[index];
            if (ch == '"')
            {
                if (inQuotes && index + 1 < line.Length && line[index + 1] == '"')
                {
                    current.Append('"');
                    index++;
                }
                else
                {
                    inQuotes = !inQuotes;
                }
            }
            else if (ch == ',' && !inQuotes)
            {
                result.Add(current.ToString());
                current.Clear();
            }
            else
            {
                current.Append(ch);
            }
        }
        result.Add(current.ToString());
        return result;
    }
}

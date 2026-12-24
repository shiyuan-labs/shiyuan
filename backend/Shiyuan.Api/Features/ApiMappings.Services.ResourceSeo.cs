using System.Text.Json;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static readonly JsonSerializerOptions ResourceFaqJsonOptions = new(JsonSerializerDefaults.Web);

    private static ResourceFaqItem[] ParseResourceFaq(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return [];
        try
        {
            return JsonSerializer.Deserialize<ResourceFaqItem[]>(value, ResourceFaqJsonOptions) ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    private static string SerializeResourceFaq(IEnumerable<ResourceFaqItem>? items)
    {
        var normalized = (items ?? [])
            .Select(item => new ResourceFaqItem(
                (item.Question ?? string.Empty).Trim(),
                (item.Answer ?? string.Empty).Trim()))
            .Where(item => item.Question.Length > 0 && item.Answer.Length > 0)
            .Take(10)
            .ToArray();
        return normalized.Length == 0 ? string.Empty : JsonSerializer.Serialize(normalized, ResourceFaqJsonOptions);
    }

    private static (int Score, string[] Issues) EvaluateResourceSeo(ResourceItem resource)
    {
        var score = 0;
        var issues = new List<string>();

        void Check(bool passed, int points, string issue)
        {
            if (passed) score += points;
            else issues.Add(issue);
        }

        Check(resource.Title.Trim().Length >= 6, 10, "标题过短");
        Check(resource.Summary.Trim().Length >= 30, 10, "摘要少于 30 字");
        Check(resource.Description.Trim().Length >= 100, 15, "详情描述少于 100 字");
        Check(resource.SeoTitle.Trim().Length is >= 10 and <= 60, 10, "SEO 标题需 10-60 字");
        Check(resource.SeoDescription.Trim().Length is >= 50 and <= 160, 10, "SEO 描述需 50-160 字");
        Check(!string.IsNullOrWhiteSpace(resource.FocusKeyword), 10, "未填写重点关键词");
        Check(!string.IsNullOrWhiteSpace(resource.CoverImage), 5, "缺少封面图");
        Check(!string.IsNullOrWhiteSpace(resource.FileList), 5, "缺少文件清单");
        Check(!string.IsNullOrWhiteSpace(resource.Compatibility), 5, "缺少环境要求");
        Check(!string.IsNullOrWhiteSpace(resource.Changelog), 5, "缺少更新日志");
        Check(SplitMultiValue(resource.PreviewImages).Length > 0, 5, "缺少预览图");
        Check(ParseResourceFaq(resource.FaqJson).Length >= 2, 10, "FAQ 少于 2 条");

        return (Math.Clamp(score, 0, 100), issues.ToArray());
    }
}

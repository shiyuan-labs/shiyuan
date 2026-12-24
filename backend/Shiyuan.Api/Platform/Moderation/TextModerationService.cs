using System.Text.RegularExpressions;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Moderation;

public sealed record TextModerationResult(ModerationStatus Status, string Reason);

/// <summary>
/// Lightweight local pre-screen for user-generated text. It intentionally
/// errs on the side of manual review instead of auto-publishing suspicious
/// content. A severe match is hidden immediately and queued for an operator.
/// </summary>
public sealed class TextModerationService(IConfiguration configuration)
{
    private static readonly string[] DefaultForbiddenTerms =
    [
        "色情", "裸聊", "约炮", "援交", "卖淫", "嫖娼", "成人视频", "黄片",
        "毒品", "冰毒", "大麻", "摇头丸", "赌博", "博彩", "六合彩", "赌球",
        "诈骗", "洗钱", "枪支", "弹药", "炸药", "恐怖袭击", "杀人", "代开发票",
        "porn", "nude", "nsfw", "escort", "cocaine", "heroin", "meth", "casino", "gamble", "money laundering", "weapon"
    ];

    private static readonly Regex[] SuspiciousPatterns =
    [
        new(@"https?://|www\.", RegexOptions.IgnoreCase | RegexOptions.Compiled),
        new(@"(?:加|联系|私聊|私信).{0,6}(?:微信|qq|vx|v信|电报|telegram)", RegexOptions.IgnoreCase | RegexOptions.Compiled),
        new(@"(?:微信|qq|vx|v信|telegram|whatsapp)\s*[:：]?\s*[a-z0-9_-]{4,}", RegexOptions.IgnoreCase | RegexOptions.Compiled),
        new(@"1[3-9]\d{9}", RegexOptions.Compiled),
        new(@"(?:刷单|日赚|躺赚|兼职|代理|返利|低价出|免费送|扫码|二维码)", RegexOptions.Compiled)
    ];

    private readonly string[] _forbiddenTerms = ParseForbiddenTerms(configuration["Moderation:ForbiddenTerms"]);
    private readonly string[] _allowedTerms = ParseConfiguredTerms(configuration["Moderation:AllowedTerms"]);

    public TextModerationResult Moderate(string? content)
    {
        var raw = (content ?? string.Empty).Trim();
        if (raw.Length == 0) return new TextModerationResult(ModerationStatus.PendingReview, "内容为空");

        var normalized = Normalize(raw);
        var termScan = normalized;
        foreach (var allowed in _allowedTerms)
        {
            termScan = termScan.Replace(allowed, string.Empty, StringComparison.Ordinal);
        }

        if (_forbiddenTerms.Any(term => termScan.Contains(term, StringComparison.Ordinal)))
        {
            return new TextModerationResult(ModerationStatus.PendingReview, "疑似包含违禁内容，已转人工复核");
        }

        if (SuspiciousPatterns.Any(pattern => pattern.IsMatch(raw)))
        {
            return new TextModerationResult(ModerationStatus.PendingReview, "疑似包含广告、联系方式或外部链接，已转人工复核");
        }

        // Repeated characters and very short all-symbol content are common spam signals.
        if (Regex.IsMatch(normalized, @"(.)\1{7,}")) return new TextModerationResult(ModerationStatus.PendingReview, "疑似重复灌水，已转人工复核");
        if (raw.Length < 2 && !Regex.IsMatch(raw, @"[\u4e00-\u9fff]")) return new TextModerationResult(ModerationStatus.PendingReview, "内容过短，已转人工复核");

        return new TextModerationResult(ModerationStatus.Approved, string.Empty);
    }

    private static string[] ParseForbiddenTerms(string? value)
    {
        var configured = ParseConfiguredTerms(value);
        return DefaultForbiddenTerms.Select(Normalize).Concat(configured).Distinct(StringComparer.Ordinal).ToArray();
    }

    private static string[] ParseConfiguredTerms(string? value)
        => (value ?? string.Empty)
            .Split(new[] { ',', '，', '\n', ';', '；' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(Normalize)
            .Where(x => x.Length > 0)
            .Distinct(StringComparer.Ordinal)
            .ToArray();

    private static string Normalize(string value)
    {
        var normalized = value
            .ToLowerInvariant()
            .Replace(" ", string.Empty)
            .Replace("\u200b", string.Empty)
            .Replace("\u200c", string.Empty)
            .Replace("\u200d", string.Empty)
            .Replace("0", "o")
            .Replace("1", "i")
            .Replace("3", "e")
            .Replace("4", "a")
            .Replace("5", "s")
            .Replace("7", "t")
            .Replace("@", "a")
            .Replace("$", "s");
        normalized = Regex.Replace(normalized, @"[\p{Cf}\p{Mn}]", string.Empty);
        return Regex.Replace(normalized, @"[\p{P}\p{S}]", string.Empty);
    }
}

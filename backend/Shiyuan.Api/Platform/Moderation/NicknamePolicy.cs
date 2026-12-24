using System.Text;
using System.Text.RegularExpressions;

namespace Shiyuan.Api.Platform.Moderation;

/// <summary>
/// Registration nicknames must not impersonate platform staff. The matcher
/// normalizes full-width text, separators, case and common leetspeak before
/// checking Chinese and English reserved terms.
/// </summary>
public static class NicknamePolicy
{
    public const int MaxLength = 32;

    private static readonly string[] ReservedCjkTerms =
    [
        "管理", "站長", "站长", "站務", "站务", "客服", "官方",
        "版主", "審核", "审核", "運營", "运营"
    ];

    private static readonly string[] ReservedEnglishTerms =
    [
        "admin", "administrator", "superadmin", "sysadmin", "moderator",
        "webmaster", "official", "support", "staff", "owner", "root",
        "operator", "helpdesk", "customerservice", "service", "mod"
    ];

    // Short terms are too ambiguous for substring matching (model, rooted).
    private static readonly HashSet<string> ExactOnlyEnglishTerms =
        new(StringComparer.Ordinal) { "mod", "root" };

    private static readonly Regex SeparatorPattern =
        new(@"[\p{P}\p{S}\s]+", RegexOptions.Compiled | RegexOptions.CultureInvariant);

    private static readonly Regex InvisiblePattern =
        new(@"[\p{Cf}\p{Mn}]+", RegexOptions.Compiled | RegexOptions.CultureInvariant);

    private static readonly Regex EnglishTokenPattern =
        new(@"[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+", RegexOptions.Compiled | RegexOptions.CultureInvariant);

    private static readonly string[] CompactCjkTerms =
        ReservedCjkTerms.Select(Compact).Distinct(StringComparer.Ordinal).ToArray();

    private static readonly string[] CompactEnglishTerms =
        ReservedEnglishTerms.Select(Compact).Distinct(StringComparer.Ordinal).ToArray();

    public static string? ValidateLength(string? name)
    {
        var trimmed = (name ?? string.Empty).Trim();
        if (trimmed.Length == 0) return "昵称不能为空";
        if (trimmed.Length > MaxLength) return $"昵称不能超过 {MaxLength} 个字符";
        return null;
    }

    public static string? Validate(string? name)
    {
        var trimmed = (name ?? string.Empty).Trim();
        if (trimmed.Length == 0) return "昵称不能为空";
        if (trimmed.Length > MaxLength) return $"昵称不能超过 {MaxLength} 个字符";

        var compact = Compact(trimmed);
        if (CompactCjkTerms.Any(term => compact.Contains(term, StringComparison.Ordinal)))
        {
            return "昵称不能使用管理员、官方或客服等身份相关名称";
        }

        var tokens = EnglishTokenPattern.Matches(InvisiblePattern.Replace(trimmed.Normalize(NormalizationForm.FormKC), string.Empty))
            .Select(match => match.Value.ToLowerInvariant())
            .ToHashSet(StringComparer.Ordinal);

        foreach (var term in CompactEnglishTerms)
        {
            if (compact == term || tokens.Contains(term))
            {
                return "昵称不能使用管理员、官方或客服等身份相关名称";
            }

            if (ExactOnlyEnglishTerms.Contains(term))
            {
                // root123 / mod2026 are still impersonation, while rooted/model are not.
                if (compact.StartsWith(term, StringComparison.Ordinal)
                    && compact[term.Length..].All(char.IsDigit))
                {
                    return "昵称不能使用管理员、官方或客服等身份相关名称";
                }
                continue;
            }

            if (compact.StartsWith(term, StringComparison.Ordinal)
                || compact.EndsWith(term, StringComparison.Ordinal)
                || (compact.Length <= term.Length + 3 && compact.Contains(term, StringComparison.Ordinal)))
            {
                return "昵称不能使用管理员、官方或客服等身份相关名称";
            }
        }

        return null;
    }

    private static string Compact(string value)
    {
        var normalized = value
            .Normalize(NormalizationForm.FormKC)
            .ToLowerInvariant()
            .Replace('0', 'o')
            .Replace('1', 'i')
            .Replace('3', 'e')
            .Replace('4', 'a')
            .Replace('5', 's')
            .Replace('7', 't')
            .Replace('@', 'a')
            .Replace('$', 's');

        normalized = InvisiblePattern.Replace(normalized, string.Empty);
        return SeparatorPattern.Replace(normalized, string.Empty);
    }
}

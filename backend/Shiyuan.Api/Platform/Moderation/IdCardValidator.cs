using System.Text.RegularExpressions;

namespace Shiyuan.Api.Platform.Moderation;

public static class IdCardValidator
{
    private static readonly int[] Weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
    private const string CheckCodes = "10X98765432";

    public static bool TryNormalize(string? input, out string normalized, out string error)
    {
        normalized = (input ?? string.Empty).Trim().ToUpperInvariant();
        error = string.Empty;

        if (!Regex.IsMatch(normalized, @"^\d{17}[\dX]$"))
        {
            error = "身份证号需为 18 位，最后一位可以是数字或 X";
            return false;
        }

        if (!DateTime.TryParseExact(normalized.Substring(6, 8), "yyyyMMdd", null, System.Globalization.DateTimeStyles.None, out var birthDate)
            || birthDate > DateTime.Today
            || birthDate < new DateTime(1900, 1, 1))
        {
            error = "身份证号中的出生日期无效";
            return false;
        }

        var region = int.Parse(normalized[..6]);
        if (region < 110000 || region > 820000)
        {
            error = "身份证号中的地区码无效";
            return false;
        }

        var sum = 0;
        for (var i = 0; i < 17; i++) sum += (normalized[i] - '0') * Weights[i];
        if (CheckCodes[sum % 11] != normalized[17])
        {
            error = "身份证号校验位不正确";
            return false;
        }

        return true;
    }

    public static string Mask(string normalized)
        => normalized.Length == 18 ? $"{normalized[..6]}********{normalized[^4..]}" : "********";
}

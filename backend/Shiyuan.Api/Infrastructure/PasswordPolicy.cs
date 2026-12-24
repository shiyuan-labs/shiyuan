namespace Shiyuan.Api.Infrastructure;

public static class PasswordPolicy
{
    public const int MinLength = 8;
    public const int MaxLength = 128;
    public const string Punctuation = "!@#$%^&*()-_=+[]{};:,.?/|~";

    public static string? Validate(string? password)
    {
        if (string.IsNullOrWhiteSpace(password))
        {
            return "密码不能为空";
        }
        if (password.Length < MinLength)
        {
            return $"密码至少 {MinLength} 位";
        }
        if (password.Length > MaxLength)
        {
            return $"密码不能超过 {MaxLength} 位";
        }
        if (!password.Any(char.IsAsciiLetter))
        {
            return "密码必须包含英文字母";
        }
        if (!password.Any(char.IsAsciiDigit))
        {
            return "密码必须包含数字";
        }
        if (!password.Any(character => Punctuation.IndexOf(character) >= 0))
        {
            return "密码必须包含常用标点符号";
        }
        return null;
    }
}

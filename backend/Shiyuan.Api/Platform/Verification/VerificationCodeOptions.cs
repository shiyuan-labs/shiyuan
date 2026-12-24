namespace Shiyuan.Api.Platform.Verification;

public sealed class VerificationCodeOptions
{
    public int CodeTtlMinutes { get; set; } = 10;
    public int CooldownSeconds { get; set; } = 60;
    public int MaxAttempts { get; set; } = 5;
    public bool RevealCode { get; set; } = true;
    public SmtpVerificationOptions Smtp { get; set; } = new();
}

public sealed class SmtpVerificationOptions
{
    public bool Enabled { get; set; }
    public int MaxAttempts { get; set; } = 3;
    public string ResetTimeZone { get; set; } = "Asia/Shanghai";
    public string FromAddress { get; set; } = "noreply@src.best";
    public string FromName { get; set; } = "拾源";
    public List<SmtpProviderOptions> Providers { get; set; } = [];
}

public sealed class SmtpProviderOptions
{
    public string Name { get; set; } = string.Empty;

    /// <summary>Smtp, MailtrapApi or ResendApi.</summary>
    public string Mode { get; set; } = "Smtp";

    public bool Enabled { get; set; } = true;

    public string Host { get; set; } = string.Empty;
    public int Port { get; set; } = 587;

    /// <summary>starttls is supported for the current providers.</summary>
    public string Security { get; set; } = "starttls";

    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;

    public string ApiToken { get; set; } = string.Empty;
    public string Endpoint { get; set; } = "https://send.api.mailtrap.io/api/send";

    public string? FromAddress { get; set; }
    public string? FromName { get; set; }
    public int DailyLimit { get; set; }
}

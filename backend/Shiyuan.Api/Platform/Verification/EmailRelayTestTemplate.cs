using System.Net;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Verification;

public static class EmailRelayTestTemplate
{
    public const string DefaultSubject = "【拾源】邮件中继测试";
    public const string DefaultBody = """
        这是一封来自「拾源」的邮件中继测试邮件。

        中继服务：{{provider}}
        收件邮箱：{{recipient}}
        发送时间：{{time}}

        如果你收到这封邮件，说明该中继服务可以正常发信。
        """;

    public static readonly string[] Placeholders = ["{{provider}}", "{{recipient}}", "{{time}}"];

    public static string Render(
        string template,
        EmailRelayProvider provider,
        string recipient,
        DateTime utcNow,
        TimeZoneInfo zone)
    {
        var localTime = TimeZoneInfo.ConvertTimeFromUtc(
            DateTime.SpecifyKind(utcNow, DateTimeKind.Utc),
            zone);
        return template
            .Replace("{{provider}}", provider.Name, StringComparison.OrdinalIgnoreCase)
            .Replace("{{recipient}}", recipient, StringComparison.OrdinalIgnoreCase)
            .Replace("{{time}}", localTime.ToString("yyyy/MM/dd HH:mm"), StringComparison.OrdinalIgnoreCase);
    }

    public static string BuildHtml(string body) => $"""
        <div style="margin:0 auto;max-width:520px;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#171716;">
          <p style="margin:0 0 8px;color:#c41628;font-size:13px;font-weight:600;">拾源 SRC.BEST</p>
          <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;">邮件中继测试</h1>
          <div style="margin:0;color:#5f5f5b;font-size:14px;line-height:1.7;white-space:pre-wrap;">{WebUtility.HtmlEncode(body)}</div>
          <p style="margin:20px 0 0;color:#6c6c66;font-size:12px;line-height:1.6;">此邮件由后台手动触发，用于检测邮件中继服务是否可用。</p>
        </div>
        """;
}

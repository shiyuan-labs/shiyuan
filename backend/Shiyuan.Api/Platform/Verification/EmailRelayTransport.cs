using System.Net.Http.Json;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;
using Resend;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Platform.Verification;

/// <summary>
/// Low-level delivery through a single configured relay provider. Used by both
/// verification emails and admin-triggered test messages.
/// </summary>
public sealed class EmailRelayTransport(
    IHttpClientFactory httpClientFactory,
    SecretProtector secrets,
    IHostEnvironment? environment = null)
{
    public async Task SendAsync(
        EmailRelayProvider provider,
        SmtpVerificationOptions smtp,
        string destination,
        string subject,
        string text,
        string html,
        CancellationToken cancellationToken)
    {
        var fromAddress = FirstNonEmpty(provider.FromAddress, smtp.FromAddress);
        var fromName = FirstNonEmpty(provider.FromName, smtp.FromName);
        if (string.IsNullOrWhiteSpace(fromAddress))
        {
            throw new InvalidOperationException($"Provider {provider.Name} has no from address");
        }

        var apiToken = secrets.Unprotect(provider.ApiToken);
        var password = secrets.Unprotect(provider.Password);

        if (string.Equals(provider.Mode, "MailtrapApi", StringComparison.OrdinalIgnoreCase))
        {
            await SendMailtrapAsync(provider, apiToken, fromAddress, fromName, destination, subject, text, html, cancellationToken);
            return;
        }

        if (string.Equals(provider.Mode, "ResendApi", StringComparison.OrdinalIgnoreCase))
        {
            await SendResendAsync(apiToken, fromAddress, fromName, destination, subject, text, html, cancellationToken);
            return;
        }

        if (!string.Equals(provider.Security, "starttls", StringComparison.OrdinalIgnoreCase))
        {
            throw new NotSupportedException($"Provider {provider.Name} uses unsupported SMTP security {provider.Security}");
        }

        if (environment is not null && !environment.IsEnvironment("Testing"))
            await EnsurePublicRelayHostAsync(provider.Host, cancellationToken);

        var message = new MimeMessage();
        message.From.Add(new MailboxAddress(fromName, fromAddress));
        message.To.Add(MailboxAddress.Parse(destination));
        message.Subject = subject;
        message.Body = new BodyBuilder
        {
            TextBody = text,
            HtmlBody = html
        }.ToMessageBody();

        using var client = new SmtpClient
        {
            Timeout = 20000
        };
        try
        {
            await client.ConnectAsync(provider.Host, provider.Port, SecureSocketOptions.StartTls, cancellationToken);
            await client.AuthenticateAsync(provider.Username, password, cancellationToken);
            await client.SendAsync(message, cancellationToken);
            await client.DisconnectAsync(true, cancellationToken);
        }
        catch (Exception exception)
        {
            if (client.IsConnected)
            {
                await client.DisconnectAsync(true, CancellationToken.None);
            }
            if (exception is OperationCanceledException && cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            throw new InvalidOperationException(TranslateSmtpError(exception), exception);
        }
    }

    private async Task SendResendAsync(
        string apiToken,
        string fromAddress,
        string fromName,
        string destination,
        string subject,
        string text,
        string html,
        CancellationToken cancellationToken)
    {
        var client = ResendClient.Create(apiToken);
        var message = new EmailMessage
        {
            From = string.IsNullOrWhiteSpace(fromName) ? fromAddress : $"{fromName} <{fromAddress}>",
            Subject = subject,
            TextBody = text,
            HtmlBody = html
        };
        message.To.Add(destination);

        ResendResponse<Guid> response;
        try
        {
            response = await client.EmailSendAsync(message, cancellationToken);
        }
        catch (Exception exception)
        {
            if (exception is OperationCanceledException && cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            throw new InvalidOperationException(TranslateResendError(exception.Message), exception);
        }

        if (!response.Success)
        {
            var messageText = response.Exception?.Message ?? "Resend API 返回失败";
            throw new InvalidOperationException(TranslateResendError(messageText), response.Exception);
        }
    }

    private static string TranslateResendError(string message)
    {
        if (message.Contains("invalid api key", StringComparison.OrdinalIgnoreCase)
            || message.Contains("api key is invalid", StringComparison.OrdinalIgnoreCase)
            || message.Contains("unauthorized", StringComparison.OrdinalIgnoreCase))
        {
            return $"Resend API Token 无效或已失效，请检查配置。服务商原始错误：{message}";
        }
        if (message.Contains("not verified", StringComparison.OrdinalIgnoreCase)
            || message.Contains("domain", StringComparison.OrdinalIgnoreCase)
            && message.Contains("verify", StringComparison.OrdinalIgnoreCase))
        {
            return $"发件域名尚未在 Resend 验证，请先在 Resend 后台完成域名验证。服务商原始错误：{message}";
        }
        if (message.Contains("testing emails", StringComparison.OrdinalIgnoreCase)
            || message.Contains("own email", StringComparison.OrdinalIgnoreCase))
        {
            return $"Resend 当前处于测试模式，只能发送到账户绑定邮箱；请先验证发件域名。服务商原始错误：{message}";
        }
        return $"Resend 发送失败：{message}";
    }

    private static string TranslateSmtpError(Exception exception)
    {
        var message = exception.Message;
        if (message.Contains("verified domains", StringComparison.OrdinalIgnoreCase)
            || message.Contains("domini verificati", StringComparison.OrdinalIgnoreCase))
        {
            return $"发件域名未在邮件服务商处验证，请先完成域名验证，或将发件邮箱改为已验证的域名。服务商原始错误：{message}";
        }

        if (exception is MailKit.Security.AuthenticationException
            || message.Contains("authentication", StringComparison.OrdinalIgnoreCase)
            || message.Contains("authenticated", StringComparison.OrdinalIgnoreCase))
        {
            return $"SMTP 认证失败，请检查用户名、密码和 STARTTLS 配置。服务商原始错误：{message}";
        }

        return message;
    }

    private async Task SendMailtrapAsync(
        EmailRelayProvider provider,
        string apiToken,
        string fromAddress,
        string fromName,
        string destination,
        string subject,
        string text,
        string html,
        CancellationToken cancellationToken)
    {
        var client = httpClientFactory.CreateClient(nameof(EmailRelayTransport));
        var endpoint = string.IsNullOrWhiteSpace(provider.Endpoint)
            ? "https://send.api.mailtrap.io/api/send"
            : provider.Endpoint;
        var endpointUri = new Uri(endpoint);
        if (environment is not null && !environment.IsEnvironment("Testing"))
            await RemoteUrlGuard.ValidateAsync(endpointUri, cancellationToken);
        using var request = new HttpRequestMessage(HttpMethod.Post, endpointUri);
        request.Headers.TryAddWithoutValidation("Api-Token", apiToken);
        request.Headers.TryAddWithoutValidation("User-Agent", "Shiyuan/1.0");
        request.Content = JsonContent.Create(new
        {
            from = new { email = fromAddress, name = fromName },
            to = new[] { new { email = destination } },
            subject,
            text,
            html,
            category = "Verification"
        });

        using var response = await client.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new InvalidOperationException(
                $"Mailtrap API returned {(int)response.StatusCode}: {Trim(body, 300)}");
        }
    }

    private async Task EnsurePublicRelayHostAsync(string host, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(host)) throw new InvalidOperationException("SMTP 服务器地址不能为空");
        var addresses = await System.Net.Dns.GetHostAddressesAsync(host, cancellationToken);
        if (addresses.Length == 0 || addresses.Any(RemoteUrlGuard.IsBlocked))
            throw new InvalidOperationException("不允许连接内网或保留地址的 SMTP 服务器");
    }

    private static string FirstNonEmpty(params string?[] values)
        => values.FirstOrDefault(value => !string.IsNullOrWhiteSpace(value))?.Trim() ?? string.Empty;

    private static string Trim(string value, int length)
        => value.Length <= length ? value : value[..length];
}

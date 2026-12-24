namespace Shiyuan.Api.Platform.Verification;

/// <summary>
/// Placeholder sender for the period before an email provider exists.
/// The API can still return the code to the frontend when Verification:RevealCode is true.
/// </summary>
public sealed class LoggingVerificationCodeSender(ILogger<LoggingVerificationCodeSender> logger) : IVerificationCodeSender
{
    public Task SendAsync(string destination, string code, string purpose, CancellationToken cancellationToken)
    {
        logger.LogInformation("Verification code generated for {Destination} ({Purpose})", destination, purpose);
        return Task.CompletedTask;
    }
}

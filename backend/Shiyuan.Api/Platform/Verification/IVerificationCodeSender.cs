namespace Shiyuan.Api.Platform.Verification;

public interface IVerificationCodeSender
{
    Task SendAsync(string destination, string code, string purpose, CancellationToken cancellationToken);
}

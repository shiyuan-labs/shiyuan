using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace Shiyuan.Api.Tests;

public sealed class TestApplicationFactory : WebApplicationFactory<Program>
{
    private readonly string _dbPath = Path.Combine(Path.GetTempPath(), $"shiyuan-tests-{Guid.NewGuid():N}.db");
    private readonly string _mediaRoot = Path.Combine(Path.GetTempPath(), $"shiyuan-media-tests-{Guid.NewGuid():N}");

    public string MediaRoot => _mediaRoot;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, config) =>
        {
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = _dbPath,
                ["Jwt:Key"] = "shiyuan-test-secret-key-1234567890",
                ["Verification:RevealCode"] = "true",
                ["AdminTwoFactor:AllowStaticCode"] = "true",
                ["Moderation:CommentCooldownSeconds"] = "0",
                ["Moderation:QuestionCooldownSeconds"] = "0",
                ["Support:TicketCooldownSeconds"] = "0",
                ["Verification:CooldownSeconds"] = "0",
                ["Captcha:Enabled"] = "false",
                ["Wallet:RegistrationBonus"] = "888",
                ["Payments:Yipay:Pid"] = "1001",
                ["Payments:Yipay:Key"] = "test-secret",
                ["Payments:Yipay:SubmitUrl"] = "https://z-pay.cn/submit.php",
                ["Payments:Yipay:NotifyUrl"] = "https://src.best/api/payments/yipay/notify",
                ["Payments:Yipay:ReturnUrl"] = "https://src.best/payment/return",
                // Keep integration tests offline. Refund HTTP behavior is covered by unit tests.
                ["Payments:Yipay:RefundUrl"] = "",
                ["Payments:Yipay:Sitename"] = "拾源",
                ["Security:Alerts:Enabled"] = "false",
                ["MediaLibrary:Root"] = _mediaRoot,
                ["MediaLibrary:PublicBaseUrl"] = "/media-library"
            });
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (File.Exists(_dbPath))
        {
            File.Delete(_dbPath);
        }
        if (Directory.Exists(_mediaRoot))
        {
            Directory.Delete(_mediaRoot, recursive: true);
        }
    }
}

using System.Security.Cryptography;
using System.Text;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Shiyuan.Api.Platform.Payments;

namespace Shiyuan.Api.Tests;

public class YipayServiceTests
{
    private static YipayService CreateService()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Payments:Yipay:Pid"] = "1001",
                ["Payments:Yipay:Key"] = "test-secret",
                ["Payments:Yipay:SubmitUrl"] = "https://z-pay.cn/submit.php",
                ["Payments:Yipay:NotifyUrl"] = "https://src.best/api/payments/yipay/notify",
                ["Payments:Yipay:ReturnUrl"] = "https://src.best/payment/return",
                ["Payments:Yipay:Sitename"] = "拾源"
            })
            .Build();
        return new YipayService(configuration);
    }

    [Fact]
    public void BuildPayUrl_ShouldIncludeYipayParametersAndSignature()
    {
        var service = CreateService();

        var url = service.BuildPayUrl("wechatpay", "R202611080001", 390.00m, "测试资源");

        url.Should().StartWith("https://z-pay.cn/submit.php?");
        url.Should().Contain("pid=1001");
        url.Should().Contain("type=wxpay");
        url.Should().Contain("out_trade_no=R202611080001");
        url.Should().Contain("money=390.00");
        url.Should().Contain("return_url=https%3A%2F%2Fsrc.best%2Fpayment%2Freturn%3ForderNo%3DR202611080001");
        url.Should().Contain("sign_type=MD5");
        url.Should().MatchRegex("sign=[0-9a-f]{32}");
    }

    [Fact]
    public void TryVerifyNotify_ShouldAcceptValidMd5AndRejectTampering()
    {
        var service = CreateService();
        var parameters = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["pid"] = "1001",
            ["out_trade_no"] = "R202611080001",
            ["money"] = "390.00",
            ["trade_no"] = "T202611080001",
            ["trade_status"] = "TRADE_SUCCESS"
        };
        var canonical = string.Join("&", parameters
            .OrderBy(pair => pair.Key, StringComparer.Ordinal)
            .Select(pair => $"{pair.Key}={pair.Value}"));
        parameters["sign"] = Convert.ToHexString(
            MD5.HashData(Encoding.UTF8.GetBytes(canonical + "test-secret"))).ToLowerInvariant();
        parameters["sign_type"] = "MD5";

        service.TryVerifyNotify(parameters, out var notification).Should().BeTrue();
        notification.OrderNo.Should().Be("R202611080001");
        notification.Amount.Should().Be(390.00m);
        notification.TradeNo.Should().Be("T202611080001");
        YipayService.IsPaidStatus(notification.Status).Should().BeTrue();

        parameters["money"] = "1.00";
        service.TryVerifyNotify(parameters, out _).Should().BeFalse();
    }

    [Fact]
    public void BuildPayUrl_ShouldRejectUnsupportedChannel()
    {
        var service = CreateService();

        FluentActions.Invoking(() => service.BuildPayUrl("wallet", "R1", 10m, "测试"))
            .Should().Throw<InvalidOperationException>();
    }
}

using System.Net;
using System.Text;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Shiyuan.Api.Platform.Payments;

namespace Shiyuan.Api.Tests;

public class YipayRefundServiceTests
{
    private static YipayRefundService CreateService(HttpMessageHandler handler, string? refundUrl = "https://refund.example/api.php?act=refund")
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Payments:Yipay:Pid"] = "1001",
                ["Payments:Yipay:Key"] = "test-secret",
                ["Payments:Yipay:RefundUrl"] = refundUrl
            })
            .Build();
        return new YipayRefundService(configuration, new StubHttpClientFactory(handler));
    }

    [Fact]
    public async Task RefundAsync_ShouldPostDocumentedParametersAndParseSuccess()
    {
        var handler = new CapturingHandler(_ => JsonResponse("""{"code":1,"msg":"退款成功"}"""));
        var service = CreateService(handler);

        var result = await service.RefundAsync("R202611080001", "T202611080001", 1.50m);

        result.Success.Should().BeTrue();
        result.OutcomeUnknown.Should().BeFalse();
        result.Message.Should().Be("退款成功");
        handler.Request.Should().NotBeNull();
        handler.Request!.Method.Should().Be(HttpMethod.Post);
        handler.Request.RequestUri!.ToString().Should().Be("https://refund.example/api.php?act=refund");
        handler.Body.Should().Contain("pid=1001");
        handler.Body.Should().Contain("key=test-secret");
        handler.Body.Should().Contain("out_trade_no=R202611080001");
        handler.Body.Should().NotContain("&trade_no=");
        handler.Body.Should().NotStartWith("trade_no=");
        handler.Body.Should().Contain("money=1.50");
    }

    [Fact]
    public async Task RefundAsync_ShouldTreatProviderRejectionAsDefinitiveFailure()
    {
        var handler = new CapturingHandler(_ => JsonResponse("""{"code":"error","msg":"订单不存在"}"""));
        var service = CreateService(handler);

        var result = await service.RefundAsync("R1", null, 1.00m);

        result.Success.Should().BeFalse();
        result.OutcomeUnknown.Should().BeFalse();
        result.Message.Should().Be("订单不存在");
        handler.Body.Should().NotContain("&trade_no=");
    }

    [Fact]
    public async Task RefundAsync_ShouldMarkUnparsableResponseAsUnknown()
    {
        var handler = new CapturingHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent("<html>gateway error</html>", Encoding.UTF8, "text/html")
        });
        var service = CreateService(handler);

        var result = await service.RefundAsync("R1", "T1", 1.00m);

        result.Success.Should().BeFalse();
        result.OutcomeUnknown.Should().BeTrue();
        result.Message.Should().Contain("无法解析");
    }

    [Fact]
    public async Task RefundAsync_ShouldMarkHttpFailureAsUnknown()
    {
        var handler = new CapturingHandler(_ => new HttpResponseMessage(HttpStatusCode.BadGateway));
        var service = CreateService(handler);

        var result = await service.RefundAsync("R1", "T1", 1.00m);

        result.Success.Should().BeFalse();
        result.OutcomeUnknown.Should().BeTrue();
        result.Message.Should().Contain("HTTP 502");
    }

    [Fact]
    public async Task RefundAsync_ShouldRejectWhenRefundUrlIsNotConfigured()
    {
        var handler = new CapturingHandler(_ => JsonResponse("""{"code":1,"msg":"退款成功"}"""));
        var service = CreateService(handler, refundUrl: "");

        var result = await service.RefundAsync("R1", "T1", 1.00m);

        result.Success.Should().BeFalse();
        result.OutcomeUnknown.Should().BeFalse();
        result.Message.Should().Contain("未配置");
        handler.Request.Should().BeNull();
    }

    private static HttpResponseMessage JsonResponse(string json) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(json, Encoding.UTF8, "application/json")
    };

    private sealed class StubHttpClientFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private sealed class CapturingHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public HttpRequestMessage? Request { get; private set; }
        public string? Body { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            Request = request;
            Body = request.Content is null
                ? null
                : await request.Content.ReadAsStringAsync(cancellationToken);
            return respond(request);
        }
    }
}

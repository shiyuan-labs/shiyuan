using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task YipayPayment_ShouldCreateSignedUrl_AndCompleteOrderViaNotify()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var resources = await GetAllResourcesAsync();
        var resource = resources
            .Where(x => x.Price > 0 && !x.Consignment)
            .OrderBy(x => x.Price)
            .First();

        var create = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var orderNo = created.GetProperty("orderNo").GetString()!;
        var payableAmount = created.GetProperty("payableAmount").GetDecimal();

        var pay = await buyerClient.PostAsJsonAsync($"/api/orders/{orderNo}/yipay", new { channelCode = "alipay" });
        pay.StatusCode.Should().Be(HttpStatusCode.OK, await pay.Content.ReadAsStringAsync());
        var payUrl = JsonDocument.Parse(await pay.Content.ReadAsStringAsync()).RootElement.GetProperty("payUrl").GetString()!;
        payUrl.Should().Contain("type=alipay");
        payUrl.Should().Contain("sign_type=MD5");
        payUrl.Should().Contain("out_trade_no=" + orderNo);

        var notify = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["pid"] = "1001",
            ["out_trade_no"] = orderNo,
            ["money"] = payableAmount.ToString("0.00", CultureInfo.InvariantCulture),
            ["trade_no"] = $"T{Guid.NewGuid():N}",
            ["trade_status"] = "TRADE_SUCCESS"
        };
        var canonical = string.Join("&", notify
            .OrderBy(pair => pair.Key, StringComparer.Ordinal)
            .Select(pair => $"{pair.Key}={pair.Value}"));
        notify["sign"] = Convert.ToHexString(
            MD5.HashData(Encoding.UTF8.GetBytes(canonical + "test-secret"))).ToLowerInvariant();
        notify["sign_type"] = "MD5";

        var notifyResponse = await _client.PostAsync("/api/payments/yipay/notify", new FormUrlEncodedContent(notify));
        notifyResponse.StatusCode.Should().Be(HttpStatusCode.OK, await notifyResponse.Content.ReadAsStringAsync());
        (await notifyResponse.Content.ReadAsStringAsync()).Should().Be("success");

        var orders = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/orders")).Content.ReadAsStringAsync()).RootElement;
        var paidOrder = orders.EnumerateArray().First(x => x.GetProperty("orderNo").GetString() == orderNo);
        paidOrder.GetProperty("status").GetString().Should().Be("Paid");
    }
}

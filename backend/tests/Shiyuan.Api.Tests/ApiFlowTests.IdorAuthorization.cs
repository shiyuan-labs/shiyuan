using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task CrossUserOrderRefundAndDelivery_ShouldBeDenied()
    {
        var owner = await RegisterAndLoginAsync();
        using var ownerClient = CreateAuthorizedClient(owner.Token);
        var other = await RegisterAndLoginAsync();
        using var otherClient = CreateAuthorizedClient(other.Token);

        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        var resource = page!.Items
            .Where(x => x.Price > 0 && x.Price <= 800 && !x.Consignment && (x.InventoryAvailable ?? 1) > 0)
            .OrderBy(x => x.Price)
            .First();

        var orderResponse = await ownerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        orderResponse.StatusCode.Should().Be(HttpStatusCode.OK, await orderResponse.Content.ReadAsStringAsync());
        var orderNo = JsonDocument.Parse(await orderResponse.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString()!;
        (await ownerClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var refundResponse = await ownerClient.PostAsJsonAsync("/api/account/refunds", new
        {
            orderNo,
            reason = "越权回归测试",
            detail = "验证其他用户不能读取或操作该退款"
        });
        refundResponse.StatusCode.Should().Be(HttpStatusCode.OK, await refundResponse.Content.ReadAsStringAsync());
        var refund = JsonDocument.Parse(await refundResponse.Content.ReadAsStringAsync()).RootElement;
        var refundId = refund.GetProperty("id").GetInt32();
        var ticketId = refund.GetProperty("ticketId").GetInt32();

        (await otherClient.GetAsync($"/api/orders/{orderNo}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await otherClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await otherClient.PostAsync($"/api/orders/{orderNo}/cancel", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await otherClient.PostAsJsonAsync($"/api/orders/{orderNo}/location", new
        {
            location = "31.2304,121.4737",
            locationConsent = true
        })).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await otherClient.PostAsJsonAsync("/api/account/refunds", new
        {
            orderNo,
            reason = "尝试替他人申请退款"
        })).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await otherClient.GetAsync($"/api/account/tickets/{ticketId}")).StatusCode.Should().Be(HttpStatusCode.NotFound);

        var otherRefunds = await otherClient.GetFromJsonAsync<JsonElement>("/api/account/refunds", JsonOptions);
        otherRefunds.EnumerateArray().Should().NotContain(x => x.GetProperty("id").GetInt32() == refundId);
        var otherTickets = await otherClient.GetFromJsonAsync<JsonElement>("/api/account/tickets", JsonOptions);
        otherTickets.EnumerateArray().Should().NotContain(x => x.GetProperty("id").GetInt32() == ticketId);

        (await otherClient.PostAsync($"/api/resources/{resource.Slug}/delivery-open", null)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await otherClient.PostAsync($"/api/resources/{resource.Slug}/delivery-reissue", null)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }
}

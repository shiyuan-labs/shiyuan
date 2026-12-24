using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task ResourceOrder_ShouldPay_AndUnlockPanLink()
    {
        var login = await LoginAsync("demo@shiyuan.local", "Demo123!");
        using var authClient = CreateAuthorizedClient(login.Token);

        var resources = await GetAllResourcesAsync();
        var target = resources!.First(x => x.VipIncluded == false);

        var order = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = target.Id });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderPayload = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement;
        var orderNo = orderPayload.GetProperty("orderNo").GetString();

        var pay = await authClient.PostAsync($"/api/orders/{orderNo}/pay", null);
        pay.StatusCode.Should().Be(HttpStatusCode.OK);

        var detail = await authClient.GetAsync($"/api/resources/{target.Slug}");
        var detailPayload = JsonDocument.Parse(await detail.Content.ReadAsStringAsync()).RootElement;
        var resourcePayload = detailPayload.GetProperty("resource");
        resourcePayload.GetProperty("unlocked").GetBoolean().Should().BeTrue();
        resourcePayload.GetProperty("delivery").GetProperty("status").GetString().Should().Be("available");
        var deliveryOpen = await authClient.PostAsync($"/api/resources/{target.Slug}/delivery-open", null);
        deliveryOpen.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await deliveryOpen.Content.ReadAsStringAsync()).RootElement.GetProperty("panUrl").GetString().Should().NotBeNullOrWhiteSpace();
    }

}

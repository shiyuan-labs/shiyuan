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
    public async Task MembershipOrder_ShouldActivateVip_OnDashboard()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);

        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var planId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "lifetime-vip").GetProperty("id").GetInt32();

        var order = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();

        var pay = await authClient.PostAsync($"/api/orders/{orderNo}/pay", null);
        pay.StatusCode.Should().Be(HttpStatusCode.OK);

        var dashboard = JsonDocument.Parse(await (await authClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        dashboard.GetProperty("vip").GetProperty("name").GetString().Should().Be("终身VIP");
    }

}

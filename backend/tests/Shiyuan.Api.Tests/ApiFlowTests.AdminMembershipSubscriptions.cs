using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_ShouldGrantExtendAndCancelMembershipSubscription()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var user = await RegisterAndLoginAsync();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        await adminClient.PutAsJsonAsync($"/api/admin/users/{user.User.Id}", new
        {
            name = $"会员测试 {suffix}",
            role = "User",
            avatarUrl = ""
        });

        var plans = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/membership-plans?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        var plan = plans.GetProperty("items").EnumerateArray().First(x => !x.GetProperty("isLifetime").GetBoolean());
        var planId = plan.GetProperty("id").GetInt32();
        var planDays = plan.GetProperty("durationDays").GetInt32();

        var grant = await adminClient.PostAsJsonAsync($"/api/admin/users/{user.User.Id}/membership-grant", new
        {
            planId,
            days = planDays + 5,
            note = "E2E 赠送会员"
        });
        grant.StatusCode.Should().Be(HttpStatusCode.OK, await grant.Content.ReadAsStringAsync());
        var granted = JsonDocument.Parse(await grant.Content.ReadAsStringAsync()).RootElement;
        var subscriptionId = granted.GetProperty("id").GetInt32();
        granted.GetProperty("status").GetString().Should().Be("active");
        granted.GetProperty("expiresAt").GetDateTime().Should().BeAfter(DateTime.UtcNow.AddDays(planDays));

        var list = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/membership-subscriptions?page=1&pageSize=100&search={Uri.EscapeDataString(user.User.Email)}")).Content.ReadAsStringAsync()).RootElement;
        list.GetProperty("total").GetInt32().Should().BeGreaterThan(0);
        var listed = list.GetProperty("items").EnumerateArray().First(x => x.GetProperty("id").GetInt32() == subscriptionId);
        listed.GetProperty("userEmail").GetString().Should().Be(user.User.Email);

        var beforeExtend = listed.GetProperty("expiresAt").GetDateTime();
        var extend = await adminClient.PostAsJsonAsync($"/api/admin/membership-subscriptions/{subscriptionId}/extend", new
        {
            days = 7,
            note = "E2E 延长会员"
        });
        extend.StatusCode.Should().Be(HttpStatusCode.OK, await extend.Content.ReadAsStringAsync());
        var extended = JsonDocument.Parse(await extend.Content.ReadAsStringAsync()).RootElement;
        extended.GetProperty("expiresAt").GetDateTime().Should().BeAfter(beforeExtend.AddDays(6));

        var cancel = await adminClient.PostAsJsonAsync($"/api/admin/membership-subscriptions/{subscriptionId}/cancel", new
        {
            note = "E2E 取消会员"
        });
        cancel.StatusCode.Should().Be(HttpStatusCode.OK, await cancel.Content.ReadAsStringAsync());
        JsonDocument.Parse(await cancel.Content.ReadAsStringAsync()).RootElement.GetProperty("status").GetString().Should().Be("cancelled");
    }
}

using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_ShouldCreateGroupBuyCampaign_AndPublicEndpointShouldExposeIt()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var resources = JsonDocument.Parse(await (await _client.GetAsync("/api/resources?page=1&pageSize=1")).Content.ReadAsStringAsync()).RootElement;
        var targetResourceId = resources.GetProperty("items")[0].GetProperty("id").GetInt32();

        var invalid = await adminClient.PostAsJsonAsync("/api/admin/campaigns", new
        {
            title = "无效拼团活动",
            slug = $"invalid-group-{suffix}",
            summary = "验证拼团人数下限",
            coverImage = "",
            badge = "拼团",
            placement = "HomeHero",
            landingPath = "/resources",
            startsAt = DateTime.UtcNow.AddMinutes(-5),
            endsAt = DateTime.UtcNow.AddDays(1),
            sortOrder = 1,
            isActive = true,
            activityType = "GroupBuy",
            targetResourceId,
            groupSize = 1,
            groupPrice = 99,
            groupExpireHours = 24
        });
        invalid.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var create = await adminClient.PostAsJsonAsync("/api/admin/campaigns", new
        {
            title = "三人成团",
            slug = $"group-buy-{suffix}",
            summary = "三人成团，拼团价 99 星币",
            coverImage = "",
            badge = "拼团",
            placement = "HomeHero",
            landingPath = "/resources",
            startsAt = DateTime.UtcNow.AddMinutes(-5),
            endsAt = DateTime.UtcNow.AddDays(1),
            sortOrder = 1,
            isActive = true,
            activityType = "GroupBuy",
            targetResourceId,
            groupSize = 3,
            groupPrice = 99,
            groupExpireHours = 24,
            activityNote = "人数不足自动退款"
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var payload = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var id = payload.GetProperty("id").GetInt32();
        payload.GetProperty("activityType").GetString().Should().Be("GroupBuy");
        payload.GetProperty("groupSize").GetInt32().Should().Be(3);
        payload.GetProperty("groupPrice").GetDecimal().Should().Be(99);
        payload.GetProperty("groupExpireHours").GetInt32().Should().Be(24);
        payload.GetProperty("activityNote").GetString().Should().Be("人数不足自动退款");

        var publicCampaigns = JsonDocument.Parse(await (await _client.GetAsync("/api/campaigns?placement=HomeHero")).Content.ReadAsStringAsync()).RootElement;
        publicCampaigns.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == id && x.GetProperty("activityType").GetString() == "GroupBuy").Should().BeTrue();

        (await adminClient.DeleteAsync($"/api/admin/campaigns/{id}")).StatusCode.Should().Be(HttpStatusCode.OK);
    }
}

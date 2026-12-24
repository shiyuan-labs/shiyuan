using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task GroupBuy_ShouldCompleteAfterEnoughMembersJoin()
    {
        await EnsureWalletChannelAsync();
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var resource = await PickResourceAsync();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var campaign = await CreateGroupBuyCampaignAsync(adminClient, resource.Id, 3, 99, suffix);

        var leader = await RegisterAndLoginAsync();
        using var leaderClient = CreateAuthorizedClient(leader.Token);
        var second = await RegisterAndLoginAsync();
        using var secondClient = CreateAuthorizedClient(second.Token);
        var third = await RegisterAndLoginAsync();
        using var thirdClient = CreateAuthorizedClient(third.Token);

        var create = await leaderClient.PostAsync($"/api/campaigns/{campaign.Slug}/group-buy/teams", null);
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var teamId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("teamId").GetInt32();

        var joinSecond = await secondClient.PostAsync($"/api/campaigns/{campaign.Slug}/group-buy/teams/{teamId}/join", null);
        joinSecond.StatusCode.Should().Be(HttpStatusCode.OK, await joinSecond.Content.ReadAsStringAsync());
        JsonDocument.Parse(await joinSecond.Content.ReadAsStringAsync()).RootElement.GetProperty("completed").GetBoolean().Should().BeFalse();

        var joinThird = await thirdClient.PostAsync($"/api/campaigns/{campaign.Slug}/group-buy/teams/{teamId}/join", null);
        joinThird.StatusCode.Should().Be(HttpStatusCode.OK, await joinThird.Content.ReadAsStringAsync());
        var completed = JsonDocument.Parse(await joinThird.Content.ReadAsStringAsync()).RootElement;
        completed.GetProperty("completed").GetBoolean().Should().BeTrue();

        var thirdDetail = JsonDocument.Parse(await (await thirdClient.GetAsync($"/api/campaigns/{campaign.Slug}/group-buy")).Content.ReadAsStringAsync()).RootElement;
        thirdDetail.GetProperty("ownedResource").GetBoolean().Should().BeTrue();
        (await thirdClient.PostAsync($"/api/campaigns/{campaign.Slug}/group-buy/teams", null)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var completedOrderNo = completed.GetProperty("orderNo").GetString();
        completedOrderNo.Should().NotBeNullOrWhiteSpace();

        var thirdOrders = JsonDocument.Parse(await (await thirdClient.GetAsync("/api/account/orders")).Content.ReadAsStringAsync()).RootElement;
        thirdOrders.EnumerateArray().Any(x => x.GetProperty("orderNo").GetString() == completedOrderNo).Should().BeTrue();
        var leaderOrders = JsonDocument.Parse(await (await leaderClient.GetAsync("/api/account/orders")).Content.ReadAsStringAsync()).RootElement;
        leaderOrders.EnumerateArray().Any(x => x.GetProperty("title").GetString()!.StartsWith("拼团：")).Should().BeTrue();

        var secondDetail = JsonDocument.Parse(await (await secondClient.GetAsync($"/api/campaigns/{campaign.Slug}/group-buy")).Content.ReadAsStringAsync()).RootElement;
        secondDetail.GetProperty("joinedTeamId").GetInt32().Should().Be(teamId);

        var detail = JsonDocument.Parse(await (await leaderClient.GetAsync($"/api/resources/{resource.Slug}")).Content.ReadAsStringAsync()).RootElement;
        detail.GetProperty("resource").GetProperty("purchased").GetBoolean().Should().BeTrue();
        detail.GetProperty("resource").GetProperty("delivery").GetProperty("status").GetString().Should().Be("available");
    }

    [Fact]
    public async Task GroupBuy_ShouldRefundWhenTeamExpires()
    {
        await EnsureWalletChannelAsync();
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var resource = await PickResourceAsync();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var campaign = await CreateGroupBuyCampaignAsync(adminClient, resource.Id, 2, 50, suffix);
        var leader = await RegisterAndLoginAsync();
        using var leaderClient = CreateAuthorizedClient(leader.Token);
        var before = JsonDocument.Parse(await (await leaderClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement.GetProperty("user").GetProperty("walletBalance").GetDecimal();

        var create = await leaderClient.PostAsync($"/api/campaigns/{campaign.Slug}/group-buy/teams", null);
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var teamId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("teamId").GetInt32();

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var team = await db.GroupBuyTeams.FindAsync(teamId);
            team.Should().NotBeNull();
            team!.ExpiresAt = DateTime.UtcNow.AddMinutes(-1);
            await db.SaveChangesAsync();
        }

        var detail = await leaderClient.GetAsync($"/api/campaigns/{campaign.Slug}/group-buy");
        detail.StatusCode.Should().Be(HttpStatusCode.OK);

        var after = JsonDocument.Parse(await (await leaderClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement.GetProperty("user").GetProperty("walletBalance").GetDecimal();
        after.Should().Be(before);

        using var verifyScope = _factory.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var member = await verifyDb.GroupBuyMembers.FirstAsync(x => x.TeamId == teamId && x.UserId == leader.User.Id);
        member.Status.Should().Be(GroupBuyMemberStatus.Refunded);
        (await verifyDb.GroupBuyTeams.FindAsync(teamId))!.Status.Should().Be(GroupBuyTeamStatus.Expired);
    }

    private async Task EnsureWalletChannelAsync()
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var wallet = await db.PaymentChannels.FirstOrDefaultAsync(x => x.Code == "wallet");
        if (wallet is null) return;
        wallet.IsActive = true;
        wallet.SupportsResource = true;
        await db.SaveChangesAsync();
    }

    private async Task<ResourceDto> PickResourceAsync()
    {
        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        return page!.Items
            .Where(item => item.Price > 0 && item.Price <= 800 && (item.InventoryAvailable ?? 1) >= 3)
            .OrderBy(item => item.Price)
            .First();
    }

    private async Task<(int Id, string Slug)> CreateGroupBuyCampaignAsync(HttpClient adminClient, int resourceId, int groupSize, decimal groupPrice, string suffix)
    {
        var slug = $"group-buy-{suffix}";
        var create = await adminClient.PostAsJsonAsync("/api/admin/campaigns", new
        {
            title = $"拼团活动 {suffix}",
            slug,
            summary = $"{groupSize} 人成团，拼团价 {groupPrice} 星币",
            coverImage = "",
            badge = "拼团",
            placement = "HomeHero",
            landingPath = "/resources",
            startsAt = DateTime.UtcNow.AddMinutes(-5),
            endsAt = DateTime.UtcNow.AddDays(1),
            sortOrder = 1,
            isActive = true,
            activityType = "GroupBuy",
            targetResourceId = resourceId,
            groupSize,
            groupPrice,
            groupExpireHours = 24,
            activityNote = "人数不足自动退款"
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var payload = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        return (payload.GetProperty("id").GetInt32(), slug);
    }
}

using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Growth;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Growth_CheckIn_Is_Idempotent_And_Adds_Experience()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        var beforeDashboard = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var walletBefore = beforeDashboard.GetProperty("user").GetProperty("walletBalance").GetDecimal();
        var coinBefore = beforeDashboard.GetProperty("user").GetProperty("checkInCoinBalance").GetDecimal();
        var before = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/growth")).Content.ReadAsStringAsync()).RootElement;
        before.GetProperty("level").GetInt32().Should().Be(1);
        before.GetProperty("experience").GetDecimal().Should().Be(0);
        before.GetProperty("checkedInToday").GetBoolean().Should().BeFalse();

        var first = await buyerClient.PostAsync("/api/account/check-in", null);
        first.StatusCode.Should().Be(HttpStatusCode.OK, await first.Content.ReadAsStringAsync());
        var firstPayload = JsonDocument.Parse(await first.Content.ReadAsStringAsync()).RootElement;
        firstPayload.GetProperty("alreadyCheckedIn").GetBoolean().Should().BeFalse();
        firstPayload.GetProperty("totalExperience").GetDecimal().Should().Be(10);
        firstPayload.GetProperty("growth").GetProperty("experience").GetDecimal().Should().Be(10);
        firstPayload.GetProperty("growth").GetProperty("checkedInToday").GetBoolean().Should().BeTrue();
        firstPayload.GetProperty("walletBalance").GetDecimal().Should().Be(walletBefore);
        var coinAfterFirst = firstPayload.GetProperty("checkInCoinBalance").GetDecimal();
        coinAfterFirst.Should().BeGreaterThanOrEqualTo(coinBefore + 1);

        var second = await buyerClient.PostAsync("/api/account/check-in", null);
        second.StatusCode.Should().Be(HttpStatusCode.OK, await second.Content.ReadAsStringAsync());
        var secondPayload = JsonDocument.Parse(await second.Content.ReadAsStringAsync()).RootElement;
        secondPayload.GetProperty("alreadyCheckedIn").GetBoolean().Should().BeTrue();
        secondPayload.GetProperty("growth").GetProperty("experience").GetDecimal().Should().Be(10);
        secondPayload.GetProperty("walletBalance").GetDecimal().Should().Be(walletBefore);
        secondPayload.GetProperty("checkInCoinBalance").GetDecimal().Should().Be(coinAfterFirst);

        var dashboard = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        dashboard.GetProperty("growth").GetProperty("experience").GetDecimal().Should().Be(10);
        dashboard.GetProperty("user").GetProperty("experience").GetDecimal().Should().Be(10);
        dashboard.GetProperty("user").GetProperty("checkInCoinBalance").GetDecimal().Should().Be(coinAfterFirst);
    }

    [Theory]
    [InlineData(6, 7, 2, 0)]
    [InlineData(14, 15, 5, 0)]
    [InlineData(29, 30, 8, 5)]
    [InlineData(30, 31, 0, 0)]
    public async Task Growth_CheckIn_Applies_Streak_Bonuses_Once(
        int previousStreak,
        int expectedStreak,
        int expectedBonusExperience,
        int expectedBonusStars)
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var user = await db.Users.FirstAsync(x => x.Id == buyer.User.Id);
            user.CheckInStreak = previousStreak;
            user.LastCheckInDate = CheckInService.Today().AddDays(-1);
            await db.SaveChangesAsync();
        }

        var response = await buyerClient.PostAsync("/api/account/check-in", null);
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("streak").GetInt32().Should().Be(expectedStreak);
        payload.GetProperty("bonusExperience").GetDecimal().Should().Be(expectedBonusExperience);
        payload.GetProperty("bonusStars").GetInt32().Should().Be(expectedBonusStars);
        payload.GetProperty("totalExperience").GetDecimal().Should().Be(10 + expectedBonusExperience);
        payload.GetProperty("growth").GetProperty("streak").GetInt32().Should().Be(expectedStreak);
    }

    [Fact]
    public async Task Growth_Payment_Awards_Experience_And_Refund_Deducts_It()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        var resource = page!.Items
            .Where(item => item.Price >= 50 && item.Price <= 800 && (item.InventoryAvailable ?? 1) > 0)
            .OrderBy(item => item.Price)
            .First();

        var created = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        created.StatusCode.Should().Be(HttpStatusCode.OK, await created.Content.ReadAsStringAsync());
        var createdPayload = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement;
        var orderNo = createdPayload.GetProperty("orderNo").GetString()!;
        var payable = createdPayload.GetProperty("payableAmount").GetDecimal();

        (await buyerClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);
        var paidGrowth = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/growth")).Content.ReadAsStringAsync()).RootElement;
        paidGrowth.GetProperty("experience").GetDecimal().Should().Be(payable);
        paidGrowth.GetProperty("level").GetInt32().Should().Be(UserLeveling.LevelForExperience(payable));

        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var refund = await adminClient.PostAsJsonAsync($"/api/admin/orders/{orderNo}/refund", new
        {
            reason = "成长经验回退测试",
            adminNote = "验证退款扣除经验"
        });
        refund.StatusCode.Should().Be(HttpStatusCode.OK, await refund.Content.ReadAsStringAsync());

        var refundedGrowth = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/growth")).Content.ReadAsStringAsync()).RootElement;
        refundedGrowth.GetProperty("experience").GetDecimal().Should().Be(0);
        refundedGrowth.GetProperty("level").GetInt32().Should().Be(1);
    }

    [Fact]
    public async Task Avatars_BuiltIn_Selection_And_Frame_Permissions_Follow_Level_And_Vip()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        var catalog = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/avatars")).Content.ReadAsStringAsync()).RootElement;
        catalog.GetProperty("builtIns").GetArrayLength().Should().Be(16);
        catalog.GetProperty("frames").GetArrayLength().Should().Be(10);
        catalog.GetProperty("current").GetProperty("level").GetInt32().Should().Be(1);
        catalog.GetProperty("current").GetProperty("defaultAvatarFrameKey").GetString().Should().Be("normal-mist");

        var selected = await buyerClient.PutAsJsonAsync("/api/account/avatar/builtin", new { avatarKey = "anime-cat" });
        selected.StatusCode.Should().Be(HttpStatusCode.OK, await selected.Content.ReadAsStringAsync());
        var selectedPayload = JsonDocument.Parse(await selected.Content.ReadAsStringAsync()).RootElement;
        selectedPayload.GetProperty("avatarType").GetString().Should().Be("BuiltIn");
        selectedPayload.GetProperty("avatarKey").GetString().Should().Be("anime-cat");
        selectedPayload.GetProperty("avatarUrl").GetString().Should().EndWith("/avatars/builtin/anime-cat.svg");

        var lockedFrame = await buyerClient.PutAsJsonAsync("/api/account/avatar/frame", new { frameKey = "vip-gold" });
        lockedFrame.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var normalFrame = await buyerClient.PutAsJsonAsync("/api/account/avatar/frame", new { frameKey = "normal-sakura" });
        normalFrame.StatusCode.Should().Be(HttpStatusCode.OK, await normalFrame.Content.ReadAsStringAsync());

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var user = await db.Users.FirstAsync(x => x.Id == buyer.User.Id);
            user.Experience = UserLeveling.TotalExperienceForLevel(25);
            user.Level = 25;
            user.AvatarFrameKey = string.Empty;
            await db.SaveChangesAsync();
        }

        var levelCatalog = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/avatars")).Content.ReadAsStringAsync()).RootElement;
        levelCatalog.GetProperty("current").GetProperty("defaultAvatarFrameKey").GetString().Should().Be("normal-lime");
        levelCatalog.GetProperty("current").GetProperty("avatarFrameKey").GetString().Should().Be("normal-lime");

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var plan = await db.MembershipPlans.OrderBy(x => x.Id).FirstAsync();
            db.MembershipSubscriptions.Add(new MembershipSubscription
            {
                UserId = buyer.User.Id,
                MembershipPlanId = plan.Id,
                StartsAt = DateTime.UtcNow.AddMinutes(-1),
                ExpiresAt = DateTime.UtcNow.AddDays(30),
                IsActive = true
            });
            await db.SaveChangesAsync();
        }

        var vipCatalog = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/avatars")).Content.ReadAsStringAsync()).RootElement;
        vipCatalog.GetProperty("current").GetProperty("isVip").GetBoolean().Should().BeTrue();
        vipCatalog.GetProperty("current").GetProperty("defaultAvatarFrameKey").GetString().Should().Be("vip-gold");
        vipCatalog.GetProperty("current").GetProperty("avatarFrameKey").GetString().Should().Be("vip-gold");
        vipCatalog.GetProperty("frames").EnumerateArray().Should().OnlyContain(x => x.GetProperty("available").GetBoolean());

        var vipFrame = await buyerClient.PutAsJsonAsync("/api/account/avatar/frame", new { frameKey = "vip-sapphire" });
        vipFrame.StatusCode.Should().Be(HttpStatusCode.OK, await vipFrame.Content.ReadAsStringAsync());

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var subscription = await db.MembershipSubscriptions.FirstAsync(x => x.UserId == buyer.User.Id);
            subscription.ExpiresAt = DateTime.UtcNow.AddMinutes(-1);
            await db.SaveChangesAsync();
        }

        var expiredCatalog = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/avatars")).Content.ReadAsStringAsync()).RootElement;
        expiredCatalog.GetProperty("current").GetProperty("isVip").GetBoolean().Should().BeFalse();
        expiredCatalog.GetProperty("current").GetProperty("avatarFrameKey").GetString().Should().Be("normal-lime");
        expiredCatalog.GetProperty("frames").EnumerateArray().Count(x => x.GetProperty("available").GetBoolean()).Should().Be(4);
    }

    [Fact]
    public async Task Comments_Duplicate_Is_Blocked_And_Pending_Is_Visible_To_Owner()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        var resource = page!.Items.First();

        var marker = $"重复评论验证 {string.Join("-", Guid.NewGuid().ToString("N").Chunk(4).Select(chars => new string(chars)))}";
        (await buyerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments", new { content = marker })).StatusCode.Should().Be(HttpStatusCode.OK);
        var duplicate = await buyerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments", new { content = marker });
        duplicate.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var risky = await buyerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments", new { content = "出售色情视频，私聊" });
        risky.StatusCode.Should().Be(HttpStatusCode.OK, await risky.Content.ReadAsStringAsync());
        var riskyPayload = JsonDocument.Parse(await risky.Content.ReadAsStringAsync()).RootElement;
        riskyPayload.GetProperty("moderationStatus").GetString().Should().Be("PendingReview");

        var ownerComments = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/resources/{resource.Id}/comments")).Content.ReadAsStringAsync()).RootElement;
        var pending = ownerComments.EnumerateArray().First(x => x.GetProperty("content").GetString() == "出售色情视频，私聊");
        pending.GetProperty("pendingReview").GetBoolean().Should().BeTrue();
        pending.GetProperty("authorLevel").GetInt32().Should().Be(1);
        pending.GetProperty("authorAvatarFrameKey").GetString().Should().Be("normal-mist");

        var publicComments = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{resource.Id}/comments")).Content.ReadAsStringAsync()).RootElement;
        publicComments.EnumerateArray().Should().NotContain(x => x.GetProperty("content").GetString() == "出售色情视频，私聊");
    }
}

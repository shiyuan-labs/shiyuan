using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task CouponCreate_ShouldGenerateCode_AndSupportCategoryAndMultiResourceScopes()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);

        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var mobileCategory = categories.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "mobile");
        var mobileCategoryId = mobileCategory.GetProperty("id").GetInt32();
        var mobileCategoryName = mobileCategory.GetProperty("name").GetString();
        var mobileResources = JsonDocument.Parse(await (await _client.GetAsync("/api/resources?category=mobile&page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement.GetProperty("items");
        var mobileIds = mobileResources.EnumerateArray().Select(x => x.GetProperty("id").GetInt32()).Take(2).ToArray();
        mobileIds.Length.Should().BeGreaterThanOrEqualTo(2);
        var otherResource = JsonDocument.Parse(await (await _client.GetAsync("/api/resources?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement.GetProperty("items")
            .EnumerateArray().First(x => x.GetProperty("id").GetInt32() != mobileIds[0] && x.GetProperty("id").GetInt32() != mobileIds[1]);

        var categoryCoupon = await adminClient.PostAsJsonAsync("/api/admin/coupons", new
        {
            name = "手游分类券",
            code = "",
            discountType = "FixedAmount",
            discountValue = 15m,
            minimumOrderAmount = 0m,
            applicableOrderType = "Resource",
            applicableCategoryId = mobileCategoryId,
            isActive = true
        });
        categoryCoupon.StatusCode.Should().Be(HttpStatusCode.OK, await categoryCoupon.Content.ReadAsStringAsync());
        var categoryPayload = JsonDocument.Parse(await categoryCoupon.Content.ReadAsStringAsync()).RootElement;
        var generatedCode = categoryPayload.GetProperty("code").GetString()!;
        Regex.IsMatch(generatedCode, "^dis-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}$").Should().BeTrue();
        categoryPayload.GetProperty("applicableCategoryId").GetInt32().Should().Be(mobileCategoryId);
        categoryPayload.GetProperty("scopeText").GetString().Should().Contain(mobileCategoryName);

        var resourceCoupon = await adminClient.PostAsJsonAsync("/api/admin/coupons", new
        {
            name = "多资源券",
            code = "",
            discountType = "Percentage",
            discountValue = 0.1m,
            minimumOrderAmount = 0m,
            applicableOrderType = "Resource",
            applicableResourceIds = mobileIds,
            isActive = true
        });
        resourceCoupon.StatusCode.Should().Be(HttpStatusCode.OK, await resourceCoupon.Content.ReadAsStringAsync());
        var resourcePayload = JsonDocument.Parse(await resourceCoupon.Content.ReadAsStringAsync()).RootElement;
        resourcePayload.GetProperty("applicableResourceIds").EnumerateArray().Select(x => x.GetInt32()).Should().BeEquivalentTo(mobileIds);

        var duplicateCode = await adminClient.PostAsJsonAsync("/api/admin/coupons", new
        {
            name = "重复编码券",
            code = generatedCode.ToUpperInvariant(),
            discountType = "FixedAmount",
            discountValue = 10m,
            minimumOrderAmount = 0m,
            applicableOrderType = "Resource",
            isActive = true
        });
        duplicateCode.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var redeem = await buyerClient.PostAsJsonAsync("/api/account/coupons/redeem", new { code = generatedCode });
        redeem.StatusCode.Should().Be(HttpStatusCode.OK, await redeem.Content.ReadAsStringAsync());

        var wallet = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/coupons")).Content.ReadAsStringAsync()).RootElement;
        var walletItem = wallet.GetProperty("items").EnumerateArray().First(x => x.GetProperty("code").GetString() == generatedCode);
        walletItem.GetProperty("status").GetString().Should().Be("available");
        walletItem.GetProperty("scopeText").GetString().Should().Contain(mobileCategoryName);

        var eligibleCheckout = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/account/coupons/checkout?orderType=Resource&resourceId={mobileIds[0]}")).Content.ReadAsStringAsync()).RootElement;
        eligibleCheckout.GetProperty("availableCount").GetInt32().Should().BeGreaterThanOrEqualTo(1);
        eligibleCheckout.GetProperty("items").EnumerateArray().First(x => x.GetProperty("code").GetString() == generatedCode)
            .GetProperty("available").GetBoolean().Should().BeTrue();

        var ineligibleCheckout = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/account/coupons/checkout?orderType=Resource&resourceId={otherResource.GetProperty("id").GetInt32()}")).Content.ReadAsStringAsync()).RootElement;
        var ineligible = ineligibleCheckout.GetProperty("items").EnumerateArray().First(x => x.GetProperty("code").GetString() == generatedCode);
        ineligible.GetProperty("available").GetBoolean().Should().BeFalse();
        ineligible.GetProperty("unavailableReason").GetString().Should().Contain("分类");
    }

    [Fact]
    public async Task PayingDifferentResources_ShouldNotBeMarkedRepurchase_ButMembershipRenewalShould()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var resources = JsonDocument.Parse(await (await _client.GetAsync("/api/resources?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement.GetProperty("items")
            .EnumerateArray()
            .Where(x => x.GetProperty("price").GetDecimal() > 0 && (x.TryGetProperty("inventoryAvailable", out var inventory) ? inventory.GetInt32() : 1) > 0)
            .Take(2)
            .ToArray();
        resources.Length.Should().Be(2);

        async Task PayResourceAsync(JsonElement resource)
        {
            var created = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.GetProperty("id").GetInt32() });
            created.StatusCode.Should().Be(HttpStatusCode.OK, await created.Content.ReadAsStringAsync());
            var orderNo = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
            (await buyerClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        await PayResourceAsync(resources[0]);
        var firstNotices = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/notices")).Content.ReadAsStringAsync()).RootElement;
        var firstTitles = firstNotices.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("title").GetString()).ToList();
        firstTitles.Should().Contain("支付成功");
        firstTitles.Should().NotContain("复购成功");

        await PayResourceAsync(resources[1]);
        var secondNotices = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/notices")).Content.ReadAsStringAsync()).RootElement;
        secondNotices.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("title").GetString()).Should().NotContain("复购成功");

        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var planId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "month-vip").GetProperty("id").GetInt32();
        async Task PayMembershipAsync()
        {
            var created = await buyerClient.PostAsJsonAsync("/api/orders/membership", new { planId });
            created.StatusCode.Should().Be(HttpStatusCode.OK, await created.Content.ReadAsStringAsync());
            var orderNo = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
            (await buyerClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        await PayMembershipAsync();
        var firstMembershipNotices = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/notices")).Content.ReadAsStringAsync()).RootElement;
        firstMembershipNotices.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("title").GetString()).Should().NotContain("复购成功");

        await PayMembershipAsync();
        var renewalNotices = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/notices")).Content.ReadAsStringAsync()).RootElement;
        renewalNotices.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("title").GetString()).Should().Contain("复购成功");
    }

    [Fact]
    public async Task Campaigns_ShouldUseExistingTopic_AndAllowMultipleGroupBuyResources()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);

        var topics = JsonDocument.Parse(await (await _client.GetAsync("/api/topics")).Content.ReadAsStringAsync()).RootElement;
        var topicSlug = topics.EnumerateArray().First().GetProperty("slug").GetString();
        var resources = JsonDocument.Parse(await (await _client.GetAsync("/api/resources?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement.GetProperty("items")
            .EnumerateArray().Where(x => x.GetProperty("price").GetDecimal() > 0).Take(2).ToArray();
        resources.Length.Should().Be(2);
        var resourceIds = resources.Select(x => x.GetProperty("id").GetInt32()).ToArray();

        var invalidTopic = await adminClient.PostAsJsonAsync("/api/admin/campaigns", new
        {
            title = "无效专题活动",
            slug = $"invalid-topic-{Guid.NewGuid():N}"[..30],
            summary = "无效专题",
            coverImage = "",
            badge = "",
            placement = "ResourceList",
            landingPath = "/resources",
            topicSlug = "topic-does-not-exist",
            startsAt = DateTime.UtcNow.AddMinutes(-1),
            endsAt = DateTime.UtcNow.AddDays(1),
            sortOrder = 0,
            isActive = true,
            activityType = "Standard"
        });
        invalidTopic.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var suffix = Guid.NewGuid().ToString("N")[..8];
        var create = await adminClient.PostAsJsonAsync("/api/admin/campaigns", new
        {
            title = "多资源拼团活动",
            slug = $"multi-group-{suffix}",
            summary = "多资源拼团",
            coverImage = "https://example.com/cover.png",
            badge = "拼团",
            placement = "HomeHero",
            landingPath = "/resources",
            topicSlug,
            startsAt = DateTime.UtcNow.AddMinutes(-1),
            endsAt = DateTime.UtcNow.AddDays(1),
            sortOrder = 1,
            isActive = true,
            activityType = "GroupBuy",
            targetResourceIds = resourceIds,
            groupSize = 2,
            groupPrice = 1,
            groupExpireHours = 24
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var campaign = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var campaignId = campaign.GetProperty("id").GetInt32();
        campaign.GetProperty("topicSlug").GetString().Should().Be(topicSlug);
        campaign.GetProperty("targetResourceIds").EnumerateArray().Select(x => x.GetInt32()).Should().BeEquivalentTo(resourceIds);

        var byPlacement = JsonDocument.Parse(await (await _client.GetAsync("/api/campaigns?placement=HomeHero")).Content.ReadAsStringAsync()).RootElement;
        byPlacement.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == campaignId).Should().BeTrue();
        var byTopic = JsonDocument.Parse(await (await _client.GetAsync($"/api/campaigns?topicSlug={Uri.EscapeDataString(topicSlug!)}")).Content.ReadAsStringAsync()).RootElement;
        byTopic.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == campaignId).Should().BeTrue();

        var detail = JsonDocument.Parse(await (await _client.GetAsync($"/api/campaigns/multi-group-{suffix}/group-buy?resourceId={resourceIds[1]}")).Content.ReadAsStringAsync()).RootElement;
        detail.GetProperty("resources").GetArrayLength().Should().Be(2);
        detail.GetProperty("resource").GetProperty("id").GetInt32().Should().Be(resourceIds[1]);

        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var createTeam = await buyerClient.PostAsync($"/api/campaigns/multi-group-{suffix}/group-buy/teams?resourceId={resourceIds[1]}", null);
        createTeam.StatusCode.Should().Be(HttpStatusCode.OK, await createTeam.Content.ReadAsStringAsync());
        var secondDetail = JsonDocument.Parse(await (await _client.GetAsync($"/api/campaigns/multi-group-{suffix}/group-buy?resourceId={resourceIds[1]}")).Content.ReadAsStringAsync()).RootElement;
        secondDetail.GetProperty("teams").GetArrayLength().Should().Be(1);
        var firstDetail = JsonDocument.Parse(await (await _client.GetAsync($"/api/campaigns/multi-group-{suffix}/group-buy?resourceId={resourceIds[0]}")).Content.ReadAsStringAsync()).RootElement;
        firstDetail.GetProperty("teams").GetArrayLength().Should().Be(0);

        (await adminClient.DeleteAsync($"/api/admin/campaigns/{campaignId}")).StatusCode.Should().Be(HttpStatusCode.OK);
    }
}

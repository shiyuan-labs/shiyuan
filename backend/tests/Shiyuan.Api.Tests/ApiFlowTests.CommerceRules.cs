using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;


namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task ResourceOrder_WithCoupon_ShouldApplyDiscountAmount_AndReducedPayable()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var createCoupon = await adminClient.PostAsJsonAsync("/api/admin/coupons", new
        {
            name = "资源首单九折",
            code = "RES10",
            discountType = "Percentage",
            discountValue = 0.10m,
            minimumOrderAmount = 100m,
            applicableOrderType = "Resource",
            isActive = true
        });
        var createCouponBody = await createCoupon.Content.ReadAsStringAsync();
        createCoupon.StatusCode.Should().Be(HttpStatusCode.OK, $"创建优惠券失败，响应体：{createCouponBody}");

        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);

        var resources = await GetAllResourcesAsync();
        var target = resources!.First(x => x.VipIncluded == false);

        var redeem = await authClient.PostAsJsonAsync("/api/account/coupons/redeem", new { code = "RES10" });
        redeem.StatusCode.Should().Be(HttpStatusCode.OK, await redeem.Content.ReadAsStringAsync());
        var order = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = target.Id, couponCode = "RES10" });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderPayload = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement;
        orderPayload.GetProperty("payableAmount").GetDecimal().Should().Be(decimal.Round(target.Price * 0.9m, 2));
        orderPayload.GetProperty("discountAmount").GetDecimal().Should().Be(decimal.Round(target.Price * 0.1m, 2));
        orderPayload.GetProperty("couponCode").GetString().Should().Be("RES10");
    }

    [Fact]
    public async Task UpdateCoupon_WithBlankNameOrCode_ShouldReturnBadRequest()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var createCoupon = await adminClient.PostAsJsonAsync("/api/admin/coupons", new
        {
            name = "更新校验券",
            code = "EDIT10",
            discountType = "FixedAmount",
            discountValue = 10m,
            minimumOrderAmount = 0m,
            applicableOrderType = "Resource",
            isActive = true
        });
        createCoupon.StatusCode.Should().Be(HttpStatusCode.OK);
        var couponId = JsonDocument.Parse(await createCoupon.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var updateCoupon = await adminClient.PutAsJsonAsync($"/api/admin/coupons/{couponId}", new
        {
            name = "   ",
            code = "   ",
            discountType = "FixedAmount",
            discountValue = 10m,
            minimumOrderAmount = 0m,
            applicableOrderType = "Resource",
            isActive = true
        });

        updateCoupon.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var body = await updateCoupon.Content.ReadAsStringAsync();
        body.Should().Contain("优惠券名称不能为空");
    }

    [Fact]
    public async Task CreateCoupon_WithInvalidApplicableOrderType_ShouldReturnBadRequest()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var createCoupon = await adminClient.PostAsJsonAsync("/api/admin/coupons", new
        {
            name = "范围错误券",
            code = "BADTYPE",
            discountType = "FixedAmount",
            discountValue = 10m,
            minimumOrderAmount = 0m,
            applicableOrderType = "NotARealType",
            isActive = true
        });

        createCoupon.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var body = await createCoupon.Content.ReadAsStringAsync();
        body.Should().Contain("适用订单类型无效");
    }

    [Fact]
    public async Task MembershipPurchase_ShouldRefreshWalletBalance_AndBlockDuplicateVipOrder()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);

        var before = JsonDocument.Parse(await (await authClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var beforeBalance = before.GetProperty("user").GetProperty("walletBalance").GetDecimal();

        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var planId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "month-vip").GetProperty("id").GetInt32();

        var order = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();

        var pay = await authClient.PostAsync($"/api/orders/{orderNo}/pay", null);
        pay.StatusCode.Should().Be(HttpStatusCode.OK);
        var payPayload = JsonDocument.Parse(await pay.Content.ReadAsStringAsync()).RootElement;
        var afterBalance = payPayload.GetProperty("balance").GetDecimal();
        afterBalance.Should().BeLessThan(beforeBalance);

        var renewal = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        renewal.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task LifetimeVip_ShouldOnlyFreeVipIncludedResources_AfterZeroYuanClaim()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);

        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var planId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "lifetime-vip").GetProperty("id").GetInt32();
        var membershipOrder = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        var membershipOrderNo = JsonDocument.Parse(await membershipOrder.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{membershipOrderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var resources = await GetAllResourcesAsync();
        var vipResource = resources!.First(x => x.VipIncluded && !x.Consignment);
        var nonVipResource = resources!.First(x => !x.VipIncluded && !x.Consignment && x.MemberPrice > 0);

        var vipCatalogItem = (await GetAllResourceJsonAsync(authClient))!
            .First(x => x.GetProperty("slug").GetString() == vipResource.Slug);
        vipCatalogItem.GetProperty("vipFree").GetBoolean().Should().BeTrue();
        vipCatalogItem.GetProperty("lifetimeMemberFree").GetBoolean().Should().BeTrue();
        vipCatalogItem.GetProperty("currentPrice").GetDecimal().Should().Be(0m);

        var vipDetail = JsonDocument.Parse(await (await authClient.GetAsync($"/api/resources/{vipResource.Slug}")).Content.ReadAsStringAsync()).RootElement.GetProperty("resource");
        vipDetail.GetProperty("vipFree").GetBoolean().Should().BeTrue();
        vipDetail.GetProperty("vipClaimable").GetBoolean().Should().BeTrue();
        vipDetail.GetProperty("unlocked").GetBoolean().Should().BeFalse();
        vipDetail.GetProperty("delivery").ValueKind.Should().Be(JsonValueKind.Null);
        vipDetail.GetProperty("purchased").GetBoolean().Should().BeFalse();

        var nonVipItem = (await GetAllResourceJsonAsync(authClient))!
            .First(x => x.GetProperty("slug").GetString() == nonVipResource.Slug);
        nonVipItem.GetProperty("vipFree").GetBoolean().Should().BeFalse();
        nonVipItem.GetProperty("lifetimeMemberFree").GetBoolean().Should().BeFalse();
        var lifetimeExpectedPrice = decimal.Floor(Math.Max(
            decimal.Floor(nonVipResource.Price * 0.6m),
            decimal.Floor(nonVipResource.MemberPrice)));
        nonVipItem.GetProperty("currentPrice").GetDecimal().Should().Be(lifetimeExpectedPrice);
        var nonVipDetail = JsonDocument.Parse(await (await authClient.GetAsync($"/api/resources/{nonVipResource.Slug}")).Content.ReadAsStringAsync()).RootElement.GetProperty("resource");
        nonVipDetail.GetProperty("vipFree").GetBoolean().Should().BeFalse();
        nonVipDetail.GetProperty("unlocked").GetBoolean().Should().BeFalse();
        nonVipDetail.GetProperty("delivery").ValueKind.Should().Be(JsonValueKind.Null);

        var claimOrder = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = vipResource.Id });
        claimOrder.StatusCode.Should().Be(HttpStatusCode.OK);
        var claimPayload = JsonDocument.Parse(await claimOrder.Content.ReadAsStringAsync()).RootElement;
        claimPayload.GetProperty("payableAmount").GetDecimal().Should().Be(0m);
        var claimOrderNo = claimPayload.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{claimOrderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var claimedDetail = JsonDocument.Parse(await (await authClient.GetAsync($"/api/resources/{vipResource.Slug}")).Content.ReadAsStringAsync()).RootElement.GetProperty("resource");
        claimedDetail.GetProperty("purchased").GetBoolean().Should().BeTrue();
        claimedDetail.GetProperty("unlocked").GetBoolean().Should().BeTrue();
        claimedDetail.GetProperty("delivery").GetProperty("status").GetString().Should().Be("available");
        var claimedQuota = claimedDetail.GetProperty("vipClaimQuota");
        claimedQuota.GetProperty("dailyUsed").GetInt32().Should().Be(1);
        claimedQuota.GetProperty("dailyRemaining").GetInt32().Should().Be(1);
        claimedQuota.GetProperty("monthlyUsed").GetInt32().Should().Be(1);
        claimedQuota.GetProperty("monthlyRemaining").GetInt32().Should().Be(7);
        var claimedDelivery = await authClient.PostAsync($"/api/resources/{vipResource.Slug}/delivery-open", null);
        claimedDelivery.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await claimedDelivery.Content.ReadAsStringAsync()).RootElement.GetProperty("panUrl").GetString().Should().NotBeNullOrWhiteSpace();

        var duplicate = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = vipResource.Id });
        duplicate.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task LifetimeVip_ShouldEnforceDailyFreeClaimLimit()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);

        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var planId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "lifetime-vip").GetProperty("id").GetInt32();
        var membershipOrder = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        var membershipOrderNo = JsonDocument.Parse(await membershipOrder.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{membershipOrderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var resources = (await GetAllResourcesAsync())!
            .Where(x => x.VipIncluded && !x.Consignment)
            .Take(3)
            .ToList();
        resources.Should().HaveCount(3);

        foreach (var resource in resources.Take(2))
        {
            var order = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
            order.StatusCode.Should().Be(HttpStatusCode.OK, await order.Content.ReadAsStringAsync());
            var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
            (await authClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        var third = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resources[2].Id });
        third.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var thirdPayload = JsonDocument.Parse(await third.Content.ReadAsStringAsync()).RootElement;
        thirdPayload.GetProperty("message").GetString().Should().Contain("今日");
        thirdPayload.GetProperty("vipClaimQuota").GetProperty("dailyRemaining").GetInt32().Should().Be(0);
    }

    [Fact]
    public async Task ConsignmentResource_ShouldIgnoreMembershipPrice_AndStayLocked()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);

        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var planId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "lifetime-vip").GetProperty("id").GetInt32();
        var membershipOrder = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        var membershipOrderNo = JsonDocument.Parse(await membershipOrder.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{membershipOrderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var catalog = (await GetAllResourceJsonAsync(authClient))!;
        var consignment = catalog.First(x => x.GetProperty("slug").GetString() == "consignment-classic-mobile-archive");
        consignment.GetProperty("consignment").GetBoolean().Should().BeTrue();
        consignment.GetProperty("vipFree").GetBoolean().Should().BeFalse();
        consignment.GetProperty("currentPrice").GetDecimal().Should().Be(consignment.GetProperty("price").GetDecimal());

        var detail = JsonDocument.Parse(await (await authClient.GetAsync("/api/resources/consignment-classic-mobile-archive")).Content.ReadAsStringAsync()).RootElement.GetProperty("resource");
        detail.GetProperty("vipFree").GetBoolean().Should().BeFalse();
        detail.GetProperty("vipClaimable").GetBoolean().Should().BeFalse();
        detail.GetProperty("unlocked").GetBoolean().Should().BeFalse();
        detail.GetProperty("delivery").ValueKind.Should().Be(JsonValueKind.Null);
    }

    [Fact]
    public async Task BundleWithConsignment_ShouldKeepFullBundlePrice_ForLifetimeVip()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var resources = await GetAllResourcesAsync();
        var consignment = resources!.First(x => x.Consignment);
        var normal = resources!.First(x => !x.Consignment && !x.VipIncluded);
        var bundleSlug = $"consignment-bundle-{Guid.NewGuid():N}";

        var createBundle = await adminClient.PostAsJsonAsync("/api/admin/bundles", new
        {
            title = "寄售组合包规则测试",
            slug = bundleSlug,
            summary = "包含寄售资源时整包不享受会员价",
            description = "规则测试用组合包",
            coverImage = "",
            badge = "",
            ctaText = "立即购买",
            price = 520m,
            memberPrice = 320m,
            sortOrder = 99,
            isFeatured = false,
            isActive = true,
            resourceIds = new[] { consignment.Id, normal.Id }
        });
        createBundle.StatusCode.Should().Be(HttpStatusCode.OK, await createBundle.Content.ReadAsStringAsync());

        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);
        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var planId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "lifetime-vip").GetProperty("id").GetInt32();
        var membershipOrder = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        var membershipOrderNo = JsonDocument.Parse(await membershipOrder.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{membershipOrderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var detail = JsonDocument.Parse(await (await authClient.GetAsync($"/api/bundles/{bundleSlug}")).Content.ReadAsStringAsync()).RootElement;
        detail.GetProperty("bundle").GetProperty("currentPrice").GetDecimal().Should().Be(520m);
        detail.GetProperty("bundle").GetProperty("savingsAmount").GetDecimal().Should().Be(0m);
        var includedConsignment = detail.GetProperty("resources").EnumerateArray()
            .First(x => x.GetProperty("slug").GetString() == consignment.Slug);
        includedConsignment.GetProperty("consignment").GetBoolean().Should().BeTrue();
        includedConsignment.GetProperty("vipFree").GetBoolean().Should().BeFalse();
        includedConsignment.GetProperty("currentPrice").GetDecimal().Should().Be(consignment.Price);
    }

    [Fact]
    public async Task DuplicatePendingResourceOrder_ShouldReuseOrder_AndCancelCleanly()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);
        var resources = await GetAllResourcesAsync();
        var target = resources!.First(x => !x.VipIncluded && !x.Consignment && x.MemberPrice > 0);

        var first = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = target.Id });
        first.StatusCode.Should().Be(HttpStatusCode.OK);
        var firstPayload = JsonDocument.Parse(await first.Content.ReadAsStringAsync()).RootElement;
        var orderNo = firstPayload.GetProperty("orderNo").GetString();
        firstPayload.GetProperty("status").GetString().Should().Be("Pending");

        var second = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = target.Id });
        second.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await second.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString().Should().Be(orderNo);

        var beforeCancel = await authClient.GetFromJsonAsync<List<JsonElement>>("/api/account/orders", JsonOptions);
        var pending = beforeCancel!.First(x => x.GetProperty("orderNo").GetString() == orderNo);
        pending.GetProperty("cancellable").GetBoolean().Should().BeTrue();
        pending.GetProperty("expiresAt").ValueKind.Should().NotBe(JsonValueKind.Null);

        var cancel = await authClient.PostAsync($"/api/orders/{orderNo}/cancel", null);
        cancel.StatusCode.Should().Be(HttpStatusCode.OK);

        var afterCancel = await authClient.GetFromJsonAsync<List<JsonElement>>("/api/account/orders", JsonOptions);
        afterCancel!.First(x => x.GetProperty("orderNo").GetString() == orderNo).GetProperty("status").GetString().Should().Be("Cancelled");
        (await authClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task ExpiredPendingOrder_ShouldBeCancelled_WithoutCharging()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);
        var resources = await GetAllResourcesAsync();
        var target = resources!.First(x => !x.VipIncluded && !x.Consignment && x.MemberPrice > 0);

        var before = JsonDocument.Parse(await (await authClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var beforeBalance = before.GetProperty("user").GetProperty("walletBalance").GetDecimal();

        var created = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = target.Id });
        created.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var order = db.Orders.First(x => x.OrderNo == orderNo);
            order.CreatedAt = DateTime.UtcNow.AddMinutes(-31);
            await db.SaveChangesAsync();
        }

        var orders = await authClient.GetFromJsonAsync<List<JsonElement>>("/api/account/orders", JsonOptions);
        var expired = orders!.First(x => x.GetProperty("orderNo").GetString() == orderNo);
        expired.GetProperty("status").GetString().Should().Be("Cancelled");
        expired.GetProperty("cancellable").GetBoolean().Should().BeFalse();

        var after = JsonDocument.Parse(await (await authClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        after.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(beforeBalance);
        (await authClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task DuplicatePendingMembershipOrder_ShouldReuseOrder_AndAllowRenewalAfterActivation()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);
        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var planId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "month-vip").GetProperty("id").GetInt32();

        var first = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        first.StatusCode.Should().Be(HttpStatusCode.OK);
        var firstNo = JsonDocument.Parse(await first.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();

        var second = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        second.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await second.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString().Should().Be(firstNo);

        (await authClient.PostAsync($"/api/orders/{firstNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var renewal = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        renewal.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task PendingMembershipOrder_ShouldBeCancelled_WhenUserAlreadyHasActiveVip()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);
        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var monthPlanId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "month-vip").GetProperty("id").GetInt32();
        var lifetimePlanId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "lifetime-vip").GetProperty("id").GetInt32();

        var created = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId = monthPlanId });
        created.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.MembershipSubscriptions.Add(new MembershipSubscription
            {
                UserId = login.User.Id,
                MembershipPlanId = lifetimePlanId,
                IsActive = true,
                ExpiresAt = null
            });
            await db.SaveChangesAsync();
        }

        var orders = await authClient.GetFromJsonAsync<List<JsonElement>>("/api/account/orders", JsonOptions);
        var stale = orders!.First(x => x.GetProperty("orderNo").GetString() == orderNo);
        stale.GetProperty("status").GetString().Should().Be("Cancelled");
        stale.GetProperty("cancellable").GetBoolean().Should().BeFalse();
        (await authClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task BundleFavorite_ShouldToggleAndAppearInAccountFavorites()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);
        var bundles = await _client.GetFromJsonAsync<List<JsonElement>>("/api/bundles", JsonOptions);
        var bundle = bundles!.First();

        var favorite = await authClient.PostAsync($"/api/bundles/{bundle.GetProperty("id").GetInt32()}/favorite", null);
        favorite.StatusCode.Should().Be(HttpStatusCode.OK);
        (await favorite.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("favorited").GetBoolean().Should().BeTrue();

        var favorites = await authClient.GetFromJsonAsync<List<JsonElement>>("/api/account/favorite-bundles", JsonOptions);
        favorites!.Any(x => x.GetProperty("id").GetInt32() == bundle.GetProperty("id").GetInt32()).Should().BeTrue();

        var unfavorite = await authClient.PostAsync($"/api/bundles/{bundle.GetProperty("id").GetInt32()}/favorite", null);
        unfavorite.StatusCode.Should().Be(HttpStatusCode.OK);
        (await unfavorite.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("favorited").GetBoolean().Should().BeFalse();
    }

    [Fact]
    public async Task BundleWithOwnedResource_ShouldChargeOnlyRemainingShare()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);
        var bundles = await _client.GetFromJsonAsync<List<JsonElement>>("/api/bundles", JsonOptions);
        var bundle = bundles!.First(x => x.GetProperty("resourceIds").GetArrayLength() > 1);
        var detail = JsonDocument.Parse(await (await authClient.GetAsync($"/api/bundles/{bundle.GetProperty("slug").GetString()}")).Content.ReadAsStringAsync()).RootElement;
        var ownedResource = detail.GetProperty("resources")[0];
        var ownedResourceId = ownedResource.GetProperty("id").GetInt32();

        var ownedOrder = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = ownedResourceId });
        ownedOrder.StatusCode.Should().Be(HttpStatusCode.OK);
        var ownedOrderNo = JsonDocument.Parse(await ownedOrder.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{ownedOrderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var bundleOrder = await authClient.PostAsJsonAsync("/api/orders/bundles", new { bundleId = bundle.GetProperty("id").GetInt32() });
        bundleOrder.StatusCode.Should().Be(HttpStatusCode.OK, await bundleOrder.Content.ReadAsStringAsync());
        var bundlePayload = JsonDocument.Parse(await bundleOrder.Content.ReadAsStringAsync()).RootElement;
        var payable = bundlePayload.GetProperty("payableAmount").GetDecimal();
        payable.Should().BeGreaterThan(0m).And.BeLessThan(bundle.GetProperty("price").GetDecimal());
        bundlePayload.GetProperty("title").GetString().Should().Contain("补差价");

        var bundleOrderNo = bundlePayload.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{bundleOrderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var after = JsonDocument.Parse(await (await authClient.GetAsync($"/api/bundles/{bundle.GetProperty("slug").GetString()}")).Content.ReadAsStringAsync()).RootElement;
        after.GetProperty("bundle").GetProperty("purchased").GetBoolean().Should().BeTrue();
        after.GetProperty("remainingResourceCount").GetInt32().Should().Be(0);
        after.GetProperty("resources").EnumerateArray().All(x => x.GetProperty("purchased").GetBoolean()).Should().BeTrue();
    }

    [Fact]
    public async Task LifetimeVip_BundleShouldDeductVipFreeResources()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);

        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var planId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "lifetime-vip").GetProperty("id").GetInt32();
        var membershipOrder = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        var membershipOrderNo = JsonDocument.Parse(await membershipOrder.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{membershipOrderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var bundles = await authClient.GetFromJsonAsync<List<JsonElement>>("/api/bundles", JsonOptions);
        var bundle = bundles!.First(x => x.GetProperty("vipFreeResourceCount").GetInt32() > 0);
        var bundleSlug = bundle.GetProperty("slug").GetString();
        var detail = JsonDocument.Parse(await (await authClient.GetAsync($"/api/bundles/{bundleSlug}")).Content.ReadAsStringAsync()).RootElement;
        var bundleInfo = detail.GetProperty("bundle");
        var resources = detail.GetProperty("resources").EnumerateArray().ToList();
        var totalWeight = resources.Sum(x => Math.Max(0m, x.GetProperty("price").GetDecimal()));
        var freeWeight = resources.Where(x => x.GetProperty("vipFree").GetBoolean()).Sum(x => Math.Max(0m, x.GetProperty("price").GetDecimal()));
        var fullPrice = bundleInfo.GetProperty("currentPrice").GetDecimal();
        var expectedRemaining = decimal.Round(fullPrice * (totalWeight - freeWeight) / totalWeight, 2);

        detail.GetProperty("vipFreeResourceCount").GetInt32().Should().BeGreaterThan(0);
        detail.GetProperty("chargeableResourceCount").GetInt32().Should().BeGreaterThan(0);
        detail.GetProperty("vipFreeDeductedAmount").GetDecimal().Should().BeGreaterThan(0m);
        detail.GetProperty("remainingPrice").GetDecimal().Should().Be(expectedRemaining);
        detail.GetProperty("remainingPrice").GetDecimal().Should().BeLessThan(fullPrice);
        resources.Where(x => x.GetProperty("vipFree").GetBoolean()).All(x => !x.GetProperty("purchased").GetBoolean()).Should().BeTrue();

        var order = await authClient.PostAsJsonAsync("/api/orders/bundles", new { bundleId = bundle.GetProperty("id").GetInt32() });
        order.StatusCode.Should().Be(HttpStatusCode.OK, await order.Content.ReadAsStringAsync());
        var orderPayload = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement;
        orderPayload.GetProperty("payableAmount").GetDecimal().Should().Be(expectedRemaining);
        orderPayload.GetProperty("title").GetString().Should().Contain("会员抵扣");
        var orderNo = orderPayload.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var after = JsonDocument.Parse(await (await authClient.GetAsync($"/api/bundles/{bundleSlug}")).Content.ReadAsStringAsync()).RootElement;
        after.GetProperty("bundle").GetProperty("purchased").GetBoolean().Should().BeTrue();
        after.GetProperty("remainingResourceCount").GetInt32().Should().Be(0);
        after.GetProperty("resources").EnumerateArray().All(x => x.GetProperty("purchased").GetBoolean()).Should().BeTrue();
    }

    [Fact]
    public async Task MonthlyVip_BundleShouldNotDeductVipFreeResources()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);

        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var planId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "month-vip").GetProperty("id").GetInt32();
        var membershipOrder = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        var membershipOrderNo = JsonDocument.Parse(await membershipOrder.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{membershipOrderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var bundles = await authClient.GetFromJsonAsync<List<JsonElement>>("/api/bundles", JsonOptions);
        var bundle = bundles!.First(x => x.GetProperty("resourceIds").GetArrayLength() > 1);
        var bundleSlug = bundle.GetProperty("slug").GetString();
        var detail = JsonDocument.Parse(await (await authClient.GetAsync($"/api/bundles/{bundleSlug}")).Content.ReadAsStringAsync()).RootElement;
        var bundleInfo = detail.GetProperty("bundle");

        detail.GetProperty("vipFreeResourceCount").GetInt32().Should().Be(0);
        detail.GetProperty("ownedResourceCount").GetInt32().Should().Be(0);
        detail.GetProperty("chargeableResourceCount").GetInt32().Should().Be(bundleInfo.GetProperty("includedResourceCount").GetInt32());
        detail.GetProperty("remainingPrice").GetDecimal().Should().Be(bundleInfo.GetProperty("currentPrice").GetDecimal());
        bundleInfo.GetProperty("currentPrice").GetDecimal().Should().Be(bundleInfo.GetProperty("memberPrice").GetDecimal());
    }

    [Fact]
    public async Task VipCalculatedPrice_ShouldBeFlooredAndMatchOrderPayable()
    {
        var resources = await GetAllResourcesAsync();
        var target = resources.First(item =>
            !item.VipIncluded
            && !item.Consignment
            && item.Price > 0
            && item.MemberPrice > 0);
        var expected = decimal.Floor(Math.Max(
            decimal.Floor(target.Price * 0.85m),
            decimal.Floor(target.MemberPrice)));

        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);
        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var planId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "trial-vip").GetProperty("id").GetInt32();
        var membershipOrder = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        var membershipOrderNo = JsonDocument.Parse(await membershipOrder.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{membershipOrderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var detail = JsonDocument.Parse(await (await authClient.GetAsync($"/api/resources/{target.Slug}")).Content.ReadAsStringAsync()).RootElement.GetProperty("resource");
        detail.GetProperty("currentPrice").GetDecimal().Should().Be(expected);
        detail.GetProperty("memberPrice").GetDecimal().Should().Be(target.MemberPrice);

        var order = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = target.Id });
        order.StatusCode.Should().Be(HttpStatusCode.OK, await order.Content.ReadAsStringAsync());
        var payload = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("payableAmount").GetDecimal().Should().Be(expected);
        payload.GetProperty("discountAmount").GetDecimal().Should().Be(target.Price - expected);
    }

    [Fact]
    public async Task LifetimeVip_BundleOfVipFreeResources_ShouldBeClaimableForZero()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var resources = await GetAllResourcesAsync();
        var vipResources = resources!.Where(x => x.VipIncluded && !x.Consignment).Take(2).ToList();
        vipResources.Count.Should().Be(2);
        var bundleSlug = $"vip-free-bundle-{Guid.NewGuid():N}";
        var createBundle = await adminClient.PostAsJsonAsync("/api/admin/bundles", new
        {
            title = "会员免费组合包测试",
            slug = bundleSlug,
            summary = "全部为会员免费资源",
            description = "会员权益测试用组合包",
            coverImage = "",
            badge = "",
            ctaText = "立即购买",
            price = 300m,
            memberPrice = 200m,
            sortOrder = 99,
            isFeatured = false,
            isActive = true,
            resourceIds = vipResources.Select(x => x.Id).ToArray()
        });
        createBundle.StatusCode.Should().Be(HttpStatusCode.OK, await createBundle.Content.ReadAsStringAsync());

        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);
        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var planId = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "lifetime-vip").GetProperty("id").GetInt32();
        var membershipOrder = await authClient.PostAsJsonAsync("/api/orders/membership", new { planId });
        var membershipOrderNo = JsonDocument.Parse(await membershipOrder.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{membershipOrderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var detail = JsonDocument.Parse(await (await authClient.GetAsync($"/api/bundles/{bundleSlug}")).Content.ReadAsStringAsync()).RootElement;
        detail.GetProperty("vipFreeResourceCount").GetInt32().Should().Be(2);
        detail.GetProperty("chargeableResourceCount").GetInt32().Should().Be(0);
        detail.GetProperty("remainingPrice").GetDecimal().Should().Be(0m);
        detail.GetProperty("vipFreeDeductedAmount").GetDecimal().Should().Be(200m);

        var order = await authClient.PostAsJsonAsync("/api/orders/bundles", new { bundleId = detail.GetProperty("bundle").GetProperty("id").GetInt32() });
        order.StatusCode.Should().Be(HttpStatusCode.OK, await order.Content.ReadAsStringAsync());
        var orderPayload = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement;
        orderPayload.GetProperty("payableAmount").GetDecimal().Should().Be(0m);
        orderPayload.GetProperty("title").GetString().Should().StartWith("会员领取：");
        var orderNo = orderPayload.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var after = JsonDocument.Parse(await (await authClient.GetAsync($"/api/bundles/{bundleSlug}")).Content.ReadAsStringAsync()).RootElement;
        after.GetProperty("bundle").GetProperty("purchased").GetBoolean().Should().BeTrue();
        after.GetProperty("resources").EnumerateArray().All(x => x.GetProperty("purchased").GetBoolean()).Should().BeTrue();
    }

    [Fact]
    public async Task DeliveryGrant_Should_ReportExpired_AndAllowOneSelfReissue()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);
        var resources = await GetAllResourcesAsync();
        var target = resources!.First(x => !x.VipIncluded && !x.Consignment);

        var order = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = target.Id });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var grant = db.ResourceDeliveryGrants.First(x => x.UserId == login.User.Id && x.ResourceItemId == target.Id);
            grant.ExpiresAt = DateTime.UtcNow.AddDays(-1);
            await db.SaveChangesAsync();
        }

        var detail = JsonDocument.Parse(await (await authClient.GetAsync($"/api/resources/{target.Slug}")).Content.ReadAsStringAsync()).RootElement.GetProperty("resource");
        detail.GetProperty("delivery").GetProperty("status").GetString().Should().Be("expired");
        detail.GetProperty("delivery").GetProperty("canSelfReissue").GetBoolean().Should().BeTrue();

        var open = await authClient.PostAsync($"/api/resources/{target.Slug}/delivery-open", null);
        open.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        JsonDocument.Parse(await open.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString().Should().Be("delivery_expired");

        var reissue = await authClient.PostAsync($"/api/resources/{target.Slug}/delivery-reissue", null);
        reissue.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await reissue.Content.ReadAsStringAsync()).RootElement.GetProperty("mode").GetString().Should().Be("reissued");

        var refreshed = JsonDocument.Parse(await (await authClient.GetAsync($"/api/resources/{target.Slug}")).Content.ReadAsStringAsync()).RootElement.GetProperty("resource");
        refreshed.GetProperty("delivery").GetProperty("status").GetString().Should().Be("available");
        refreshed.GetProperty("delivery").GetProperty("firstOpenFree").GetBoolean().Should().BeTrue();

        var reopened = await authClient.PostAsync($"/api/resources/{target.Slug}/delivery-open", null);
        reopened.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await reopened.Content.ReadAsStringAsync()).RootElement.GetProperty("panUrl").GetString().Should().NotBeNullOrWhiteSpace();
    }

    [Fact]
    public async Task DeliveryGrace_ShouldBeFreeWithinFiveMinutes_AndNotExtendOnRepeat()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);
        var resources = await GetAllResourcesAsync();
        var target = resources!.First(x => !x.VipIncluded && !x.Consignment);

        var order = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = target.Id });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await authClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        async Task ExpireDeliveryGraceAsync()
        {
            using var scope = _factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var grant = db.ResourceDeliveryGrants.First(x => x.UserId == login.User.Id && x.ResourceItemId == target.Id);
            grant.GraceUntil = DateTime.UtcNow.AddMinutes(-1);
            await db.SaveChangesAsync();
        }

        var first = await authClient.PostAsync($"/api/resources/{target.Slug}/delivery-open", null);
        first.StatusCode.Should().Be(HttpStatusCode.OK);
        var firstPayload = JsonDocument.Parse(await first.Content.ReadAsStringAsync()).RootElement;
        firstPayload.GetProperty("firstOpenFree").GetBoolean().Should().BeTrue();
        firstPayload.GetProperty("freeWithinMinutes").GetInt32().Should().Be(5);
        var initialRemaining = firstPayload.GetProperty("remainingOpenCount").GetInt32();

        var withinGrace = await authClient.PostAsync($"/api/resources/{target.Slug}/delivery-open", null);
        withinGrace.StatusCode.Should().Be(HttpStatusCode.OK);
        var gracePayload = JsonDocument.Parse(await withinGrace.Content.ReadAsStringAsync()).RootElement;
        gracePayload.GetProperty("graceFree").GetBoolean().Should().BeTrue();
        gracePayload.GetProperty("remainingOpenCount").GetInt32().Should().Be(initialRemaining);

        await ExpireDeliveryGraceAsync();
        var charged = await authClient.PostAsync($"/api/resources/{target.Slug}/delivery-open", null);
        charged.StatusCode.Should().Be(HttpStatusCode.OK);
        var chargedPayload = JsonDocument.Parse(await charged.Content.ReadAsStringAsync()).RootElement;
        chargedPayload.GetProperty("graceFree").GetBoolean().Should().BeFalse();
        chargedPayload.GetProperty("remainingOpenCount").GetInt32().Should().Be(initialRemaining - 1);

        var reenteredGrace = await authClient.PostAsync($"/api/resources/{target.Slug}/delivery-open", null);
        reenteredGrace.StatusCode.Should().Be(HttpStatusCode.OK);
        var reenteredPayload = JsonDocument.Parse(await reenteredGrace.Content.ReadAsStringAsync()).RootElement;
        reenteredPayload.GetProperty("graceFree").GetBoolean().Should().BeTrue();
        reenteredPayload.GetProperty("remainingOpenCount").GetInt32().Should().Be(initialRemaining - 1);
    }
}

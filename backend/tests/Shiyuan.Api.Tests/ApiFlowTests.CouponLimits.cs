using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task CouponLimits_ShouldEnforceWindowResourceAndUsageCaps()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var resources = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        var candidates = resources!.Items
            .Where(x => x.Price > 20 && x.Price <= 400 && (x.InventoryAvailable ?? 1) > 0)
            .Take(2)
            .ToList();
        candidates.Should().HaveCountGreaterThanOrEqualTo(2);
        var firstResource = candidates[0];
        var secondResource = candidates[1];

        var suffix = Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();

        var cappedResponse = await adminClient.PostAsJsonAsync("/api/admin/coupons", new
        {
            name = "限额券",
            code = $"CAP{suffix}",
            discountType = "FixedAmount",
            discountValue = 10m,
            minimumOrderAmount = 0m,
            applicableOrderType = "Resource",
            totalQuantity = 2,
            perUserLimit = 1,
            isActive = true
        });
        cappedResponse.StatusCode.Should().Be(HttpStatusCode.OK, await cappedResponse.Content.ReadAsStringAsync());
        var cappedCode = $"CAP{suffix}";

        var firstBuyer = await RegisterAndLoginAsync();
        using var firstClient = CreateAuthorizedClient(firstBuyer.Token);
        var firstRedeem = await firstClient.PostAsJsonAsync("/api/account/coupons/redeem", new { code = cappedCode });
        firstRedeem.StatusCode.Should().Be(HttpStatusCode.OK, await firstRedeem.Content.ReadAsStringAsync());
        var firstOrder = await firstClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = firstResource.Id, couponCode = cappedCode });
        firstOrder.StatusCode.Should().Be(HttpStatusCode.OK, await firstOrder.Content.ReadAsStringAsync());
        var firstOrderNo = JsonDocument.Parse(await firstOrder.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await firstClient.PostAsync($"/api/orders/{firstOrderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var secondRedeem = await firstClient.PostAsJsonAsync("/api/account/coupons/redeem", new { code = cappedCode });
        secondRedeem.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await secondRedeem.Content.ReadAsStringAsync()).Should().Contain("每人最多兑换");

        var secondBuyer = await RegisterAndLoginAsync();
        using var secondClient = CreateAuthorizedClient(secondBuyer.Token);
        var secondRedeemOtherUser = await secondClient.PostAsJsonAsync("/api/account/coupons/redeem", new { code = cappedCode });
        secondRedeemOtherUser.StatusCode.Should().Be(HttpStatusCode.OK, await secondRedeemOtherUser.Content.ReadAsStringAsync());

        var thirdBuyer = await RegisterAndLoginAsync();
        using var thirdClient = CreateAuthorizedClient(thirdBuyer.Token);
        var exhausted = await thirdClient.PostAsJsonAsync("/api/account/coupons/redeem", new { code = cappedCode });
        exhausted.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await exhausted.Content.ReadAsStringAsync()).Should().Contain("已被领完");

        var expiredCode = $"EXP{suffix}";
        var expiredResponse = await adminClient.PostAsJsonAsync("/api/admin/coupons", new
        {
            name = "过期券",
            code = expiredCode,
            discountType = "FixedAmount",
            discountValue = 10m,
            minimumOrderAmount = 0m,
            applicableOrderType = "Resource",
            expiresAt = DateTime.UtcNow.AddHours(-1),
            isActive = true
        });
        expiredResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var expired = await secondClient.PostAsJsonAsync("/api/account/coupons/redeem", new { code = expiredCode });
        expired.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await expired.Content.ReadAsStringAsync()).Should().Contain("已过期");

        var restrictedCode = $"RES{suffix}";
        var restrictedResponse = await adminClient.PostAsJsonAsync("/api/admin/coupons", new
        {
            name = "限定资源券",
            code = restrictedCode,
            discountType = "FixedAmount",
            discountValue = 10m,
            minimumOrderAmount = 0m,
            applicableOrderType = "Resource",
            applicableResourceId = firstResource.Id,
            isActive = true
        });
        restrictedResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var restrictedRedeem = await secondClient.PostAsJsonAsync("/api/account/coupons/redeem", new { code = restrictedCode });
        restrictedRedeem.StatusCode.Should().Be(HttpStatusCode.OK, await restrictedRedeem.Content.ReadAsStringAsync());
        var restricted = await secondClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = secondResource.Id, couponCode = restrictedCode });
        restricted.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await restricted.Content.ReadAsStringAsync()).Should().Contain("不在优惠券适用范围");
    }
}

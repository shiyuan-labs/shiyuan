using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Outbox;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_CanInspectWalletLedgerPaymentAttemptsAndCouponUsage()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var couponCode = $"E2E{Guid.NewGuid():N}"[..12].ToUpperInvariant();
        var createCoupon = await adminClient.PostAsJsonAsync("/api/admin/coupons", new
        {
            name = "E2E 财务明细券",
            code = couponCode,
            discountType = "FixedAmount",
            discountValue = 10,
            minimumOrderAmount = 0,
            applicableOrderType = "Resource",
            isActive = true,
            totalQuantity = 5,
            perUserLimit = 1
        });
        createCoupon.StatusCode.Should().Be(HttpStatusCode.OK);
        var couponId = JsonDocument.Parse(await createCoupon.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        var resource = page!.Items
            .Where(item => item.Price >= 20 && item.Price <= 800 && (item.InventoryAvailable ?? 1) > 0)
            .OrderBy(item => item.Price)
            .First();

        (await buyerClient.PostAsJsonAsync("/api/account/coupons/redeem", new { code = couponCode })).StatusCode.Should().Be(HttpStatusCode.OK);
        var order = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id, couponCode });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderPayload = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement;
        var orderNo = orderPayload.GetProperty("orderNo").GetString();
        orderPayload.GetProperty("discountAmount").GetDecimal().Should().Be(10);
        (await buyerClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var ledger = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/wallet-transactions?search={Uri.EscapeDataString(orderNo!)}&page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        var payment = ledger.GetProperty("items").EnumerateArray().First(x => x.GetProperty("type").GetString() == "Payment");
        payment.GetProperty("userId").GetInt32().Should().Be(buyer.User.Id);
        payment.GetProperty("amount").GetDecimal().Should().BeNegative();
        payment.GetProperty("referenceNo").GetString().Should().Be(orderNo);

        var attempts = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/payment-attempts?search={Uri.EscapeDataString(orderNo!)}&page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        var attempt = attempts.GetProperty("items").EnumerateArray().First(x => x.GetProperty("orderNo").GetString() == orderNo);
        attempt.GetProperty("status").GetString().Should().Be("Succeeded");
        attempt.GetProperty("userEmail").GetString().Should().Be(buyer.User.Email);

        var usages = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/coupons/{couponId}/usages?page=1&pageSize=20")).Content.ReadAsStringAsync()).RootElement;
        usages.GetProperty("usedCount").GetInt32().Should().Be(1);
        usages.GetProperty("remaining").GetInt32().Should().Be(4);
        usages.GetProperty("usedAmount").GetDecimal().Should().Be(10);
        var usage = usages.GetProperty("items").EnumerateArray().Single(x => x.GetProperty("orderNo").GetString() == orderNo);
        usage.GetProperty("discountAmount").GetDecimal().Should().Be(10);
        usage.GetProperty("status").GetString().Should().Be("Paid");
    }

    [Fact]
    public async Task Admin_CanResolveRiskEventsAndRetryOutboxMessages()
    {
        int riskEventId;
        long outboxId;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var risk = new RiskEvent
            {
                EventType = "E2E.ManualRisk",
                Severity = "Warning",
                Summary = "E2E 风险事件关闭验证",
                Detail = "自动化测试创建",
                SourceType = "Test",
                SourceId = Guid.NewGuid().ToString("N")
            };
            var message = new OutboxMessage
            {
                EventId = Guid.NewGuid(),
                EventType = "e2e.failed",
                Payload = "{}",
                Status = OutboxStatuses.Dead,
                RetryCount = 5,
                LastError = "e2e dead letter",
                NextRetryAt = DateTime.UtcNow.AddYears(100)
            };
            db.RiskEvents.Add(risk);
            db.OutboxMessages.Add(message);
            await db.SaveChangesAsync();
            riskEventId = risk.Id;
            outboxId = message.Id;
        }

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var resolve = await adminClient.PostAsJsonAsync($"/api/admin/risk-events/{riskEventId}/resolve", new { note = "自动化关闭" });
        resolve.StatusCode.Should().Be(HttpStatusCode.OK);
        var resolved = JsonDocument.Parse(await resolve.Content.ReadAsStringAsync()).RootElement;
        resolved.GetProperty("status").GetString().Should().Be("Resolved");

        var retry = await adminClient.PostAsync($"/api/admin/outbox/{outboxId}/retry", null);
        retry.StatusCode.Should().Be(HttpStatusCode.OK);
        var retried = JsonDocument.Parse(await retry.Content.ReadAsStringAsync()).RootElement;
        retried.GetProperty("status").GetString().Should().Be("Pending");

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var message = await db.OutboxMessages.FindAsync(outboxId);
            message.Should().NotBeNull();
            message!.RetryCount.Should().Be(0);
            message.NextRetryAt.Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));
            var risk = await db.RiskEvents.FindAsync(riskEventId);
            risk!.Status.Should().Be(RiskEventStatus.Resolved);
            risk.ResolvedAt.Should().NotBeNull();
        }

        var batch = await adminClient.PostAsync("/api/admin/outbox/retry-failed", null);
        batch.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Admin_CanForceLogoutUnlockResetTwoFactorAndSendPasswordReset()
    {
        var user = await RegisterAndLoginAsync();
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var target = await db.Users.FindAsync(user.User.Id);
            target!.TwoFactorEnabled = true;
            target.FailedLoginAttempts = 5;
            target.LockedUntil = DateTime.UtcNow.AddHours(1);
            await db.SaveChangesAsync();
        }

        var unlock = await adminClient.PostAsync($"/api/admin/users/{user.User.Id}/unlock", null);
        unlock.StatusCode.Should().Be(HttpStatusCode.OK);

        var reset = await adminClient.PostAsync($"/api/admin/users/{user.User.Id}/reset-two-factor", null);
        reset.StatusCode.Should().Be(HttpStatusCode.OK);

        var forceLogout = await adminClient.PostAsync($"/api/admin/users/{user.User.Id}/force-logout", null);
        forceLogout.StatusCode.Should().Be(HttpStatusCode.OK);

        var passwordReset = await adminClient.PostAsync($"/api/admin/users/{user.User.Id}/send-password-reset", null);
        passwordReset.StatusCode.Should().Be(HttpStatusCode.OK);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var target = await db.Users.FindAsync(user.User.Id);
            target!.FailedLoginAttempts.Should().Be(0);
            target.LockedUntil.Should().BeNull();
            target.TwoFactorEnabled.Should().BeFalse();
            target.TwoFactorCode.Should().BeEmpty();
            target.TokenVersion.Should().BeGreaterThan(0);
        }

        using var buyerClient = CreateAuthorizedClient(user.Token);
        (await buyerClient.GetAsync("/api/account/orders")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }
}

public partial class ApiFlowTests
{
    [Fact]
    public async Task CouponUsageStats_Should_Count_Only_Coupon_Discount()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var plan = await db.MembershipPlans.FirstAsync(x => x.Slug == "trial-vip");
            db.MembershipSubscriptions.Add(new MembershipSubscription
            {
                UserId = buyer.User.Id,
                MembershipPlanId = plan.Id,
                StartsAt = DateTime.UtcNow.AddMinutes(-1),
                ExpiresAt = DateTime.UtcNow.AddDays(7),
                IsActive = true
            });
            await db.SaveChangesAsync();
        }

        var couponCode = $"VIP{E2EUniqueSuffix()}"[..12].ToUpperInvariant();
        var createCoupon = await adminClient.PostAsJsonAsync("/api/admin/coupons", new
        {
            name = "VIP 优惠明细券",
            code = couponCode,
            discountType = "FixedAmount",
            discountValue = 10,
            minimumOrderAmount = 0,
            applicableOrderType = "Resource",
            isActive = true,
            totalQuantity = 5,
            perUserLimit = 1
        });
        createCoupon.StatusCode.Should().Be(HttpStatusCode.OK);
        var couponId = JsonDocument.Parse(await createCoupon.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        var resource = page!.Items
            .Where(item => item.Price >= 20 && item.Price <= 800
                && item.MemberPrice <= 0
                && !item.Consignment
                && (item.InventoryAvailable ?? 1) > 0)
            .OrderBy(item => item.Price)
            .First();

        (await buyerClient.PostAsJsonAsync("/api/account/coupons/redeem", new { code = couponCode })).StatusCode.Should().Be(HttpStatusCode.OK);
        var order = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id, couponCode });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var payload = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("couponDiscountAmount").GetDecimal().Should().Be(10);
        payload.GetProperty("discountAmount").GetDecimal().Should().BeGreaterThan(10);

        var orderNo = payload.GetProperty("orderNo").GetString();
        (await buyerClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var usages = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/coupons/{couponId}/usages?page=1&pageSize=20")).Content.ReadAsStringAsync()).RootElement;
        usages.GetProperty("usedAmount").GetDecimal().Should().Be(10);
        var usage = usages.GetProperty("items").EnumerateArray().Single(x => x.GetProperty("orderNo").GetString() == orderNo);
        usage.GetProperty("couponDiscountAmount").GetDecimal().Should().Be(10);
        usage.GetProperty("discountAmount").GetDecimal().Should().BeGreaterThan(10);
    }

    private static string E2EUniqueSuffix() => Guid.NewGuid().ToString("N");
}

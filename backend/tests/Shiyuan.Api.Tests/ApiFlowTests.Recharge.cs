using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    private async Task<string> PostYipayNotifyAsync(string orderNo, decimal amountCny)
    {
        var notify = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["pid"] = "1001",
            ["out_trade_no"] = orderNo,
            ["money"] = amountCny.ToString("0.00", CultureInfo.InvariantCulture),
            ["trade_no"] = $"T{Guid.NewGuid():N}",
            ["trade_status"] = "TRADE_SUCCESS"
        };
        var canonical = string.Join("&", notify
            .OrderBy(pair => pair.Key, StringComparer.Ordinal)
            .Select(pair => $"{pair.Key}={pair.Value}"));
        notify["sign"] = Convert.ToHexString(
            MD5.HashData(Encoding.UTF8.GetBytes(canonical + "test-secret"))).ToLowerInvariant();
        notify["sign_type"] = "MD5";

        var notifyResponse = await _client.PostAsync("/api/payments/yipay/notify", new FormUrlEncodedContent(notify));
        notifyResponse.StatusCode.Should().Be(HttpStatusCode.OK, await notifyResponse.Content.ReadAsStringAsync());
        (await notifyResponse.Content.ReadAsStringAsync()).Should().Be("success");
        return notify["trade_no"];
    }

    [Fact]
    public async Task RechargeCatalog_ShouldCloseWhenNoExternalPaymentChannelIsEnabled()
    {
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var channels = await db.PaymentChannels.Where(x => x.Code != "wallet").ToListAsync();
            foreach (var channel in channels) channel.IsActive = false;
            var wallet = await db.PaymentChannels.SingleAsync(x => x.Code == "wallet");
            wallet.IsActive = true;
            await db.SaveChangesAsync();
        }

        try
        {
            using (var verifyScope = _factory.Services.CreateScope())
            {
                var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
                var wallet = await verifyDb.PaymentChannels.AsNoTracking().SingleAsync(x => x.Code == "wallet");
                wallet.IsActive.Should().BeTrue();
                wallet.Provider.Equals("wallet", StringComparison.OrdinalIgnoreCase).Should().BeTrue();
            }

            var catalog = JsonDocument.Parse(await (await _client.GetAsync("/api/recharge/packages")).Content.ReadAsStringAsync()).RootElement;
            catalog.GetProperty("enabled").GetBoolean().Should().BeFalse();
            catalog.GetProperty("message").GetString().Should().Contain("充值通道维护中");
        }
        finally
        {
            using var scope = _factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var channels = await db.PaymentChannels.Where(x => x.Code != "wallet").ToListAsync();
            foreach (var channel in channels) channel.IsActive = true;
            await db.SaveChangesAsync();
        }
    }

    [Fact]
    public async Task RechargePaymentChannels_ShouldExcludeWallet()
    {
        var channels = JsonDocument.Parse(
            await (await _client.GetAsync("/api/payment-channels?orderType=Recharge")).Content.ReadAsStringAsync())
            .RootElement;

        channels.EnumerateArray().Should().NotContain(x => x.GetProperty("code").GetString() == "wallet");
        channels.EnumerateArray().Should().Contain(x => x.GetProperty("code").GetString() == "alipay");
        channels.EnumerateArray().Should().Contain(x => x.GetProperty("code").GetString() == "wechatpay");
    }

    [Fact]
    public async Task RechargeOrder_ShouldCreditStarsAndGrantResourceAndMembershipBonuses()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var resources = await GetAllResourcesAsync();
        var bonusResource = resources.Where(x => x.Price > 0 && !x.Consignment).OrderByDescending(x => x.Price).First();
        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var bonusPlan = plans.EnumerateArray().First(x => !x.GetProperty("isLifetime").GetBoolean());

        var packageName = $"充值测试套餐-{Guid.NewGuid():N}"[..30];
        var createPackage = await adminClient.PostAsJsonAsync("/api/admin/recharge-packages", new
        {
            name = packageName,
            description = "自动化测试",
            badge = "测试",
            payAmountCny = 100m,
            bonusStars = 12m,
            bonusResourceIds = bonusResource.Id.ToString(),
            bonusMembershipPlanId = bonusPlan.GetProperty("id").GetInt32(),
            bonusMembershipDays = 30,
            sortOrder = 1,
            isActive = true
        });
        createPackage.StatusCode.Should().Be(HttpStatusCode.OK, await createPackage.Content.ReadAsStringAsync());
        var packageId = JsonDocument.Parse(await createPackage.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var catalog = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/recharge/packages")).Content.ReadAsStringAsync()).RootElement;
        catalog.GetProperty("enabled").GetBoolean().Should().BeTrue();
        var package = catalog.GetProperty("packages").EnumerateArray().Single(x => x.GetProperty("id").GetInt32() == packageId);
        package.GetProperty("payAmountCny").GetDecimal().Should().Be(100m);
        package.GetProperty("baseStars").GetDecimal().Should().Be(100m);
        package.GetProperty("bonusStars").GetDecimal().Should().Be(12m);
        package.GetProperty("totalStars").GetDecimal().Should().Be(112m);

        var before = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var balanceBefore = before.GetProperty("user").GetProperty("walletBalance").GetDecimal();

        var createOrder = await buyerClient.PostAsJsonAsync("/api/recharge/orders", new { packageId });
        createOrder.StatusCode.Should().Be(HttpStatusCode.OK, await createOrder.Content.ReadAsStringAsync());
        var created = JsonDocument.Parse(await createOrder.Content.ReadAsStringAsync()).RootElement;
        var orderNo = created.GetProperty("orderNo").GetString()!;
        created.GetProperty("type").GetString().Should().Be("Recharge");
        created.GetProperty("payableAmount").GetDecimal().Should().Be(100m);

        var pay = await buyerClient.PostAsJsonAsync($"/api/orders/{orderNo}/yipay", new { channelCode = "alipay" });
        pay.StatusCode.Should().Be(HttpStatusCode.OK, await pay.Content.ReadAsStringAsync());
        JsonDocument.Parse(await pay.Content.ReadAsStringAsync()).RootElement.GetProperty("payUrl").GetString()
            .Should().Contain("money=100.00");

        var tradeNo = await PostYipayNotifyAsync(orderNo, 100m);

        var after = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        after.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(balanceBefore + 112m);

        using var verifyScope = _factory.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var order = await verifyDb.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo);
        order.Status.Should().Be(OrderStatus.Paid);
        order.Type.Should().Be(OrderType.Recharge);
        order.RechargePackageId.Should().Be(packageId);
        var rechargeTransaction = await verifyDb.WalletTransactions.AsNoTracking()
            .SingleAsync(x => x.ReferenceNo == orderNo && x.Type == WalletTransactionType.Recharge);
        rechargeTransaction.Amount.Should().Be(112m);
        (await verifyDb.ResourceDeliveryGrants.AsNoTracking()
            .AnyAsync(x => x.OrderId == order.Id && x.ResourceItemId == bonusResource.Id && x.IsActive)).Should().BeTrue();
        (await verifyDb.MembershipSubscriptions.AsNoTracking()
            .AnyAsync(x => x.UserId == buyer.User.Id && x.MembershipPlanId == bonusPlan.GetProperty("id").GetInt32() && x.IsActive)).Should().BeTrue();
        var attempt = await verifyDb.PaymentAttempts.AsNoTracking().SingleAsync(x => x.OrderId == order.Id);
        attempt.ProviderReference.Should().Be(tradeNo);
        attempt.Amount.Should().Be(100m);

        var bonusDetail = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/resources/{bonusResource.Slug}")).Content.ReadAsStringAsync()).RootElement.GetProperty("resource");
        bonusDetail.GetProperty("purchased").GetBoolean().Should().BeTrue();
        bonusDetail.GetProperty("delivery").ValueKind.Should().NotBe(JsonValueKind.Null);
    }

    [Fact]
    public async Task RechargeOrder_ShouldSupportExternalRefundAndReverseCreditedStars()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var packageName = $"退款测试套餐-{Guid.NewGuid():N}"[..30];
        var createPackage = await adminClient.PostAsJsonAsync("/api/admin/recharge-packages", new
        {
            name = packageName,
            description = "充值退款自动化测试",
            badge = "",
            payAmountCny = 100m,
            bonusStars = 12m,
            bonusResourceIds = "",
            bonusMembershipPlanId = (int?)null,
            bonusMembershipDays = 0,
            sortOrder = 2,
            isActive = true
        });
        createPackage.StatusCode.Should().Be(HttpStatusCode.OK, await createPackage.Content.ReadAsStringAsync());
        var packageId = JsonDocument.Parse(await createPackage.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var before = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var balanceBefore = before.GetProperty("user").GetProperty("walletBalance").GetDecimal();

        var createOrder = await buyerClient.PostAsJsonAsync("/api/recharge/orders", new { packageId });
        createOrder.StatusCode.Should().Be(HttpStatusCode.OK, await createOrder.Content.ReadAsStringAsync());
        var orderNo = JsonDocument.Parse(await createOrder.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString()!;

        var pay = await buyerClient.PostAsJsonAsync($"/api/orders/{orderNo}/yipay", new { channelCode = "alipay" });
        pay.StatusCode.Should().Be(HttpStatusCode.OK, await pay.Content.ReadAsStringAsync());
        await PostYipayNotifyAsync(orderNo, 100m);

        var afterPay = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        afterPay.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(balanceBefore + 112m);

        var submit = await buyerClient.PostAsJsonAsync("/api/account/refunds", new
        {
            orderNo,
            reason = "充值退款",
            detail = "测试充值订单外部退款"
        });
        submit.StatusCode.Should().Be(HttpStatusCode.OK, await submit.Content.ReadAsStringAsync());
        var refundId = JsonDocument.Parse(await submit.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var approve = await adminClient.PutAsJsonAsync($"/api/admin/refunds/{refundId}", new
        {
            status = "Approved",
            adminNote = "同意充值退款"
        });
        approve.StatusCode.Should().Be(HttpStatusCode.OK, await approve.Content.ReadAsStringAsync());
        JsonDocument.Parse(await approve.Content.ReadAsStringAsync()).RootElement.GetProperty("status").GetString()
            .Should().Be("AwaitingExternalRefund");

        var complete = await adminClient.PostAsJsonAsync($"/api/admin/refunds/{refundId}/external-refund", new
        {
            providerRefundNo = "TEST-REFUND-001",
            adminNote = "渠道退款完成"
        });
        complete.StatusCode.Should().Be(HttpStatusCode.OK, await complete.Content.ReadAsStringAsync());
        JsonDocument.Parse(await complete.Content.ReadAsStringAsync()).RootElement.GetProperty("status").GetString()
            .Should().Be("ExternalRefunded");

        var afterRefund = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        afterRefund.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(balanceBefore);

        using var verifyScope = _factory.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var order = await verifyDb.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo);
        order.Status.Should().Be(OrderStatus.Refunded);
        (await verifyDb.WalletTransactions.AsNoTracking()
            .AnyAsync(x => x.ReferenceNo == orderNo
                && x.Type == WalletTransactionType.RechargeRefund
                && x.Amount == -112m)).Should().BeTrue();
    }
}

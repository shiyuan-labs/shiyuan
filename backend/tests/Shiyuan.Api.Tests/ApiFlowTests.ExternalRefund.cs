using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    private async Task<string> PayOrderWithYipayAsync(HttpClient buyerClient, string orderNo, decimal payableAmount)
    {
        var pay = await buyerClient.PostAsJsonAsync($"/api/orders/{orderNo}/yipay", new { channelCode = "alipay" });
        pay.StatusCode.Should().Be(HttpStatusCode.OK, await pay.Content.ReadAsStringAsync());

        var notify = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["pid"] = "1001",
            ["out_trade_no"] = orderNo,
            ["money"] = payableAmount.ToString("0.00", CultureInfo.InvariantCulture),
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
    public async Task ExternalRefund_ShouldWaitForProviderReference_ThenRevokeBenefitsWithoutCreditingWallet()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var resources = await GetAllResourcesAsync();
        var resource = resources
            .Where(x => x.Price > 0 && !x.Consignment)
            .OrderBy(x => x.Price)
            .First();

        var create = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var orderNo = created.GetProperty("orderNo").GetString()!;
        var payableAmount = created.GetProperty("payableAmount").GetDecimal();

        var beforePay = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var balanceBefore = beforePay.GetProperty("user").GetProperty("walletBalance").GetDecimal();

        var providerTradeNo = await PayOrderWithYipayAsync(buyerClient, orderNo, payableAmount);

        var afterPay = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        afterPay.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(balanceBefore);

        int orderId;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var order = await db.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo);
            orderId = order.Id;
            order.Status.Should().Be(OrderStatus.Paid);
            (await db.ResourceDeliveryGrants.AsNoTracking().SingleAsync(x => x.OrderId == orderId)).IsActive.Should().BeTrue();
        }

        var createRefund = await buyerClient.PostAsJsonAsync("/api/account/refunds", new
        {
            orderNo,
            reason = "外部支付退款测试",
            detail = "退款由外部渠道处理，站内只登记渠道退款单号。"
        });
        createRefund.StatusCode.Should().Be(HttpStatusCode.OK, await createRefund.Content.ReadAsStringAsync());
        var createdRefund = JsonDocument.Parse(await createRefund.Content.ReadAsStringAsync()).RootElement;
        var refundId = createdRefund.GetProperty("id").GetInt32();
        createdRefund.GetProperty("refundMethod").GetString().Should().Be("External");
        createdRefund.GetProperty("refundCny").GetDecimal().Should().Be(payableAmount);

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var approve = await adminClient.PutAsJsonAsync($"/api/admin/refunds/{refundId}", new
        {
            status = "Approved",
            adminNote = "已批准，等待外部渠道退款"
        });
        approve.StatusCode.Should().Be(HttpStatusCode.OK, await approve.Content.ReadAsStringAsync());
        var approvedRefund = JsonDocument.Parse(await approve.Content.ReadAsStringAsync()).RootElement;
        approvedRefund.GetProperty("status").GetString().Should().Be("AwaitingExternalRefund");
        approvedRefund.GetProperty("refundMethod").GetString().Should().Be("External");
        approvedRefund.GetProperty("providerRefundNo").GetString().Should().BeEmpty();

        var afterApproval = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        afterApproval.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(balanceBefore);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Orders.AsNoTracking().SingleAsync(x => x.Id == orderId)).Status.Should().Be(OrderStatus.Paid);
            (await db.ResourceDeliveryGrants.AsNoTracking().SingleAsync(x => x.OrderId == orderId)).IsActive.Should().BeTrue();
            (await db.WalletTransactions.CountAsync(x => x.Type == WalletTransactionType.Refund && x.ReferenceId == refundId.ToString())).Should().Be(0);
        }

        var markFailed = await adminClient.PostAsJsonAsync($"/api/admin/refunds/{refundId}/external-failed", new
        {
            adminNote = "渠道退款接口返回失败，等待人工重试"
        });
        markFailed.StatusCode.Should().Be(HttpStatusCode.OK, await markFailed.Content.ReadAsStringAsync());
        JsonDocument.Parse(await markFailed.Content.ReadAsStringAsync()).RootElement
            .GetProperty("status").GetString().Should().Be("ExternalRefundFailed");

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Orders.AsNoTracking().SingleAsync(x => x.Id == orderId)).Status.Should().Be(OrderStatus.Paid);
        }

        var providerRefundNo = $"RF{Guid.NewGuid():N}";
        var complete = await adminClient.PostAsJsonAsync($"/api/admin/refunds/{refundId}/external-refund", new
        {
            providerRefundNo,
            adminNote = "渠道已原路退回"
        });
        complete.StatusCode.Should().Be(HttpStatusCode.OK, await complete.Content.ReadAsStringAsync());
        var completedRefund = JsonDocument.Parse(await complete.Content.ReadAsStringAsync()).RootElement;
        completedRefund.GetProperty("status").GetString().Should().Be("ExternalRefunded");
        completedRefund.GetProperty("providerRefundNo").GetString().Should().Be(providerRefundNo);
        completedRefund.GetProperty("externalRefundedAt").GetDateTime().Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));

        var completedAgain = await adminClient.PostAsJsonAsync($"/api/admin/refunds/{refundId}/external-refund", new
        {
            providerRefundNo,
            adminNote = "重复提交同一渠道单号"
        });
        completedAgain.StatusCode.Should().Be(HttpStatusCode.OK, await completedAgain.Content.ReadAsStringAsync());

        var afterCompletion = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        afterCompletion.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(balanceBefore);

        var orders = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/orders")).Content.ReadAsStringAsync()).RootElement;
        orders.EnumerateArray().First(x => x.GetProperty("orderNo").GetString() == orderNo)
            .GetProperty("status").GetString().Should().Be("Refunded");

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var order = await db.Orders.AsNoTracking().SingleAsync(x => x.Id == orderId);
            order.Status.Should().Be(OrderStatus.Refunded);
            (await db.ResourceDeliveryGrants.AsNoTracking().SingleAsync(x => x.OrderId == orderId)).IsActive.Should().BeFalse();
            (await db.WalletTransactions.CountAsync(x => x.Type == WalletTransactionType.Refund && x.ReferenceId == refundId.ToString())).Should().Be(0);
            var refund = await db.RefundRequests.AsNoTracking().SingleAsync(x => x.Id == refundId);
            refund.ProviderRefundNo.Should().Be(providerRefundNo);
            refund.ExternalRefundedAt.Should().NotBeNull();
        }

        // The external provider reference is retained for reconciliation.
        providerTradeNo.Should().NotBeNullOrWhiteSpace();
    }
}

public partial class ApiFlowTests
{
    [Fact]
    public async Task AdminQuickRefund_OnExternalPayment_ShouldOpenExternalRefundInsteadOfCreditingWallet()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var resources = await GetAllResourcesAsync();
        var resource = resources
            .Where(x => x.Price > 0 && !x.Consignment)
            .OrderBy(x => x.Price)
            .First();

        var create = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var orderNo = created.GetProperty("orderNo").GetString()!;
        var payableAmount = created.GetProperty("payableAmount").GetDecimal();

        var beforePay = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var balanceBefore = beforePay.GetProperty("user").GetProperty("walletBalance").GetDecimal();

        await PayOrderWithYipayAsync(buyerClient, orderNo, payableAmount);

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var quickRefund = await adminClient.PostAsJsonAsync($"/api/admin/orders/{orderNo}/refund", new
        {
            reason = "后台快捷退款",
            adminNote = "外部支付订单快捷退款测试"
        });
        quickRefund.StatusCode.Should().Be(HttpStatusCode.OK, await quickRefund.Content.ReadAsStringAsync());
        var quickRefundPayload = JsonDocument.Parse(await quickRefund.Content.ReadAsStringAsync()).RootElement;
        quickRefundPayload.GetProperty("status").GetString().Should().Be("AwaitingExternalRefund");
        quickRefundPayload.GetProperty("refundCny").GetDecimal().Should().Be(payableAmount);
        var refundId = quickRefundPayload.GetProperty("refundId").GetInt32();

        var afterQuickRefund = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        afterQuickRefund.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(balanceBefore);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var order = await db.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo);
            order.Status.Should().Be(OrderStatus.Paid);
            var refund = await db.RefundRequests.AsNoTracking().SingleAsync(x => x.Id == refundId);
            refund.RefundMethod.Should().Be(RefundMethod.External);
            refund.Status.Should().Be(RefundStatus.AwaitingExternalRefund);
            (await db.ResourceDeliveryGrants.AsNoTracking().SingleAsync(x => x.OrderId == order.Id)).IsActive.Should().BeTrue();
            (await db.WalletTransactions.CountAsync(x => x.ReferenceNo == orderNo && x.Type == WalletTransactionType.Refund)).Should().Be(0);
        }

        var quickRefundAgain = await adminClient.PostAsJsonAsync($"/api/admin/orders/{orderNo}/refund", new
        {
            reason = "后台快捷退款",
            adminNote = "重复快捷退款"
        });
        quickRefundAgain.StatusCode.Should().Be(HttpStatusCode.OK, await quickRefundAgain.Content.ReadAsStringAsync());
        JsonDocument.Parse(await quickRefundAgain.Content.ReadAsStringAsync()).RootElement
            .GetProperty("refundId").GetInt32().Should().Be(refundId);

        var complete = await adminClient.PostAsJsonAsync($"/api/admin/refunds/{refundId}/external-refund", new
        {
            providerRefundNo = $"RF{Guid.NewGuid():N}",
            adminNote = "渠道已退款"
        });
        complete.StatusCode.Should().Be(HttpStatusCode.OK, await complete.Content.ReadAsStringAsync());

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var refund = await db.RefundRequests.AsNoTracking().SingleAsync(x => x.Id == refundId);
            refund.Status.Should().Be(RefundStatus.ExternalRefunded);
            (await db.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo)).Status.Should().Be(OrderStatus.Refunded);
            (await db.WalletTransactions.CountAsync(x => x.ReferenceNo == orderNo && x.Type == WalletTransactionType.Refund)).Should().Be(0);
        }
    }
}

public partial class ApiFlowTests
{
    private sealed class FakeYipayRefundService : Shiyuan.Api.Platform.Payments.IYipayRefundService
    {
        public bool IsConfigured => true;
        public int Calls { get; private set; }
        public Shiyuan.Api.Platform.Payments.YipayRefundResult Result { get; set; } =
            new(true, false, "退款成功");

        public Task<Shiyuan.Api.Platform.Payments.YipayRefundResult> RefundAsync(
            string orderNo,
            string? tradeNo,
            decimal amountCny,
            CancellationToken cancellationToken = default)
        {
            Calls++;
            return Task.FromResult(Result);
        }
    }

    [Fact]
    public async Task ExternalRefund_Approval_ShouldCallProviderAndCompleteAutomatically()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var resources = await GetAllResourcesAsync();
        var resource = resources
            .Where(x => x.Price > 0 && !x.Consignment)
            .OrderBy(x => x.Price)
            .First();

        var create = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var orderNo = created.GetProperty("orderNo").GetString()!;
        var payableAmount = created.GetProperty("payableAmount").GetDecimal();

        var beforePay = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var balanceBefore = beforePay.GetProperty("user").GetProperty("walletBalance").GetDecimal();

        var providerTradeNo = await PayOrderWithYipayAsync(buyerClient, orderNo, payableAmount);

        var createRefund = await buyerClient.PostAsJsonAsync("/api/account/refunds", new
        {
            orderNo,
            reason = "自动渠道退款测试",
            detail = "批准后应直接调用易支付退款接口。"
        });
        createRefund.StatusCode.Should().Be(HttpStatusCode.OK, await createRefund.Content.ReadAsStringAsync());
        var refundId = JsonDocument.Parse(await createRefund.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        var fakeRefund = new FakeYipayRefundService();
        using var autoFactory = _factory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<Shiyuan.Api.Platform.Payments.IYipayRefundService>();
                services.AddSingleton<Shiyuan.Api.Platform.Payments.IYipayRefundService>(fakeRefund);
            });
        });
        using var autoAdminClient = autoFactory.CreateClient();
        autoAdminClient.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", adminLogin.Token);

        var approve = await autoAdminClient.PutAsJsonAsync($"/api/admin/refunds/{refundId}", new
        {
            status = "Approved",
            adminNote = "批准并自动退款"
        });
        approve.StatusCode.Should().Be(HttpStatusCode.OK, await approve.Content.ReadAsStringAsync());
        var approved = JsonDocument.Parse(await approve.Content.ReadAsStringAsync()).RootElement;
        approved.GetProperty("status").GetString().Should().Be("ExternalRefunded");
        approved.GetProperty("providerRefundNo").GetString().Should().Be(providerTradeNo);
        fakeRefund.Calls.Should().Be(1);

        var afterApproval = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        afterApproval.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(balanceBefore);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var refund = await db.RefundRequests.AsNoTracking().SingleAsync(x => x.Id == refundId);
        refund.Status.Should().Be(RefundStatus.ExternalRefunded);
        refund.ProviderRefundNo.Should().Be(providerTradeNo);
        (await db.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo)).Status.Should().Be(OrderStatus.Refunded);
        (await db.WalletTransactions.CountAsync(x => x.ReferenceNo == orderNo && x.Type == WalletTransactionType.Refund)).Should().Be(0);
    }
}

public partial class ApiFlowTests
{
    [Fact]
    public async Task ExternalRefund_ProviderRejection_ShouldKeepOrderPaidAndAllowManualRecovery()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var resources = await GetAllResourcesAsync();
        var resource = resources
            .Where(x => x.Price > 0 && !x.Consignment)
            .OrderBy(x => x.Price)
            .First();

        var create = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var orderNo = created.GetProperty("orderNo").GetString()!;
        var payableAmount = created.GetProperty("payableAmount").GetDecimal();

        var beforePay = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var balanceBefore = beforePay.GetProperty("user").GetProperty("walletBalance").GetDecimal();
        await PayOrderWithYipayAsync(buyerClient, orderNo, payableAmount);

        var createRefund = await buyerClient.PostAsJsonAsync("/api/account/refunds", new
        {
            orderNo,
            reason = "自动退款失败测试",
            detail = "渠道拒绝退款时应保留订单。"
        });
        var refundId = JsonDocument.Parse(await createRefund.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        var fakeRefund = new FakeYipayRefundService
        {
            Result = new(false, false, "渠道余额不足")
        };
        using var autoFactory = _factory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<Shiyuan.Api.Platform.Payments.IYipayRefundService>();
                services.AddSingleton<Shiyuan.Api.Platform.Payments.IYipayRefundService>(fakeRefund);
            });
        });
        using var autoAdminClient = autoFactory.CreateClient();
        autoAdminClient.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", adminLogin.Token);

        var approve = await autoAdminClient.PutAsJsonAsync($"/api/admin/refunds/{refundId}", new
        {
            status = "Approved",
            adminNote = "批准并自动退款"
        });
        approve.StatusCode.Should().Be(HttpStatusCode.OK, await approve.Content.ReadAsStringAsync());
        var approved = JsonDocument.Parse(await approve.Content.ReadAsStringAsync()).RootElement;
        approved.GetProperty("status").GetString().Should().Be("ExternalRefundFailed");
        fakeRefund.Calls.Should().Be(1);

        var afterFailure = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        afterFailure.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(balanceBefore);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var order = await db.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo);
        order.Status.Should().Be(OrderStatus.Paid);
        (await db.ResourceDeliveryGrants.AsNoTracking().SingleAsync(x => x.OrderId == order.Id)).IsActive.Should().BeTrue();
        var refund = await db.RefundRequests.AsNoTracking().SingleAsync(x => x.Id == refundId);
        refund.Status.Should().Be(RefundStatus.ExternalRefundFailed);
        refund.AdminNote.Should().Contain("渠道余额不足");
    }
}

public partial class ApiFlowTests
{
    [Fact]
    public async Task ExternalRefund_ExecuteWithRecordedProviderReference_ShouldNotCallProviderAgain()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var resources = await GetAllResourcesAsync();
        var resource = resources
            .Where(x => x.Price > 0 && !x.Consignment)
            .OrderBy(x => x.Price)
            .First();

        var create = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var orderNo = created.GetProperty("orderNo").GetString()!;
        var payableAmount = created.GetProperty("payableAmount").GetDecimal();
        var providerTradeNo = await PayOrderWithYipayAsync(buyerClient, orderNo, payableAmount);

        var createRefund = await buyerClient.PostAsJsonAsync("/api/account/refunds", new
        {
            orderNo,
            reason = "本地补完成测试",
            detail = "渠道已成功但本地未完成时，重试不应再次调用渠道。"
        });
        var refundId = JsonDocument.Parse(await createRefund.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var refund = await db.RefundRequests.SingleAsync(x => x.Id == refundId);
            refund.Status = RefundStatus.AwaitingExternalRefund;
            refund.RefundMethod = RefundMethod.External;
            refund.RefundCny = payableAmount;
            refund.ProviderRefundNo = providerTradeNo;
            refund.AdminNote = "[渠道已退款] 退款成功";
            await db.SaveChangesAsync();
        }

        var fakeRefund = new FakeYipayRefundService();
        using var autoFactory = _factory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<Shiyuan.Api.Platform.Payments.IYipayRefundService>();
                services.AddSingleton<Shiyuan.Api.Platform.Payments.IYipayRefundService>(fakeRefund);
            });
        });
        using var autoAdminClient = autoFactory.CreateClient();
        autoAdminClient.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", adminLogin.Token);

        var execute = await autoAdminClient.PostAsync($"/api/admin/refunds/{refundId}/external-refund/execute", null);
        execute.StatusCode.Should().Be(HttpStatusCode.OK, await execute.Content.ReadAsStringAsync());
        var executed = JsonDocument.Parse(await execute.Content.ReadAsStringAsync()).RootElement;
        executed.GetProperty("status").GetString().Should().Be("ExternalRefunded");
        fakeRefund.Calls.Should().Be(0);

        using var verifyScope = _factory.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await verifyDb.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo)).Status.Should().Be(OrderStatus.Refunded);
        (await verifyDb.RefundRequests.AsNoTracking().SingleAsync(x => x.Id == refundId)).Status.Should().Be(RefundStatus.ExternalRefunded);
    }
}

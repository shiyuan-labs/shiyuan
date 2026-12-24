using System.Text.Json;
using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    private async Task EnsureWalletChannelEnabledAsync()
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var channels = await db.PaymentChannels.Where(x => x.Code == "wallet").ToListAsync();
        foreach (var channel in channels)
        {
            channel.IsActive = true;
            channel.SupportsResource = true;
            channel.SupportsMembership = true;
        }
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task OrderCreation_WithSameClientRequestId_ReturnsOneOrder()
    {
        var login = await RegisterAndLoginAsync();
        using var client = CreateAuthorizedClient(login.Token);

        int resourceId;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            resourceId = await db.Resources.OrderBy(x => x.Id).Select(x => x.Id).FirstAsync();
        }

        var clientRequestId = Guid.NewGuid().ToString("N");
        var requests = Enumerable.Range(0, 5)
            .Select(_ => client.PostAsJsonAsync("/api/orders/resource", new { resourceId, clientRequestId }))
            .ToArray();
        var responses = await Task.WhenAll(requests);
        var payloads = await Task.WhenAll(responses.Select(async response =>
        {
            response.StatusCode.Should().Be(HttpStatusCode.OK);
            return (await response.Content.ReadFromJsonAsync<JsonElement>(JsonOptions));
        }));

        var orderNumbers = payloads.Select(payload => payload.GetProperty("orderNo").GetString()).Distinct().ToArray();
        orderNumbers.Should().ContainSingle();

        using var verifyScope = _factory.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var count = await verifyDb.Orders.CountAsync(x => x.UserId == login.User.Id && x.ClientRequestId == clientRequestId);
        count.Should().Be(1);
    }

    [Fact]
    public async Task Payment_ConcurrentRequests_ChargeWalletOnce()
    {
        var login = await RegisterAndLoginAsync();
        using var client = CreateAuthorizedClient(login.Token);
        await EnsureWalletChannelEnabledAsync();

        int resourceId;
        decimal price;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var resource = await db.Resources.OrderBy(x => x.Id).FirstAsync();
            resourceId = resource.Id;
            price = resource.Price;
        }

        var create = await client.PostAsJsonAsync("/api/orders/resource", new
        {
            resourceId,
            clientRequestId = Guid.NewGuid().ToString("N")
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = (await create.Content.ReadFromJsonAsync<JsonElement>(JsonOptions)).GetProperty("orderNo").GetString();
        orderNo.Should().NotBeNullOrWhiteSpace();

        var payResponses = await Task.WhenAll(Enumerable.Range(0, 5)
            .Select(_ => client.PostAsync($"/api/orders/{orderNo}/pay", null)));
        var payPayloads = await Task.WhenAll(payResponses.Select(async response =>
        {
            response.StatusCode.Should().Be(HttpStatusCode.OK);
            return await response.Content.ReadFromJsonAsync<JsonElement>(JsonOptions);
        }));

        payPayloads.Count(payload => payload.GetProperty("message").GetString() == "支付成功").Should().Be(1);
        payPayloads.Count(payload => payload.GetProperty("message").GetString() == "订单已支付").Should().Be(4);

        using var verifyScope = _factory.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await verifyDb.Users.AsNoTracking().SingleAsync(x => x.Id == login.User.Id);
        var order = await verifyDb.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo);
        var ledgerCount = await verifyDb.WalletTransactions.CountAsync(x => x.ReferenceNo == orderNo);
        var grantCount = await verifyDb.ResourceDeliveryGrants.CountAsync(x => x.UserId == login.User.Id && x.ResourceItemId == resourceId);
        var attemptCount = await verifyDb.PaymentAttempts.CountAsync(x => x.OrderId == order.Id);

        user.WalletBalance.Should().Be(login.User.WalletBalance - price);
        order.Status.Should().Be(Shiyuan.Api.Domain.OrderStatus.Paid);
        ledgerCount.Should().Be(1);
        grantCount.Should().Be(1);
        attemptCount.Should().Be(1);

        var statusResponse = await client.GetAsync($"/api/orders/{orderNo}");
        statusResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var statusPayload = await statusResponse.Content.ReadFromJsonAsync<JsonElement>(JsonOptions);
        statusPayload.GetProperty("status").GetString().Should().Be("Paid");
        statusPayload.GetProperty("balance").GetDecimal().Should().Be(login.User.WalletBalance - price);
    }
}

public partial class ApiFlowTests
{
    [Fact]
    public async Task Refund_ConcurrentApprovals_CreditWalletOnce()
    {
        var login = await RegisterAndLoginAsync();
        using var userClient = CreateAuthorizedClient(login.Token);
        await EnsureWalletChannelEnabledAsync();

        int resourceId;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            resourceId = await db.Resources.OrderBy(x => x.Id).Select(x => x.Id).FirstAsync();
        }

        var create = await userClient.PostAsJsonAsync("/api/orders/resource", new
        {
            resourceId,
            clientRequestId = Guid.NewGuid().ToString("N")
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = (await create.Content.ReadFromJsonAsync<JsonElement>(JsonOptions)).GetProperty("orderNo").GetString()!;

        var pay = await userClient.PostAsync($"/api/orders/{orderNo}/pay", null);
        var payBody = await pay.Content.ReadAsStringAsync();
        pay.StatusCode.Should().Be(HttpStatusCode.OK, payBody);

        var refundResponse = await userClient.PostAsJsonAsync("/api/account/refunds", new
        {
            orderNo,
            reason = "并发退款测试",
            detail = "验证重复审批只退款一次"
        });
        refundResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var refundId = (await refundResponse.Content.ReadFromJsonAsync<JsonElement>(JsonOptions)).GetProperty("id").GetInt32();

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var approvals = await Task.WhenAll(Enumerable.Range(0, 5)
            .Select(_ => adminClient.PutAsJsonAsync($"/api/admin/refunds/{refundId}", new
            {
                status = "Approved",
                adminNote = "并发审批测试"
            })));

        var approvalDetails = await Task.WhenAll(approvals.Select(async response => (
            response.StatusCode,
            Body: await response.Content.ReadAsStringAsync())));
        approvalDetails.Should().OnlyContain(
            item => item.StatusCode == HttpStatusCode.OK,
            string.Join(" | ", approvalDetails.Select(item => $"{item.StatusCode}:{item.Body}")));

        using var verifyScope = _factory.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await verifyDb.Users.AsNoTracking().SingleAsync(x => x.Id == login.User.Id);
        var order = await verifyDb.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo);
        var refund = await verifyDb.RefundRequests.AsNoTracking().SingleAsync(x => x.Id == refundId);
        var refundLedgerCount = await verifyDb.WalletTransactions.CountAsync(x =>
            x.Type == Shiyuan.Api.Domain.WalletTransactionType.Refund && x.ReferenceId == refundId.ToString());
        var grant = await verifyDb.ResourceDeliveryGrants.AsNoTracking()
            .SingleAsync(x => x.UserId == login.User.Id && x.ResourceItemId == resourceId);

        user.WalletBalance.Should().Be(login.User.WalletBalance);
        order.Status.Should().Be(Shiyuan.Api.Domain.OrderStatus.Refunded);
        refund.Status.Should().Be(Shiyuan.Api.Domain.RefundStatus.Approved);
        refundLedgerCount.Should().Be(1);
        grant.IsActive.Should().BeFalse();
        grant.RemainingOpenCount.Should().Be(0);

        var reconciliation = await adminClient.GetFromJsonAsync<JsonElement>("/api/admin/reconciliation", JsonOptions);
        reconciliation.GetProperty("issueCount").GetInt32().Should().Be(0);
    }
}

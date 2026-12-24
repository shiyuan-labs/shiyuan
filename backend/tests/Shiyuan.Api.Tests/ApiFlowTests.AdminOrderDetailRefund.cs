using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task AdminOrderDetail_ShouldExposeClientMetadata_AndQuickRefundShouldRestoreWallet()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var initialBalance = buyer.User.WalletBalance;

        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        var resource = page!.Items
            .Where(item => item.Price > 0 && item.Price <= 800 && (item.InventoryAvailable ?? 1) > 0)
            .OrderBy(item => item.Price)
            .First();

        var createOrder = await buyerClient.PostAsJsonAsync("/api/orders/resource", new
        {
            resourceId = resource.Id,
            deviceModel = "Test Phone X",
            deviceFingerprint = "dfp_0123456789abcdef0123456789abcdef",
            location = "31.230416, 121.473701",
            locationConsent = true
        });
        createOrder.StatusCode.Should().Be(HttpStatusCode.OK, await createOrder.Content.ReadAsStringAsync());
        var orderNo = JsonDocument.Parse(await createOrder.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString()!;

        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);

        var detail = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/orders/{orderNo}")).Content.ReadAsStringAsync()).RootElement;
        detail.GetProperty("orderNo").GetString().Should().Be(orderNo);
        detail.GetProperty("userId").GetInt32().Should().Be(buyer.User.Id);
        detail.GetProperty("userName").GetString().Should().NotBeNullOrWhiteSpace();
        detail.GetProperty("deviceModel").GetString().Should().Be("Test Phone X");
        detail.GetProperty("deviceFingerprint").GetString().Should().Be("dfp_0123456789abcdef0123456789abcdef");
        detail.GetProperty("location").GetString().Should().Be("31.230416, 121.473701");
        detail.GetProperty("locationConsent").GetBoolean().Should().BeTrue();
        detail.GetProperty("items").EnumerateArray().Should().Contain(item => item.GetProperty("snapshotTitle").GetString() == resource.Title);
        var payable = detail.GetProperty("payableAmount").GetDecimal();

        var pay = await buyerClient.PostAsync($"/api/orders/{orderNo}/pay", null);
        pay.StatusCode.Should().Be(HttpStatusCode.OK, await pay.Content.ReadAsStringAsync());

        var paidDashboard = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        paidDashboard.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(initialBalance - payable);

        var refund = await adminClient.PostAsJsonAsync($"/api/admin/orders/{orderNo}/refund", new
        {
            reason = "后台快捷退款测试",
            adminNote = "E2E 快捷退款"
        });
        refund.StatusCode.Should().Be(HttpStatusCode.OK, await refund.Content.ReadAsStringAsync());
        var refunded = JsonDocument.Parse(await refund.Content.ReadAsStringAsync()).RootElement;
        refunded.GetProperty("status").GetString().Should().Be("Refunded");
        refunded.GetProperty("amount").GetDecimal().Should().Be(payable);
        var refundId = refunded.GetProperty("refundId").GetInt32();
        var related = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/refunds/{refundId}/related")).Content.ReadAsStringAsync()).RootElement;
        related.GetProperty("order").GetProperty("orderNo").GetString().Should().Be(orderNo);
        related.GetProperty("order").GetProperty("status").GetString().Should().Be("Refunded");
        related.GetProperty("resources").EnumerateArray().Should().Contain(item => item.GetProperty("id").GetInt32() == resource.Id);

        var refundedDashboard = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        refundedDashboard.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(initialBalance);

        var afterRefund = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/orders/{orderNo}")).Content.ReadAsStringAsync()).RootElement;
        afterRefund.GetProperty("status").GetString().Should().Be("Refunded");

        var secondRefund = await adminClient.PostAsJsonAsync($"/api/admin/orders/{orderNo}/refund", new { reason = "重复退款" });
        secondRefund.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task OrderLocation_ShouldBeBackfilledAfterCreation_AndVisibleToAdmin()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        var resource = page!.Items
            .Where(item => item.Price > 0 && item.Price <= 800 && (item.InventoryAvailable ?? 1) > 0)
            .OrderBy(item => item.Price)
            .First();

        var created = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        created.StatusCode.Should().Be(HttpStatusCode.OK, await created.Content.ReadAsStringAsync());
        var orderNo = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString()!;

        var invalid = await buyerClient.PostAsJsonAsync($"/api/orders/{orderNo}/location", new { location = "not-a-coordinate", locationConsent = true });
        invalid.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var update = await buyerClient.PostAsJsonAsync($"/api/orders/{orderNo}/location", new
        {
            location = "31.230416, 121.473701",
            locationConsent = true
        });
        update.StatusCode.Should().Be(HttpStatusCode.OK, await update.Content.ReadAsStringAsync());
        JsonDocument.Parse(await update.Content.ReadAsStringAsync()).RootElement.GetProperty("updated").GetBoolean().Should().BeTrue();

        var second = await buyerClient.PostAsJsonAsync($"/api/orders/{orderNo}/location", new
        {
            location = "39.904200, 116.407400",
            locationConsent = true
        });
        second.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await second.Content.ReadAsStringAsync()).RootElement.GetProperty("location").GetString()
            .Should().Be("31.230416, 121.473701");

        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var detail = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/orders/{orderNo}")).Content.ReadAsStringAsync()).RootElement;
        detail.GetProperty("location").GetString().Should().Be("31.230416, 121.473701");
        detail.GetProperty("locationConsent").GetBoolean().Should().BeTrue();
    }

}

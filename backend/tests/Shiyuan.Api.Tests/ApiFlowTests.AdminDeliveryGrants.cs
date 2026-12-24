using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_ShouldReissueDeliveryGrant()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var wallet = await db.PaymentChannels.FirstOrDefaultAsync(x => x.Code == "wallet");
            if (wallet is not null)
            {
                wallet.IsActive = true;
                wallet.SupportsResource = true;
                await db.SaveChangesAsync();
            }
        }

        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        var resource = page!.Items
            .Where(item => item.Price > 0 && item.Price <= 800 && (item.InventoryAvailable ?? 1) > 0)
            .OrderBy(item => item.Price)
            .First();

        var order = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        var pay = await buyerClient.PostAsync($"/api/orders/{orderNo}/pay", null);
        pay.StatusCode.Should().Be(HttpStatusCode.OK, await pay.Content.ReadAsStringAsync());

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var grants = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/delivery-grants?page=1&pageSize=100&search={Uri.EscapeDataString(buyer.User.Email)}")).Content.ReadAsStringAsync()).RootElement;
        grants.GetProperty("total").GetInt32().Should().BeGreaterThan(0);
        var grant = grants.GetProperty("items").EnumerateArray().First(x => x.GetProperty("resourceItemId").GetInt32() == resource.Id);
        var grantId = grant.GetProperty("id").GetInt32();
        grant.GetProperty("remainingOpenCount").GetInt32().Should().BeGreaterThan(0);

        var reissue = await adminClient.PostAsJsonAsync($"/api/admin/delivery-grants/{grantId}/reissue", new
        {
            reason = "E2E 客服补发",
            remainingOpenCount = 3,
            extendDays = 5,
            resetReissueCount = true
        });
        reissue.StatusCode.Should().Be(HttpStatusCode.OK, await reissue.Content.ReadAsStringAsync());
        var payload = JsonDocument.Parse(await reissue.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("remainingOpenCount").GetInt32().Should().Be(3);
        payload.GetProperty("reissueCount").GetInt32().Should().Be(0);
        payload.GetProperty("expiresAt").GetDateTime().Should().BeAfter(DateTime.UtcNow.AddDays(4));

        var after = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/delivery-grants?page=1&pageSize=100&search={Uri.EscapeDataString(buyer.User.Email)}")).Content.ReadAsStringAsync()).RootElement;
        after.GetProperty("items").EnumerateArray().First(x => x.GetProperty("id").GetInt32() == grantId).GetProperty("remainingOpenCount").GetInt32().Should().Be(3);

        var open = await buyerClient.PostAsync($"/api/resources/{resource.Slug}/delivery-open", null);
        open.StatusCode.Should().Be(HttpStatusCode.OK, await open.Content.ReadAsStringAsync());

        var logs = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/delivery-open-logs?page=1&pageSize=100&search={Uri.EscapeDataString(buyer.User.Email)}")).Content.ReadAsStringAsync()).RootElement;
        logs.GetProperty("total").GetInt32().Should().BeGreaterThan(0);
        var log = logs.GetProperty("items").EnumerateArray().First(x => x.GetProperty("grantId").GetInt32() == grantId);
        log.GetProperty("result").GetString().Should().Be("Success");
        log.GetProperty("resourceTitle").GetString().Should().Be(resource.Title);

        var batch = await adminClient.PostAsJsonAsync("/api/admin/delivery-grants/batch-reissue", new
        {
            ids = new[] { grantId },
            reason = "E2E 批量补发"
        });
        batch.StatusCode.Should().Be(HttpStatusCode.OK, await batch.Content.ReadAsStringAsync());
        JsonDocument.Parse(await batch.Content.ReadAsStringAsync()).RootElement.GetProperty("reissued").GetInt32().Should().Be(1);

        var afterBatch = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/delivery-grants?page=1&pageSize=100&search={Uri.EscapeDataString(buyer.User.Email)}")).Content.ReadAsStringAsync()).RootElement;
        var batchGrant = afterBatch.GetProperty("items").EnumerateArray().First(x => x.GetProperty("id").GetInt32() == grantId);
        batchGrant.GetProperty("remainingOpenCount").GetInt32().Should().Be(batchGrant.GetProperty("maxOpenCount").GetInt32());
        batchGrant.GetProperty("reissueCount").GetInt32().Should().Be(1);
    }
}

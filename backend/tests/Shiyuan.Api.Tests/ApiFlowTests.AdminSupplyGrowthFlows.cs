using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;


namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_ShouldManageInventoryDeliveryPolicy_AndPurchasedAccessShouldRespectStockAndQuota()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var resources = await GetAllResourcesAsync();
        resources.Should().NotBeNull();
        var categories = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/categories?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.GetProperty("items").EnumerateArray().First().GetProperty("id").GetInt32();

        var createResource = await adminClient.PostAsJsonAsync("/api/admin/resources", new
        {
            title = $"库存交付测试资源-{Guid.NewGuid():N}"[..16],
            slug = $"inventory-{Guid.NewGuid():N}"[..18],
            summary = "用于库存和交付策略专项联调",
            description = "用于库存和交付策略专项联调",
            coverImage = "https://example.com/inventory.png",
            categoryId,
            price = 188,
            memberPrice = 128,
            isFeatured = false,
            vipIncluded = false,
            demoUrl = "https://example.com/demo",
            panUrl = "https://pan.example.com/inventory-case",
            extractionCode = "INV8",
            tags = "库存,交付,测试"
        });
        createResource.StatusCode.Should().Be(HttpStatusCode.OK);
        var createdResource = JsonDocument.Parse(await createResource.Content.ReadAsStringAsync()).RootElement;
        var targetId = createdResource.GetProperty("id").GetInt32();
        var targetSlug = createdResource.GetProperty("slug").GetString();

        var updatePolicy = await adminClient.PutAsJsonAsync($"/api/admin/resources/{targetId}/delivery-policy", new
        {
            inventoryCapacity = 1,
            deliveryExpireDays = 7,
            deliveryMaxOpenCount = 2,
            deliveryWatermarkText = "ORDER-WATERMARK"
        });
        updatePolicy.StatusCode.Should().Be(HttpStatusCode.OK);

        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        async Task ExpireDeliveryGraceAsync()
        {
            using var scope = _factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var grant = db.ResourceDeliveryGrants.First(x => x.UserId == buyer.User.Id && x.ResourceItemId == targetId);
            grant.GraceUntil = DateTime.UtcNow.AddMinutes(-1);
            await db.SaveChangesAsync();
        }

        var order = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = targetId });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();

        var pay = await buyerClient.PostAsync($"/api/orders/{orderNo}/pay", null);
        pay.StatusCode.Should().Be(HttpStatusCode.OK);

        var detail = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/resources/{targetSlug}")).Content.ReadAsStringAsync()).RootElement;
        var delivery = detail.GetProperty("resource").GetProperty("delivery");
        delivery.GetProperty("status").GetString().Should().Be("available");
        delivery.GetProperty("remainingOpenCount").GetInt32().Should().Be(2);
        delivery.GetProperty("firstOpenFree").GetBoolean().Should().BeTrue();
        delivery.TryGetProperty("panUrl", out _).Should().BeFalse();
        detail.GetProperty("resource").GetProperty("inventory").GetProperty("available").GetInt32().Should().Be(0);

        var open1 = await buyerClient.PostAsync($"/api/resources/{targetSlug}/delivery-open", null);
        open1.StatusCode.Should().Be(HttpStatusCode.OK);
        var open1Payload = JsonDocument.Parse(await open1.Content.ReadAsStringAsync()).RootElement;
        open1Payload.GetProperty("remainingOpenCount").GetInt32().Should().Be(2);
        open1Payload.GetProperty("firstOpenFree").GetBoolean().Should().BeTrue();
        open1Payload.GetProperty("delivery").GetString().Should().Contain("ORDER-WATERMARK");
        open1Payload.GetProperty("panUrl").GetString().Should().NotBeNullOrWhiteSpace();

        await ExpireDeliveryGraceAsync();
        var open2 = await buyerClient.PostAsync($"/api/resources/{targetSlug}/delivery-open", null);
        open2.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await open2.Content.ReadAsStringAsync()).RootElement.GetProperty("remainingOpenCount").GetInt32().Should().Be(1);

        await ExpireDeliveryGraceAsync();
        var open3 = await buyerClient.PostAsync($"/api/resources/{targetSlug}/delivery-open", null);
        open3.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await open3.Content.ReadAsStringAsync()).RootElement.GetProperty("remainingOpenCount").GetInt32().Should().Be(0);

        await ExpireDeliveryGraceAsync();
        var open4 = await buyerClient.PostAsync($"/api/resources/{targetSlug}/delivery-open", null);
        open4.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await open4.Content.ReadAsStringAsync()).Should().Contain("次数");

        var reissue = await buyerClient.PostAsync($"/api/resources/{targetSlug}/delivery-reissue", null);
        reissue.StatusCode.Should().Be(HttpStatusCode.OK);
        var reissuePayload = JsonDocument.Parse(await reissue.Content.ReadAsStringAsync()).RootElement;
        reissuePayload.GetProperty("mode").GetString().Should().Be("reissued");
        reissuePayload.GetProperty("remainingOpenCount").GetInt32().Should().Be(2);

        var reopened = await buyerClient.PostAsync($"/api/resources/{targetSlug}/delivery-open", null);
        reopened.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await reopened.Content.ReadAsStringAsync()).RootElement.GetProperty("remainingOpenCount").GetInt32().Should().Be(2);

        await ExpireDeliveryGraceAsync();
        await buyerClient.PostAsync($"/api/resources/{targetSlug}/delivery-open", null);
        await ExpireDeliveryGraceAsync();
        await buyerClient.PostAsync($"/api/resources/{targetSlug}/delivery-open", null);
        await ExpireDeliveryGraceAsync();

        var ticketResponse = await buyerClient.PostAsync($"/api/resources/{targetSlug}/delivery-reissue", null);
        ticketResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var ticketPayload = JsonDocument.Parse(await ticketResponse.Content.ReadAsStringAsync()).RootElement;
        ticketPayload.GetProperty("mode").GetString().Should().Be("ticket");
        var ticketId = ticketPayload.GetProperty("ticketId").GetInt32();

        var duplicateTicketResponse = await buyerClient.PostAsync($"/api/resources/{targetSlug}/delivery-reissue", null);
        duplicateTicketResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await duplicateTicketResponse.Content.ReadAsStringAsync()).RootElement.GetProperty("ticketId").GetInt32().Should().Be(ticketId);

        var secondBuyer = await RegisterAndLoginAsync();
        using var secondBuyerClient = CreateAuthorizedClient(secondBuyer.Token);
        var secondOrder = await secondBuyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = targetId });
        secondOrder.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await secondOrder.Content.ReadAsStringAsync()).Should().Contain("库存");
    }

    [Fact]
    public async Task Admin_ShouldCreateBundle_AndUserShouldPurchaseBundleToUnlockIncludedResources()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var categories = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/categories?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.GetProperty("items").EnumerateArray().First().GetProperty("id").GetInt32();

        async Task<(int Id, string Slug)> CreateBundleResourceAsync(string titlePrefix, string slugPrefix)
        {
            var response = await adminClient.PostAsJsonAsync("/api/admin/resources", new
            {
                title = $"{titlePrefix}-{Guid.NewGuid():N}"[..18],
                slug = $"{slugPrefix}-{Guid.NewGuid():N}"[..18],
                summary = "用于组合包联调",
                description = "用于组合包联调的独立资源",
                coverImage = "https://example.com/bundle-resource.png",
                categoryId,
                price = 199,
                memberPrice = 129,
                isFeatured = false,
                vipIncluded = false,
                demoUrl = "https://example.com/demo/bundle",
                panUrl = "https://pan.example.com/bundle-resource",
                extractionCode = "BNDL",
                tags = "组合包,测试"
            });
            response.StatusCode.Should().Be(HttpStatusCode.OK);
            var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
            return (payload.GetProperty("id").GetInt32(), payload.GetProperty("slug").GetString()!);
        }

        var bundleResourceA = await CreateBundleResourceAsync("组合包资源A", "bundle-a");
        var bundleResourceB = await CreateBundleResourceAsync("组合包资源B", "bundle-b");

        var create = await adminClient.PostAsJsonAsync("/api/admin/bundles", new
        {
            title = "站长冷启动资源组合包",
            slug = $"bundle-{Guid.NewGuid():N}"[..18],
            summary = "把部署、运维和商城资源打成一键成交组合包。",
            description = "用于验证后台组合包 CRUD、公开组合包详情与组合包购买交付链路。",
            coverImage = "https://example.com/bundle-cover.png",
            badge = "组合包",
            ctaText = "立即打包购买",
            price = 499,
            memberPrice = 399,
            sortOrder = 1,
            isFeatured = true,
            isActive = true,
            resourceIds = new[] { bundleResourceA.Id, bundleResourceB.Id }
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var createPayload = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var bundleId = createPayload.GetProperty("id").GetInt32();
        var bundleSlug = createPayload.GetProperty("slug").GetString();

        var homePayload = JsonDocument.Parse(await (await _client.GetAsync("/api/home")).Content.ReadAsStringAsync()).RootElement;
        homePayload.GetProperty("bundles").EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == bundleId).Should().BeTrue();

        var publicBundles = JsonDocument.Parse(await (await _client.GetAsync("/api/bundles")).Content.ReadAsStringAsync()).RootElement;
        publicBundles.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == bundleId).Should().BeTrue();

        var publicBundleDetail = JsonDocument.Parse(await (await _client.GetAsync($"/api/bundles/{bundleSlug}")).Content.ReadAsStringAsync()).RootElement;
        publicBundleDetail.GetProperty("bundle").GetProperty("title").GetString().Should().Be("站长冷启动资源组合包");
        publicBundleDetail.GetProperty("resources").EnumerateArray().Count().Should().Be(2);

        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        var order = await buyerClient.PostAsJsonAsync("/api/orders/bundles", new { bundleId });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();

        var pay = await buyerClient.PostAsync($"/api/orders/{orderNo}/pay", null);
        pay.StatusCode.Should().Be(HttpStatusCode.OK);

        foreach (var resourceSlug in new[] { bundleResourceA.Slug, bundleResourceB.Slug })
        {
            var detail = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/resources/{resourceSlug}")).Content.ReadAsStringAsync()).RootElement;
            var resource = detail.GetProperty("resource");
            resource.GetProperty("unlocked").GetBoolean().Should().BeTrue();
            resource.GetProperty("delivery").GetProperty("status").GetString().Should().Be("available");
            var deliveryOpen = await buyerClient.PostAsync($"/api/resources/{resourceSlug}/delivery-open", null);
            deliveryOpen.StatusCode.Should().Be(HttpStatusCode.OK);
            JsonDocument.Parse(await deliveryOpen.Content.ReadAsStringAsync()).RootElement.GetProperty("panUrl").GetString().Should().NotBeNullOrWhiteSpace();
        }

        var adminBundles = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/bundles?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        adminBundles.GetProperty("items").EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == bundleId).Should().BeTrue();
    }
}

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
    public async Task Admin_ShouldCreateResource_Successfully()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var authClient = CreateAuthorizedClient(login.Token);

        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.EnumerateArray().First().GetProperty("id").GetInt32();

        var create = await authClient.PostAsJsonAsync("/api/admin/resources", new
        {
            title = "全新商业资源站专题包",
            slug = $"origin-pack-{Guid.NewGuid():N}"[..18],
            summary = "测试创建资源",
            description = "用于验证管理员新建资源接口",
            coverImage = "/covers/web.jpg",
            categoryId,
            price = 188,
            memberPrice = 88,
            isFeatured = true,
            vipIncluded = false,
            demoUrl = "https://example.com/demo/origin",
            panUrl = "https://pan.example.com/origin",
            extractionCode = "ORIG",
            tags = "测试,管理,资源"
        });

        create.StatusCode.Should().Be(HttpStatusCode.OK);

        var resources = JsonDocument.Parse(await (await authClient.GetAsync("/api/admin/resources?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        resources.GetProperty("items").EnumerateArray().Any(x => x.GetProperty("title").GetString() == "全新商业资源站专题包").Should().BeTrue();
    }

    [Fact]
    public async Task Admin_ShouldToggleResourceStatus_AndHideItFromPublicCatalog()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var authClient = CreateAuthorizedClient(login.Token);

        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.EnumerateArray().First().GetProperty("id").GetInt32();
        var slug = $"active-{Guid.NewGuid():N}"[..20];

        var create = await authClient.PostAsJsonAsync("/api/admin/resources", new
        {
            title = "上下架测试资源",
            slug,
            summary = "验证资源上下架",
            description = "下架后公开详情与下单都不可用",
            coverImage = "https://example.com/active.png",
            categoryId,
            price = 66,
            memberPrice = 56,
            isFeatured = false,
            vipIncluded = false,
            demoUrl = "https://example.com/active-demo",
            panUrl = "https://pan.example.com/active",
            extractionCode = "ACT",
            tags = "上下架,测试"
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var resourceId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var publicDetail = await _client.GetAsync($"/api/resources/{slug}");
        publicDetail.StatusCode.Should().Be(HttpStatusCode.OK);

        var deactivate = await authClient.PutAsJsonAsync($"/api/admin/resources/{resourceId}/status", new { isActive = false });
        deactivate.StatusCode.Should().Be(HttpStatusCode.OK);

        var hiddenDetail = await _client.GetAsync($"/api/resources/{slug}");
        hiddenDetail.StatusCode.Should().Be(HttpStatusCode.NotFound);

        var allResources = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        allResources!.Items.Should().NotContain(x => x.Slug == slug);

        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var order = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId });
        order.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var adminList = JsonDocument.Parse(await (await authClient.GetAsync("/api/admin/resources?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        var adminResource = adminList.GetProperty("items").EnumerateArray().First(x => x.GetProperty("slug").GetString() == slug);
        adminResource.GetProperty("isActive").GetBoolean().Should().BeFalse();

        var reactivate = await authClient.PutAsJsonAsync($"/api/admin/resources/{resourceId}/status", new { isActive = true });
        reactivate.StatusCode.Should().Be(HttpStatusCode.OK);
        (await _client.GetAsync($"/api/resources/{slug}")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Admin_ShouldStoreResourceSpecs_AndExposeThemPublicly()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var authClient = CreateAuthorizedClient(login.Token);

        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.EnumerateArray().First().GetProperty("id").GetInt32();
        var slug = $"spec-{Guid.NewGuid():N}"[..18];

        var create = await authClient.PostAsJsonAsync("/api/admin/resources", new
        {
            title = "规格字段测试资源",
            slug,
            summary = "验证版本、文件清单和更新日志",
            description = "规格字段会展示在公开详情页",
            coverImage = "https://example.com/spec-cover.png",
            categoryId,
            price = 88,
            memberPrice = 68,
            isFeatured = false,
            vipIncluded = false,
            demoUrl = "https://example.com/spec-demo",
            panUrl = "https://pan.example.com/spec",
            extractionCode = "SPEC",
            tags = "规格,测试",
            version = "1.2.0",
            fileList = "src/app.tsx\nsrc/api.ts\nREADME.md",
            compatibility = ".NET 10 / Node 22 / PostgreSQL 16",
            changelog = "1.2.0 增加规格字段\n1.1.0 修复支付回调",
            previewImages = "https://example.com/1.png,https://example.com/2.png"
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var resourceId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var update = await authClient.PutAsJsonAsync($"/api/admin/resources/{resourceId}", new
        {
            title = "规格字段测试资源",
            slug,
            summary = "验证版本、文件清单和更新日志",
            description = "规格字段会展示在公开详情页",
            coverImage = "https://example.com/spec-cover.png",
            categoryId,
            price = 88,
            memberPrice = 68,
            isFeatured = false,
            vipIncluded = false,
            demoUrl = "https://example.com/spec-demo",
            panUrl = "https://pan.example.com/spec",
            extractionCode = "SPEC",
            tags = "规格,测试",
            version = "1.3.0",
            fileList = "src/app.tsx\nsrc/api.ts\nREADME.md",
            compatibility = ".NET 10 / Node 22 / PostgreSQL 16",
            changelog = "1.3.0 增加规格字段\n1.2.0 修复支付回调",
            previewImages = "https://example.com/1.png,https://example.com/2.png"
        });
        update.StatusCode.Should().Be(HttpStatusCode.OK);

        var detail = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{slug}")).Content.ReadAsStringAsync()).RootElement.GetProperty("resource");
        detail.GetProperty("version").GetString().Should().Be("1.3.0");
        detail.GetProperty("compatibility").GetString().Should().Contain(".NET 10");
        detail.GetProperty("changelog").GetString().Should().Contain("1.3.0");
        detail.GetProperty("fileList").EnumerateArray().Select(x => x.GetString()).Should().Contain("src/app.tsx");
        detail.GetProperty("previewImages").EnumerateArray().Select(x => x.GetString()).Should().HaveCount(2);
        detail.GetProperty("updatedAt").ValueKind.Should().Be(JsonValueKind.String);
    }

}

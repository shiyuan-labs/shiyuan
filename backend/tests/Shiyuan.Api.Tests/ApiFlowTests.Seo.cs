using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task PublicSeoEndpoints_ShouldExposeCategoriesAndValidateEntityRoutes()
    {
        var robots = await (await _client.GetAsync("/api/robots.txt")).Content.ReadAsStringAsync();
        robots.Should().Contain("Disallow: /admin/");
        robots.Should().Contain("Disallow: /api/");
        robots.Should().Contain("Sitemap: ");
        robots.Should().Contain("/sitemap.xml");

        var sitemap = await (await _client.GetAsync("/api/sitemap.xml")).Content.ReadAsStringAsync();
        sitemap.Should().Contain("/categories/");
        sitemap.Should().Contain("/categories</loc>");

        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var categorySlug = categories.EnumerateArray().First().GetProperty("slug").GetString()!;
        var validCategory = await _client.GetAsync($"/api/seo/route-check?path={Uri.EscapeDataString($"/categories/{categorySlug}")}");
        validCategory.StatusCode.Should().Be(HttpStatusCode.OK);

        var resources = await GetAllResourcesAsync();
        var resource = resources.First();
        var validResource = await _client.GetAsync($"/api/seo/route-check?path={Uri.EscapeDataString($"/resources/{resource.Slug}")}");
        validResource.StatusCode.Should().Be(HttpStatusCode.OK);

        var missingResource = await _client.GetAsync($"/api/seo/route-check?path={Uri.EscapeDataString("/resources/does-not-exist")}");
        missingResource.StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var missingArticle = await _client.GetAsync($"/api/seo/route-check?path={Uri.EscapeDataString("/articles/does-not-exist")}");
        missingArticle.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task PublicSeoEndpoints_ShouldResolveLegacyResourceSlugAliases()
    {
        var oldSlug = $"seo-old-{Guid.NewGuid():N}";
        var newSlug = $"seo-new-{Guid.NewGuid():N}";
        int resourceId;

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var categoryId = await db.Categories.Select(x => (int?)x.Id).FirstAsync();
            var resource = new ResourceItem
            {
                Title = "SEO 别名测试资源",
                Slug = newSlug,
                Summary = "别名测试",
                Description = "别名测试",
                CoverImage = "https://example.com/cover.png",
                CategoryId = categoryId!.Value,
                Price = 10m,
                MemberPrice = 8m,
                IsActive = true,
                PublishedAt = DateTime.UtcNow.AddDays(-1)
            };
            db.Resources.Add(resource);
            await db.SaveChangesAsync();
            resourceId = resource.Id;
            db.ResourceSlugAliases.Add(new ResourceSlugAlias
            {
                ResourceItemId = resource.Id,
                Slug = oldSlug
            });
            await db.SaveChangesAsync();
        }

        try
        {
            var resolve = JsonDocument.Parse(await (await _client.GetAsync(
                $"/api/seo/resolve?path={Uri.EscapeDataString($"/resources/{oldSlug}")}"))
                .Content.ReadAsStringAsync()).RootElement;
            resolve.GetProperty("redirect").GetString().Should().Be($"/resources/{newSlug}");

            var route = await _client.GetAsync($"/api/seo/route-check?path={Uri.EscapeDataString($"/resources/{oldSlug}")}");
            route.StatusCode.Should().Be(HttpStatusCode.OK);

            var detail = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{oldSlug}"))
                .Content.ReadAsStringAsync()).RootElement.GetProperty("resource");
            detail.GetProperty("slug").GetString().Should().Be(newSlug);
        }
        finally
        {
            using var scope = _factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var aliases = await db.ResourceSlugAliases.Where(x => x.ResourceItemId == resourceId).ToListAsync();
            db.ResourceSlugAliases.RemoveRange(aliases);
            var resource = await db.Resources.FindAsync(resourceId);
            if (resource is not null) db.Resources.Remove(resource);
            await db.SaveChangesAsync();
        }
    }

    [Fact]
    public async Task Admin_ShouldPersistResourceSeoFieldsAndExposeFaq()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.EnumerateArray().First().GetProperty("id").GetInt32();
        var slug = $"seo-fields-{Guid.NewGuid():N}"[..30];
        var create = await adminClient.PostAsJsonAsync("/api/admin/resources", new
        {
            title = "SEO 字段测试资源",
            slug,
            summary = "这是一个用于验证 SEO 字段和 FAQ 输出效果的测试资源摘要，长度超过三十个字符。",
            description = "这是一个用于验证 SEO 字段和 FAQ 输出效果的测试资源详情描述，内容长度超过一百个字符，包含功能介绍、环境要求和交付说明，确保后台 SEO 完整度评分可以正常计算。",
            coverImage = "https://example.com/seo-cover.png",
            categoryId,
            price = 29m,
            memberPrice = 19m,
            isFeatured = false,
            vipIncluded = false,
            demoUrl = "https://example.com/demo",
            panUrl = "https://pan.example.com/seo",
            extractionCode = "SEO1",
            tags = "SEO,测试",
            fileList = "server.zip\nreadme.md",
            compatibility = "Linux / MySQL 8",
            changelog = "1.0 初始版本",
            previewImages = "https://example.com/preview.png",
            seoTitle = "SEO 字段测试资源 - 源码下载",
            seoDescription = "SEO 字段测试资源的独立描述，包含资源内容、运行环境、交付方式和常见问题，长度满足搜索引擎摘要要求。",
            focusKeyword = "SEO 测试资源",
            faqItems = new[]
            {
                new { question = "支持二次开发吗？", answer = "支持，交付源码和基础说明。" },
                new { question = "如何交付？", answer = "支付后通过网盘链接交付。" }
            }
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var resourceId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        try
        {
            var adminList = JsonDocument.Parse(await (await adminClient.GetAsync(
                $"/api/admin/resources?page=1&pageSize=10&search={Uri.EscapeDataString(slug)}"))
                .Content.ReadAsStringAsync()).RootElement;
            var adminResource = adminList.GetProperty("items").EnumerateArray().Single();
            var adminMeta = adminResource.GetProperty("admin");
            adminMeta.GetProperty("seoScore").GetInt32().Should().BeGreaterThanOrEqualTo(80);
            adminMeta.GetProperty("faqItems").GetArrayLength().Should().Be(2);
            adminMeta.GetProperty("focusKeyword").GetString().Should().Be("SEO 测试资源");

            var detail = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{slug}"))
                .Content.ReadAsStringAsync()).RootElement.GetProperty("resource");
            detail.GetProperty("seoTitle").GetString().Should().Contain("SEO 字段测试资源");
            detail.GetProperty("seoDescription").GetString().Should().Contain("交付方式");
            detail.GetProperty("faqItems").GetArrayLength().Should().Be(2);
        }
        finally
        {
            await adminClient.DeleteAsync($"/api/admin/resources/{resourceId}");
        }
    }
}

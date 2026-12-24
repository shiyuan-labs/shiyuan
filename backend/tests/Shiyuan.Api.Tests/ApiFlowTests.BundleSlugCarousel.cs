using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task BundleCreate_ShouldGenerateUniqueSlug_AndJoinHomeCarousel()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=2", JsonOptions);
        var resourceIds = page!.Items.Select(x => x.Id).Take(2).ToArray();
        var title = $"自动 Slug 组合包 {Guid.NewGuid():N}";

        var create = await adminClient.PostAsJsonAsync("/api/admin/bundles", new
        {
            title,
            slug = "",
            summary = "自动生成 slug 测试",
            description = "用于验证组合包 slug 自动生成和去重。",
            coverImage = "",
            badge = "测试",
            ctaText = "立即购买",
            price = 100,
            memberPrice = 80,
            sortOrder = 0,
            carouselSortOrder = 5,
            isFeatured = true,
            isActive = true,
            resourceIds
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var bundle = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var bundleId = bundle.GetProperty("id").GetInt32();
        var slug = bundle.GetProperty("slug").GetString();
        slug.Should().NotBeNullOrWhiteSpace();
        Regex.IsMatch(slug!, "^[a-z0-9]{4}(-[a-z0-9]{4}){3}$").Should().BeTrue();
        bundle.GetProperty("carouselSortOrder").GetInt32().Should().Be(5);

        try
        {
            var carousel = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/home-carousel")).Content.ReadAsStringAsync()).RootElement;
            var items = carousel.GetProperty("items").EnumerateArray()
                .Select(item => new { Type = item.GetProperty("type").GetString()!, Id = item.GetProperty("id").GetInt32() })
                .ToList();
            items.Should().Contain(item => item.Type == "bundle" && item.Id == bundleId);

            var reordered = items.Where(item => !(item.Type == "bundle" && item.Id == bundleId)).ToList();
            reordered.Insert(0, new { Type = "bundle", Id = bundleId });
            var update = await adminClient.PutAsJsonAsync("/api/admin/home-carousel/order", new
            {
                items = reordered.Select(item => new { type = item.Type, id = item.Id })
            });
            update.StatusCode.Should().Be(HttpStatusCode.OK, await update.Content.ReadAsStringAsync());
            var ordered = JsonDocument.Parse(await update.Content.ReadAsStringAsync()).RootElement.GetProperty("items").EnumerateArray().ToList();
            ordered.First().GetProperty("type").GetString().Should().Be("bundle");
            ordered.First().GetProperty("id").GetInt32().Should().Be(bundleId);

            var duplicate = await adminClient.PostAsJsonAsync("/api/admin/bundles", new
            {
                title = "重复 slug 组合包",
                slug,
                summary = "重复",
                description = "重复",
                coverImage = "",
                badge = "",
                ctaText = "立即购买",
                price = 100,
                memberPrice = 80,
                sortOrder = 0,
                isFeatured = false,
                isActive = true,
                resourceIds
            });
            duplicate.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }
        finally
        {
            await adminClient.DeleteAsync($"/api/admin/bundles/{bundleId}");
        }
    }
}

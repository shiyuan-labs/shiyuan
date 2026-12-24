using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task PublicResourceList_ShouldPaginate()
    {
        var first = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=10", JsonOptions);
        first.Should().NotBeNull();
        first!.Items.Should().HaveCount(10);
        first.Total.Should().BeGreaterThan(10);
        first.Page.Should().Be(1);
        first.PageSize.Should().Be(10);
        first.TotalPages.Should().BeGreaterThan(1);

        var second = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=2&pageSize=10", JsonOptions);
        second.Should().NotBeNull();
        second!.Items.Should().HaveCount(10);
        second.Items.Select(item => item.Id).Should().NotIntersectWith(first.Items.Select(item => item.Id));
    }

    [Fact]
    public async Task PublicResourceList_WithoutPagination_ShouldUseDefaultPage()
    {
        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources", JsonOptions);
        page.Should().NotBeNull();
        page!.Page.Should().Be(1);
        page.PageSize.Should().Be(20);
        page.Items.Should().HaveCount(20);
        page.Total.Should().BeGreaterThan(20);
    }

    [Fact]
    public async Task PublicResourceList_ShouldClampPageSize()
    {
        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=500", JsonOptions);
        page.Should().NotBeNull();
        page!.PageSize.Should().Be(100);
        page.Items.Should().HaveCount(100);
    }

    [Fact]
    public void PublicCatalogSeed_ShouldContainAtLeastOneHundredResourcesPerPrimaryCategory()
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var requiredCategorySlugs = new[] { "mobile", "pc", "web", "guide" };

        var categoryCounts = db.Categories
            .Where(category => requiredCategorySlugs.Contains(category.Slug))
            .Select(category => new
            {
                category.Slug,
                Count = db.Resources.Count(resource => resource.CategoryId == category.Id)
            })
            .ToDictionary(x => x.Slug, x => x.Count);

        categoryCounts.Keys.Should().BeEquivalentTo(requiredCategorySlugs);
        categoryCounts.Should().OnlyContain(entry => entry.Value >= 100);
    }

    [Fact]
    public async Task PublicResourceList_ShouldFilterByExactTag()
    {
        var response = await _client.GetAsync("/api/resources?tag=%E7%BD%91%E7%AB%99%E6%BA%90%E7%A0%81&page=1&pageSize=100");
        response.EnsureSuccessStatusCode();

        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        var items = payload.GetProperty("items").EnumerateArray().ToList();
        items.Should().NotBeEmpty();
        items.Should().OnlyContain(item => item.GetProperty("tags").EnumerateArray()
            .Any(tag => tag.GetString() == "网站源码"));
    }

    [Fact]
    public async Task PublicResourceList_ShouldCapTheLatestPoolBeforePaging()
    {
        var first = await _client.GetFromJsonAsync<ResourcePageDto>(
            "/api/resources?maxItems=5&page=1&pageSize=3&sort=latest",
            JsonOptions);
        first.Should().NotBeNull();
        first!.Total.Should().Be(5);
        first.TotalPages.Should().Be(2);
        var raw = await _client.GetFromJsonAsync<JsonElement>(
            "/api/resources?maxItems=5&page=1&pageSize=3&sort=latest",
            JsonOptions);
        raw.GetProperty("totalAvailable").GetInt32().Should().BeGreaterThan(5);
        first.Items.Should().HaveCount(3);

        var second = await _client.GetFromJsonAsync<ResourcePageDto>(
            "/api/resources?maxItems=5&page=2&pageSize=3&sort=latest",
            JsonOptions);
        second.Should().NotBeNull();
        second!.Total.Should().Be(5);
        second.Items.Should().HaveCount(2);
        second.Items.Select(item => item.Id).Should().NotIntersectWith(first.Items.Select(item => item.Id));
    }
}

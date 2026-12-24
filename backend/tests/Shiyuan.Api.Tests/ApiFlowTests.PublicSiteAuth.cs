using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task HomeEndpoint_ShouldReturnSeededSections()
    {
        var response = await _client.GetAsync("/api/home");
        response.StatusCode.Should().Be(HttpStatusCode.OK);

        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("brand").GetProperty("name").GetString().Should().Be("拾源");
        payload.GetProperty("siteSettings").GetProperty("siteTitle").GetString().Should().NotBeNullOrWhiteSpace();
        payload.GetProperty("siteSettings").GetProperty("robots").GetString().Should().Be("index,follow");
        payload.GetProperty("categories").EnumerateArray().Should().NotBeEmpty();
        payload.GetProperty("featuredResources").EnumerateArray().Should().NotBeEmpty();
    }

    [Fact]
    public async Task ResourcesEndpoint_ShouldReturnEnoughSeededItems_ForMobilePaginationPanel()
    {
        var response = await _client.GetAsync("/api/resources?sort=sales&page=1&pageSize=100");
        response.StatusCode.Should().Be(HttpStatusCode.OK);

        var page = await response.Content.ReadFromJsonAsync<ResourcePageDto>(JsonOptions);
        page.Should().NotBeNull();
        page!.Items.Count.Should().BeGreaterOrEqualTo(10);
        page.Items.Select(item => item.Sales).Should().BeInDescendingOrder();
    }

    [Fact]
    public async Task HomeEndpoint_ShouldReturnActiveBannersSortedBySortOrder()
    {
        var response = await _client.GetAsync("/api/home");
        response.StatusCode.Should().Be(HttpStatusCode.OK);

        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        var banners = payload.GetProperty("banners").EnumerateArray().ToList();

        banners.Should().NotBeEmpty();
        banners.Should().OnlyContain(x => x.GetProperty("isActive").GetBoolean());

        var sortOrders = banners.Select(x => x.GetProperty("sortOrder").GetInt32()).ToList();
        sortOrders.Should().BeInAscendingOrder();
    }

    [Fact]
    public async Task CspReportEndpoint_ShouldAcceptBoundedReports()
    {
        var response = await _client.PostAsync(
            "/api/security/csp-report",
            new StringContent(
                """{"csp-report":{"document-uri":"https://example.test/","violated-directive":"script-src"}}""",
                Encoding.UTF8,
                "application/csp-report"));
        response.StatusCode.Should().Be(HttpStatusCode.NoContent);
    }
}

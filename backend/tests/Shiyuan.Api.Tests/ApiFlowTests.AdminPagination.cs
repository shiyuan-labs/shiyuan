using System.Net;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task AdminLists_ShouldAllReturnServerPagedEnvelopes()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var paths = new[]
        {
            "/api/admin/resources",
            "/api/admin/orders",
            "/api/admin/users",
            "/api/admin/refunds",
            "/api/admin/tickets",
            "/api/admin/categories",
            "/api/admin/bundles",
            "/api/admin/membership-plans",
            "/api/admin/coupons",
            "/api/admin/banners",
            "/api/admin/articles",
            "/api/admin/topics",
            "/api/admin/notices",
            "/api/admin/questions",
            "/api/admin/campaigns",
            "/api/admin/media-assets",
            "/api/admin/payment-channels",
            "/api/admin/organizations",
            "/api/admin/departments",
            "/api/admin/admin-roles",
            "/api/admin/audit-logs",
            "/api/admin/risk-events",
            "/api/admin/outbox",
            "/api/admin/membership-subscriptions"
        };

        foreach (var path in paths)
        {
            var response = await adminClient.GetAsync($"{path}?page=1&pageSize=5");
            response.StatusCode.Should().Be(HttpStatusCode.OK, path);
            var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
            payload.TryGetProperty("items", out var items).Should().BeTrue(path);
            payload.GetProperty("total").GetInt32().Should().BeGreaterThanOrEqualTo(0, path);
            payload.GetProperty("page").GetInt32().Should().Be(1, path);
            payload.GetProperty("pageSize").GetInt32().Should().Be(5, path);
            payload.GetProperty("totalPages").GetInt32().Should().BeGreaterThanOrEqualTo(1, path);
            items.GetArrayLength().Should().BeLessThanOrEqualTo(5, path);
        }
    }

    [Fact]
    public async Task AdminPageConfigs_ShouldBeAccessibleToSuperAdmin()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var response = await adminClient.GetAsync("/api/admin/page-configs/all");
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        payload.TryGetProperty("pages", out var pages).Should().BeTrue();
        pages.ValueKind.Should().Be(JsonValueKind.Array);
        var pageList = pages.EnumerateArray().ToList();
        pageList.Should().NotContain(x => x.GetProperty("pageId").GetString() == "home");
        var dashboard = pageList.First(x => x.GetProperty("pageId").GetString() == "dashboard");
        dashboard.GetProperty("configs").TryGetProperty("tabMembership", out _).Should().BeTrue();
        var resources = pageList.First(x => x.GetProperty("pageId").GetString() == "resources");
        resources.GetProperty("configs").TryGetProperty("filterSummaryText", out _).Should().BeFalse();
    }
}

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
    public async Task Admin_ShouldManageRolesAndMediaAssets_AndFinanceReportShouldReturnAggregates()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var roleCode = $"ops-role-{Guid.NewGuid():N}"[..18];
        var createRole = await adminClient.PostAsJsonAsync("/api/admin/admin-roles", new
        {
            name = "内容财务管理员",
            code = roleCode,
            description = "可管理素材库、财务报表与后台菜单权限",
            sortOrder = 1,
            isActive = true,
            isSuperAdmin = false,
            menuPermissions = new[] { "admin.access", "users", "adminRoles", "mediaAssets", "financeReports" }
        });
        createRole.StatusCode.Should().Be(HttpStatusCode.OK);

        var roleId = JsonDocument.Parse(await createRole.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var targetEmail = $"ops-{Guid.NewGuid():N}@shiyuan.local";
        var targetPassword = "Demo123!";
        var registerTarget = await RegisterWithCodeAsync("受限成员", targetEmail, targetPassword);
        registerTarget.StatusCode.Should().Be(HttpStatusCode.OK);
        var targetUser = JsonDocument.Parse(await registerTarget.Content.ReadAsStringAsync()).RootElement.GetProperty("user");
        var targetUserId = targetUser.GetProperty("id").GetInt32();

        var updateUser = await adminClient.PutAsJsonAsync($"/api/admin/users/{targetUserId}", new
        {
            name = targetUser.GetProperty("name").GetString(),
            role = "Admin",
            walletBalance = targetUser.GetProperty("walletBalance").GetDecimal(),
            avatarUrl = targetUser.GetProperty("avatarUrl").GetString(),
            adminRoleId = roleId
        });
        updateUser.StatusCode.Should().Be(HttpStatusCode.OK);

        var targetCode = await RequestAdminCodeAsync(targetEmail);
        var targetLogin = await _client.PostAsJsonAsync("/api/auth/admin-login", new { email = targetEmail, password = targetPassword, secondaryCode = targetCode });
        targetLogin.StatusCode.Should().Be(HttpStatusCode.OK);
        var targetToken = (await targetLogin.Content.ReadFromJsonAsync<LoginResponse>(JsonOptions))!.Token;
        using var limitedClient = CreateAuthorizedClient(targetToken);

        var meAfter = JsonDocument.Parse(await (await limitedClient.GetAsync("/api/auth/me")).Content.ReadAsStringAsync()).RootElement;
        meAfter.GetProperty("adminRoleId").GetInt32().Should().Be(roleId);
        meAfter.GetProperty("menuPermissions").EnumerateArray().Select(x => x.GetString()).Should().Contain(new[] { "mediaAssets", "financeReports" });

        var forbiddenOrders = await limitedClient.GetAsync("/api/admin/orders");
        forbiddenOrders.StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var createAsset = await limitedClient.PostAsJsonAsync("/api/admin/media-assets", new
        {
            name = "首页横幅视觉稿",
            type = "Image",
            fileUrl = "/covers/bundle.jpg",
            thumbnailUrl = "/covers/bundle.jpg",
            altText = "媒体素材库测试图",
            usageTag = "home-banner",
            sortOrder = 1,
            isActive = true
        });
        createAsset.StatusCode.Should().Be(HttpStatusCode.OK);

        var assets = JsonDocument.Parse(await (await limitedClient.GetAsync("/api/admin/media-assets")).Content.ReadAsStringAsync()).RootElement;
        assets.EnumerateArray().Any(x => x.GetProperty("name").GetString() == "首页横幅视觉稿").Should().BeTrue();

        var finance = JsonDocument.Parse(await (await limitedClient.GetAsync("/api/admin/finance-report?range=30d")).Content.ReadAsStringAsync()).RootElement;
        finance.GetProperty("starsPerCny").GetDecimal().Should().Be(1m);
        finance.GetProperty("summary").GetProperty("paidOrders").GetInt32().Should().BeGreaterThanOrEqualTo(0);
        finance.GetProperty("summary").GetProperty("grossRevenue").GetDecimal().Should().BeGreaterThanOrEqualTo(0);
        finance.GetProperty("trend").EnumerateArray().Should().NotBeEmpty();

        var updateRole = await adminClient.PutAsJsonAsync($"/api/admin/admin-roles/{roleId}", new
        {
            name = "内容财务管理员",
            code = roleCode,
            description = "权限回收测试",
            sortOrder = 1,
            isActive = true,
            isSuperAdmin = false,
            menuPermissions = new[] { "admin.access" }
        });
        updateRole.StatusCode.Should().Be(HttpStatusCode.OK);
        (await limitedClient.GetAsync("/api/admin/media-assets")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Admin_ShouldListAuditLogsAndRiskEvents()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var auditLogs = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/audit-logs")).Content.ReadAsStringAsync()).RootElement;
        auditLogs.ValueKind.Should().Be(JsonValueKind.Array);

        var riskEvents = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/risk-events")).Content.ReadAsStringAsync()).RootElement;
        riskEvents.ValueKind.Should().Be(JsonValueKind.Array);
    }
}

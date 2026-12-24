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
    public async Task Admin_ShouldManageOrganizationsDepartments_AndAssignUserToDepartment()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var createOrganization = await adminClient.PostAsJsonAsync("/api/admin/organizations", new
        {
            name = "运营中心",
            code = $"ops-{Guid.NewGuid():N}"[..12],
            description = "负责活动、渠道与转化增长",
            sortOrder = 1,
            isActive = true
        });
        createOrganization.StatusCode.Should().Be(HttpStatusCode.OK);
        var organizationPayload = JsonDocument.Parse(await createOrganization.Content.ReadAsStringAsync()).RootElement;
        var organizationId = organizationPayload.GetProperty("id").GetInt32();

        var createDepartment = await adminClient.PostAsJsonAsync("/api/admin/departments", new
        {
            organizationId,
            name = "渠道组",
            code = $"dept-{Guid.NewGuid():N}"[..12],
            description = "负责渠道投放与落地页承接",
            sortOrder = 1,
            isActive = true,
            leaderUserId = 1
        });
        createDepartment.StatusCode.Should().Be(HttpStatusCode.OK);
        var departmentPayload = JsonDocument.Parse(await createDepartment.Content.ReadAsStringAsync()).RootElement;
        var departmentId = departmentPayload.GetProperty("id").GetInt32();

        var users = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/users?page=1&pageSize=100&search=admin%40shiyuan.local")).Content.ReadAsStringAsync()).RootElement;
        var targetUser = users.GetProperty("items").EnumerateArray().First(x => x.GetProperty("email").GetString() == "admin@shiyuan.local");

        var updateUser = await adminClient.PutAsJsonAsync($"/api/admin/users/{targetUser.GetProperty("id").GetInt32()}", new
        {
            name = targetUser.GetProperty("name").GetString(),
            role = targetUser.GetProperty("role").GetString(),
            walletBalance = targetUser.GetProperty("walletBalance").GetDecimal(),
            avatarUrl = targetUser.GetProperty("avatarUrl").GetString(),
            adminRoleId = targetUser.TryGetProperty("adminRoleId", out var roleIdElement) && roleIdElement.ValueKind != JsonValueKind.Null ? roleIdElement.GetInt32() : (int?)null,
            organizationId,
            departmentId
        });
        updateUser.StatusCode.Should().Be(HttpStatusCode.OK);

        var organizations = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/organizations")).Content.ReadAsStringAsync()).RootElement;
        var organization = organizations.EnumerateArray().First(x => x.GetProperty("id").GetInt32() == organizationId);
        organization.GetProperty("departments").EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == departmentId).Should().BeTrue();
        organization.GetProperty("memberCount").GetInt32().Should().BeGreaterThan(0);

        var updatedUsers = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/users?page=1&pageSize=100&search=admin%40shiyuan.local")).Content.ReadAsStringAsync()).RootElement;
        var updatedAdmin = updatedUsers.GetProperty("items").EnumerateArray().First(x => x.GetProperty("email").GetString() == "admin@shiyuan.local");
        updatedAdmin.GetProperty("organizationName").GetString().Should().Be("运营中心");
        updatedAdmin.GetProperty("departmentName").GetString().Should().Be("渠道组");
    }

}

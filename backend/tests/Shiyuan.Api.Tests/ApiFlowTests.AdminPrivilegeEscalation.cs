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
    public async Task RestrictedAdmin_CannotEscalateToSuperAdmin()
    {
        var superAdmin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var superAdminClient = CreateAuthorizedClient(superAdmin.Token);

        var createRole = await superAdminClient.PostAsJsonAsync("/api/admin/admin-roles", new
        {
            name = "受限用户管理员",
            code = $"limited-{Guid.NewGuid():N}"[..20],
            description = "只能管理普通用户，不能授予超级管理员",
            sortOrder = 1,
            isActive = true,
            isSuperAdmin = false,
            menuPermissions = new[] { "admin.access", "users", "adminRoles" }
        });
        createRole.StatusCode.Should().Be(HttpStatusCode.OK, await createRole.Content.ReadAsStringAsync());
        var roleId = (await createRole.Content.ReadFromJsonAsync<JsonElement>(JsonOptions))
            .GetProperty("id").GetInt32();

        var target = await RegisterAndLoginAsync();
        var promote = await superAdminClient.PutAsJsonAsync($"/api/admin/users/{target.User.Id}", new
        {
            name = target.User.Name,
            role = "Admin",
            walletBalance = target.User.WalletBalance,
            avatarUrl = target.User.AvatarUrl,
            adminRoleId = roleId
        });
        promote.StatusCode.Should().Be(HttpStatusCode.OK, await promote.Content.ReadAsStringAsync());

        var code = await RequestAdminCodeAsync(target.User.Email);
        var targetLogin = await _client.PostAsJsonAsync("/api/auth/admin-login", new
        {
            email = target.User.Email,
            password = "Demo123!",
            secondaryCode = code
        });
        targetLogin.StatusCode.Should().Be(HttpStatusCode.OK, await targetLogin.Content.ReadAsStringAsync());
        var targetToken = (await targetLogin.Content.ReadFromJsonAsync<LoginResponse>(JsonOptions))!.Token;
        using var limitedClient = CreateAuthorizedClient(targetToken!);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var superRoleId = await db.AdminRoles.AsNoTracking()
            .Where(role => role.IsSuperAdmin)
            .Select(role => role.Id)
            .FirstAsync();
        var superUser = await db.Users.AsNoTracking()
            .FirstAsync(user => user.Email == "admin@shiyuan.local");
        var ordinaryUser = await RegisterAndLoginAsync();

        var createSuperRole = await limitedClient.PostAsJsonAsync("/api/admin/admin-roles", new
        {
            name = "非法超级岗位",
            code = $"escalate-{Guid.NewGuid():N}"[..20],
            description = "should be rejected",
            sortOrder = 2,
            isActive = true,
            isSuperAdmin = true,
            menuPermissions = new[] { "admin.access", "users" }
        });
        createSuperRole.StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var assignSuperRole = await limitedClient.PutAsJsonAsync($"/api/admin/users/{ordinaryUser.User.Id}", new
        {
            name = ordinaryUser.User.Name,
            role = "Admin",
            walletBalance = ordinaryUser.User.WalletBalance,
            avatarUrl = ordinaryUser.User.AvatarUrl,
            adminRoleId = superRoleId
        });
        assignSuperRole.StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var editSuperAdmin = await limitedClient.PutAsJsonAsync($"/api/admin/users/{superUser.Id}", new
        {
            name = "renamed-super-admin",
            role = "Admin",
            adminRoleId = superRoleId
        });
        editSuperAdmin.StatusCode.Should().Be(HttpStatusCode.Forbidden);

        (await limitedClient.GetAsync($"/api/admin/users/{superUser.Id}/sessions"))
            .StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var editOrdinaryUser = await limitedClient.PutAsJsonAsync($"/api/admin/users/{ordinaryUser.User.Id}", new
        {
            name = "受限管理员可编辑普通用户",
            role = "User"
        });
        editOrdinaryUser.StatusCode.Should().Be(HttpStatusCode.OK, await editOrdinaryUser.Content.ReadAsStringAsync());
    }
}

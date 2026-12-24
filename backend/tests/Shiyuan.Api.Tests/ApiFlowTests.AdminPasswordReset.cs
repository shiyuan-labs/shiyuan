using System.Net;
using System.Net.Http.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_CanResetUserPassword_And_OldSessionIsInvalidated()
    {
        var target = await RegisterAndLoginAsync();
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);

        var response = await adminClient.PostAsJsonAsync($"/api/admin/users/{target.User.Id}/reset-password", new { newPassword = "bxy1999!" });
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());

        using var oldSession = CreateAuthorizedClient(target.Token);
        (await oldSession.GetAsync("/api/account/orders")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        var login = await _client.PostAsJsonAsync("/api/auth/login", new { email = target.User.Email, password = "bxy1999!" });
        login.StatusCode.Should().Be(HttpStatusCode.OK);
    }
}

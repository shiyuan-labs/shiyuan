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
    public async Task DemoUser_ShouldLogin_AndRetrieveProfile()
    {
        var login = await LoginAsync("demo@shiyuan.local", "Demo123!");
        login.Token.Should().NotBeNullOrWhiteSpace();
        login.User.Email.Should().Be("demo@shiyuan.local");

        using var authClient = CreateAuthorizedClient(login.Token);
        var me = await authClient.GetFromJsonAsync<UserDto>("/api/auth/me", JsonOptions);
        me.Should().NotBeNull();
        me!.Email.Should().Be("demo@shiyuan.local");
    }

}

using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Theory]
    [InlineData("管理员")]
    [InlineData("系统管理员")]
    [InlineData("官方客服")]
    [InlineData("admin_01")]
    [InlineData("ADMIN")]
    [InlineData("superadmin")]
    [InlineData("MyAdminAccount")]
    [InlineData("adm1n")]
    public async Task Register_Rejects_Staff_Impersonation_Nicknames(string name)
    {
        var identity = $"nickname-{Guid.NewGuid():N}";
        var response = await RegisterWithCodeAsync(name, $"{identity}@shiyuan.local", "Demo123!");

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("message").GetString().Should().Contain("昵称");
    }

    [Theory]
    [InlineData("出售色情视频")]
    [InlineData("加微信 abc123456")]
    public async Task Register_Rejects_Violating_Nicknames(string name)
    {
        var identity = $"nickname-{Guid.NewGuid():N}";
        var response = await RegisterWithCodeAsync(name, $"{identity}@shiyuan.local", "Demo123!");

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("message").GetString().Should().Contain("昵称");
    }

    [Fact]
    public async Task Register_Allows_A_Regular_Nickname()
    {
        var identity = $"nickname-{Guid.NewGuid():N}";
        var response = await RegisterWithCodeAsync("星海旅人", $"{identity}@shiyuan.local", "Demo123!");

        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("user").GetProperty("name").GetString().Should().Be("星海旅人");
    }
}

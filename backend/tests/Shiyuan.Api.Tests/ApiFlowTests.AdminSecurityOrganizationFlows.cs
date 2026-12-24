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
    public async Task Admin_ShouldConfigureLoginSecurity_AndAdminLoginShouldRequireSecondFactor()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!", "246810");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var update = await adminClient.PutAsJsonAsync("/api/admin/login-security", new
        {
            requireAdminTwoFactor = true,
            maxFailedAttempts = 2,
            lockoutMinutes = 15
        });

        update.StatusCode.Should().Be(HttpStatusCode.OK);
        var settingsPayload = JsonDocument.Parse(await update.Content.ReadAsStringAsync()).RootElement;
        settingsPayload.GetProperty("requireAdminTwoFactor").GetBoolean().Should().BeTrue();
        settingsPayload.GetProperty("maxFailedAttempts").GetInt32().Should().Be(2);
        settingsPayload.GetProperty("lockoutMinutes").GetInt32().Should().Be(15);
        settingsPayload.GetProperty("users").EnumerateArray().Any(x => x.GetProperty("email").GetString() == "admin@shiyuan.local").Should().BeTrue();

        var missingSecondFactor = await _client.PostAsJsonAsync("/api/auth/admin-login", new { email = "admin@shiyuan.local", password = "Admin123!" });
        missingSecondFactor.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await missingSecondFactor.Content.ReadAsStringAsync()).Should().Contain("二次验证码");

        var validSecondFactor = await _client.PostAsJsonAsync("/api/auth/admin-login", new { email = "admin@shiyuan.local", password = "Admin123!", secondaryCode = "246810" });
        validSecondFactor.StatusCode.Should().Be(HttpStatusCode.OK);

        var after = await adminClient.GetAsync("/api/admin/login-security");
        after.StatusCode.Should().Be(HttpStatusCode.OK);
        var afterPayload = JsonDocument.Parse(await after.Content.ReadAsStringAsync()).RootElement;
        afterPayload.GetProperty("users").EnumerateArray().First(x => x.GetProperty("email").GetString() == "admin@shiyuan.local").GetProperty("twoFactorEnabled").GetBoolean().Should().BeTrue();
    }
    [Fact]
    public async Task LoginSecurity_ShouldLockUserAfterTooManyFailedAttempts()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!", "246810");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var update = await adminClient.PutAsJsonAsync("/api/admin/login-security", new
        {
            requireAdminTwoFactor = true,
            maxFailedAttempts = 2,
            lockoutMinutes = 15
        });
        update.StatusCode.Should().Be(HttpStatusCode.OK);
        var disabledTwoFactor = await adminClient.PutAsJsonAsync("/api/admin/login-security", new
        {
            requireAdminTwoFactor = false,
            maxFailedAttempts = 2,
            lockoutMinutes = 15
        });
        disabledTwoFactor.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var identity = $"lock-{Guid.NewGuid():N}";
        var email = $"{identity}@shiyuan.local";
        var password = "Demo123!";
        var register = await RegisterWithCodeAsync(CreateTestNickname(), email, password);
        register.StatusCode.Should().Be(HttpStatusCode.OK);

        var firstFailed = await _client.PostAsJsonAsync("/api/auth/login", new { email, password = "Wrong123!" });
        firstFailed.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var secondFailed = await _client.PostAsJsonAsync("/api/auth/login", new { email, password = "Wrong123!" });
        secondFailed.StatusCode.Should().Be(HttpStatusCode.Locked);
        (await secondFailed.Content.ReadAsStringAsync()).Should().Contain("已被锁定");

        var lockedCorrectPassword = await _client.PostAsJsonAsync("/api/auth/login", new { email, password });
        lockedCorrectPassword.StatusCode.Should().Be(HttpStatusCode.Locked);
    }

}

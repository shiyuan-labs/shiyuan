using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Platform.Growth;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_Login_Requires_Second_Factor_Only_On_Admin_Portal()
    {
        var publicLogin = await _client.PostAsJsonAsync("/api/auth/login", new
        {
            email = "admin@shiyuan.local",
            password = "Admin123!"
        });
        publicLogin.StatusCode.Should().Be(HttpStatusCode.OK, await publicLogin.Content.ReadAsStringAsync());
        var publicPayload = JsonDocument.Parse(await publicLogin.Content.ReadAsStringAsync()).RootElement;
        publicPayload.GetProperty("expiresInSeconds").GetInt32().Should().Be(1800);
        var publicToken = publicPayload.GetProperty("token").GetString()!;
        using (var publicClient = CreateAuthorizedClient(publicToken))
        {
            (await publicClient.GetAsync("/api/admin/users?page=1&pageSize=20")).StatusCode
                .Should().Be(HttpStatusCode.Forbidden);
        }

        var missingCode = await _client.PostAsJsonAsync("/api/auth/admin-login", new
        {
            email = "admin@shiyuan.local",
            password = "Admin123!"
        });
        missingCode.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var missingPayload = JsonDocument.Parse(await missingCode.Content.ReadAsStringAsync()).RootElement;
        missingPayload.GetProperty("requiresSecondaryCode").GetBoolean().Should().BeTrue();

        var wrongCode = await _client.PostAsJsonAsync("/api/auth/admin-login", new
        {
            email = "admin@shiyuan.local",
            password = "Admin123!",
            secondaryCode = "000000"
        });
        wrongCode.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var adminLogin = await _client.PostAsJsonAsync("/api/auth/admin-login", new
        {
            email = "admin@shiyuan.local",
            password = "Admin123!",
            secondaryCode = "246810"
        });
        adminLogin.StatusCode.Should().Be(HttpStatusCode.OK, await adminLogin.Content.ReadAsStringAsync());
        var adminToken = JsonDocument.Parse(await adminLogin.Content.ReadAsStringAsync())
            .RootElement.GetProperty("token").GetString()!;
        using var adminClient = CreateAuthorizedClient(adminToken);
        (await adminClient.GetAsync("/api/admin/users?page=1&pageSize=20")).StatusCode
            .Should().Be(HttpStatusCode.OK);

        var nonAdmin = await _client.PostAsJsonAsync("/api/auth/admin-login", new
        {
            email = "demo@shiyuan.local",
            password = "Demo123!",
            secondaryCode = "246810"
        });
        nonAdmin.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task EmailCodeLogin_Is_Limited_To_Two_Per_Day_And_Resets_Next_Day()
    {
        var user = await RegisterAndLoginAsync();
        var email = user.User.Email;

        for (var attempt = 0; attempt < 2; attempt++)
        {
            var code = await RequestLoginCodeAsync(email);
            var login = await _client.PostAsJsonAsync("/api/auth/login-with-code", new
            {
                email,
                verificationCode = code
            });
            login.StatusCode.Should().Be(HttpStatusCode.OK, await login.Content.ReadAsStringAsync());
        }

        var blockedCode = await _client.PostAsJsonAsync("/api/auth/login-verification-code", new { email });
        blockedCode.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var blockedCodePayload = JsonDocument.Parse(await blockedCode.Content.ReadAsStringAsync()).RootElement;
        blockedCodePayload.GetProperty("message").GetString().Should().Contain("上限");

        var blockedLogin = await _client.PostAsJsonAsync("/api/auth/login-with-code", new
        {
            email,
            verificationCode = "000000"
        });
        blockedLogin.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var blockedLoginPayload = JsonDocument.Parse(await blockedLogin.Content.ReadAsStringAsync()).RootElement;
        blockedLoginPayload.GetProperty("message").GetString().Should().Contain("上限");

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var stored = await db.Users.FirstAsync(x => x.Id == user.User.Id);
            stored.EmailLoginDate = LoginToday().AddDays(-1);
            stored.EmailLoginCount = 2;
            await db.SaveChangesAsync();
        }

        var nextDayCode = await RequestLoginCodeAsync(email);
        var nextDayLogin = await _client.PostAsJsonAsync("/api/auth/login-with-code", new
        {
            email,
            verificationCode = nextDayCode
        });
        nextDayLogin.StatusCode.Should().Be(HttpStatusCode.OK, await nextDayLogin.Content.ReadAsStringAsync());

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var stored = await db.Users.AsNoTracking().FirstAsync(x => x.Id == user.User.Id);
            stored.EmailLoginDate.Should().Be(LoginToday());
            stored.EmailLoginCount.Should().Be(1);
        }
    }

    private async Task<string> RequestLoginCodeAsync(string email)
    {
        var response = await _client.PostAsJsonAsync("/api/auth/login-verification-code", new { email });
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        return payload.GetProperty("devCode").GetString()!;
    }

    private static DateOnly LoginToday()
        => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TimeZoneInfo.FindSystemTimeZoneById("Asia/Shanghai")));
}

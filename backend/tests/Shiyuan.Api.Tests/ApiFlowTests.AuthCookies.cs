using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task AuthCookie_ShouldAuthenticateUserApiWithoutAuthorizationHeader()
    {
        var login = await _client.PostAsJsonAsync("/api/auth/login", new
        {
            email = "demo@shiyuan.local",
            password = "Demo123!"
        });
        login.StatusCode.Should().Be(HttpStatusCode.OK, await login.Content.ReadAsStringAsync());
        var setCookie = login.Headers.GetValues("Set-Cookie")
            .Single(value => value.StartsWith($"{AuthCookies.UserCookie}=", StringComparison.OrdinalIgnoreCase));
        setCookie.Should().ContainEquivalentOf("httponly");
        setCookie.Should().ContainEquivalentOf("samesite=lax");

        using var cookieClient = _factory.CreateClient();
        cookieClient.DefaultRequestHeaders.Add("Cookie", setCookie.Split(';')[0]);
        var dashboard = await cookieClient.GetAsync("/api/account/dashboard");
        dashboard.StatusCode.Should().Be(HttpStatusCode.OK, await dashboard.Content.ReadAsStringAsync());

        cookieClient.DefaultRequestHeaders.Add("Origin", "https://evil.example");
        var crossSiteWrite = await cookieClient.PostAsync("/api/resources/1/favorite", null);
        crossSiteWrite.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task AuthCookie_ShouldRotateRefreshTokenAndRejectReuse()
    {
        var email = $"refresh-{Guid.NewGuid():N}@shiyuan.local";
        var register = await RegisterWithCodeAsync("刷新令牌测试", email, "Demo123!");
        register.StatusCode.Should().Be(HttpStatusCode.OK, await register.Content.ReadAsStringAsync());
        var initialCookies = register.Headers.GetValues("Set-Cookie").ToArray();
        var access = initialCookies.Single(value => value.StartsWith($"{AuthCookies.UserCookie}=", StringComparison.OrdinalIgnoreCase));
        var refresh = initialCookies.Single(value => value.StartsWith($"{AuthCookies.UserRefreshCookie}=", StringComparison.OrdinalIgnoreCase));
        access.Should().ContainEquivalentOf("max-age=1800");
        refresh.Should().ContainEquivalentOf("max-age=2592000");
        refresh.Should().ContainEquivalentOf("path=/api/auth");

        using var refreshClient = _factory.CreateClient();
        refreshClient.DefaultRequestHeaders.Add("Cookie", CookiePair(access) + "; " + CookiePair(refresh));
        var rotated = await refreshClient.PostAsync("/api/auth/refresh?scope=user", null);
        rotated.StatusCode.Should().Be(HttpStatusCode.OK, await rotated.Content.ReadAsStringAsync());
        var rotatedCookies = rotated.Headers.GetValues("Set-Cookie").ToArray();
        var newAccess = rotatedCookies.Single(value => value.StartsWith($"{AuthCookies.UserCookie}=", StringComparison.OrdinalIgnoreCase));
        var newRefresh = rotatedCookies.Single(value => value.StartsWith($"{AuthCookies.UserRefreshCookie}=", StringComparison.OrdinalIgnoreCase));
        CookiePair(newRefresh).Should().NotBe(CookiePair(refresh));

        using var newAccessClient = _factory.CreateClient();
        newAccessClient.DefaultRequestHeaders.Add("Cookie", CookiePair(newAccess));
        (await newAccessClient.GetAsync("/api/account/dashboard")).StatusCode.Should().Be(HttpStatusCode.OK);

        // Wait past the short concurrent-refresh grace window before replaying.
        await Task.Delay(TimeSpan.FromSeconds(5.5));
        using var reuseClient = _factory.CreateClient();
        reuseClient.DefaultRequestHeaders.Add("Cookie", CookiePair(refresh));
        (await reuseClient.PostAsync("/api/auth/refresh?scope=user", null)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        // Reuse detection revokes the whole token family, including the new access token.
        (await newAccessClient.GetAsync("/api/account/dashboard")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Sessions_ShouldListAndRevokeOtherDevices()
    {
        var email = $"sessions-{Guid.NewGuid():N}@shiyuan.local";
        var register = await RegisterWithCodeAsync("登录设备测试", email, "Demo123!");
        register.StatusCode.Should().Be(HttpStatusCode.OK, await register.Content.ReadAsStringAsync());
        var firstCookie = register.Headers.GetValues("Set-Cookie").Single(value => value.StartsWith($"{AuthCookies.UserCookie}=", StringComparison.OrdinalIgnoreCase));

        var second = await _client.PostAsJsonAsync("/api/auth/login", new { email, password = "Demo123!" });
        second.StatusCode.Should().Be(HttpStatusCode.OK);
        var secondCookie = second.Headers.GetValues("Set-Cookie").Single(value => value.StartsWith($"{AuthCookies.UserCookie}=", StringComparison.OrdinalIgnoreCase));

        using var firstClient = _factory.CreateClient();
        firstClient.DefaultRequestHeaders.Add("Cookie", CookiePair(firstCookie));
        using var secondClient = _factory.CreateClient();
        secondClient.DefaultRequestHeaders.Add("Cookie", CookiePair(secondCookie));

        var listing = await firstClient.GetFromJsonAsync<JsonElement>("/api/account/sessions", JsonOptions);
        var items = listing.EnumerateArray().ToList();
        items.Should().HaveCount(2);
        items.Count(item => item.GetProperty("isCurrent").GetBoolean()).Should().Be(1);
        var otherSessionId = items.Single(item => !item.GetProperty("isCurrent").GetBoolean()).GetProperty("id").GetInt32();

        (await firstClient.DeleteAsync($"/api/account/sessions/{otherSessionId}")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await secondClient.GetAsync("/api/account/dashboard")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await firstClient.GetAsync("/api/account/dashboard")).StatusCode.Should().Be(HttpStatusCode.OK);

        var logoutOthers = await firstClient.PostAsync("/api/account/sessions/logout-others", null);
        logoutOthers.StatusCode.Should().Be(HttpStatusCode.OK);
        (await firstClient.GetAsync("/api/account/dashboard")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Logout_ShouldOnlyRevokeCurrentDevice()
    {
        var email = $"logout-{Guid.NewGuid():N}@shiyuan.local";
        (await RegisterWithCodeAsync("单设备退出测试", email, "Demo123!")).StatusCode.Should().Be(HttpStatusCode.OK);

        var first = await _client.PostAsJsonAsync("/api/auth/login", new { email, password = "Demo123!" });
        var second = await _client.PostAsJsonAsync("/api/auth/login", new { email, password = "Demo123!" });
        var firstCookie = first.Headers.GetValues("Set-Cookie").Single(value => value.StartsWith($"{AuthCookies.UserCookie}=", StringComparison.OrdinalIgnoreCase));
        var secondCookie = second.Headers.GetValues("Set-Cookie").Single(value => value.StartsWith($"{AuthCookies.UserCookie}=", StringComparison.OrdinalIgnoreCase));

        using var firstClient = _factory.CreateClient();
        firstClient.DefaultRequestHeaders.Add("Cookie", CookiePair(firstCookie));
        using var secondClient = _factory.CreateClient();
        secondClient.DefaultRequestHeaders.Add("Cookie", CookiePair(secondCookie));

        (await firstClient.GetAsync("/api/account/dashboard")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await secondClient.GetAsync("/api/account/dashboard")).StatusCode.Should().Be(HttpStatusCode.OK);

        (await firstClient.PostAsync("/api/auth/logout?scope=user", null)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await firstClient.GetAsync("/api/account/dashboard")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await secondClient.GetAsync("/api/account/dashboard")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    private static string CookiePair(string setCookie) => setCookie.Split(';')[0];

    [Fact]
    public async Task Login_WithCrossSiteOrigin_ShouldBeForbidden()
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login")
        {
            Content = JsonContent.Create(new { email = "demo@shiyuan.local", password = "Demo123!" })
        };
        request.Headers.Add("Origin", "https://evil.example");

        var response = await _client.SendAsync(request);

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task AuthCookie_AdminSessionShouldAuthenticateAdminApiWithoutAuthorizationHeader()
    {
        var login = await _client.PostAsJsonAsync("/api/auth/admin-login", new
        {
            email = "admin@shiyuan.local",
            password = "Admin123!",
            secondaryCode = "246810"
        });
        login.StatusCode.Should().Be(HttpStatusCode.OK, await login.Content.ReadAsStringAsync());
        var setCookie = login.Headers.GetValues("Set-Cookie")
            .Single(value => value.StartsWith($"{AuthCookies.AdminCookie}=", StringComparison.OrdinalIgnoreCase));

        using var cookieClient = _factory.CreateClient();
        cookieClient.DefaultRequestHeaders.Add("Cookie", setCookie.Split(';')[0]);
        cookieClient.DefaultRequestHeaders.Add("X-Admin-Client", "1");
        var relays = await cookieClient.GetAsync("/api/admin/email-relays");
        relays.StatusCode.Should().Be(HttpStatusCode.OK, await relays.Content.ReadAsStringAsync());

        // The admin shell also reads admin task notices from the shared account API.
        var notices = await cookieClient.GetAsync("/api/account/notices?kind=admin");
        notices.StatusCode.Should().Be(HttpStatusCode.OK, await notices.Content.ReadAsStringAsync());
    }
}

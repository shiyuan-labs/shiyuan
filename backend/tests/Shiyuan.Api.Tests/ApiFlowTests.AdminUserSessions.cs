using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_CanListAndRevokeUserSessions()
    {
        var user = await RegisterAndLoginAsync();
        using var firstClient = CreateAuthorizedClient(user.Token);
        var login = await _client.PostAsJsonAsync("/api/auth/login", new
        {
            email = user.User.Email,
            password = "Demo123!"
        });
        login.StatusCode.Should().Be(HttpStatusCode.OK);
        var secondToken = (await login.Content.ReadFromJsonAsync<LoginResponse>(JsonOptions))!.Token;

        var userSessions = await firstClient.GetFromJsonAsync<JsonElement>("/api/account/sessions", JsonOptions);
        var currentSessionId = userSessions.EnumerateArray()
            .Single(item => item.GetProperty("isCurrent").GetBoolean())
            .GetProperty("id").GetInt32();
        var otherSessionId = userSessions.EnumerateArray()
            .Single(item => item.GetProperty("id").GetInt32() != currentSessionId)
            .GetProperty("id").GetInt32();

        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var listing = await adminClient.GetFromJsonAsync<JsonElement>(
            $"/api/admin/users/{user.User.Id}/sessions",
            JsonOptions);
        var adminSessionIds = listing.GetProperty("items").EnumerateArray()
            .Select(item => item.GetProperty("id").GetInt32())
            .ToHashSet();
        adminSessionIds.Should().Contain(new[] { currentSessionId, otherSessionId });

        (await adminClient.DeleteAsync($"/api/admin/users/{user.User.Id}/sessions/{otherSessionId}"))
            .StatusCode.Should().Be(HttpStatusCode.OK);

        using var secondClient = CreateAuthorizedClient(secondToken!);
        (await secondClient.GetAsync("/api/account/dashboard")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await firstClient.GetAsync("/api/account/dashboard")).StatusCode.Should().Be(HttpStatusCode.OK);

        var after = await adminClient.GetFromJsonAsync<JsonElement>(
            $"/api/admin/users/{user.User.Id}/sessions",
            JsonOptions);
        after.GetProperty("items").EnumerateArray()
            .Select(item => item.GetProperty("id").GetInt32())
            .Should().BeEquivalentTo(new[] { currentSessionId });
    }
}

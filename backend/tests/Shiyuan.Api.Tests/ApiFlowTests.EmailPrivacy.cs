using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task OtherUsers_ShouldNeverReceiveAnotherUsersEmail_FromPublicOrAccountApis()
    {
        var owner = await RegisterAndLoginAsync();
        var viewer = await RegisterAndLoginAsync();
        using var ownerClient = CreateAuthorizedClient(owner.Token);
        using var viewerClient = CreateAuthorizedClient(viewer.Token);

        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=20", JsonOptions);
        var resource = page!.Items.First();
        var commentMarker = $"邮箱隐私评论 {Guid.NewGuid():N}";
        var questionMarker = $"邮箱隐私提问 {Guid.NewGuid():N}";

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Comments.Add(new Comment
            {
                ResourceItemId = resource.Id,
                UserId = owner.User.Id,
                Content = commentMarker,
                ModerationStatus = ModerationStatus.Approved,
                IsHidden = false,
                CreatedAt = DateTime.UtcNow
            });
            db.Questions.Add(new ResourceQuestion
            {
                ResourceItemId = resource.Id,
                UserId = owner.User.Id,
                Content = questionMarker,
                IsPublic = true,
                CreatedAt = DateTime.UtcNow
            });
            await db.SaveChangesAsync();
        }

        // Public projections must not carry the comment/question author's email.
        var publicPaths = new[]
        {
            "/api/home",
            $"/api/resources/{resource.Slug}",
            $"/api/resources/{resource.Id}/comments",
            "/api/questions",
            "/api/categories",
            "/api/articles",
            "/api/topics",
            "/api/bundles",
            "/api/campaigns"
        };
        foreach (var path in publicPaths)
        {
            await AssertHiddenFromAsync(_client, path, owner.User.Email);
        }

        // Authenticated but unrelated users must not receive the owner's email
        // from account or leaderboard endpoints either.
        var viewerPaths = new[]
        {
            "/api/account/orders",
            "/api/account/tickets",
            "/api/account/refunds",
            "/api/account/favorites",
            "/api/account/notices",
            "/api/account/sessions",
            "/api/account/coupons",
            "/api/account/leaderboard"
        };
        foreach (var path in viewerPaths)
        {
            await AssertHiddenFromAsync(viewerClient, path, owner.User.Email);
        }

        // The viewer's own dashboard may include the viewer's own email, but
        // never the owner's.
        var dashboardResponse = await viewerClient.GetAsync("/api/account/dashboard");
        dashboardResponse.StatusCode.Should().Be(HttpStatusCode.OK, await dashboardResponse.Content.ReadAsStringAsync());
        (await dashboardResponse.Content.ReadAsStringAsync()).Should().NotContain(owner.User.Email);

        // Owners can still read their own email.
        var ownerDashboard = await ownerClient.GetFromJsonAsync<JsonElement>("/api/account/dashboard", JsonOptions);
        ownerDashboard.GetProperty("user").GetProperty("email").GetString().Should().Be(owner.User.Email);
    }

    [Fact]
    public async Task UserAccessToken_ShouldNotCarryAnEmailClaim()
    {
        var user = await RegisterAndLoginAsync();
        DecodeJwtPayload(user.Token).Should().NotContain(user.User.Email);

        // Admin tokens keep the operator email for page-config audit trails.
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        DecodeJwtPayload(admin.Token).Should().Contain(admin.User.Email);
    }

    [Fact]
    public async Task NonAdminUsers_ShouldNotReachAdminEmailEndpoints()
    {
        var user = await RegisterAndLoginAsync();
        using var userClient = CreateAuthorizedClient(user.Token);

        var adminPaths = new[]
        {
            "/api/admin/users",
            "/api/admin/orders",
            "/api/admin/tickets",
            "/api/admin/comments",
            "/api/admin/questions",
            "/api/admin/unban-appeals",
            "/api/admin/avatar-reviews",
            "/api/admin/membership-subscriptions",
            "/api/admin/delivery-grants",
            "/api/admin/wallet-transactions",
            "/api/admin/payment-attempts",
            "/api/admin/login-security",
            "/api/admin/page-configs/all",
            "/api/admin/refunds"
        };

        foreach (var path in adminPaths)
        {
            (await userClient.GetAsync(path)).StatusCode.Should().Be(
                HttpStatusCode.Forbidden,
                $"{path} must not be readable by a normal user");
        }
    }

    [Fact]
    public async Task UserOrderResponses_ShouldNotContainUserIdentityFields()
    {
        var user = await RegisterAndLoginAsync();
        using var userClient = CreateAuthorizedClient(user.Token);

        var response = await userClient.GetAsync("/api/account/orders");
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var body = await response.Content.ReadAsStringAsync();
        body.Should().NotContain(user.User.Email);

        using var document = JsonDocument.Parse(body);
        if (document.RootElement.ValueKind != JsonValueKind.Array)
        {
            return;
        }

        foreach (var order in document.RootElement.EnumerateArray())
        {
            order.TryGetProperty("userEmail", out _).Should().BeFalse("user-facing order rows must not expose an email field");
            order.TryGetProperty("userName", out _).Should().BeFalse("user-facing order rows must not expose a user identity field");
        }
    }

    private static string DecodeJwtPayload(string token)
    {
        var segment = token.Split('.')[1].Replace('-', '+').Replace('_', '/');
        segment += new string('=', (4 - segment.Length % 4) % 4);
        return Encoding.UTF8.GetString(Convert.FromBase64String(segment));
    }

    private static async Task AssertHiddenFromAsync(HttpClient client, string path, string forbiddenEmail)
    {
        var response = await client.GetAsync(path);
        response.StatusCode.Should().Be(HttpStatusCode.OK, $"{path}: {await response.Content.ReadAsStringAsync()}");
        var body = await response.Content.ReadAsStringAsync();
        body.Should().NotContain(forbiddenEmail, $"{path} must not expose another user's email");

        using var document = JsonDocument.Parse(body);
        AssertNoEmailFields(document.RootElement, path);
    }

    private static void AssertNoEmailFields(JsonElement element, string path)
    {
        if (element.ValueKind == JsonValueKind.Object)
        {
            foreach (var property in element.EnumerateObject())
            {
                property.Name.Equals("email", StringComparison.OrdinalIgnoreCase).Should().BeFalse(
                    $"{path}.{property.Name} must not expose an email field");
                property.Name.Equals("userEmail", StringComparison.OrdinalIgnoreCase).Should().BeFalse(
                    $"{path}.{property.Name} must not expose an email field");
                AssertNoEmailFields(property.Value, $"{path}.{property.Name}");
            }
        }
        else if (element.ValueKind == JsonValueKind.Array)
        {
            var index = 0;
            foreach (var item in element.EnumerateArray())
            {
                AssertNoEmailFields(item, $"{path}[{index++}]");
            }
        }
    }
}

using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests : IClassFixture<TestApplicationFactory>
{
    private readonly TestApplicationFactory _factory;
    private readonly HttpClient _client;
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    public ApiFlowTests(TestApplicationFactory factory)
    {
        _factory = factory;
        // Most tests use _client as an anonymous browser. Keep cookies out of
        // the shared client so login tests cannot leak a session into them.
        _client = factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions
        {
            HandleCookies = false
        });
    }

    private async Task<LoginResponse> LoginAsync(string email, string password, string? secondaryCode = null)
    {
        var effectiveSecondaryCode = secondaryCode;
        if (string.IsNullOrWhiteSpace(effectiveSecondaryCode) && string.Equals(email, "admin@shiyuan.local", StringComparison.OrdinalIgnoreCase))
        {
            effectiveSecondaryCode = "246810";
        }

        var loginPath = string.Equals(email, "admin@shiyuan.local", StringComparison.OrdinalIgnoreCase)
            ? "/api/auth/admin-login"
            : "/api/auth/login";
        var response = await _client.PostAsJsonAsync(loginPath, new { email, password, secondaryCode = effectiveSecondaryCode });
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<LoginResponse>(JsonOptions))!;
    }

    private async Task<HttpResponseMessage> RegisterWithCodeAsync(string name, string email, string password)
    {
        var codeResponse = await _client.PostAsJsonAsync("/api/auth/verification-code", new { email, purpose = "register" });
        codeResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var codePayload = JsonDocument.Parse(await codeResponse.Content.ReadAsStringAsync()).RootElement;
        var verificationCode = codePayload.GetProperty("devCode").GetString();
        return await _client.PostAsJsonAsync("/api/auth/register", new { name, email, password, verificationCode, acceptedTerms = true });
    }

    private async Task<string> RequestAdminCodeAsync(string email)
    {
        var response = await _client.PostAsJsonAsync("/api/auth/admin-verification-code", new { email });
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        return payload.GetProperty("devCode").GetString()!;
    }

    private async Task<LoginResponse> RegisterAndLoginAsync()
    {
        var identity = $"test-{Guid.NewGuid():N}";
        var email = $"{identity}@shiyuan.local";
        var password = "Demo123!";
        var register = await RegisterWithCodeAsync(CreateTestNickname(), email, password);
        register.StatusCode.Should().Be(HttpStatusCode.OK, await register.Content.ReadAsStringAsync());
        return (await register.Content.ReadFromJsonAsync<LoginResponse>(JsonOptions))!;
    }

    private static string CreateTestNickname()
    {
        var letters = new string(Guid.NewGuid().ToString("N").Where(char.IsLetter).Take(12).ToArray());
        return $"test-{letters}";
    }

    private HttpClient CreateAuthorizedClient(string token)
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private async Task<List<ResourceDto>> GetAllResourcesAsync(HttpClient? client = null)
    {
        var target = client ?? _client;
        var items = new List<ResourceDto>();
        for (var page = 1; ; page++)
        {
            var payload = await target.GetFromJsonAsync<ResourcePageDto>(
                $"/api/resources?page={page}&pageSize=100",
                JsonOptions);
            if (payload is null)
            {
                break;
            }

            items.AddRange(payload.Items);
            if (page >= payload.TotalPages)
            {
                break;
            }
        }

        return items;
    }

    private async Task<List<JsonElement>> GetAllResourceJsonAsync(HttpClient? client = null)
    {
        var target = client ?? _client;
        var items = new List<JsonElement>();
        for (var page = 1; ; page++)
        {
            var payload = await target.GetFromJsonAsync<JsonElement>(
                $"/api/resources?page={page}&pageSize=100",
                JsonOptions);
            var pageItems = payload.GetProperty("items").EnumerateArray().ToList();
            items.AddRange(pageItems);
            var totalPages = payload.GetProperty("totalPages").GetInt32();
            if (page >= totalPages)
            {
                break;
            }
        }

        return items;
    }

    private sealed record LoginResponse(string Token, UserDto User);
    private sealed record BannerDto(int Id, string Title, string Subtitle, string ImageUrl, string LinkUrl, string LinkText, string Badge, int SortOrder, bool IsActive, DateTime CreatedAt);
    private sealed record SiteSettingsDto(
        int Id,
        string SiteName,
        string SiteTitle,
        string SiteDescription,
        string SiteKeywords,
        string HeroTitle,
        string HeroSubtitle,
        string LogoText,
        string OgImageUrl,
        string CanonicalBaseUrl,
        string Robots,
        string SitemapUrl,
        string DefaultThemeKey,
        string HomeLayoutVariant,
        string ListingDensityMode,
        string HeroPresentationMode,
        string CardStyleMode,
        string NavStyleMode,
        string AdminVisualDensity,
        string DecorationLevel,
        string FeaturedSectionOrder,
        string HiddenHomeSections,
        DateTime UpdatedAt);

    private sealed record UserDto(int Id, string Name, string Email, string Role, decimal WalletBalance, string AvatarUrl, DateTime CreatedAt);
    private sealed record ResourceDto(int Id, string Title, string Slug, bool VipIncluded, decimal Price, decimal MemberPrice, bool Consignment, int Sales, int? InventoryAvailable = null);
    private sealed record ResourcePageDto(List<ResourceDto> Items, int Total, int Page, int PageSize, int TotalPages, string? Suggestion = null);
}

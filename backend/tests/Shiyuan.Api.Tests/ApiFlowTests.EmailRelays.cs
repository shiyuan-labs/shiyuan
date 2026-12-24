using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task EmailRelay_AdminCanCreateUpdateAndDeleteProvider()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!", "246810");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var name = $"relay-{Guid.NewGuid():N}";

        var create = await adminClient.PostAsJsonAsync("/api/admin/email-relays", new
        {
            name,
            mode = "Smtp",
            isEnabled = true,
            host = "smtp.example.com",
            port = 587,
            security = "starttls",
            username = "relay-user",
            password = "relay-secret",
            apiToken = "",
            endpoint = "",
            fromAddress = "noreply@example.com",
            fromName = "拾源测试",
            dailyLimit = 5
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var createdJson = await create.Content.ReadAsStringAsync();
        using (var createdDocument = JsonDocument.Parse(createdJson))
        {
            var created = createdDocument.RootElement;
            created.GetProperty("name").GetString().Should().Be(name);
            created.GetProperty("dailyLimit").GetInt32().Should().Be(5);
            created.GetProperty("todaySent").GetInt32().Should().Be(0);
            created.GetProperty("status").GetString().Should().Be("available");
            created.GetProperty("hasPassword").GetBoolean().Should().BeTrue();
            created.TryGetProperty("password", out _).Should().BeFalse();
            created.TryGetProperty("apiToken", out _).Should().BeFalse();
        }
        var createdId = JsonDocument.Parse(createdJson).RootElement.GetProperty("id").GetInt32();

        var list = await adminClient.GetAsync("/api/admin/email-relays");
        list.StatusCode.Should().Be(HttpStatusCode.OK);
        var listPayload = JsonDocument.Parse(await list.Content.ReadAsStringAsync()).RootElement;
        var listed = listPayload.GetProperty("items").EnumerateArray()
            .First(item => item.GetProperty("id").GetInt32() == createdId);
        listed.GetProperty("statusText").GetString().Should().Be("可用");

        var update = await adminClient.PutAsJsonAsync($"/api/admin/email-relays/{createdId}", new
        {
            name,
            mode = "Smtp",
            isEnabled = false,
            host = "smtp.example.com",
            port = 2525,
            security = "starttls",
            username = "relay-user",
            password = "",
            apiToken = "",
            endpoint = "",
            fromAddress = "noreply@example.com",
            fromName = "拾源测试",
            dailyLimit = 10
        });
        update.StatusCode.Should().Be(HttpStatusCode.OK, await update.Content.ReadAsStringAsync());
        var updated = JsonDocument.Parse(await update.Content.ReadAsStringAsync()).RootElement;
        updated.GetProperty("isEnabled").GetBoolean().Should().BeFalse();
        updated.GetProperty("port").GetInt32().Should().Be(2525);
        updated.GetProperty("dailyLimit").GetInt32().Should().Be(10);
        updated.GetProperty("hasPassword").GetBoolean().Should().BeTrue("blank secrets keep the stored value");
        updated.GetProperty("status").GetString().Should().Be("disabled");

        var history = await adminClient.GetAsync($"/api/admin/email-relays/{createdId}/history");
        history.StatusCode.Should().Be(HttpStatusCode.OK);
        var historyPayload = JsonDocument.Parse(await history.Content.ReadAsStringAsync()).RootElement;
        historyPayload.GetProperty("range").GetString().Should().Be("7");
        historyPayload.GetProperty("totals").GetProperty("total").GetInt32().Should().Be(0);
        historyPayload.GetProperty("totals").GetProperty("successRate").GetDouble().Should().Be(0);

        var delete = await adminClient.DeleteAsync($"/api/admin/email-relays/{createdId}");
        delete.StatusCode.Should().Be(HttpStatusCode.OK);
        var afterDelete = await adminClient.GetAsync($"/api/admin/email-relays/{createdId}/history");
        afterDelete.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task EmailRelay_HistoryAndDailyLimitReflectSendLogs()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!", "246810");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var name = $"relay-{Guid.NewGuid():N}";

        var create = await adminClient.PostAsJsonAsync("/api/admin/email-relays", new
        {
            name,
            mode = "MailtrapApi",
            isEnabled = true,
            host = "",
            port = 587,
            security = "starttls",
            username = "",
            password = "",
            apiToken = "test-token",
            endpoint = "https://send.api.mailtrap.io/api/send",
            fromAddress = "noreply@example.com",
            fromName = "拾源测试",
            dailyLimit = 2
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var providerId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var now = DateTime.UtcNow;
            db.EmailSendLogs.AddRange(
                new EmailSendLog
                {
                    ProviderId = providerId,
                    ProviderName = name,
                    ProviderMode = "MailtrapApi",
                    Destination = "first@example.com",
                    Purpose = "register",
                    Success = true,
                    DurationMs = 120,
                    CreatedAt = now.AddMinutes(-5)
                },
                new EmailSendLog
                {
                    ProviderId = providerId,
                    ProviderName = name,
                    ProviderMode = "MailtrapApi",
                    Destination = "second@example.com",
                    Purpose = "reset",
                    Success = true,
                    DurationMs = 90,
                    CreatedAt = now.AddMinutes(-3)
                },
                new EmailSendLog
                {
                    ProviderId = providerId,
                    ProviderName = name,
                    ProviderMode = "MailtrapApi",
                    Destination = "failed@example.com",
                    Purpose = "register",
                    Success = false,
                    ErrorMessage = "Mailtrap API returned 401: unauthorized",
                    DurationMs = 80,
                    CreatedAt = now.AddMinutes(-2)
                },
                new EmailSendLog
                {
                    ProviderId = providerId,
                    ProviderName = name,
                    ProviderMode = "MailtrapApi",
                    Destination = "old@example.com",
                    Purpose = "register",
                    Success = true,
                    DurationMs = 100,
                    CreatedAt = now.AddDays(-10)
                });
            await db.SaveChangesAsync();
        }

        var list = await adminClient.GetAsync("/api/admin/email-relays");
        list.StatusCode.Should().Be(HttpStatusCode.OK);
        var item = JsonDocument.Parse(await list.Content.ReadAsStringAsync()).RootElement
            .GetProperty("items").EnumerateArray()
            .First(entry => entry.GetProperty("id").GetInt32() == providerId);
        item.GetProperty("todaySent").GetInt32().Should().Be(2);
        item.GetProperty("remaining").GetInt32().Should().Be(0);
        item.GetProperty("status").GetString().Should().Be("limit");
        item.GetProperty("statusText").GetString().Should().Be("已达上限");

        var sevenDays = await adminClient.GetAsync($"/api/admin/email-relays/{providerId}/history?range=7");
        sevenDays.StatusCode.Should().Be(HttpStatusCode.OK);
        var sevenPayload = JsonDocument.Parse(await sevenDays.Content.ReadAsStringAsync()).RootElement;
        sevenPayload.GetProperty("totals").GetProperty("total").GetInt32().Should().Be(3);
        sevenPayload.GetProperty("totals").GetProperty("success").GetInt32().Should().Be(2);
        sevenPayload.GetProperty("totals").GetProperty("failure").GetInt32().Should().Be(1);
        sevenPayload.GetProperty("totals").GetProperty("successRate").GetDouble().Should().Be(66.7);
        sevenPayload.GetProperty("items").GetArrayLength().Should().Be(3);

        var all = await adminClient.GetAsync($"/api/admin/email-relays/{providerId}/history?range=all");
        all.StatusCode.Should().Be(HttpStatusCode.OK);
        var allPayload = JsonDocument.Parse(await all.Content.ReadAsStringAsync()).RootElement;
        allPayload.GetProperty("range").GetString().Should().Be("all");
        allPayload.GetProperty("totals").GetProperty("total").GetInt32().Should().Be(4);
        allPayload.GetProperty("totals").GetProperty("successRate").GetDouble().Should().Be(75);

        // Leave the shared test database without an enabled fake provider so
        // later verification-code tests do not attempt a real network send.
        await adminClient.DeleteAsync($"/api/admin/email-relays/{providerId}");
    }

    [Fact]
    public async Task EmailRelay_AdminCanConfigureResendProvider()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!", "246810");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var name = $"resend-{Guid.NewGuid():N}";

        var missingToken = await adminClient.PostAsJsonAsync("/api/admin/email-relays", new
        {
            name,
            mode = "ResendApi",
            isEnabled = false,
            host = "",
            port = 587,
            security = "starttls",
            username = "",
            password = "",
            apiToken = "",
            endpoint = "",
            fromAddress = "noreply@example.com",
            fromName = "拾源",
            dailyLimit = 0
        });
        missingToken.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await missingToken.Content.ReadAsStringAsync()).Should().Contain("Resend API Token");

        var create = await adminClient.PostAsJsonAsync("/api/admin/email-relays", new
        {
            name,
            mode = "ResendApi",
            isEnabled = false,
            host = "",
            port = 587,
            security = "starttls",
            username = "",
            password = "",
            apiToken = "re_test_token",
            endpoint = "",
            fromAddress = "noreply@example.com",
            fromName = "拾源",
            dailyLimit = 0
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        created.GetProperty("mode").GetString().Should().Be("ResendApi");
        created.GetProperty("hasApiToken").GetBoolean().Should().BeTrue();
        var id = created.GetProperty("id").GetInt32();

        var list = await adminClient.GetAsync("/api/admin/email-relays");
        list.StatusCode.Should().Be(HttpStatusCode.OK);
        var listed = JsonDocument.Parse(await list.Content.ReadAsStringAsync()).RootElement
            .GetProperty("items").EnumerateArray()
            .First(item => item.GetProperty("id").GetInt32() == id);
        listed.GetProperty("mode").GetString().Should().Be("ResendApi");
        listed.GetProperty("status").GetString().Should().Be("disabled");

        await adminClient.DeleteAsync($"/api/admin/email-relays/{id}");
    }

    [Fact]
    public async Task EmailRelay_TestTemplateAndValidationAreAvailable()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!", "246810");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var template = await adminClient.GetAsync("/api/admin/email-relays/test-template");
        template.StatusCode.Should().Be(HttpStatusCode.OK);
        var payload = JsonDocument.Parse(await template.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("subject").GetString().Should().NotBeNullOrWhiteSpace();
        payload.GetProperty("body").GetString().Should().Contain("{{provider}}");
        payload.GetProperty("placeholders").EnumerateArray()
            .Select(item => item.GetString())
            .Should().Contain(new[] { "{{provider}}", "{{recipient}}", "{{time}}" });

        var invalidRecipient = await adminClient.PostAsJsonAsync(
            "/api/admin/email-relays/999999/test",
            new { recipient = "not-an-email" });
        invalidRecipient.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var missingProvider = await adminClient.PostAsJsonAsync(
            "/api/admin/email-relays/999999/test",
            new { recipient = "admin@example.com" });
        missingProvider.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task EmailRelay_IsNotAccessibleWithAPublicUserToken()
    {
        var user = await RegisterAndLoginAsync();
        using var userClient = CreateAuthorizedClient(user.Token);
        var response = await userClient.GetAsync("/api/admin/email-relays");
        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task EmailRelay_TestTemplate_ShouldPersist()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!", "246810");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var subject = $"持久化模板 {Guid.NewGuid():N}";
        var body = "中继：{{provider}}\n收件：{{recipient}}\n时间：{{time}}";

        var update = await adminClient.PutAsJsonAsync("/api/admin/email-relays/test-template", new { subject, body });
        update.StatusCode.Should().Be(HttpStatusCode.OK, await update.Content.ReadAsStringAsync());

        var saved = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/email-relays/test-template")).Content.ReadAsStringAsync()).RootElement;
        saved.GetProperty("subject").GetString().Should().Be(subject);
        saved.GetProperty("body").GetString().Should().Be(body);
        saved.GetProperty("placeholders").EnumerateArray().Select(item => item.GetString())
            .Should().Contain(new[] { "{{provider}}", "{{recipient}}", "{{time}}" });
    }

    [Fact]
    public async Task EmailRelay_OldAdminTokenWithoutClaimFallsBackToCurrentRole()
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var admin = await db.Users.AsNoTracking().FirstAsync(user => user.Email == "admin@shiyuan.local");
        var jwt = scope.ServiceProvider.GetRequiredService<JwtTokenService>();
        var token = jwt.CreateToken(admin, ["admin.access"], adminPortalVerified: true);
        using var client = CreateAuthorizedClient(token);

        var response = await client.GetAsync("/api/admin/email-relays");
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());

        var me = await client.GetAsync("/api/admin/session");
        me.StatusCode.Should().Be(HttpStatusCode.OK);
        var payload = JsonDocument.Parse(await me.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("menuPermissions").EnumerateArray()
            .Select(item => item.GetString())
            .Should().Contain("emailRelays");
    }
}

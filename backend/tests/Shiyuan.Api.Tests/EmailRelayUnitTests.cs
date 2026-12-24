using System.Net;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Verification;

namespace Shiyuan.Api.Tests;

public sealed class EmailRelayUnitTests
{
    [Fact]
    public void SecretProtector_ShouldEncryptAndRoundTrip()
    {
        var protector = CreateSecretProtector();
        var protectedValue = protector.Protect("smtp-password");

        protectedValue.Should().StartWith("enc:v1:");
        protectedValue.Should().NotContain("smtp-password");
        protector.Unprotect(protectedValue).Should().Be("smtp-password");
        protector.Protect("").Should().BeEmpty();
    }

    [Fact]
    public void SecretProtector_ShouldRotateLegacyCiphertextToDedicatedKey()
    {
        var legacy = new SecretProtector(BuildConfig(("Jwt:Key", "old-jwt-key-0123456789")));
        var legacyValue = legacy.Protect("relay-secret");

        var dedicated = new SecretProtector(BuildConfig(
            ("Jwt:Key", "old-jwt-key-0123456789"),
            ("Security:SecretEncryptionKey", "new-dedicated-key-0123456789")));
        var rotated = dedicated.RotateIfNeeded(legacyValue);

        rotated.Should().StartWith("enc:v1:");
        rotated.Should().NotBe(legacyValue);
        dedicated.Unprotect(rotated).Should().Be("relay-secret");
        dedicated.RotateIfNeeded(rotated).Should().Be(rotated);
    }

    [Fact]
    public void RangeStart_UsesConfiguredLocalDay()
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Shanghai");
        var now = new DateTime(2026, 11, 5, 2, 0, 0, DateTimeKind.Utc);

        EmailRelayPolicy.GetDayStartUtc(now, zone)
            .Should().Be(new DateTime(2026, 11, 4, 16, 0, 0, DateTimeKind.Utc));
        EmailRelayPolicy.GetRangeStartUtc(now, zone, "7")
            .Should().Be(new DateTime(2026, 10, 29, 16, 0, 0, DateTimeKind.Utc));
        EmailRelayPolicy.GetRangeStartUtc(now, zone, "all")
            .Should().BeNull();
        EmailRelayPolicy.NextDailyResetUtc(now, zone)
            .Should().Be(new DateTime(2026, 11, 5, 16, 0, 0, DateTimeKind.Utc));
    }

    [Fact]
    public void Status_ReflectsEnabledLimitAndFailureState()
    {
        var now = new DateTime(2026, 11, 5, 2, 0, 0, DateTimeKind.Utc);
        var provider = new EmailRelayProvider { IsEnabled = true, DailyLimit = 5 };

        EmailRelayPolicy.GetStatus(provider, 0, now).Status.Should().Be(EmailRelayPolicy.StatusAvailable);
        EmailRelayPolicy.GetStatus(provider, 5, now).Status.Should().Be(EmailRelayPolicy.StatusLimit);

        provider.IsEnabled = false;
        EmailRelayPolicy.GetStatus(provider, 0, now).Status.Should().Be(EmailRelayPolicy.StatusDisabled);

        provider.IsEnabled = true;
        provider.DisabledUntil = now.AddHours(1);
        EmailRelayPolicy.GetStatus(provider, 0, now).Status.Should().Be(EmailRelayPolicy.StatusFault);
    }

    [Fact]
    public void Seed_UsesConfigurationOnceAndDoesNotOverwriteAdminEdits()
    {
        using var db = CreateDatabase();
        var smtp = new SmtpVerificationOptions
        {
            FromAddress = "noreply@src.best",
            FromName = "拾源",
            Providers =
            [
                new SmtpProviderOptions
                {
                    Name = "Mailtrap",
                    Enabled = true,
                    Mode = "MailtrapApi",
                    ApiToken = "token",
                    Endpoint = "https://send.api.mailtrap.io/api/send"
                },
                new SmtpProviderOptions
                {
                    Name = "Backup",
                    Enabled = false,
                    Host = "smtp.example.com",
                    Port = 2525,
                    Username = "user",
                    Password = "secret"
                }
            ]
        };

        EmailRelaySeedData.Initialize(db, smtp);
        db.EmailRelayProviders.Count().Should().Be(2);
        var mailtrap = db.EmailRelayProviders.Single(provider => provider.Name == "Mailtrap");
        mailtrap.FromAddress.Should().Be("noreply@src.best");
        mailtrap.FromName.Should().Be("拾源");
        mailtrap.DailyLimit.Should().Be(0);
        db.EmailRelayProviders.Single(provider => provider.Name == "Backup").IsEnabled.Should().BeFalse();

        mailtrap.Name = "Mailtrap 主通道";
        db.SaveChanges();
        EmailRelaySeedData.Initialize(db, smtp);
        db.EmailRelayProviders.Count().Should().Be(2);
        db.EmailRelayProviders.Single(provider => provider.Name == "Mailtrap 主通道").ApiToken.Should().Be("token");
    }

    [Fact]
    public async Task Sender_LogsSuccessAndEnforcesDailyLimit()
    {
        await using var app = await CreateRelayServiceAsync(new FakeHttpHandler(HttpStatusCode.OK));
        var handler = (FakeHttpHandler)app.Handler;
        await using (var setupScope = app.Provider.CreateAsyncScope())
        {
            var db = setupScope.ServiceProvider.GetRequiredService<AppDbContext>();
            var provider = NewRelayProvider("unit-limit", dailyLimit: 1);
            db.EmailRelayProviders.Add(provider);
            await db.SaveChangesAsync();
            app.ProviderId = provider.Id;
        }

        var sender = CreateSender(app);
        await sender.SendAsync("user@example.com", "123456", "register", CancellationToken.None);

        await using (var scope = app.Provider.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var log = await db.EmailSendLogs.SingleAsync(item => item.ProviderId == app.ProviderId);
            log.Success.Should().BeTrue();
            log.Destination.Should().Be("user@example.com");
            var provider = await db.EmailRelayProviders.SingleAsync(item => item.Id == app.ProviderId);
            provider.LastSuccessAt.Should().NotBeNull();
        }

        var blocked = await Assert.ThrowsAsync<VerificationEmailUnavailableException>(
            () => sender.SendAsync("second@example.com", "654321", "register", CancellationToken.None));
        blocked.Message.Should().Contain("上限");
        handler.Calls.Should().Be(1);
    }

    [Fact]
    public async Task Sender_RecordsFailureAndDisablesProviderUntilTomorrow()
    {
        await using var app = await CreateRelayServiceAsync(new FakeHttpHandler(HttpStatusCode.InternalServerError));
        await using (var setupScope = app.Provider.CreateAsyncScope())
        {
            var db = setupScope.ServiceProvider.GetRequiredService<AppDbContext>();
            var provider = NewRelayProvider("unit-failure", dailyLimit: 0);
            db.EmailRelayProviders.Add(provider);
            await db.SaveChangesAsync();
            app.ProviderId = provider.Id;
        }

        var sender = CreateSender(app);
        await Assert.ThrowsAsync<InvalidOperationException>(
            () => sender.SendAsync("user@example.com", "123456", "register", CancellationToken.None));

        await using (var scope = app.Provider.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var log = await db.EmailSendLogs.SingleAsync(item => item.ProviderId == app.ProviderId);
            log.Success.Should().BeFalse();
            log.ErrorMessage.Should().Contain("500");
            var provider = await db.EmailRelayProviders.SingleAsync(item => item.Id == app.ProviderId);
            provider.DisabledUntil.Should().NotBeNull();
            provider.DisabledUntil!.Value.Should().BeAfter(DateTime.UtcNow);
            provider.DisabledReason.Should().Contain("500");
            EmailRelayPolicy.GetStatus(provider, 0, DateTime.UtcNow).Status
                .Should().Be(EmailRelayPolicy.StatusFault);
        }
    }

    [Fact]
    public async Task TestService_SendsThroughSelectedProviderAndRecordsTestHistory()
    {
        await using var app = await CreateRelayServiceAsync(new FakeHttpHandler(HttpStatusCode.OK));
        int providerId;
        await using (var setupScope = app.Provider.CreateAsyncScope())
        {
            var db = setupScope.ServiceProvider.GetRequiredService<AppDbContext>();
            var provider = NewRelayProvider("unit-test-success", dailyLimit: 0);
            db.EmailRelayProviders.Add(provider);
            await db.SaveChangesAsync();
            providerId = provider.Id;
        }

        await using (var scope = app.Provider.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var service = CreateTestService(app, db);
            var result = await service.SendAsync(
                providerId,
                "admin@example.com",
                "自定义标题 {{provider}}",
                "测试内容 {{recipient}}",
                CancellationToken.None);

            result.Should().NotBeNull();
            result!.Success.Should().BeTrue();
            result.Message.Should().Contain("已发送");
        }

        await using (var scope = app.Provider.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var log = await db.EmailSendLogs.SingleAsync(item => item.ProviderId == providerId);
            log.Purpose.Should().Be("test");
            log.Success.Should().BeTrue();
            log.Destination.Should().Be("admin@example.com");
            var provider = await db.EmailRelayProviders.SingleAsync(item => item.Id == providerId);
            provider.LastSuccessAt.Should().NotBeNull();
        }
    }

    [Fact]
    public async Task TestService_ReturnsProviderErrorAndRecordsFailure()
    {
        await using var app = await CreateRelayServiceAsync(new FakeHttpHandler(HttpStatusCode.BadGateway));
        int providerId;
        await using (var setupScope = app.Provider.CreateAsyncScope())
        {
            var db = setupScope.ServiceProvider.GetRequiredService<AppDbContext>();
            var provider = NewRelayProvider("unit-test-failure", dailyLimit: 0);
            db.EmailRelayProviders.Add(provider);
            await db.SaveChangesAsync();
            providerId = provider.Id;
        }

        await using (var scope = app.Provider.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var service = CreateTestService(app, db);
            var result = await service.SendAsync(providerId, "admin@example.com", null, null, CancellationToken.None);

            result.Should().NotBeNull();
            result!.Success.Should().BeFalse();
            result.Message.Should().Contain("502");
        }

        await using (var scope = app.Provider.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var log = await db.EmailSendLogs.SingleAsync(item => item.ProviderId == providerId);
            log.Purpose.Should().Be("test");
            log.Success.Should().BeFalse();
            var provider = await db.EmailRelayProviders.SingleAsync(item => item.Id == providerId);
            provider.LastFailureAt.Should().NotBeNull();
            provider.DisabledUntil.Should().NotBeNull();
        }
    }

    private static SecretProtector CreateSecretProtector()
        => new(BuildConfig(("Jwt:Key", "unit-test-secret-encryption-key-0123456789")));

    private static IConfiguration BuildConfig(params (string Key, string Value)[] values)
        => new ConfigurationBuilder()
            .AddInMemoryCollection(values.ToDictionary(
                item => item.Key,
                item => (string?)item.Value))
            .Build();

    private static EmailRelayTestService CreateTestService(RelayService app, AppDbContext db)
        => new(
            db,
            new EmailRelayTransport(app.HandlerFactory, CreateSecretProtector()),
            Options.Create(new VerificationCodeOptions
            {
                Smtp = new SmtpVerificationOptions { Enabled = false, ResetTimeZone = "Asia/Shanghai" }
            }),
            NullLogger<EmailRelayTestService>.Instance);

    private static EmailRelayProvider NewRelayProvider(string name, int dailyLimit) => new()
    {
        Name = name,
        Mode = "MailtrapApi",
        IsEnabled = true,
        ApiToken = "token",
        Endpoint = "https://relay.test/send",
        FromAddress = "noreply@example.com",
        FromName = "拾源",
        DailyLimit = dailyLimit
    };

    private static SmtpVerificationCodeSender CreateSender(RelayService app)
        => new(
            new EmailRelayTransport(app.HandlerFactory, CreateSecretProtector()),
            app.Provider.GetRequiredService<IServiceScopeFactory>(),
            Options.Create(new VerificationCodeOptions
            {
                Smtp = new SmtpVerificationOptions { Enabled = false, ResetTimeZone = "Asia/Shanghai" }
            }),
            NullLogger<SmtpVerificationCodeSender>.Instance);

    private static async Task<RelayService> CreateRelayServiceAsync(HttpMessageHandler handler)
    {
        var dbPath = Path.Combine(Path.GetTempPath(), $"shiyuan-relay-{Guid.NewGuid():N}.db");
        var services = new ServiceCollection();
        services.AddDbContext<AppDbContext>(options => options.UseSqlite($"Data Source={dbPath}"));
        var provider = services.BuildServiceProvider();
        await using (var scope = provider.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Database.EnsureCreatedAsync();
        }

        return new RelayService(provider, handler, dbPath);
    }

    private sealed class RelayService(ServiceProvider provider, HttpMessageHandler handler, string dbPath) : IAsyncDisposable
    {
        public ServiceProvider Provider { get; } = provider;
        public HttpMessageHandler Handler { get; } = handler;
        public IHttpClientFactory HandlerFactory { get; } = new FakeHttpClientFactory(handler);
        public int ProviderId { get; set; }

        public async ValueTask DisposeAsync()
        {
            await Provider.DisposeAsync();
            if (File.Exists(dbPath))
            {
                File.Delete(dbPath);
            }
        }
    }

    private sealed class FakeHttpClientFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private sealed class FakeHttpHandler(HttpStatusCode statusCode) : HttpMessageHandler
    {
        public int Calls { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            return Task.FromResult(new HttpResponseMessage(statusCode));
        }
    }

    private static AppDbContext CreateDatabase()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite("Filename=:memory:")
            .Options;
        var db = new AppDbContext(options);
        db.Database.OpenConnection();
        db.Database.EnsureCreated();
        return db;
    }
}

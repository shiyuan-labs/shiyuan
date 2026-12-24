using System.Threading.RateLimiting;
using System.Diagnostics;
using System.Reflection;
using System.Text;
using System.Net;
using System.Net.Sockets;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Microsoft.IdentityModel.Tokens;
using OpenTelemetry.Exporter;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;
using Serilog;
using StackExchange.Redis;
using Serilog.Events;
using Serilog.Formatting.Json;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Features;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Modules;
using Shiyuan.Api.Modules.System;
using Shiyuan.Api.Platform;
using Shiyuan.Api.Platform.Cache;
using Shiyuan.Api.Platform.Geo;
using Shiyuan.Api.Platform.Orders;
using Shiyuan.Api.Platform.Outbox;
using Shiyuan.Api.Platform.Payments;
using Shiyuan.Api.Platform.Notifications;
using Shiyuan.Api.Platform.Reconciliation;
using Shiyuan.Api.Platform.Media;
using Shiyuan.Api.Platform.Moderation;
using Shiyuan.Api.Platform.Storage;
using Shiyuan.Api.Platform.Security;
using Shiyuan.Api.Platform.Verification;

var migrateOnly = args.Contains("--migrate", StringComparer.OrdinalIgnoreCase);
var compressMediaOnly = args.Contains("--compress-media", StringComparer.OrdinalIgnoreCase);
var backfillSeoSlugs = args.Contains("--backfill-seo-slugs", StringComparer.OrdinalIgnoreCase);

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddInMemoryCollection(SecretFileLoader.Load(builder.Configuration));
var emailRelaysConfigFile = builder.Configuration["EMAIL_RELAYS_CONFIG_FILE"];
if (!string.IsNullOrWhiteSpace(emailRelaysConfigFile))
{
    if (!File.Exists(emailRelaysConfigFile))
    {
        throw new InvalidOperationException(
            $"EMAIL_RELAYS_CONFIG_FILE points to a missing file: {emailRelaysConfigFile}");
    }
    builder.Configuration.AddJsonStream(new MemoryStream(Encoding.UTF8.GetBytes(File.ReadAllText(emailRelaysConfigFile))));
}

// Admin media videos are streamed through Kestrel; keep the limit in sync
// with nginx client_max_body_size (120m) and the 100MB API validation.
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 110L * 1024 * 1024);
builder.Services.Configure<FormOptions>(options => options.MultipartBodyLengthLimit = 110L * 1024 * 1024);

builder.Host.UseSerilog((context, services, configuration) => configuration
    .ReadFrom.Configuration(context.Configuration)
    .ReadFrom.Services(services)
    .Enrich.FromLogContext()
    .WriteTo.Console(new JsonFormatter()));

var jwtKeyRing = JwtKeyRing.FromConfiguration(builder.Configuration, builder.Environment);
AuthCookies.ForceSecure = builder.Configuration.GetValue<bool>("Auth:ForceSecureCookies");

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
});
builder.Services.AddDbContext<AppDbContext>((serviceProvider, options) =>
{
    var configuration = serviceProvider.GetRequiredService<IConfiguration>();
    var hostEnvironment = serviceProvider.GetRequiredService<IHostEnvironment>();
    var connection = configuration.GetConnectionString("DefaultConnection")
        ?? Environment.GetEnvironmentVariable("SHIYUAN_DB_PATH")
        ?? Path.Combine(hostEnvironment.ContentRootPath, "app.db");
    var provider = (configuration["Database:Provider"] ?? string.Empty).Trim().ToLowerInvariant();
    if (provider.Length == 0)
    {
        provider = connection.Contains("Host=", StringComparison.OrdinalIgnoreCase)
            ? "postgres"
            : "sqlite";
    }

    if (provider is "postgres" or "postgresql" or "npgsql")
    {
        var password = configuration["Database:Password"];
        if (!string.IsNullOrWhiteSpace(password))
        {
            var connectionBuilder = new NpgsqlConnectionStringBuilder(connection)
            {
                Password = password
            };
            connection = connectionBuilder.ConnectionString;
        }
        options.UseNpgsql(connection);
        return;
    }

    options.UseSqlite($"Data Source={connection}");
});
builder.Services.AddSingleton(jwtKeyRing);
builder.Services.AddSingleton(new JwtTokenService(jwtKeyRing));
builder.Services.AddSingleton<SecretProtector>();
builder.Services.AddMemoryCache();
var redisConnection = builder.Configuration["Redis:Connection"];
var redisPassword = builder.Configuration["Redis:Password"];
if (!string.IsNullOrWhiteSpace(redisConnection) && !string.IsNullOrWhiteSpace(redisPassword))
{
    redisConnection = $"{redisConnection.TrimEnd()},password={redisPassword}";
}
if (!string.IsNullOrWhiteSpace(redisConnection))
{
    var redisOptions = ConfigurationOptions.Parse(redisConnection);
    redisOptions.AbortOnConnectFail = false;
    redisOptions.ConnectTimeout = 2000;
    redisOptions.SyncTimeout = 2000;
    builder.Services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(redisOptions));
    builder.Services.AddStackExchangeRedisCache(options =>
    {
        options.Configuration = redisConnection;
        options.InstanceName = "shiyuan:";
    });
    builder.Services.AddSingleton<ICacheService, RedisCacheService>();
}
else
{
    builder.Services.AddSingleton<ICacheService, MemoryCacheService>();
}
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.ForwardLimit = 3;
    options.KnownNetworks.Clear();
    options.KnownProxies.Clear();
});
builder.Services.AddHttpClient();
builder.Services.AddHttpClient("yipay-refund", client => client.Timeout = TimeSpan.FromSeconds(20))
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
    {
        AllowAutoRedirect = false
    });
builder.Services.AddHttpClient("remote-media", client => client.Timeout = TimeSpan.FromSeconds(15))
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
    {
        AllowAutoRedirect = false,
        ConnectCallback = async (connection, cancellationToken) =>
        {
            var addresses = await Dns.GetHostAddressesAsync(connection.DnsEndPoint.Host, cancellationToken);
            var address = addresses.FirstOrDefault(candidate => !RemoteUrlGuard.IsBlocked(candidate))
                ?? throw new InvalidOperationException("不允许连接内网或保留地址。");
            var socket = new Socket(address.AddressFamily, SocketType.Stream, ProtocolType.Tcp)
            {
                NoDelay = true
            };
            await socket.ConnectAsync(new IPEndPoint(address, connection.DnsEndPoint.Port), cancellationToken);
            return new NetworkStream(socket, ownsSocket: true);
        }
    });
builder.Services.AddSingleton<IStorageService, LocalStorageService>();
builder.Services.AddSingleton<ImageProcessingService>();
builder.Services.AddSingleton<MediaLibraryService>();
builder.Services.AddSingleton<MediaLibraryCompressionService>();
builder.Services.AddHostedService(provider => provider.GetRequiredService<MediaLibraryCompressionService>());
builder.Services.AddSingleton<Shiyuan.Api.Platform.Growth.UserGrowthService>();
builder.Services.AddSingleton<Shiyuan.Api.Platform.Growth.CheckInService>();
builder.Services.AddSingleton<ImageModerationService>();
builder.Services.AddSingleton<GeoIpLookupService>();
builder.Services.AddSingleton<TextModerationService>();
builder.Services.AddSingleton<IOrderLock, InMemoryOrderLock>();
builder.Services.AddSingleton<YipayService>();
builder.Services.AddSingleton<IYipayRefundService, YipayRefundService>();
builder.Services.AddScoped<IEventBus, OutboxEventBus>();
builder.Services.AddScoped<ReconciliationService>();
builder.Services.Configure<VerificationCodeOptions>(builder.Configuration.GetSection("Verification"));
builder.Services.AddHttpClient(nameof(EmailRelayTransport), client => client.Timeout = TimeSpan.FromSeconds(20));
builder.Services.AddSingleton<EmailRelayTransport>();
builder.Services.AddScoped<EmailRelayTestService>();
builder.Services.AddSingleton<IVerificationCodeSender, SmtpVerificationCodeSender>();
builder.Services.AddSingleton<VerificationCodeService>();
builder.Services.AddScoped<IOutboxHandler, SystemPingHandler>();
builder.Services.AddScoped<IOutboxHandler, OrderPaidNotificationHandler>();
builder.Services.AddScoped<IOutboxHandler, RefundApprovedNotificationHandler>();
builder.Services.AddScoped<IOutboxHandler, DeliveryOpenedNotificationHandler>();
builder.Services.AddScoped<IOutboxHandler, TicketRepliedNotificationHandler>();
builder.Services.AddShiyuanModules();
builder.Services.AddSingleton<PasswordService>();
builder.Services.AddSingleton<LoginThrottleService>();
builder.Services.AddSingleton<CaptchaService>();
builder.Services.AddSingleton<SecurityAlertService>();
builder.Services.AddHttpClient("security-alert", client => client.Timeout = TimeSpan.FromSeconds(8));
builder.Services.AddHostedService<OrderExpiryService>();
builder.Services.AddHostedService<UserSessionCleanupService>();
builder.Services.AddHostedService<OutboxWorker>();
builder.Services.AddHostedService<MembershipExpiryReminderService>();
builder.Services.AddHostedService<DeliveryExpiryReminderService>();
builder.Services.AddHostedService<ResolvedTicketAutoCloseService>();
builder.Services.AddHostedService<Shiyuan.Api.Platform.Growth.GrowthBackfillService>();
builder.Services.AddAuthorization();
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = false,
            ValidateAudience = false,
            ValidateIssuerSigningKey = true,
            IssuerSigningKeys = jwtKeyRing.SecurityKeys,
            TryAllIssuerSigningKeys = true,
            ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
            ClockSkew = TimeSpan.Zero
        };
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                // Authorization headers take precedence for API clients and
                // legacy sessions. Browser sessions use HttpOnly cookies.
                if (!string.IsNullOrWhiteSpace(context.Request.Headers.Authorization.ToString()))
                {
                    return Task.CompletedTask;
                }

                var adminClient = string.Equals(
                    context.Request.Headers["X-Admin-Client"].ToString(),
                    "1",
                    StringComparison.Ordinal);
                var cookieName = adminClient || context.Request.Path.StartsWithSegments("/api/admin")
                    ? AuthCookies.AdminCookie
                    : AuthCookies.UserCookie;
                if (context.Request.Cookies.TryGetValue(cookieName, out var cookieToken)
                    && !string.IsNullOrWhiteSpace(cookieToken))
                {
                    context.Token = cookieToken;
                }
                return Task.CompletedTask;
            },
            OnTokenValidated = async context =>
            {
                var claim = context.Principal?.FindFirst("token_version")?.Value;
                var userIdValue = context.Principal?.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
                if (!int.TryParse(claim, out var tokenVersion) || !int.TryParse(userIdValue, out var userId))
                {
                    context.Fail("登录状态已失效，请重新登录");
                    return;
                }

                var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                var userState = await db.Users.AsNoTracking()
                    .Where(user => user.Id == userId)
                    .Select(user => new { user.TokenVersion, user.DisabledAt })
                    .FirstOrDefaultAsync();
                if (userState is null || userState.TokenVersion != tokenVersion)
                {
                    context.Fail("密码已修改，请重新登录");
                    return;
                }
                if (userState.DisabledAt.HasValue)
                {
                    context.Fail("账号已被禁用，请重新登录");
                    return;
                }

                var adminPortal = string.Equals(
                    context.Principal?.FindFirst("admin_portal")?.Value,
                    "true",
                    StringComparison.OrdinalIgnoreCase);
                var sessionIdClaim = context.Principal?.FindFirst("sid")?.Value;
                if (int.TryParse(sessionIdClaim, out var sessionId))
                {
                    var session = await db.UserSessions.AsNoTracking()
                        .Where(item => item.Id == sessionId && item.UserId == userId)
                        .Select(item => new { item.RevokedAt, item.ExpiresAt, item.AdminPortal })
                        .FirstOrDefaultAsync();
                    if (session is null
                        || session.RevokedAt.HasValue
                        || session.ExpiresAt <= DateTime.UtcNow
                        || (adminPortal && !session.AdminPortal))
                    {
                        context.Fail("登录状态已失效，请重新登录");
                        return;
                    }
                }

                // Migrate a valid header-based legacy session onto the HttpOnly
                // cookie so the frontend can drop localStorage tokens safely.
                var authorization = context.Request.Headers.Authorization.ToString();
                if (authorization.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                {
                    var rawToken = authorization[7..].Trim();
                    var cookieName = adminPortal ? AuthCookies.AdminCookie : AuthCookies.UserCookie;
                    if (!string.IsNullOrWhiteSpace(rawToken) && !context.Request.Cookies.ContainsKey(cookieName))
                    {
                        AuthCookies.Append(context.HttpContext, rawToken, adminPortal, TimeSpan.FromHours(24));
                    }
                }
            }
        };
    });
var allowedOrigins = (builder.Configuration["Cors:AllowedOrigins"] ?? string.Empty)
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
    .ToHashSet(StringComparer.OrdinalIgnoreCase);

builder.Services.AddCors(options =>
{
    options.AddPolicy("frontend", policy =>
        policy.SetIsOriginAllowed(origin => allowedOrigins.Contains(origin))
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials());
});

var rateLimitMultiplier = builder.Environment.IsEnvironment("Testing") ? 1000 : 1;
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.Headers.RetryAfter = "60";
        await context.HttpContext.Response.WriteAsJsonAsync(
            new { message = "请求过于频繁，请稍后再试" },
            cancellationToken);
    };
    options.AddPolicy("api", context =>
    {
        var catalogRead = HttpMethods.IsGet(context.Request.Method)
            && (context.Request.Path.StartsWithSegments("/api/resources")
                || context.Request.Path.StartsWithSegments("/api/home"));
        var partitionKey = $"{context.Connection.RemoteIpAddress?.ToString() ?? "unknown"}:{(catalogRead ? "catalog" : "api")}";
        return RateLimitPartition.GetFixedWindowLimiter(
            partitionKey,
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = (catalogRead ? 60 : 300) * rateLimitMultiplier,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            });
    });
    options.AddPolicy("auth", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 30 * rateLimitMultiplier,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
            AutoReplenishment = true
        }));
});

var serviceName = builder.Configuration["Observability:ServiceName"] ?? "shiyuan-api";
var serviceVersion = Assembly.GetExecutingAssembly().GetName().Version?.ToString() ?? "0.0.0";
var otlpEndpoint = builder.Configuration["Observability:OtlpEndpoint"];
var otelBuilder = builder.Services.AddOpenTelemetry()
    .ConfigureResource(resource => resource.AddService(serviceName, serviceVersion: serviceVersion))
    .WithTracing(tracing => tracing
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation())
    .WithMetrics(metrics => metrics
        .AddAspNetCoreInstrumentation()
        .AddRuntimeInstrumentation());

if (!string.IsNullOrWhiteSpace(otlpEndpoint))
{
    var endpoint = new Uri(otlpEndpoint);
    otelBuilder.WithTracing(tracing => tracing.AddOtlpExporter(options => options.Endpoint = endpoint));
    otelBuilder.WithMetrics(metrics => metrics.AddOtlpExporter(options => options.Endpoint = endpoint));
}

var app = builder.Build();

app.UseSerilogRequestLogging(options =>
{
    options.MessageTemplate = "HTTP {RequestMethod} {RequestPath} responded {StatusCode} in {Elapsed:0.0000} ms";
    options.GetLevel = (httpContext, _, exception) =>
        exception is not null
            ? LogEventLevel.Error
            : httpContext.Request.Path.StartsWithSegments("/health")
                ? LogEventLevel.Debug
                : LogEventLevel.Information;
    options.EnrichDiagnosticContext = (diagnosticContext, httpContext) =>
    {
        diagnosticContext.Set("RequestHost", httpContext.Request.Host.Value ?? string.Empty);
        diagnosticContext.Set("RequestScheme", httpContext.Request.Scheme);
        diagnosticContext.Set("TraceId", Activity.Current?.TraceId.ToString() ?? httpContext.TraceIdentifier);
        diagnosticContext.Set("SpanId", Activity.Current?.SpanId.ToString() ?? string.Empty);
        var userId = httpContext.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        if (!string.IsNullOrWhiteSpace(userId))
        {
            diagnosticContext.Set("UserId", userId);
        }
    };
});

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    if (db.Database.ProviderName?.Contains("Npgsql", StringComparison.OrdinalIgnoreCase) == true)
    {
        DatabaseBootstrapper.InitializePostgres(
            db,
            migrate: migrateOnly || builder.Configuration.GetValue("Database:AutoMigrate", true));
    }
    else
    {
        DatabaseBootstrapper.Initialize(db);
    }

    if (!migrateOnly)
    {
        SeedData.Initialize(
            db,
            scope.ServiceProvider.GetRequiredService<PasswordService>(),
            app.Configuration,
            app.Environment);
        YipayPaymentChannelSeedData.Initialize(db, app.Configuration);
        RechargePackageSeedData.Initialize(db);
        PageConfigSeedData.Initialize(db);
        var smtpOptions = scope.ServiceProvider
            .GetRequiredService<Microsoft.Extensions.Options.IOptions<VerificationCodeOptions>>()
            .Value.Smtp;
        EmailRelaySeedData.Initialize(db, smtpOptions);
        EmailTestTemplateSeedData.Initialize(db);
        EmailRelaySecretMigration.Initialize(
            db,
            scope.ServiceProvider.GetRequiredService<SecretProtector>());
    }
}

if (migrateOnly)
{
    return;
}

if (backfillSeoSlugs)
{
    using var slugScope = app.Services.CreateScope();
    var slugDb = slugScope.ServiceProvider.GetRequiredService<AppDbContext>();
    var changed = await Shiyuan.Api.Platform.Resources.ResourceSlugService.BackfillAsync(slugDb);
    app.Logger.LogInformation("SEO slug backfill finished: changed={Changed}", changed);
    return;
}

if (compressMediaOnly)
{
    var compression = app.Services.GetRequiredService<MediaLibraryCompressionService>();
    var result = await compression.RunOnceAsync(CancellationToken.None);
    app.Logger.LogInformation(
        "Media compression CLI finished: scanned={Scanned}, compressed={Compressed}, skipped={Skipped}, saved={SavedBytes} bytes, errors={ErrorCount}",
        result.Scanned, result.Compressed, result.Skipped, result.SavedBytes, result.Errors.Count);
    return;
}

if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Swagger:Enabled"))
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
app.UseForwardedHeaders();
app.UseMiddleware<AdminIpAllowlistMiddleware>();
app.UseRateLimiter();
app.UseCors("frontend");
app.UseStaticFiles();
app.UseAuthentication();
app.UseMiddleware<CsrfOriginMiddleware>();
app.UseMiddleware<AdminPermissionMiddleware>();
app.UseAuthorization();

app.MapShiyuanApi();
app.MapShiyuanModules();

app.Run();

public partial class Program;

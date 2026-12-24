using System.Net;
using System.Text;
using FluentAssertions;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Shiyuan.Api.Platform.Cache;
using Shiyuan.Api.Platform.Security;

namespace Shiyuan.Api.Tests;

public sealed class SecurityAlertServiceTests
{
    [Fact]
    public async Task WebhookAlert_ShouldSendOnceAndDeduplicate()
    {
        var handler = new RecordingHandler();
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Security:Alerts:Enabled"] = "true",
                ["Security:Alerts:WebhookUrl"] = "https://alerts.test/hook",
                ["Security:Alerts:DedupSeconds"] = "60"
            })
            .Build();
        var service = new SecurityAlertService(
            configuration,
            new FakeHttpClientFactory(handler),
            null!,
            new MemoryCacheService(new MemoryCache(new MemoryCacheOptions())),
            NullLogger<SecurityAlertService>.Instance);

        await service.AlertAsync("LoginThrottled", "Warning", "登录节流", "来自测试的告警", "User", "user@example.com");
        await service.AlertAsync("LoginThrottled", "Warning", "登录节流", "来自测试的告警", "User", "user@example.com");

        (await handler.WaitForRequestAsync(TimeSpan.FromSeconds(5))).Should().BeTrue();
        await Task.Delay(250);
        handler.RequestCount.Should().Be(1);
        handler.LastBody.Should().Contain("LoginThrottled");
    }

    private sealed class FakeHttpClientFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private sealed class RecordingHandler : HttpMessageHandler
    {
        private readonly TaskCompletionSource _received = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _requestCount;

        public int RequestCount => Volatile.Read(ref _requestCount);
        public string LastBody { get; private set; } = string.Empty;

        public Task<bool> WaitForRequestAsync(TimeSpan timeout)
            => _received.Task.WaitAsync(timeout).ContinueWith(task => task.Status == TaskStatus.RanToCompletion, TaskScheduler.Default);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref _requestCount);
            LastBody = request.Content is null ? string.Empty : await request.Content.ReadAsStringAsync(cancellationToken);
            _received.TrySetResult();
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("ok", Encoding.UTF8, "text/plain")
            };
        }
    }
}

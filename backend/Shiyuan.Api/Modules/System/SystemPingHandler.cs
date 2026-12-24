using Shiyuan.Api.Platform.Outbox;

namespace Shiyuan.Api.Modules.System;

/// <summary>
/// Diagnostic handler used to verify the outbox pipeline end to end.
/// </summary>
public sealed class SystemPingHandler(ILogger<SystemPingHandler> logger) : IOutboxHandler
{
    public string EventType => "system.ping";

    public Task HandleAsync(Guid eventId, string payload, CancellationToken cancellationToken)
    {
        logger.LogInformation("Outbox system.ping received: {Payload}", payload);
        return Task.CompletedTask;
    }
}

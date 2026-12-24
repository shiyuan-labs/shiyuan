using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Platform.Outbox;

namespace Shiyuan.Api.Tests;

public sealed class OutboxEventBusTests
{
    [Fact]
    public async Task PublishAsync_AddsPendingOutboxMessage()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();

        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(connection)
            .Options;

        await using var db = new AppDbContext(options);
        await db.Database.EnsureCreatedAsync();

        var eventId = Guid.NewGuid();
        var bus = new OutboxEventBus(db);

        await bus.PublishAsync(eventId, "system.ping", new { message = "hello" });
        await db.SaveChangesAsync();

        var message = await db.OutboxMessages.SingleAsync();
        message.EventId.Should().Be(eventId);
        message.EventType.Should().Be("system.ping");
        message.Status.Should().Be(OutboxStatuses.Pending);
        message.Payload.Should().Contain("hello");
        message.RetryCount.Should().Be(0);
    }

    [Fact]
    public async Task PublishAsync_RejectsEmptyEventType()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();

        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(connection)
            .Options;

        await using var db = new AppDbContext(options);
        await db.Database.EnsureCreatedAsync();

        var bus = new OutboxEventBus(db);

        var action = () => bus.PublishAsync(" ", new { message = "hello" });

        await action.Should().ThrowAsync<ArgumentException>();
    }
}

using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Membership;

namespace Shiyuan.Api.Tests;

public class VipClaimQuotaTests
{
    [Fact]
    public void Windows_ShouldResetAtBeijingMidnightAndFirstOfMonth()
    {
        var utcNow = new DateTime(2026, 11, 12, 17, 30, 0, DateTimeKind.Utc);

        var (dayStart, monthStart, nextDay, nextMonth) = VipClaimQuota.Windows(utcNow);

        dayStart.Should().Be(new DateTime(2026, 11, 12, 16, 0, 0, DateTimeKind.Utc));
        monthStart.Should().Be(new DateTime(2026, 10, 31, 16, 0, 0, DateTimeKind.Utc));
        nextDay.Should().Be(new DateTime(2026, 11, 13, 16, 0, 0, DateTimeKind.Utc));
        nextMonth.Should().Be(new DateTime(2026, 11, 30, 16, 0, 0, DateTimeKind.Utc));
        dayStart.Kind.Should().Be(DateTimeKind.Utc);
        monthStart.Kind.Should().Be(DateTimeKind.Utc);
    }

    [Fact]
    public async Task Usage_ShouldCountPendingAndPaidClaimsOnlyWithinTheCurrentWindows()
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(connection).Options;
        await using var db = new AppDbContext(options);
        await db.Database.EnsureCreatedAsync();

        var utcNow = new DateTime(2026, 11, 13, 2, 0, 0, DateTimeKind.Utc);
        db.Orders.AddRange(
            Order(1, OrderStatus.Pending, 2, utcNow.AddMinutes(-10)),
            Order(1, OrderStatus.Paid, 1, utcNow.AddMinutes(-20)),
            Order(1, OrderStatus.Cancelled, 2, utcNow.AddMinutes(-30)),
            Order(1, OrderStatus.Refunded, 1, utcNow.AddMinutes(-40)),
            Order(1, OrderStatus.Paid, 5, new DateTime(2026, 10, 15, 2, 0, 0, DateTimeKind.Utc)),
            Order(2, OrderStatus.Paid, 1, utcNow.AddMinutes(-15)));
        await db.SaveChangesAsync();

        var usage = await VipClaimQuota.GetUsageAsync(db, 1, utcNow, CancellationToken.None);

        usage.DailyUsed.Should().Be(3);
        usage.MonthlyUsed.Should().Be(3);
        usage.DailyRemaining.Should().Be(0);
        usage.MonthlyRemaining.Should().Be(5);
        VipClaimQuota.Validate(1, usage).Should().Contain("今日");
    }

    [Fact]
    public async Task Usage_ShouldStopAtMonthlyLimit()
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(connection).Options;
        await using var db = new AppDbContext(options);
        await db.Database.EnsureCreatedAsync();

        var utcNow = new DateTime(2026, 11, 13, 2, 0, 0, DateTimeKind.Utc);
        for (var index = 0; index < 8; index++)
        {
            db.Orders.Add(Order(1, OrderStatus.Paid, 1, utcNow.Date.AddDays(-index)));
        }
        await db.SaveChangesAsync();

        var usage = await VipClaimQuota.GetUsageAsync(db, 1, utcNow, CancellationToken.None);

        usage.MonthlyUsed.Should().Be(8);
        usage.MonthlyRemaining.Should().Be(0);
        VipClaimQuota.Validate(1, usage).Should().Contain("本月");
    }

    [Fact]
    public void IncludingOrder_ShouldCountOlderPendingOrdersInPaymentWindow()
    {
        var utcNow = new DateTime(2026, 11, 13, 2, 0, 0, DateTimeKind.Utc);
        var usage = new VipClaimUsage(
            2, 2, VipClaimQuota.DailyLimit, VipClaimQuota.MonthlyLimit,
            utcNow.AddHours(14), utcNow.AddDays(18));

        var yesterday = VipClaimQuota.IncludingOrder(usage, utcNow.AddDays(-1), 1, utcNow);
        yesterday.DailyUsed.Should().Be(3);
        yesterday.MonthlyUsed.Should().Be(2);

        var lastMonth = VipClaimQuota.IncludingOrder(
            usage, new DateTime(2026, 10, 15, 2, 0, 0, DateTimeKind.Utc), 1, utcNow);
        lastMonth.DailyUsed.Should().Be(3);
        lastMonth.MonthlyUsed.Should().Be(3);
    }

    private static Order Order(int userId, OrderStatus status, int vipFreeResourceCount, DateTime createdAt)
        => new()
        {
            OrderNo = $"T{Guid.NewGuid():N}",
            UserId = userId,
            Type = OrderType.Resource,
            Status = status,
            VipFreeResourceCount = vipFreeResourceCount,
            CreatedAt = createdAt
        };
}

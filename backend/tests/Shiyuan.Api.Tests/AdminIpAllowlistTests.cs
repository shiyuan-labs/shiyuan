using FluentAssertions;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Tests;

public sealed class AdminIpAllowlistTests
{
    [Theory]
    [InlineData("203.0.113.9", "203.0.113.0/24", true)]
    [InlineData("203.0.114.9", "203.0.113.0/24", false)]
    [InlineData("127.0.0.1", "127.0.0.1", true)]
    [InlineData("::ffff:127.0.0.1", "127.0.0.1", true)]
    [InlineData("2001:db8::5", "2001:db8::/32", true)]
    [InlineData("2001:db9::5", "2001:db8::/32", false)]
    public void IsAllowed_ShouldMatchExactAndCidrEntries(string address, string cidrs, bool expected)
    {
        AdminIpAllowlistPolicy.IsAllowed(address, cidrs).Should().Be(expected);
    }

    [Fact]
    public void Normalize_ShouldRemoveDuplicatesAndSupportMultipleSeparators()
    {
        AdminIpAllowlistPolicy.Normalize(" 203.0.113.1, 203.0.113.1;198.51.100.0/24\n2001:db8::/32 ")
            .Should().Be("203.0.113.1\n198.51.100.0/24\n2001:db8::/32");
    }

    [Theory]
    [InlineData("")]
    [InlineData("not-an-ip")]
    [InlineData("203.0.113.0/33")]
    [InlineData("2001:db8::/129")]
    public void Validate_ShouldRejectInvalidEntriesWhenEnabled(string cidrs)
    {
        AdminIpAllowlistPolicy.Validate(cidrs, enabled: true).Should().NotBeNull();
    }

    [Fact]
    public void Validate_ShouldAllowEmptyListWhenDisabled()
    {
        AdminIpAllowlistPolicy.Validate("", enabled: false).Should().BeNull();
    }

    [Fact]
    public void IsLoopback_ShouldHandleMappedIpv4()
    {
        AdminIpAllowlistPolicy.IsLoopback("::ffff:127.0.0.1").Should().BeTrue();
        AdminIpAllowlistPolicy.IsLoopback("203.0.113.1").Should().BeFalse();
    }
}

using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Moderation;

namespace Shiyuan.Api.Tests;

public class ModerationUnitTests
{
    private static TextModerationService TextModeration() =>
        new(new ConfigurationBuilder().Build());

    [Fact]
    public void Clean_comment_passes_auto_screening()
    {
        var result = TextModeration().Moderate("教程很完整，部署过程中遇到问题也解决了。");
        result.Status.Should().Be(ModerationStatus.Approved);
    }

    [Fact]
    public void Forbidden_terms_are_filtered_for_manual_review()
    {
        var result = TextModeration().Moderate("出售色情视频，私聊");
        result.Status.Should().Be(ModerationStatus.PendingReview);
        result.Reason.Should().Contain("人工复核");
    }

    [Fact]
    public void Configured_allowed_terms_do_not_trigger_forbidden_review()
    {
        var service = new TextModerationService(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Moderation:AllowedTerms"] = "色情"
            })
            .Build());

        service.Moderate("这是一篇讨论色情内容治理的文章。").Status.Should().Be(ModerationStatus.Approved);
    }

    [Fact]
    public void Contact_and_links_are_flagged_as_spam()
    {
        TextModeration().Moderate("加微信 abc123456 领取资源").Status.Should().Be(ModerationStatus.PendingReview);
        TextModeration().Moderate("详情见 https://example.com/demo").Status.Should().Be(ModerationStatus.PendingReview);
    }

    [Theory]
    [InlineData("11010519491231002X", true)]
    [InlineData("110105194912310021", false)]
    [InlineData("12345", false)]
    [InlineData("11010520991231002X", false)]
    public void Chinese_id_card_validation_checks_format_and_checksum(string value, bool expected)
    {
        IdCardValidator.TryNormalize(value, out var normalized, out var error).Should().Be(expected);
        if (expected)
        {
            normalized.Should().Be(value);
            IdCardValidator.Mask(normalized).Should().Be("110105********002X");
        }
        else
        {
            error.Should().NotBeNullOrWhiteSpace();
        }
    }
}

using FluentAssertions;
using Shiyuan.Api.Platform.Growth;

namespace Shiyuan.Api.Tests;

public class GrowthUnitTests
{
    [Fact]
    public void Experience_curve_reaches_level_100_at_the_expected_total()
    {
        UserLeveling.TotalExperienceForLevel(1).Should().Be(0);
        UserLeveling.TotalExperienceForLevel(2).Should().Be(50);
        UserLeveling.TotalExperienceForLevel(3).Should().Be(110);
        UserLeveling.TotalExperienceForLevel(100).Should().Be(53_460);
        UserLeveling.ExperienceToNextLevel(1).Should().Be(50);
        UserLeveling.ExperienceToNextLevel(99).Should().Be(1_030);
        UserLeveling.ExperienceToNextLevel(100).Should().Be(0);
    }

    [Theory]
    [InlineData(-10, 1)]
    [InlineData(0, 1)]
    [InlineData(49, 1)]
    [InlineData(50, 2)]
    [InlineData(109, 2)]
    [InlineData(110, 3)]
    [InlineData(53_459, 99)]
    [InlineData(53_460, 100)]
    [InlineData(100_000, 100)]
    public void Level_is_clamped_between_one_and_one_hundred(decimal experience, int expected)
    {
        UserLeveling.LevelForExperience(experience).Should().Be(expected);
    }

    [Fact]
    public void Level_progress_is_relative_to_the_current_level_floor()
    {
        UserLeveling.ExperienceIntoCurrentLevel(125).Should().Be(15);
        UserLeveling.ExperienceForNextLevel(125).Should().Be(70);
        UserLeveling.ExperienceIntoCurrentLevel(53_460).Should().Be(0);
        UserLeveling.ExperienceForNextLevel(53_460).Should().Be(0);
    }

    [Fact]
    public void Avatar_frame_defaults_follow_level_and_vip_status()
    {
        AvatarCatalog.DefaultFrameKey(1, false).Should().Be("normal-mist");
        AvatarCatalog.DefaultFrameKey(25, false).Should().Be("normal-lime");
        AvatarCatalog.DefaultFrameKey(50, false).Should().Be("normal-sakura");
        AvatarCatalog.DefaultFrameKey(75, false).Should().Be("normal-ink");
        AvatarCatalog.DefaultFrameKey(1, true).Should().Be("vip-gold");
        AvatarCatalog.ResolveFrameKey("vip-sapphire", 25, false).Should().Be("normal-lime");
        AvatarCatalog.ResolveFrameKey("normal-sakura", 25, false).Should().Be("normal-sakura");
        AvatarCatalog.ResolveSelectedFrameKey("vip-sapphire", false).Should().BeEmpty();
        AvatarCatalog.ResolveSelectedFrameKey("vip-sapphire", true).Should().Be("vip-sapphire");
        AvatarCatalog.ResolveSelectedFrameKey("normal-sakura", false).Should().Be("normal-sakura");
    }
}

namespace Shiyuan.Api.Platform.Growth;

/// <summary>
/// Level 1 starts at zero XP. Level 100 is the current cap.
/// Each level costs 10 more XP than the previous one: 50, 60, 70, ...
/// </summary>
public static class UserLeveling
{
    public const int MaxLevel = 100;

    public static decimal ExperienceToNextLevel(int level)
        => level >= MaxLevel ? 0m : 50m + (level - 1) * 10m;

    public static decimal TotalExperienceForLevel(int level)
    {
        if (level <= 1) return 0m;
        var capped = Math.Min(level, MaxLevel);
        return 5m * (capped - 1) * (capped + 8);
    }

    public static int LevelForExperience(decimal experience)
    {
        if (experience <= 0) return 1;
        var level = 1;
        while (level < MaxLevel && experience >= TotalExperienceForLevel(level + 1))
        {
            level += 1;
        }
        return level;
    }

    public static decimal ExperienceIntoCurrentLevel(decimal experience)
    {
        var level = LevelForExperience(experience);
        return Math.Max(0, experience - TotalExperienceForLevel(level));
    }

    public static decimal ExperienceForNextLevel(decimal experience)
    {
        var level = LevelForExperience(experience);
        return level >= MaxLevel ? 0 : ExperienceToNextLevel(level);
    }
}

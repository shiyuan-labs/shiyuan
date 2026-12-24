namespace Shiyuan.Api.Platform.Growth;

public sealed record BuiltInAvatar(string Key, string Name, string Style, string Url);

public sealed record AvatarFrameOption(string Key, string Name, string Kind, bool VipOnly);

public static class AvatarCatalog
{
    public static readonly IReadOnlyList<BuiltInAvatar> BuiltIns =
    [
        new("anime-male-cool", "冷酷少年", "anime", "/avatars/builtin/anime-male-cool.svg"),
        new("anime-male-gentle", "温和少年", "anime", "/avatars/builtin/anime-male-gentle.svg"),
        new("anime-female-cool", "清爽少女", "anime", "/avatars/builtin/anime-female-cool.svg"),
        new("anime-female-sweet", "甜美少女", "anime", "/avatars/builtin/anime-female-sweet.svg"),
        new("anime-neutral", "中性角色", "anime", "/avatars/builtin/anime-neutral.svg"),
        new("anime-cat", "动漫猫", "anime", "/avatars/builtin/anime-cat.svg"),
        new("anime-dog", "动漫柴犬", "anime", "/avatars/builtin/anime-dog.svg"),
        new("anime-fox", "动漫狐狸", "anime", "/avatars/builtin/anime-fox.svg"),
        new("pixel-male-blue", "像素蓝衣少年", "pixel", "/avatars/builtin/pixel-male-blue.svg"),
        new("pixel-male-red", "像素红衣少年", "pixel", "/avatars/builtin/pixel-male-red.svg"),
        new("pixel-female-pink", "像素粉发少女", "pixel", "/avatars/builtin/pixel-female-pink.svg"),
        new("pixel-female-green", "像素绿衣少女", "pixel", "/avatars/builtin/pixel-female-green.svg"),
        new("pixel-cat", "像素猫", "pixel", "/avatars/builtin/pixel-cat.svg"),
        new("pixel-dog", "像素狗", "pixel", "/avatars/builtin/pixel-dog.svg"),
        new("pixel-panda", "像素熊猫", "pixel", "/avatars/builtin/pixel-panda.svg"),
        new("pixel-penguin", "像素企鹅", "pixel", "/avatars/builtin/pixel-penguin.svg")
    ];

    public static readonly IReadOnlyList<AvatarFrameOption> Frames =
    [
        new("normal-mist", "雾蓝", "normal", false),
        new("normal-lime", "青柠", "normal", false),
        new("normal-sakura", "樱粉", "normal", false),
        new("normal-ink", "墨黑", "normal", false),
        new("vip-gold", "鎏金", "vip", true),
        new("vip-black-gold", "黑金", "vip", true),
        new("vip-rose-gold", "玫瑰金", "vip", true),
        new("vip-emerald", "翡翠", "vip", true),
        new("vip-sapphire", "蓝宝石", "vip", true),
        new("vip-crimson", "赤焰", "vip", true)
    ];

    public static BuiltInAvatar? FindAvatar(string? key)
        => BuiltIns.FirstOrDefault(x => string.Equals(x.Key, key?.Trim(), StringComparison.OrdinalIgnoreCase));

    public static AvatarFrameOption? FindFrame(string? key)
        => Frames.FirstOrDefault(x => string.Equals(x.Key, key?.Trim(), StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// The normal frame changes automatically with the level band. VIP members
    /// keep the gold frame as their default, and an expired VIP selection falls
    /// back to the current level frame instead of keeping a locked frame.
    /// </summary>
    public static string DefaultFrameKey(int level, bool isVip)
        => isVip
            ? "vip-gold"
            : level switch
            {
                >= 75 => "normal-ink",
                >= 50 => "normal-sakura",
                >= 25 => "normal-lime",
                _ => "normal-mist"
            };

    public static string ResolveFrameKey(string? selectedKey, int level, bool isVip)
    {
        var fallback = DefaultFrameKey(level, isVip);
        var frame = FindFrame(selectedKey);
        if (frame is null) return fallback;
        if (frame.VipOnly && !isVip) return fallback;
        return frame.Key;
    }

    /// <summary>
    /// Returns the user's explicit selection only while it is still usable.
    /// After VIP expiry the UI falls back to "follow level" while the database
    /// keeps the historical choice in case membership is renewed.
    /// </summary>
    public static string ResolveSelectedFrameKey(string? selectedKey, bool isVip)
    {
        var frame = FindFrame(selectedKey);
        if (frame is null) return string.Empty;
        if (frame.VipOnly && !isVip) return string.Empty;
        return frame.Key;
    }

    public static bool IsVipFrame(string? key)
        => FindFrame(key)?.VipOnly == true;
}

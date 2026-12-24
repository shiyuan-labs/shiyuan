using SkiaSharp;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Moderation;

public sealed record ImageModerationResult(ModerationStatus Status, string Reason, double SuspicionScore);

/// <summary>
/// Local first-pass image screening. It does not claim to be a full NSFW
/// classifier; it catches obvious risks (animation, tiny images, very high
/// skin-tone coverage) and sends everything uncertain to human review.
/// The interface is kept small so a real moderation provider can replace it.
/// </summary>
public sealed class ImageModerationService
{
    public async Task<ImageModerationResult> ModerateAsync(Stream input, CancellationToken cancellationToken = default)
    {
        using var buffer = new MemoryStream();
        await input.CopyToAsync(buffer, cancellationToken);
        using var data = SKData.CreateCopy(buffer.ToArray());
        using var codec = SKCodec.Create(data)
            ?? throw new InvalidOperationException("不支持的图片格式。");
        if ((long)codec.Info.Width * codec.Info.Height > 40_000_000)
            return new ImageModerationResult(ModerationStatus.PendingReview, "图片分辨率过大，需要人工复核", 0.6);
        if (codec.FrameCount > 1)
            return new ImageModerationResult(ModerationStatus.PendingReview, "动图需要人工复核", 0.6);
        if (codec.Info.Width < 160 || codec.Info.Height < 160)
            return new ImageModerationResult(ModerationStatus.PendingReview, "图片分辨率过低，需要人工复核", 0.5);

        using var source = SKBitmap.Decode(codec)
            ?? throw new InvalidOperationException("图片解析失败。");
        const int sampleSide = 96;
        using var sample = new SKBitmap(new SKImageInfo(sampleSide, sampleSide, SKColorType.Rgba8888, SKAlphaType.Premul));
        using (var canvas = new SKCanvas(sample))
        {
            canvas.Clear(SKColors.Transparent);
            canvas.DrawBitmap(
                source,
                new SKRect(0, 0, source.Width, source.Height),
                new SKRect(0, 0, sampleSide, sampleSide),
                new SKSamplingOptions(SKCubicResampler.Mitchell));
            canvas.Flush();
        }

        var total = sampleSide * sampleSide;
        var skin = 0;
        for (var y = 0; y < sampleSide; y++)
        {
            for (var x = 0; x < sampleSide; x++)
            {
                var pixel = sample.GetPixel(x, y);
                if (IsSkinTone(pixel.Red, pixel.Green, pixel.Blue)) skin++;
            }
        }

        var ratio = total == 0 ? 0 : (double)skin / total;
        if (ratio >= 0.45)
            return new ImageModerationResult(ModerationStatus.PendingReview, "检测到较高比例的肤色区域，已转人工复核", Math.Min(1, ratio / 0.45));

        return new ImageModerationResult(ModerationStatus.Approved, string.Empty, ratio);
    }

    private static bool IsSkinTone(byte r, byte g, byte b)
    {
        var max = Math.Max(r, Math.Max(g, b));
        var min = Math.Min(r, Math.Min(g, b));
        return r > 95 && g > 40 && b > 20 && max - min > 15 && Math.Abs(r - g) > 15 && r > g && r > b;
    }
}

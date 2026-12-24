using System.Diagnostics;
using SkiaSharp;

namespace Shiyuan.Api.Platform.Media;

public enum ImagePurpose { Avatar, Resource, Banner, Article, General, MediaLibrary }

public sealed record ProcessedImage(byte[] Data, string Extension, string ContentType, int Width, int Height);

public sealed record ProcessedImageSet(ProcessedImage Main, ProcessedImage? Thumbnail);

public sealed class ImageProcessingService
{
    public const long MaxAvatarBytes = 5 * 1024 * 1024;
    public const long MaxAssetBytes = 20 * 1024 * 1024;
    public const long MaxAvatarPixels = 12_000_000;
    public const long MaxAssetPixels = 24_000_000;
    public const long MaxAvatarDecodedBytes = 48L * 1024 * 1024;
    public const long MaxAssetDecodedBytes = 96L * 1024 * 1024;
    private static readonly SemaphoreSlim DecodeGate = new(2, 2);

    public Task<ProcessedImage> ProcessAvatarAsync(Stream input, CancellationToken cancellationToken = default)
        => ProcessAvatarInternalAsync(input, cancellationToken);

    public Task<ProcessedImageSet> ProcessAssetAsync(Stream input, ImagePurpose purpose, CancellationToken cancellationToken = default)
        => ProcessAssetInternalAsync(input, purpose, cancellationToken);

    public async Task<ProcessedImageSet> ProcessCropAsync(Stream input, int x, int y, int width, int height, CancellationToken cancellationToken = default)
    {
        using var source = await DecodeAsync(input, MaxAssetPixels, MaxAssetDecodedBytes, "暂不支持动图素材，请上传静态图片。", cancellationToken);
        var left = Math.Clamp(x, 0, Math.Max(0, source.Width - 1));
        var top = Math.Clamp(y, 0, Math.Max(0, source.Height - 1));
        var maxCropWidth = Math.Max(1, source.Width - left);
        var maxCropHeight = Math.Max(1, source.Height - top);
        var cropWidth = Math.Clamp(width, Math.Min(10, maxCropWidth), maxCropWidth);
        var cropHeight = Math.Clamp(height, Math.Min(10, maxCropHeight), maxCropHeight);
        var region = new SKRectI(left, top, left + cropWidth, top + cropHeight);

        var (mainWidth, mainHeight) = Fit(cropWidth, cropHeight, 1600, 1600);
        using var mainBitmap = RenderRegion(source, region, mainWidth, mainHeight);
        var main = Encode(mainBitmap, 80, 420 * 1024);

        var (thumbWidth, thumbHeight) = Fit(cropWidth, cropHeight, 480, 480);
        using var thumbBitmap = RenderRegion(source, region, thumbWidth, thumbHeight);
        var thumb = Encode(thumbBitmap, 72, 80 * 1024);
        return new ProcessedImageSet(main, thumb);
    }

    private static async Task<ProcessedImage> ProcessAvatarInternalAsync(Stream input, CancellationToken cancellationToken)
    {
        using var source = await DecodeAsync(input, MaxAvatarPixels, MaxAvatarDecodedBytes, "头像暂不支持动图，请上传静态图片。", cancellationToken);
        var side = Math.Min(source.Width, source.Height);
        var left = (source.Width - side) / 2;
        var top = (source.Height - side) / 2;
        using var avatar = RenderRegion(source, new SKRectI(left, top, left + side, top + side), 512, 512);
        return Encode(avatar, 80, 160 * 1024);
    }

    private static async Task<ProcessedImageSet> ProcessAssetInternalAsync(Stream input, ImagePurpose purpose, CancellationToken cancellationToken)
    {
        using var source = await DecodeAsync(input, MaxAssetPixels, MaxAssetDecodedBytes, "暂不支持动图素材，请上传静态图片。", cancellationToken);

        var (maxWidth, maxHeight, quality, maxBytes, thumbWidth, thumbHeight, thumbQuality, thumbMaxBytes) = purpose switch
        {
            ImagePurpose.Avatar => (512, 512, 80, 160 * 1024, 160, 160, 72, 40 * 1024),
            ImagePurpose.Resource => (1600, 1200, 78, 380 * 1024, 480, 360, 72, 70 * 1024),
            ImagePurpose.Banner => (1920, 1080, 80, 600 * 1024, 640, 360, 72, 90 * 1024),
            ImagePurpose.Article => (1600, 1200, 78, 380 * 1024, 480, 360, 72, 70 * 1024),
            ImagePurpose.MediaLibrary => (1600, 1200, 78, 300 * 1024, 480, 360, 72, 60 * 1024),
            _ => (1600, 1600, 78, 420 * 1024, 480, 480, 72, 80 * 1024)
        };

        var fullRegion = new SKRectI(0, 0, source.Width, source.Height);
        var (mainWidth, mainHeight) = Fit(source.Width, source.Height, maxWidth, maxHeight);
        var main = EncodeWithDownscale(
            source, fullRegion, mainWidth, mainHeight, quality, maxBytes,
            purpose == ImagePurpose.MediaLibrary ? 40 : 55);

        if (purpose == ImagePurpose.MediaLibrary)
        {
            // The media library stores one compressed file; no separate
            // thumbnail is persisted by this path.
            return new ProcessedImageSet(main, null);
        }

        var (previewWidth, previewHeight) = Fit(source.Width, source.Height, thumbWidth, thumbHeight);
        var thumb = EncodeWithDownscale(
            source, fullRegion, previewWidth, previewHeight, thumbQuality, thumbMaxBytes, 55);
        return new ProcessedImageSet(main, thumb);
    }

    private static async Task<SKBitmap> DecodeAsync(
        Stream input,
        long maxPixels,
        long maxDecodedBytes,
        string animatedMessage,
        CancellationToken cancellationToken)
    {
        using var buffer = new MemoryStream();
        await input.CopyToAsync(buffer, cancellationToken);
        if (buffer.Length == 0) throw new InvalidOperationException("图片内容为空。");

        using var data = SKData.CreateCopy(buffer.ToArray());
        using var codec = SKCodec.Create(data) ?? throw new InvalidOperationException("不支持的图片格式。");
        var pixelCount = (long)codec.Info.Width * codec.Info.Height;
        if (pixelCount > maxPixels || pixelCount * 4 > maxDecodedBytes)
        {
            throw new InvalidOperationException("图片分辨率过大。");
        }
        if (codec.FrameCount > 1)
        {
            throw new InvalidOperationException(animatedMessage);
        }

        await DecodeGate.WaitAsync(cancellationToken);
        try
        {
            var decoded = SKBitmap.Decode(codec) ?? throw new InvalidOperationException("图片解析失败。");
            var oriented = ApplyOrientation(decoded, codec.EncodedOrigin);
            if (!ReferenceEquals(oriented, decoded))
            {
                decoded.Dispose();
            }
            return oriented;
        }
        finally
        {
            DecodeGate.Release();
        }
    }

    private static SKBitmap ApplyOrientation(SKBitmap source, SKEncodedOrigin origin)
    {
        if (origin == SKEncodedOrigin.TopLeft) return source;

        var swap = origin is SKEncodedOrigin.LeftTop
            or SKEncodedOrigin.RightTop
            or SKEncodedOrigin.RightBottom
            or SKEncodedOrigin.LeftBottom;
        var width = swap ? source.Height : source.Width;
        var height = swap ? source.Width : source.Height;
        var destination = new SKBitmap(new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Premul));
        using var canvas = new SKCanvas(destination);
        canvas.Clear(SKColors.Transparent);

        switch (origin)
        {
            case SKEncodedOrigin.TopRight:
                canvas.Translate(source.Width, 0);
                canvas.Scale(-1, 1);
                break;
            case SKEncodedOrigin.BottomRight:
                canvas.Translate(source.Width, source.Height);
                canvas.Scale(-1, -1);
                break;
            case SKEncodedOrigin.BottomLeft:
                canvas.Translate(0, source.Height);
                canvas.Scale(1, -1);
                break;
            case SKEncodedOrigin.LeftTop:
                canvas.RotateDegrees(90);
                canvas.Scale(1, -1);
                break;
            case SKEncodedOrigin.RightTop:
                canvas.Translate(source.Height, 0);
                canvas.RotateDegrees(90);
                break;
            case SKEncodedOrigin.RightBottom:
                canvas.Translate(source.Height, source.Width);
                canvas.RotateDegrees(90);
                canvas.Scale(-1, 1);
                break;
            case SKEncodedOrigin.LeftBottom:
                canvas.Translate(0, source.Width);
                canvas.RotateDegrees(270);
                break;
        }

        canvas.DrawBitmap(source, 0, 0, new SKSamplingOptions(SKFilterMode.Nearest));
        canvas.Flush();
        return destination;
    }

    private static (int Width, int Height) Fit(int width, int height, int maxWidth, int maxHeight)
    {
        var scale = Math.Min((double)maxWidth / width, (double)maxHeight / height);
        if (scale >= 1) return (width, height);
        return (
            Math.Max(1, (int)Math.Round(width * scale)),
            Math.Max(1, (int)Math.Round(height * scale)));
    }

    private static SKBitmap RenderRegion(SKBitmap source, SKRectI region, int targetWidth, int targetHeight)
    {
        var destination = new SKBitmap(new SKImageInfo(targetWidth, targetHeight, SKColorType.Rgba8888, SKAlphaType.Premul));
        using var canvas = new SKCanvas(destination);
        canvas.Clear(SKColors.Transparent);
        canvas.DrawBitmap(
            source,
            new SKRect(region.Left, region.Top, region.Right, region.Bottom),
            new SKRect(0, 0, targetWidth, targetHeight),
            new SKSamplingOptions(SKCubicResampler.Mitchell));
        canvas.Flush();
        return destination;
    }


    private static ProcessedImage EncodeWithDownscale(
        SKBitmap source,
        SKRectI region,
        int width,
        int height,
        int quality,
        long maxBytes,
        int minQuality)
    {
        for (var attempt = 0; attempt < 12; attempt++)
        {
            using var bitmap = RenderRegion(source, region, Math.Max(1, width), Math.Max(1, height));
            try
            {
                return Encode(bitmap, quality, maxBytes, minQuality);
            }
            catch (InvalidOperationException)
            {
                // Try a smaller render before giving up on this file.
            }

            width = Math.Max(1, (int)Math.Round(width * 0.82));
            height = Math.Max(1, (int)Math.Round(height * 0.82));
            if (width <= 200 && height <= 200) break;
        }

        throw new InvalidOperationException("图片压缩失败。");
    }

    private static ProcessedImage Encode(SKBitmap bitmap, int quality, long maxBytes, int minQuality = 55)
    {
        for (var currentQuality = quality; currentQuality >= minQuality; currentQuality -= 8)
        {
            using var image = SKImage.FromBitmap(bitmap);
            using var data = image.Encode(SKEncodedImageFormat.Webp, currentQuality);
            if (data is null) throw new InvalidOperationException("图片压缩失败。");
            if (data.Size <= maxBytes || currentQuality <= minQuality)
            {
                return new ProcessedImage(data.ToArray(), ".webp", "image/webp", bitmap.Width, bitmap.Height);
            }
        }

        throw new InvalidOperationException("图片压缩失败。");
    }

    public sealed record ImageCompressionResult(
        bool Compressed,
        long OriginalBytes,
        long CompressedBytes,
        int Width,
        int Height);

    /// <summary>
    /// Recompresses an existing image in place while keeping its original
    /// extension, so media-library URLs remain valid. PNG files use pngquant
    /// when available; JPEG/WebP use a bounded quality search.
    /// </summary>
    public async Task<ImageCompressionResult> CompressFileAsync(
        string path,
        long maxBytes,
        int maxDimension,
        CancellationToken cancellationToken)
    {
        var extension = Path.GetExtension(path).ToLowerInvariant();
        var format = extension switch
        {
            ".png" => SKEncodedImageFormat.Png,
            ".webp" => SKEncodedImageFormat.Webp,
            ".jpg" or ".jpeg" => SKEncodedImageFormat.Jpeg,
            _ => throw new InvalidOperationException("不支持的图片格式。")
        };

        var originalBytes = new FileInfo(path).Length;
        using var source = await DecodeFileAsync(path, cancellationToken);
        var workingWidth = source.Width;
        var workingHeight = source.Height;
        byte[]? best = null;

        for (var attempt = 0; attempt < 8; attempt++)
        {
            var (width, height) = attempt == 0
                ? Fit(source.Width, source.Height, maxDimension, maxDimension)
                : Fit(workingWidth, workingHeight, maxDimension, maxDimension);
            if (attempt > 0)
            {
                width = Math.Max(1, (int)Math.Round(width * 0.82));
                height = Math.Max(1, (int)Math.Round(height * 0.82));
            }

            using var resized = RenderRegion(
                source,
                new SKRectI(0, 0, source.Width, source.Height),
                width,
                height);
            var candidate = format == SKEncodedImageFormat.Png
                ? EncodeBytes(resized, SKEncodedImageFormat.Png, 100)
                : EncodeSmallest(resized, format, maxBytes);

            if (format == SKEncodedImageFormat.Png && candidate.LongLength > maxBytes)
            {
                var quantized = await TryPngQuantAsync(candidate, "65-85", cancellationToken);
                if (quantized is null || quantized.LongLength > maxBytes)
                {
                    var stronger = await TryPngQuantAsync(candidate, "35-70", cancellationToken);
                    if (stronger is not null
                        && (quantized is null || stronger.LongLength < quantized.LongLength))
                    {
                        quantized = stronger;
                    }
                }
                if (quantized is null || quantized.LongLength > maxBytes)
                {
                    var strongest = await TryPngQuantAsync(candidate, "0-60", cancellationToken);
                    if (strongest is not null
                        && (quantized is null || strongest.LongLength < quantized.LongLength))
                    {
                        quantized = strongest;
                    }
                }
                if (quantized is not null && quantized.LongLength < candidate.LongLength)
                {
                    candidate = quantized;
                }
            }

            if (best is null || candidate.LongLength < best.LongLength)
            {
                best = candidate;
            }
            if (best.LongLength <= maxBytes)
            {
                break;
            }

            workingWidth = resized.Width;
            workingHeight = resized.Height;
            if (workingWidth <= 320 && workingHeight <= 320)
            {
                break;
            }
        }

        if (best is null || best.LongLength >= originalBytes)
        {
            return new ImageCompressionResult(false, originalBytes, originalBytes, source.Width, source.Height);
        }

        var directory = Path.GetDirectoryName(path) ?? throw new InvalidOperationException("图片路径无效。");
        var tempPath = Path.Combine(directory, $".{Path.GetFileName(path)}.{Guid.NewGuid():N}.tmp");
        var lastWrite = File.GetLastWriteTimeUtc(path);
        try
        {
            await File.WriteAllBytesAsync(tempPath, best, cancellationToken);
            File.Move(tempPath, path, overwrite: true);
            File.SetLastWriteTimeUtc(path, lastWrite);
        }
        finally
        {
            try
            {
                if (File.Exists(tempPath)) File.Delete(tempPath);
            }
            catch
            {
                // Best-effort cleanup.
            }
        }

        return new ImageCompressionResult(true, originalBytes, best.LongLength, source.Width, source.Height);
    }

    private static async Task<SKBitmap> DecodeFileAsync(string path, CancellationToken cancellationToken)
    {
        await using var input = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
        return await DecodeAsync(input, MaxAssetPixels, MaxAssetDecodedBytes, "暂不支持动图素材。", cancellationToken);
    }

    private static byte[] EncodeBytes(SKBitmap bitmap, SKEncodedImageFormat format, int quality)
    {
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(format, quality);
        return data?.ToArray() ?? throw new InvalidOperationException("图片压缩失败。");
    }

    private static byte[] EncodeSmallest(SKBitmap bitmap, SKEncodedImageFormat format, long maxBytes)
    {
        byte[]? best = null;
        for (var quality = 85; quality >= 55; quality -= 5)
        {
            var candidate = EncodeBytes(bitmap, format, quality);
            if (best is null || candidate.LongLength < best.LongLength) best = candidate;
            if (candidate.LongLength <= maxBytes) return candidate;
        }
        return best ?? throw new InvalidOperationException("图片压缩失败。");
    }

    private static async Task<byte[]?> TryPngQuantAsync(byte[] input, string quality, CancellationToken cancellationToken)
    {
        var tempInput = Path.Combine(Path.GetTempPath(), $"pngquant-{Guid.NewGuid():N}.png");
        var tempOutput = Path.Combine(Path.GetTempPath(), $"pngquant-{Guid.NewGuid():N}-out.png");
        try
        {
            await File.WriteAllBytesAsync(tempInput, input, cancellationToken);
            var startInfo = new ProcessStartInfo("pngquant")
            {
                RedirectStandardError = true,
                RedirectStandardOutput = true,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            startInfo.ArgumentList.Add($"--quality={quality}");
            startInfo.ArgumentList.Add("--speed");
            startInfo.ArgumentList.Add("3");
            startInfo.ArgumentList.Add("--strip");
            startInfo.ArgumentList.Add("--force");
            startInfo.ArgumentList.Add("--output");
            startInfo.ArgumentList.Add(tempOutput);
            startInfo.ArgumentList.Add(tempInput);

            using var process = Process.Start(startInfo);
            if (process is null) return null;
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(120));
            await process.WaitForExitAsync(timeout.Token);
            if (process.ExitCode != 0 || !File.Exists(tempOutput)) return null;
            return await File.ReadAllBytesAsync(tempOutput, cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            return null;
        }
        finally
        {
            try
            {
                if (File.Exists(tempInput)) File.Delete(tempInput);
                if (File.Exists(tempOutput)) File.Delete(tempOutput);
            }
            catch
            {
                // Best-effort cleanup.
            }
        }
    }
}

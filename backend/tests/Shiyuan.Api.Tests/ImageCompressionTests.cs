using System.Runtime.InteropServices;
using FluentAssertions;
using SkiaSharp;
using Shiyuan.Api.Platform.Media;

namespace Shiyuan.Api.Tests;

public class ImageCompressionTests
{
    [Fact]
    public async Task CompressFileAsync_ShouldShrinkOversizedJpegInPlace()
    {
        var path = Path.Combine(Path.GetTempPath(), $"compress-{Guid.NewGuid():N}.jpg");
        try
        {
            const int width = 2200;
            const int height = 1600;
            var info = new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Premul);
            var pixels = new byte[info.BytesSize];
            Random.Shared.NextBytes(pixels);
            using var bitmap = new SKBitmap(info);
            Marshal.Copy(pixels, 0, bitmap.GetPixels(), pixels.Length);
            using var image = SKImage.FromBitmap(bitmap);
            using var data = image.Encode(SKEncodedImageFormat.Jpeg, 100);
            data.Should().NotBeNull();
            await File.WriteAllBytesAsync(path, data!.ToArray());
            var originalBytes = new FileInfo(path).Length;
            originalBytes.Should().BeGreaterThan(300 * 1024);

            var service = new ImageProcessingService();
            var result = await service.CompressFileAsync(path, 120 * 1024, 1280, CancellationToken.None);

            result.Compressed.Should().BeTrue();
            var compressedBytes = new FileInfo(path).Length;
            compressedBytes.Should().BeLessThan(originalBytes);
            compressedBytes.Should().BeLessOrEqualTo(130 * 1024);
        }
        finally
        {
            if (File.Exists(path)) File.Delete(path);
        }
    }

    [Fact]
    public async Task ProcessAssetAsync_MediaLibrary_ShouldProduceA300KbWebp()
    {
        const int width = 1400;
        const int height = 1000;
        var info = new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Premul);
        var pixels = new byte[info.BytesSize];
        Random.Shared.NextBytes(pixels);
        using var bitmap = new SKBitmap(info);
        Marshal.Copy(pixels, 0, bitmap.GetPixels(), pixels.Length);
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SKEncodedImageFormat.Jpeg, 100);
        data.Should().NotBeNull();
        await using var input = new MemoryStream(data!.ToArray());

        var service = new ImageProcessingService();
        var result = await service.ProcessAssetAsync(input, ImagePurpose.MediaLibrary, CancellationToken.None);

        result.Main.ContentType.Should().Be("image/webp");
        result.Main.Data.Length.Should().BeLessOrEqualTo(300 * 1024);
    }
}

using System.Security.Cryptography;
using SkiaSharp;
using Shiyuan.Api.Platform.Cache;

namespace Shiyuan.Api.Platform.Security;

public sealed record CaptchaChallengeState(
    string Scope,
    string Account,
    string IpAddress,
    string Mode,
    string Answer,
    int Attempts,
    DateTime ExpiresAt);

public sealed record CaptchaChallengeResponse(
    string ChallengeId,
    string Mode,
    string? Background,
    string? Piece,
    string? Image,
    int Width,
    int Height,
    int PieceSize,
    int PieceY,
    int ExpiresInSeconds);

/// <summary>
/// Server-side slider/code captcha. The expected answer never leaves the
/// server, and the "captcha required" flag is stored by account + IP so
/// clearing cookies or reloading the page cannot bypass it.
/// </summary>
public sealed class CaptchaService(
    ICacheService cache,
    IConfiguration configuration,
    ILogger<CaptchaService> logger)
{
    private const int Width = 320;
    private const int Height = 160;
    private const int PieceSize = 48;
    private const int SliderTolerance = 6;
    private const int MaxAttempts = 3;
    private const int ChallengeTtlSeconds = 120;
    private static readonly TimeSpan RequirementTtl = TimeSpan.FromHours(2);
    private static readonly char[] CodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".ToCharArray();

    public bool Enabled => configuration.GetValue("Captcha:Enabled", true);

    public CaptchaChallengeResponse? CreateChallenge(string scope, string account, string ipAddress)
    {
        if (!Enabled)
        {
            return null;
        }

        var normalizedScope = NormalizeScope(scope);
        var normalizedAccount = NormalizeAccount(account);
        var mode = (configuration["Captcha:Mode"] ?? "slider").Trim().ToLowerInvariant();
        CaptchaChallengeResponse response;
        string answer;
        try
        {
            (response, answer) = mode == "image"
                ? CreateImageChallenge()
                : CreateSliderChallenge();
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Slider captcha generation failed; falling back to an image code");
            (response, answer) = CreateImageChallenge();
        }

        var challengeId = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        cache.Set(
            CacheKey(challengeId),
            new CaptchaChallengeState(
                normalizedScope,
                normalizedAccount,
                ipAddress ?? string.Empty,
                response.Mode,
                answer,
                0,
                DateTime.UtcNow.AddSeconds(ChallengeTtlSeconds)),
            TimeSpan.FromSeconds(ChallengeTtlSeconds));

        return response with { ChallengeId = challengeId };
    }

    public bool IsRequired(string scope, string account, string ipAddress)
    {
        if (!Enabled)
        {
            return false;
        }

        return cache.TryGet<bool>(RequirementKey(scope, account, ipAddress), out var required) && required;
    }

    public void MarkRequired(string scope, string account, string ipAddress)
    {
        if (!Enabled)
        {
            return;
        }

        cache.Set(RequirementKey(scope, account, ipAddress), true, RequirementTtl);
    }

    public void ClearRequired(string scope, string account, string ipAddress)
    {
        cache.Remove(RequirementKey(scope, account, ipAddress));
    }

    public bool VerifyAndConsume(
        string? challengeId,
        string? answer,
        string scope,
        string account,
        string ipAddress,
        out string error)
    {
        error = string.Empty;
        if (!Enabled)
        {
            return true;
        }

        if (string.IsNullOrWhiteSpace(challengeId) || string.IsNullOrWhiteSpace(answer))
        {
            error = "请先完成滑块验证";
            return false;
        }

        var key = CacheKey(challengeId.Trim());
        if (!cache.TryGet<CaptchaChallengeState>(key, out var state) || state is null)
        {
            error = "验证码已过期，请刷新后重试";
            return false;
        }

        if (state.ExpiresAt <= DateTime.UtcNow)
        {
            cache.Remove(key);
            error = "验证码已过期，请刷新后重试";
            return false;
        }

        if (!string.Equals(state.Scope, NormalizeScope(scope), StringComparison.Ordinal)
            || !string.Equals(state.Account, NormalizeAccount(account), StringComparison.Ordinal))
        {
            cache.Remove(key);
            error = "验证码与当前账号不匹配，请刷新后重试";
            return false;
        }

        var valid = state.Mode == "image"
            ? string.Equals(state.Answer, answer.Trim(), StringComparison.OrdinalIgnoreCase)
            : double.TryParse(answer.Trim(), out var position)
                && Math.Abs(position - double.Parse(state.Answer, System.Globalization.CultureInfo.InvariantCulture)) <= SliderTolerance;

        if (valid)
        {
            cache.Remove(key);
            return true;
        }

        var attempts = state.Attempts + 1;
        if (attempts >= MaxAttempts)
        {
            cache.Remove(key);
            error = "验证失败次数过多，请刷新验证码";
            return false;
        }

        cache.Set(key, state with { Attempts = attempts }, TimeSpan.FromSeconds(Math.Max(1, (state.ExpiresAt - DateTime.UtcNow).TotalSeconds)));
        error = "验证未通过，请重试";
        return false;
    }

    private static (CaptchaChallengeResponse Response, string Answer) CreateSliderChallenge()
    {
        var targetX = RandomNumberGenerator.GetInt32(90, Width - PieceSize - 12);
        var targetY = RandomNumberGenerator.GetInt32(18, Height - PieceSize - 18);

        using var background = DrawBackground(Width, Height);
        using var piece = new SKBitmap(PieceSize, PieceSize);
        using (var canvas = new SKCanvas(piece))
        {
            canvas.Clear(SKColors.Transparent);
            using var path = new SKPath();
            path.AddRoundRect(new SKRect(0, 0, PieceSize, PieceSize), 9, 9);
            canvas.Save();
            canvas.ClipPath(path, SKClipOperation.Intersect, true);
            canvas.DrawBitmap(background, new SKRect(targetX, targetY, targetX + PieceSize, targetY + PieceSize),
                new SKRect(0, 0, PieceSize, PieceSize));
            canvas.Restore();
            using var border = new SKPaint
            {
                Style = SKPaintStyle.Stroke,
                StrokeWidth = 2,
                Color = new SKColor(255, 255, 255, 210),
                IsAntialias = true
            };
            canvas.DrawRoundRect(new SKRect(1, 1, PieceSize - 1, PieceSize - 1), 9, 9, border);
        }

        return (new CaptchaChallengeResponse(
            string.Empty,
            "slider",
            ToDataUrl(background),
            ToDataUrl(piece),
            null,
            Width,
            Height,
            PieceSize,
            targetY,
            ChallengeTtlSeconds), targetX.ToString(System.Globalization.CultureInfo.InvariantCulture));
    }

    private static (CaptchaChallengeResponse Response, string Answer) CreateImageChallenge()
    {
        const int imageWidth = 220;
        const int imageHeight = 72;
        var code = new string(Enumerable.Range(0, 4)
            .Select(_ => CodeAlphabet[RandomNumberGenerator.GetInt32(CodeAlphabet.Length)])
            .ToArray());

        using var bitmap = DrawBackground(imageWidth, imageHeight);
        using var canvas = new SKCanvas(bitmap);
        using var typeface = SKTypeface.FromFamilyName("DejaVu Sans", SKFontStyle.Bold);
        using var font = new SKFont(typeface, 34);
        using var textPaint = new SKPaint
        {
            IsAntialias = true,
            Color = new SKColor(255, 255, 255)
        };
        using var noise = new SKPaint
        {
            IsAntialias = true,
            StrokeWidth = 1,
            Color = new SKColor(255, 255, 255, 90)
        };
        for (var index = 0; index < 5; index++)
        {
            canvas.DrawLine(
                RandomNumberGenerator.GetInt32(imageWidth),
                RandomNumberGenerator.GetInt32(imageHeight),
                RandomNumberGenerator.GetInt32(imageWidth),
                RandomNumberGenerator.GetInt32(imageHeight),
                noise);
        }
        for (var index = 0; index < code.Length; index++)
        {
            canvas.Save();
            var x = 22 + index * 48;
            var y = 50 + RandomNumberGenerator.GetInt32(-5, 6);
            canvas.RotateDegrees(RandomNumberGenerator.GetInt32(-14, 15), x, y);
            canvas.DrawText(code[index].ToString(), x, y, SKTextAlign.Left, font, textPaint);
            canvas.Restore();
        }

        return (new CaptchaChallengeResponse(
            string.Empty,
            "image",
            null,
            null,
            ToDataUrl(bitmap),
            imageWidth,
            imageHeight,
            0,
            0,
            ChallengeTtlSeconds), code);
    }

    private static SKBitmap DrawBackground(int width, int height)
    {
        var bitmap = new SKBitmap(width, height);
        using var canvas = new SKCanvas(bitmap);
        using var shader = SKShader.CreateLinearGradient(
            new SKPoint(0, 0),
            new SKPoint(width, height),
            [
                new SKColor(
                    (byte)RandomNumberGenerator.GetInt32(30, 90),
                    (byte)RandomNumberGenerator.GetInt32(70, 140),
                    (byte)RandomNumberGenerator.GetInt32(120, 200)),
                new SKColor(
                    (byte)RandomNumberGenerator.GetInt32(110, 180),
                    (byte)RandomNumberGenerator.GetInt32(40, 100),
                    (byte)RandomNumberGenerator.GetInt32(90, 170))
            ],
            [0f, 1f],
            SKShaderTileMode.Clamp);
        using var paint = new SKPaint { Shader = shader };
        canvas.DrawRect(new SKRect(0, 0, width, height), paint);

        for (var index = 0; index < 18; index++)
        {
            using var shape = new SKPaint
            {
                IsAntialias = true,
                Color = new SKColor(
                    (byte)RandomNumberGenerator.GetInt32(0, 256),
                    (byte)RandomNumberGenerator.GetInt32(0, 256),
                    (byte)RandomNumberGenerator.GetInt32(0, 256),
                    (byte)RandomNumberGenerator.GetInt32(25, 90))
            };
            var size = RandomNumberGenerator.GetInt32(8, 48);
            var left = RandomNumberGenerator.GetInt32(-10, width);
            var top = RandomNumberGenerator.GetInt32(-10, height);
            if (index % 2 == 0)
            {
                canvas.DrawCircle(left, top, size / 2f, shape);
            }
            else
            {
                canvas.DrawRect(new SKRect(left, top, left + size, top + size), shape);
            }
        }

        return bitmap;
    }

    private static string ToDataUrl(SKBitmap bitmap)
    {
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SKEncodedImageFormat.Png, 90);
        return $"data:image/png;base64,{Convert.ToBase64String(data.ToArray())}";
    }

    private static string CacheKey(string challengeId) => $"captcha:challenge:{challengeId}";

    private static string RequirementKey(string scope, string account, string ipAddress)
        => $"captcha:required:{NormalizeScope(scope)}:{NormalizeAccount(account)}:{ipAddress}";

    private static string NormalizeScope(string? scope)
        => string.IsNullOrWhiteSpace(scope) ? "login" : scope.Trim().ToLowerInvariant();

    private static string NormalizeAccount(string? account)
        => (account ?? string.Empty).Trim().ToLowerInvariant();

}

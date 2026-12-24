namespace Shiyuan.Api.Infrastructure;

/// <summary>
/// Browser writes must come from the same host or a configured frontend
/// origin. This also covers unauthenticated writes such as login and register,
/// which prevents login CSRF. Non-browser clients normally omit Origin/Referer
/// and remain compatible.
/// </summary>
public sealed class CsrfOriginMiddleware(RequestDelegate next, IConfiguration configuration)
{
    private static readonly HashSet<string> UnsafeMethods = new(StringComparer.OrdinalIgnoreCase)
    {
        "POST", "PUT", "PATCH", "DELETE"
    };

    private readonly HashSet<string> _allowedOrigins = (configuration["Cors:AllowedOrigins"] ?? string.Empty)
        .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Select(NormalizeOrigin)
        .Where(origin => origin.Length > 0)
        .ToHashSet(StringComparer.OrdinalIgnoreCase);

    public async Task InvokeAsync(HttpContext context)
    {
        if (context.Request.Path.StartsWithSegments("/api")
            && UnsafeMethods.Contains(context.Request.Method))
        {
            var source = FirstNonEmpty(
                context.Request.Headers.Origin.ToString(),
                context.Request.Headers.Referer.ToString());

            if (source.Length > 0)
            {
                if (!Uri.TryCreate(source, UriKind.Absolute, out var uri)
                    || !IsAllowedOrigin(uri, context.Request))
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    await context.Response.WriteAsJsonAsync(new { message = "请求来源校验失败" });
                    return;
                }
            }
        }

        await next(context);
    }

    private bool IsAllowedOrigin(Uri uri, HttpRequest request)
    {
        if (IsSameHost(uri.Host, request.Host.Host))
        {
            return true;
        }

        var origin = uri.GetLeftPart(UriPartial.Authority);
        return _allowedOrigins.Contains(origin);
    }

    private static string NormalizeOrigin(string value)
    {
        if (!Uri.TryCreate(value.Trim(), UriKind.Absolute, out var uri))
        {
            return string.Empty;
        }

        return uri.GetLeftPart(UriPartial.Authority);
    }

    private static string FirstNonEmpty(params string?[] values)
        => values.FirstOrDefault(value => !string.IsNullOrWhiteSpace(value))?.Trim() ?? string.Empty;

    private static bool IsSameHost(string originHost, string requestHost)
        => string.Equals(originHost, requestHost, StringComparison.OrdinalIgnoreCase)
            || (IsLoopback(originHost) && IsLoopback(requestHost));

    private static bool IsLoopback(string host)
        => string.Equals(host, "localhost", StringComparison.OrdinalIgnoreCase)
            || host == "127.0.0.1"
            || host == "::1";
}

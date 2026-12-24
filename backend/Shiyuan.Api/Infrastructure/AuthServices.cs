using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Infrastructure;

public class PasswordService
{
    private const string HashPrefix = "pbkdf2-sha256";
    private const int Iterations = 600_000;
    private const int SaltBytes = 16;
    private const int HashBytes = 32;

    private static readonly string DummyHash =
        $"{HashPrefix}${Iterations}${Convert.ToBase64String(RandomNumberGenerator.GetBytes(SaltBytes))}${Convert.ToBase64String(RandomNumberGenerator.GetBytes(HashBytes))}";

    public string Hash(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltBytes);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, Iterations, HashAlgorithmName.SHA256, HashBytes);
        return $"{HashPrefix}${Iterations}${Convert.ToBase64String(salt)}${Convert.ToBase64String(hash)}";
    }

    public bool Verify(string password, string storedHash)
    {
        if (!TryParse(storedHash, out var iterations, out var salt, out var expected))
        {
            return false;
        }

        var actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, iterations, HashAlgorithmName.SHA256, expected.Length);
        return CryptographicOperations.FixedTimeEquals(expected, actual);
    }

    /// <summary>
    /// Existing users keep the old 100k iteration format until their next
    /// successful password login; the login flow then upgrades the hash.
    /// </summary>
    public bool NeedsRehash(string storedHash)
        => !storedHash.StartsWith($"{HashPrefix}${Iterations}$", StringComparison.Ordinal);

    /// <summary>
    /// Performs the same PBKDF2 work as a real verification for unknown or
    /// disabled accounts so response timing does not reveal account existence.
    /// </summary>
    public void VerifyDummy(string password) => Verify(password, DummyHash);

    private static bool TryParse(string storedHash, out int iterations, out byte[] salt, out byte[] expected)
    {
        iterations = 0;
        salt = [];
        expected = [];
        try
        {
            var parts = storedHash.Split('$');
            if (parts.Length == 4
                && string.Equals(parts[0], HashPrefix, StringComparison.Ordinal)
                && int.TryParse(parts[1], out iterations)
                && iterations is >= 100_000 and <= 2_000_000)
            {
                salt = Convert.FromBase64String(parts[2]);
                expected = Convert.FromBase64String(parts[3]);
                return salt.Length > 0 && expected.Length > 0;
            }

            // Legacy format written before hash versioning.
            var legacy = storedHash.Split('.');
            if (legacy.Length != 2)
            {
                return false;
            }
            iterations = 100_000;
            salt = Convert.FromBase64String(legacy[0]);
            expected = Convert.FromBase64String(legacy[1]);
            return salt.Length > 0 && expected.Length > 0;
        }
        catch (FormatException)
        {
            return false;
        }
    }
}

public static class AuthCookies
{
    public const string UserCookie = "shiyuan_user_auth";
    public const string AdminCookie = "shiyuan_admin_auth";
    public const string UserRefreshCookie = "shiyuan_user_refresh";
    public const string AdminRefreshCookie = "shiyuan_admin_refresh";
    public const string CookiePath = "/api";
    public const string RefreshCookiePath = "/api/auth";
    public static readonly TimeSpan AccessTokenLifetime = TimeSpan.FromMinutes(30);
    public static readonly TimeSpan RefreshTokenLifetime = TimeSpan.FromDays(30);
    public static readonly TimeSpan AdminRefreshTokenLifetime = TimeSpan.FromDays(7);
    public static readonly TimeSpan AdminIdleTimeout = TimeSpan.FromHours(24);

    /// <summary>Set when TLS is terminated by a trusted edge and the inner hop is HTTP.</summary>
    public static bool ForceSecure { get; set; }

    public static void Append(HttpContext context, string token, bool adminPortal, TimeSpan? maxAge = null)
    {
        context.Response.Cookies.Append(
            adminPortal ? AdminCookie : UserCookie,
            token,
            CreateOptions(context, maxAge ?? AccessTokenLifetime));
    }

    public static void AppendRefresh(HttpContext context, string token, bool adminPortal)
    {
        context.Response.Cookies.Append(
            adminPortal ? AdminRefreshCookie : UserRefreshCookie,
            token,
            CreateOptions(context, RefreshTokenLifetime, RefreshCookiePath));
    }

    public static void Clear(HttpContext context, string? scope = null)
    {
        var normalizedScope = scope?.Trim().ToLowerInvariant();
        var clearUser = string.IsNullOrEmpty(normalizedScope) || normalizedScope == "user";
        var clearAdmin = string.IsNullOrEmpty(normalizedScope) || normalizedScope == "admin";
        if (clearUser)
        {
            context.Response.Cookies.Delete(UserCookie, CreateOptions(context, null));
            context.Response.Cookies.Delete(UserRefreshCookie, CreateOptions(context, null, RefreshCookiePath));
        }
        if (clearAdmin)
        {
            context.Response.Cookies.Delete(AdminCookie, CreateOptions(context, null));
            context.Response.Cookies.Delete(AdminRefreshCookie, CreateOptions(context, null, RefreshCookiePath));
        }
    }

    private static CookieOptions CreateOptions(HttpContext context, TimeSpan? maxAge, string path = CookiePath) => new()
    {
        HttpOnly = true,
        Secure = context.Request.IsHttps || ForceSecure,
        SameSite = SameSiteMode.Lax,
        Path = path,
        IsEssential = true,
        MaxAge = maxAge
    };
}

public class JwtTokenService(JwtKeyRing keyRing)
{
    public string CreateToken(User user, IEnumerable<string>? permissions = null, bool adminPortalVerified = false, int? sessionId = null)
    {
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),
            new(JwtRegisteredClaimNames.Iat, DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(), ClaimValueTypes.Integer64),
            new(ClaimTypes.Name, user.Name),
            new(ClaimTypes.Role, user.Role.ToString()),
            new("token_version", user.TokenVersion.ToString())
        };

        if (adminPortalVerified)
        {
            claims.Add(new Claim("admin_portal", "true"));
            // Page-config audit uses the operator email. Keep it on admin
            // tokens only; a normal user's bearer token must not carry an
            // email address that could be read if the token leaks.
            claims.Add(new Claim(JwtRegisteredClaimNames.Email, user.Email));
        }

        if (sessionId.HasValue)
        {
            claims.Add(new Claim("sid", sessionId.Value.ToString()));
        }

        foreach (var permission in permissions ?? Array.Empty<string>())
        {
            claims.Add(new Claim("admin_permission", permission));
        }

        var credentials = new SigningCredentials(keyRing.Primary.ToSecurityKey(), SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(
            claims: claims,
            expires: DateTime.UtcNow.Add(AuthCookies.AccessTokenLifetime),
            signingCredentials: credentials);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}

public static class ClaimsPrincipalExtensions
{
    public static int GetUserId(this ClaimsPrincipal user)
        => int.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue(JwtRegisteredClaimNames.Sub), out var id) ? id : 0;

    public static bool IsAdmin(this ClaimsPrincipal user)
        => string.Equals(user.FindFirstValue(ClaimTypes.Role), UserRole.Admin.ToString(), StringComparison.OrdinalIgnoreCase);
}

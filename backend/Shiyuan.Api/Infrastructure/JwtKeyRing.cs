using System.Text;
using System.Text.Json;
using Microsoft.IdentityModel.Tokens;

namespace Shiyuan.Api.Infrastructure;

/// <summary>
/// One signing key in the rotation ring. Only the primary key signs new
/// tokens; every key can still verify tokens carrying its <c>kid</c>.
/// </summary>
public sealed record JwtSigningKey(string Kid, string Key, bool Active)
{
    public SymmetricSecurityKey ToSecurityKey()
        => new(Encoding.UTF8.GetBytes(Key)) { KeyId = Kid };
}

/// <summary>
/// Parses the JWT key ring from <c>Jwt:KeysJson</c> (or the
/// <c>JWT_KEYS_JSON</c> environment variable) while keeping the legacy
/// <c>Jwt:Key</c> setting working.
/// </summary>
public sealed class JwtKeyRing
{
    private const int MinimumKeyBytes = 32;

    private JwtKeyRing(IReadOnlyList<JwtSigningKey> keys, JwtSigningKey primary)
    {
        Keys = keys;
        Primary = primary;
    }

    public IReadOnlyList<JwtSigningKey> Keys { get; }

    public JwtSigningKey Primary { get; }

    public IReadOnlyList<SecurityKey> SecurityKeys
        => Keys.Select(key => (SecurityKey)key.ToSecurityKey()).ToList();

    public static JwtKeyRing FromConfiguration(IConfiguration configuration, IHostEnvironment environment)
    {
        var json = configuration["Jwt:KeysJson"];
        if (string.IsNullOrWhiteSpace(json))
        {
            json = Environment.GetEnvironmentVariable("JWT_KEYS_JSON");
        }

        if (!string.IsNullOrWhiteSpace(json))
        {
            return Parse(json, environment);
        }

        var legacy = configuration["Jwt:Key"];
        if (string.IsNullOrWhiteSpace(legacy))
        {
            if (environment.IsDevelopment() || environment.IsEnvironment("Testing"))
            {
                legacy = "shiyuan-local-development-key-change-me";
            }
            else
            {
                throw new InvalidOperationException(
                    "Jwt:Key or Jwt:KeysJson must be configured in non-development environments.");
            }
        }

        return Create([new JwtSigningKey("legacy", legacy.Trim(), true)]);
    }

    private static JwtKeyRing Parse(string json, IHostEnvironment environment)
    {
        List<JwtKeyEntry> entries;
        try
        {
            using var document = JsonDocument.Parse(json);
            var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
            entries = document.RootElement.ValueKind == JsonValueKind.Array
                ? JsonSerializer.Deserialize<List<JwtKeyEntry>>(json, options) ?? []
                : document.RootElement.TryGetProperty("keys", out var keysElement)
                    ? keysElement.Deserialize<List<JwtKeyEntry>>(options) ?? []
                    : [];
        }
        catch (JsonException exception)
        {
            throw new InvalidOperationException("Jwt:KeysJson is not valid JSON.", exception);
        }
        if (entries.Count == 0)
        {
            throw new InvalidOperationException("Jwt:KeysJson must contain at least one key.");
        }

        var keys = entries
            .Where(entry => !string.IsNullOrWhiteSpace(entry.Key))
            .Select(entry => new JwtSigningKey(
                string.IsNullOrWhiteSpace(entry.Kid) ? $"key-{Guid.NewGuid():N}" : entry.Kid.Trim(),
                entry.Key!.Trim(),
                entry.Active))
            .ToList();

        if (keys.Count == 0)
        {
            throw new InvalidOperationException("Jwt:KeysJson does not contain a usable key.");
        }

        if (keys.Select(key => key.Kid).Distinct(StringComparer.Ordinal).Count() != keys.Count)
        {
            throw new InvalidOperationException("Jwt:KeysJson contains duplicate kid values.");
        }

        return Create(keys, environment);
    }

    private static JwtKeyRing Create(IReadOnlyList<JwtSigningKey> keys, IHostEnvironment? environment = null)
    {
        foreach (var key in keys)
        {
            if (Encoding.UTF8.GetByteCount(key.Key) < MinimumKeyBytes)
            {
                throw new InvalidOperationException(
                    $"JWT key '{key.Kid}' must be at least {MinimumKeyBytes} bytes.");
            }
        }

        var active = keys.FirstOrDefault(key => key.Active);
        if (active is null && keys.Count == 1)
        {
            active = keys[0];
        }
        if (active is null && environment is not null
            && !environment.IsDevelopment()
            && !environment.IsEnvironment("Testing"))
        {
            throw new InvalidOperationException("Jwt:KeysJson must mark exactly one key as active.");
        }

        active ??= keys[0];
        return new JwtKeyRing(keys, active);
    }

    private sealed class JwtKeyFile
    {
        public List<JwtKeyEntry>? Keys { get; set; }
    }

    private sealed class JwtKeyEntry
    {
        public string? Kid { get; set; }
        public string? Key { get; set; }
        public bool Active { get; set; }
    }
}

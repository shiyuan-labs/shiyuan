namespace Shiyuan.Api.Infrastructure;

/// <summary>
/// Loads Docker Compose file secrets through the conventional <c>NAME_FILE</c>
/// environment variables. This keeps passwords out of the compose environment
/// and out of <c>.env</c> files while remaining compatible with plain
/// environment variables for local development and the existing stacks.
/// </summary>
public static class SecretFileLoader
{
    private static readonly (string FileVariable, string ConfigurationKey)[] Mappings =
    [
        ("JWT_KEY_FILE", "Jwt:Key"),
        ("JWT_KEYS_JSON_FILE", "Jwt:KeysJson"),
        ("SECRET_ENCRYPTION_KEY_FILE", "Security:SecretEncryptionKey"),
        ("SECRET_ENCRYPTION_KEY_PREVIOUS_FILE", "Security:SecretEncryptionKeyPrevious"),
        ("POSTGRES_PASSWORD_FILE", "Database:Password"),
        ("REDIS_PASSWORD_FILE", "Redis:Password"),
        ("SEED_ADMIN_PASSWORD_FILE", "Seed:AdminPassword"),
        ("SEED_ADMIN_TWO_FACTOR_CODE_FILE", "Seed:AdminTwoFactorCode"),
        ("OPS_ALERT_TOKEN_FILE", "Security:OpsAlertToken")
    ];

    public static Dictionary<string, string?> Load(IConfiguration configuration)
    {
        var values = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);
        foreach (var (fileVariable, configurationKey) in Mappings)
        {
            var path = configuration[fileVariable]
                ?? Environment.GetEnvironmentVariable(fileVariable);
            if (string.IsNullOrWhiteSpace(path))
            {
                continue;
            }

            if (!File.Exists(path))
            {
                throw new InvalidOperationException(
                    $"{fileVariable} points to a missing secret file: {path}");
            }

            values[configurationKey] = File.ReadAllText(path).Trim();
        }

        return values;
    }
}

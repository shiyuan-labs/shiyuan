using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Verification;

/// <summary>
/// Creates the first database-backed relay pool from the environment configuration.
/// Existing rows are never overwritten so admin edits and deletions survive restarts.
/// </summary>
public static class EmailRelaySeedData
{
    public static void Initialize(AppDbContext db, SmtpVerificationOptions smtp)
    {
        var now = DateTime.UtcNow;
        var configured = BuildProviders(smtp, now);
        if (configured.Count == 0)
        {
            return;
        }

        var existing = db.EmailRelayProviders.ToList();
        if (existing.Count == 0)
        {
            db.EmailRelayProviders.AddRange(configured);
            db.SaveChanges();
            return;
        }

        // Do not overwrite admin edits. Only fill an existing provider that
        // still has no secret, so a newly supplied credential can be rolled
        // out by updating the secret file and restarting the API.
        var changed = false;
        foreach (var candidate in configured)
        {
            var provider = existing.FirstOrDefault(item =>
                string.Equals(item.Name, candidate.Name, StringComparison.OrdinalIgnoreCase));
            if (provider is null
                || !string.IsNullOrWhiteSpace(provider.Password)
                || !string.IsNullOrWhiteSpace(provider.ApiToken)
                || (string.IsNullOrWhiteSpace(candidate.Password) && string.IsNullOrWhiteSpace(candidate.ApiToken)))
            {
                continue;
            }

            provider.Mode = candidate.Mode;
            provider.IsEnabled = candidate.IsEnabled;
            provider.Host = candidate.Host;
            provider.Port = candidate.Port;
            provider.Security = candidate.Security;
            provider.Username = candidate.Username;
            provider.Password = candidate.Password;
            provider.ApiToken = candidate.ApiToken;
            provider.Endpoint = candidate.Endpoint;
            provider.FromAddress = candidate.FromAddress;
            provider.FromName = candidate.FromName;
            provider.DailyLimit = candidate.DailyLimit;
            provider.UpdatedAt = now;
            changed = true;
        }

        if (changed)
        {
            db.SaveChanges();
        }
    }

    private static List<EmailRelayProvider> BuildProviders(SmtpVerificationOptions smtp, DateTime now)
        => smtp.Providers
            .Where(provider => !string.IsNullOrWhiteSpace(provider.Name))
            .Select(provider => new EmailRelayProvider
            {
                Name = provider.Name.Trim(),
                Mode = NormalizeMode(provider.Mode),
                IsEnabled = provider.Enabled,
                Host = provider.Host.Trim(),
                Port = provider.Port > 0 ? provider.Port : 587,
                Security = string.IsNullOrWhiteSpace(provider.Security) ? "starttls" : provider.Security.Trim(),
                Username = provider.Username.Trim(),
                Password = provider.Password,
                ApiToken = provider.ApiToken,
                Endpoint = string.IsNullOrWhiteSpace(provider.Endpoint) ? "https://send.api.mailtrap.io/api/send" : provider.Endpoint.Trim(),
                FromAddress = FirstNonEmpty(provider.FromAddress, smtp.FromAddress),
                FromName = FirstNonEmpty(provider.FromName, smtp.FromName),
                DailyLimit = Math.Max(0, provider.DailyLimit),
                CreatedAt = now,
                UpdatedAt = now
            })
            .ToList();

    private static string NormalizeMode(string? mode)
        => string.Equals(mode?.Trim(), "MailtrapApi", StringComparison.OrdinalIgnoreCase)
            ? "MailtrapApi"
            : string.Equals(mode?.Trim(), "ResendApi", StringComparison.OrdinalIgnoreCase)
                ? "ResendApi"
                : "Smtp";

    private static string FirstNonEmpty(params string?[] values)
        => values.FirstOrDefault(value => !string.IsNullOrWhiteSpace(value))?.Trim() ?? string.Empty;
}

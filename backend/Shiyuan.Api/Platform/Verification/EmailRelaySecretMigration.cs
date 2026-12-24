using Shiyuan.Api.Data;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Platform.Verification;

public static class EmailRelaySecretMigration
{
    public static void Initialize(AppDbContext db, SecretProtector secrets)
    {
        var changed = false;
        foreach (var provider in db.EmailRelayProviders)
        {
            var password = secrets.RotateIfNeeded(provider.Password);
            var apiToken = secrets.RotateIfNeeded(provider.ApiToken);
            if (!string.Equals(password, provider.Password, StringComparison.Ordinal))
            {
                provider.Password = password;
                changed = true;
            }
            if (!string.Equals(apiToken, provider.ApiToken, StringComparison.Ordinal))
            {
                provider.ApiToken = apiToken;
                changed = true;
            }
        }

        if (changed)
        {
            db.SaveChanges();
        }
    }
}

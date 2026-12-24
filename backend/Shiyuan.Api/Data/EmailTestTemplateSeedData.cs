using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Verification;

namespace Shiyuan.Api.Data;

public static class EmailTestTemplateSeedData
{
    public static void Initialize(AppDbContext db)
    {
        if (db.EmailTestTemplateSettings.Any())
        {
            return;
        }

        db.EmailTestTemplateSettings.Add(new EmailTestTemplateSettings
        {
            Subject = EmailRelayTestTemplate.DefaultSubject,
            Body = EmailRelayTestTemplate.DefaultBody,
            UpdatedAt = DateTime.UtcNow
        });
        db.SaveChanges();
    }
}

using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Resources;

public static partial class ResourceSlugService
{
    private static readonly Regex InvalidSlugChars = new(@"[^\p{L}\p{N}]+", RegexOptions.Compiled);

    public static bool IsUuidLike(string? value)
        => Guid.TryParse(value, out _);

    public static string FromTitle(string title, int maxLength = 72)
    {
        var normalized = (title ?? string.Empty).Normalize(NormalizationForm.FormC).Trim().ToLowerInvariant();
        var slug = InvalidSlugChars.Replace(normalized, "-").Trim('-');
        if (slug.Length > maxLength) slug = slug[..maxLength].Trim('-');
        return string.IsNullOrWhiteSpace(slug) ? "resource" : slug;
    }

    /// <summary>
    /// Replaces UUID resource slugs with readable title slugs and records the
    /// old URL as an alias. Existing manual slugs are left untouched.
    /// </summary>
    public static async Task<int> BackfillAsync(AppDbContext db, CancellationToken cancellationToken = default)
    {
        var resources = await db.Resources.ToListAsync(cancellationToken);
        var used = new HashSet<string>(
            resources.Select(x => x.Slug)
                .Concat(await db.ResourceSlugAliases.Select(x => x.Slug).ToListAsync(cancellationToken)),
            StringComparer.OrdinalIgnoreCase);

        var changed = 0;
        foreach (var resource in resources.Where(x => IsUuidLike(x.Slug)))
        {
            var previousSlug = resource.Slug;
            var baseSlug = FromTitle(resource.Title);
            var candidate = baseSlug;
            if (used.Contains(candidate)) candidate = $"{baseSlug}-{resource.Id}";
            var suffix = 2;
            while (used.Contains(candidate)) candidate = $"{baseSlug}-{resource.Id}-{suffix++}";

            resource.Slug = candidate;
            used.Add(candidate);
            if (!await db.ResourceSlugAliases.AnyAsync(x => x.Slug == previousSlug, cancellationToken))
            {
                db.ResourceSlugAliases.Add(new ResourceSlugAlias
                {
                    ResourceItemId = resource.Id,
                    Slug = previousSlug
                });
            }
            changed += 1;
        }

        if (changed > 0) await db.SaveChangesAsync(cancellationToken);
        return changed;
    }
}

using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Net.Mail;
using System.Text;
using System.Text.Json;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void ApplyResource(ResourceItem resource, AdminUpsertResourceRequest request)
    {
        resource.Title = request.Title.Trim();
        resource.Slug = request.Slug.Trim();
        resource.Summary = request.Summary.Trim();
        resource.Description = request.Description.Trim();
        resource.CoverImage = request.CoverImage.Trim();
        resource.CategoryId = request.CategoryId;
        resource.Price = request.Price;
        resource.MemberPrice = request.MemberPrice;
        resource.IsFeatured = request.IsFeatured;
        resource.VipIncluded = request.VipIncluded;
        resource.DemoUrl = request.DemoUrl.Trim();
        resource.PanUrl = request.PanUrl.Trim();
        resource.ExtractionCode = request.ExtractionCode.Trim();
        resource.Tags = request.Tags.Trim();
        if (request.Version is not null) resource.Version = request.Version.Trim();
        if (request.FileList is not null) resource.FileList = request.FileList.Trim();
        if (request.Compatibility is not null) resource.Compatibility = request.Compatibility.Trim();
        if (request.Changelog is not null) resource.Changelog = request.Changelog.Trim();
        if (request.PreviewImages is not null) resource.PreviewImages = request.PreviewImages.Trim();
        if (request.SeoTitle is not null) resource.SeoTitle = request.SeoTitle.Trim();
        if (request.SeoDescription is not null) resource.SeoDescription = request.SeoDescription.Trim();
        if (request.FocusKeyword is not null) resource.FocusKeyword = request.FocusKeyword.Trim();
        if (request.FaqItems is not null) resource.FaqJson = SerializeResourceFaq(request.FaqItems);
        if (request.InventoryCapacity.HasValue) resource.InventoryCapacity = request.InventoryCapacity.Value;
        if (request.DeliveryExpireDays.HasValue) resource.DeliveryExpireDays = request.DeliveryExpireDays.Value;
        if (request.DeliveryMaxOpenCount.HasValue) resource.DeliveryMaxOpenCount = request.DeliveryMaxOpenCount.Value;
        if (request.DeliveryWatermarkText is not null) resource.DeliveryWatermarkText = request.DeliveryWatermarkText.Trim();
        if (request.PublishedAt.HasValue)
        {
            resource.PublishedAt = NormalizeUtc(request.PublishedAt.Value);
        }
        else if (resource.Id == 0)
        {
            resource.PublishedAt = DateTime.UtcNow;
        }
        resource.UpdatedAt = DateTime.UtcNow;
    }

    private static DateTime NormalizeUtc(DateTime value) => value.Kind switch
    {
        DateTimeKind.Utc => value,
        DateTimeKind.Local => value.ToUniversalTime(),
        _ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
    };

    private static void ApplyCategory(Category category, AdminUpsertCategoryRequest request)
    {
        category.Name = request.Name.Trim();
        category.Slug = request.Slug.Trim();
        category.Description = request.Description.Trim();
        category.Icon = request.Icon.Trim();
        category.AccentColor = request.AccentColor.Trim();
    }

    private static (bool Success, string? ErrorMessage) ValidateMembershipPlanRequest(AdminUpsertMembershipPlanRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.Slug))
            return (false, "会员套餐名称和 slug 不能为空");
        if (request.Price < 0)
            return (false, "会员套餐价格不能小于 0");
        if (!request.IsLifetime && request.DurationDays <= 0)
            return (false, "会员时长必须大于 0 天");
        var maxRate = request.IsLifetime ? 0.40m : request.DurationDays <= 7 ? 0.15m : request.DurationDays <= 31 ? 0.25m : 0.40m;
        if (request.DiscountRate < 0m || request.DiscountRate > maxRate)
            return (false, $"折扣力度需在 0 ~ {maxRate:0.##} 之间（0 表示不打折）");
        return (true, null);
    }

    private static void ApplyMembershipPlan(MembershipPlan plan, AdminUpsertMembershipPlanRequest request)
    {
        plan.Name = request.Name.Trim();
        plan.Slug = request.Slug.Trim();
        plan.DurationDays = request.IsLifetime ? 0 : request.DurationDays;
        plan.Price = request.Price;
        plan.DiscountRate = request.DiscountRate;
        plan.Description = request.Description.Trim();
        plan.IsLifetime = request.IsLifetime;
        plan.Badge = request.Badge.Trim();
    }

    private static (bool Success, string? ErrorMessage) ValidateAdminRoleRequest(AdminUpsertAdminRoleRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.Code))
            return (false, "岗位名称和编码不能为空");
        if (request.MenuPermissions is null || request.MenuPermissions.Length == 0)
            return (false, "请至少选择一个菜单权限");
        return (true, null);
    }

    private static (bool Success, string? ErrorMessage) ValidateOrganizationRequest(AdminUpsertOrganizationRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.Code))
            return (false, "组织名称和编码不能为空");
        return (true, null);
    }

    private static async Task<(bool Success, string? ErrorMessage)> ValidateDepartmentRequestAsync(AppDbContext db, AdminUpsertDepartmentRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.Code))
            return (false, "部门名称和编码不能为空");
        if (!await db.Organizations.AnyAsync(x => x.Id == request.OrganizationId))
            return (false, "所属组织不存在");
        if (request.LeaderUserId.HasValue && !await db.Users.AnyAsync(x => x.Id == request.LeaderUserId.Value))
            return (false, "部门负责人不存在");
        return (true, null);
    }

    private static void ApplyAdminRole(AdminRole adminRole, AdminUpsertAdminRoleRequest request)
    {
        adminRole.Name = request.Name.Trim();
        adminRole.Code = NormalizeAdminRoleCode(request.Code);
        adminRole.Description = request.Description.Trim();
        adminRole.SortOrder = request.SortOrder;
        adminRole.IsActive = request.IsActive;
        adminRole.IsSuperAdmin = request.IsSuperAdmin;
        adminRole.MenuPermissions = string.Join(',', request.MenuPermissions.Select(permission => permission.Trim()).Where(permission => !string.IsNullOrWhiteSpace(permission)).Distinct(StringComparer.Ordinal));
    }

    private static void ApplyOrganization(Organization organization, AdminUpsertOrganizationRequest request)
    {
        organization.Name = request.Name.Trim();
        organization.Code = NormalizeOrganizationCode(request.Code);
        organization.Description = request.Description.Trim();
        organization.SortOrder = request.SortOrder;
        organization.IsActive = request.IsActive;
    }

    private static void ApplyDepartment(Department department, AdminUpsertDepartmentRequest request)
    {
        department.OrganizationId = request.OrganizationId;
        department.Name = request.Name.Trim();
        department.Code = NormalizeDepartmentCode(request.Code);
        department.Description = request.Description.Trim();
        department.SortOrder = request.SortOrder;
        department.IsActive = request.IsActive;
        department.LeaderUserId = request.LeaderUserId;
    }

    private static (bool Success, string? ErrorMessage) ValidateMediaAssetRequest(AdminUpsertMediaAssetRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.FileUrl))
            return (false, "素材名称和文件地址不能为空");
        if (!Enum.TryParse<MediaAssetType>(request.Type, true, out _))
            return (false, "素材类型无效");
        if (request.SortOrder < 0)
            return (false, "素材排序不能小于 0");
        return (true, null);
    }

    private static void ApplyMediaAsset(MediaAsset asset, AdminUpsertMediaAssetRequest request)
    {
        Enum.TryParse<MediaAssetType>(request.Type, true, out var mediaAssetType);
        asset.Name = request.Name.Trim();
        asset.Type = mediaAssetType;
        asset.FileUrl = request.FileUrl.Trim();
        asset.ThumbnailUrl = request.ThumbnailUrl.Trim();
        asset.AltText = request.AltText.Trim();
        asset.UsageTag = request.UsageTag.Trim();
        asset.SortOrder = request.SortOrder;
        asset.IsActive = request.IsActive;
        asset.UpdatedAt = DateTime.UtcNow;
    }

    private static (bool Success, string? ErrorMessage, OrderType? ApplicableOrderType) ValidateCouponRequest(AdminUpsertCouponRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
            return (false, "优惠券名称不能为空", null);
        if (!Enum.TryParse<CouponDiscountType>(request.DiscountType, true, out _))
            return (false, "优惠券类型无效", null);
        if (request.DiscountValue <= 0)
            return (false, "优惠力度必须大于 0", null);
        if (string.Equals(request.DiscountType, nameof(CouponDiscountType.Percentage), StringComparison.OrdinalIgnoreCase) && request.DiscountValue > 1)
            return (false, "折扣券数值需在 0 到 1 之间，例如 0.1 表示减免 10%", null);
        if (request.MinimumOrderAmount < 0)
            return (false, "最低订单金额不能小于 0", null);
        if (request.TotalQuantity < 0)
            return (false, "发放总量不能小于 0", null);
        if (request.PerUserLimit < 0)
            return (false, "每人限用次数不能小于 0", null);
        if (request.StartsAt.HasValue && request.ExpiresAt.HasValue && request.StartsAt >= request.ExpiresAt)
            return (false, "优惠券结束时间必须晚于开始时间", null);

        var applicableOrderType = ParseOrderTypeOrNull(request.ApplicableOrderType);
        if (!string.IsNullOrWhiteSpace(request.ApplicableOrderType) && applicableOrderType is null)
            return (false, "适用订单类型无效", null);

        var resourceIds = (request.ApplicableResourceIds ?? Array.Empty<int>())
            .Where(x => x > 0)
            .Distinct()
            .ToArray();
        if (resourceIds.Length > 0 && request.ApplicableResourceId is > 0 && !resourceIds.Contains(request.ApplicableResourceId.Value))
            resourceIds = resourceIds.Append(request.ApplicableResourceId.Value).ToArray();
        if (request.ApplicableCategoryId is > 0 && resourceIds.Length > 0)
            return (false, "适用分类和指定资源只能二选一", null);
        if (applicableOrderType == OrderType.Membership && (request.ApplicableCategoryId is > 0 || resourceIds.Length > 0))
            return (false, "会员优惠券不能限定资源或分类", null);

        return (true, null, applicableOrderType);
    }

    private static async Task<string?> ValidateCouponScopeAsync(AppDbContext db, AdminUpsertCouponRequest request)
    {
        if (request.ApplicableCategoryId is > 0
            && !await db.Categories.AnyAsync(x => x.Id == request.ApplicableCategoryId.Value))
        {
            return "适用分类不存在";
        }

        var resourceIds = (request.ApplicableResourceIds ?? Array.Empty<int>())
            .Where(x => x > 0)
            .Distinct()
            .ToArray();
        if (resourceIds.Length > 0)
        {
            var existing = await db.Resources.CountAsync(x => resourceIds.Contains(x.Id));
            if (existing != resourceIds.Length) return "部分适用资源不存在";
        }

        return null;
    }

    private static void ApplyCoupon(Coupon coupon, AdminUpsertCouponRequest request, OrderType? applicableOrderType, string code)
    {
        Enum.TryParse<CouponDiscountType>(request.DiscountType, true, out var discountType);
        var resourceIds = (request.ApplicableResourceIds ?? Array.Empty<int>())
            .Where(x => x > 0)
            .Distinct()
            .OrderBy(x => x)
            .ToArray();
        if (request.ApplicableCategoryId is > 0)
        {
            resourceIds = Array.Empty<int>();
        }
        else if (resourceIds.Length == 0 && request.ApplicableResourceId is > 0)
        {
            resourceIds = [request.ApplicableResourceId.Value];
        }

        coupon.Name = request.Name.Trim();
        coupon.Code = code;
        coupon.DiscountType = discountType;
        coupon.DiscountValue = request.DiscountValue;
        coupon.MinimumOrderAmount = request.MinimumOrderAmount;
        coupon.ApplicableOrderType = applicableOrderType;
        coupon.ApplicableCategoryId = request.ApplicableCategoryId is > 0 ? request.ApplicableCategoryId : null;
        coupon.ApplicableResourceIds = SerializeCouponResourceIds(resourceIds);
        coupon.ApplicableResourceId = resourceIds.Length > 0 ? resourceIds[0] : null;
        coupon.StartsAt = request.StartsAt;
        coupon.ExpiresAt = request.ExpiresAt;
        coupon.TotalQuantity = request.TotalQuantity;
        coupon.PerUserLimit = request.PerUserLimit;
        coupon.IsActive = request.IsActive;
    }

    private static void ApplyBanner(Banner banner, AdminUpsertBannerRequest request)
    {
        banner.Title = request.Title.Trim();
        banner.Subtitle = request.Subtitle.Trim();
        banner.ImageUrl = request.ImageUrl.Trim();
        banner.LinkUrl = request.LinkUrl.Trim();
        banner.LinkText = request.LinkText.Trim();
        banner.Badge = request.Badge.Trim();
        banner.SortOrder = request.SortOrder;
        banner.IsActive = request.IsActive;
    }

    private static readonly string[] AllowedAdCloseModes = ["dismissible", "confirm"];
    private static readonly string[] AllowedAdReopenPolicies = ["navigation", "refresh", "session", "delay", "never"];

    private static string NormalizeAdOption(string? rawValue, string[] allowed, string fallback)
    {
        if (string.IsNullOrWhiteSpace(rawValue)) return fallback;
        return allowed.FirstOrDefault(value => string.Equals(value, rawValue.Trim(), StringComparison.OrdinalIgnoreCase)) ?? fallback;
    }

    private static readonly string[] AllowedThemeKeys = ["tech-cool", "anime"];
    private static readonly string[] AllowedHomeLayoutVariants = ["split-dashboard", "visual-story"];
    private static readonly string[] AllowedListingDensityModes = ["compact", "comfortable"];
    private static readonly string[] AllowedHeroPresentationModes = ["metric-focus", "visual-focus"];
    private static readonly string[] AllowedCardStyleModes = ["glass", "soft-illustrated"];
    private static readonly string[] AllowedNavStyleModes = ["solid-panel", "floating-panel"];
    private static readonly string[] AllowedAdminVisualDensityModes = ["compact", "balanced"];
    private static readonly string[] AllowedDecorationLevels = ["low", "medium", "high"];
    private static readonly string[] AllowedFeaturedHomeSections = ["search", "categories", "featuredResources", "campaigns", "feed"];

    private static bool IsAllowedThemePolicyValue(string value, params string[] allowedValues)
        => allowedValues.Contains(value.Trim(), StringComparer.OrdinalIgnoreCase);

    private static string NormalizeThemePolicyValue(string value, string fallback, params string[] allowedValues)
    {
        var normalized = value.Trim();
        return allowedValues.FirstOrDefault(candidate => string.Equals(candidate, normalized, StringComparison.OrdinalIgnoreCase)) ?? fallback;
    }

    private static string NormalizeFeaturedSectionOrder(string? rawValue)
    {
        var tokens = (rawValue ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(token => AllowedFeaturedHomeSections.FirstOrDefault(section => string.Equals(section, token, StringComparison.OrdinalIgnoreCase)))
            .Where(token => !string.IsNullOrWhiteSpace(token))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        foreach (var fallback in AllowedFeaturedHomeSections)
        {
            if (!tokens.Contains(fallback, StringComparer.OrdinalIgnoreCase))
            {
                tokens.Add(fallback);
            }
        }

        return string.Join(',', tokens);
    }

    private static string NormalizeHiddenHomeSections(string? rawValue)
    {
        var tokens = (rawValue ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(token => AllowedFeaturedHomeSections.FirstOrDefault(section => string.Equals(section, token, StringComparison.OrdinalIgnoreCase)))
            .Where(token => !string.IsNullOrWhiteSpace(token))
            .Distinct(StringComparer.OrdinalIgnoreCase);

        return string.Join(',', tokens!);
    }

    private static (bool Success, string? ErrorMessage) ValidateSiteSettingsRequest(AdminUpdateSiteSettingsRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.SiteName) || string.IsNullOrWhiteSpace(request.SiteTitle) || string.IsNullOrWhiteSpace(request.SiteDescription))
            return (false, "请填写完整的站点名称、站点标题和站点描述");
        if (string.IsNullOrWhiteSpace(request.HeroTitle) || string.IsNullOrWhiteSpace(request.HeroSubtitle) || string.IsNullOrWhiteSpace(request.LogoText))
            return (false, "请填写完整的首页主标题、副标题和 Logo 文案");
        if (!string.IsNullOrWhiteSpace(request.CanonicalBaseUrl) && !Uri.TryCreate(request.CanonicalBaseUrl.Trim(), UriKind.Absolute, out _))
            return (false, "Canonical 基础地址必须是有效的绝对 URL");
        if (!string.IsNullOrWhiteSpace(request.SitemapUrl) && !Uri.TryCreate(request.SitemapUrl.Trim(), UriKind.Absolute, out _))
            return (false, "Sitemap 地址必须是有效的绝对 URL");
        if (!string.IsNullOrWhiteSpace(request.ContactEmail) && !MailAddress.TryCreate(request.ContactEmail.Trim(), out _))
            return (false, "客服邮箱格式无效");
        if (!string.IsNullOrWhiteSpace(request.CopyrightEmail) && !MailAddress.TryCreate(request.CopyrightEmail.Trim(), out _))
            return (false, "侵权投诉邮箱格式无效");
        if (!IsAllowedThemePolicyValue(request.DefaultThemeKey, AllowedThemeKeys))
            return (false, "主题预设无效");
        if (!IsAllowedThemePolicyValue(request.HomeLayoutVariant, AllowedHomeLayoutVariants))
            return (false, "首页布局模式无效");
        if (!IsAllowedThemePolicyValue(request.ListingDensityMode, AllowedListingDensityModes))
            return (false, "列表密度模式无效");
        if (!IsAllowedThemePolicyValue(request.HeroPresentationMode, AllowedHeroPresentationModes))
            return (false, "Hero 展示模式无效");
        if (!IsAllowedThemePolicyValue(request.CardStyleMode, AllowedCardStyleModes))
            return (false, "卡片风格无效");
        if (!IsAllowedThemePolicyValue(request.NavStyleMode, AllowedNavStyleModes))
            return (false, "导航风格无效");
        if (!IsAllowedThemePolicyValue(request.AdminVisualDensity, AllowedAdminVisualDensityModes))
            return (false, "后台视觉密度无效");
        if (!IsAllowedThemePolicyValue(request.DecorationLevel, AllowedDecorationLevels))
            return (false, "装饰强度无效");
        return (true, null);
    }

    private static void ApplySiteSettings(SiteSettings settings, AdminUpdateSiteSettingsRequest request)
    {
        settings.SiteName = request.SiteName.Trim();
        settings.SiteTitle = request.SiteTitle.Trim();
        settings.SiteDescription = request.SiteDescription.Trim();
        settings.SiteKeywords = request.SiteKeywords.Trim();
        settings.HeroTitle = request.HeroTitle.Trim();
        settings.HeroSubtitle = request.HeroSubtitle.Trim();
        settings.LogoText = request.LogoText.Trim();
        if (request.ContactEmail is not null) settings.ContactEmail = request.ContactEmail.Trim();
        if (request.CopyrightEmail is not null) settings.CopyrightEmail = request.CopyrightEmail.Trim();
        settings.OgImageUrl = request.OgImageUrl.Trim();
        settings.CanonicalBaseUrl = request.CanonicalBaseUrl.Trim().TrimEnd('/');
        settings.Robots = string.IsNullOrWhiteSpace(request.Robots) ? "index,follow" : request.Robots.Trim();
        settings.SitemapUrl = request.SitemapUrl.Trim();
        settings.DefaultThemeKey = NormalizeThemePolicyValue(request.DefaultThemeKey, "tech-cool", AllowedThemeKeys);
        settings.HomeLayoutVariant = NormalizeThemePolicyValue(request.HomeLayoutVariant, "split-dashboard", AllowedHomeLayoutVariants);
        settings.ListingDensityMode = NormalizeThemePolicyValue(request.ListingDensityMode, "compact", AllowedListingDensityModes);
        settings.HeroPresentationMode = NormalizeThemePolicyValue(request.HeroPresentationMode, "metric-focus", AllowedHeroPresentationModes);
        settings.CardStyleMode = NormalizeThemePolicyValue(request.CardStyleMode, "glass", AllowedCardStyleModes);
        settings.NavStyleMode = NormalizeThemePolicyValue(request.NavStyleMode, "solid-panel", AllowedNavStyleModes);
        settings.AdminVisualDensity = NormalizeThemePolicyValue(request.AdminVisualDensity, "balanced", AllowedAdminVisualDensityModes);
        settings.DecorationLevel = NormalizeThemePolicyValue(request.DecorationLevel, "medium", AllowedDecorationLevels);
        settings.FeaturedSectionOrder = NormalizeFeaturedSectionOrder(request.FeaturedSectionOrder);
        settings.HiddenHomeSections = NormalizeHiddenHomeSections(request.HiddenHomeSections);
        settings.UpdatedAt = DateTime.UtcNow;
    }

    private static bool IsSafeNoticeLink(string link)
    {
        var trimmed = link.Trim();
        if (trimmed.StartsWith('/')) return !trimmed.StartsWith("//", StringComparison.Ordinal);
        return Uri.TryCreate(trimmed, UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);
    }

    private static (bool Success, string? ErrorMessage) ValidateNoticeRequest(AdminUpsertNoticeRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Title) || string.IsNullOrWhiteSpace(request.Summary) || string.IsNullOrWhiteSpace(request.Content))
            return (false, "通知标题、摘要和正文不能为空");
        if (request.SortOrder < 0)
            return (false, "通知排序不能小于 0");
        if (!string.IsNullOrWhiteSpace(request.LinkUrl) && !IsSafeNoticeLink(request.LinkUrl))
            return (false, "通知链接必须是站内路径或 http/https 地址");
        if (!Enum.TryParse<NoticeLevel>(request.Level, true, out _))
            return (false, "通知等级无效");
        if (!string.IsNullOrWhiteSpace(request.CloseMode) && !AllowedAdCloseModes.Contains(request.CloseMode.Trim(), StringComparer.OrdinalIgnoreCase))
            return (false, "公告关闭方式不支持");
        if (!string.IsNullOrWhiteSpace(request.ConfirmText) && request.ConfirmText.Trim().Length > 20)
            return (false, "公告确认按钮文案不能超过 20 个字符");
        if (!string.IsNullOrWhiteSpace(request.ReopenPolicy) && !AllowedAdReopenPolicies.Contains(request.ReopenPolicy.Trim(), StringComparer.OrdinalIgnoreCase))
            return (false, "公告再次展示策略不支持");
        if (request.ReopenDelaySeconds < 0 || request.ReopenDelaySeconds > 2592000)
            return (false, "公告再次展示延迟必须在 0 到 30 天之间");
        return (true, null);
    }

    private static (bool Success, string? ErrorMessage) ValidateTopicPageRequest(AdminUpsertTopicPageRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Title) || string.IsNullOrWhiteSpace(request.Slug) || string.IsNullOrWhiteSpace(request.Summary))
            return (false, "专题标题、slug 和摘要不能为空");
        if (string.IsNullOrWhiteSpace(request.Content) || string.IsNullOrWhiteSpace(request.HeroTitle) || string.IsNullOrWhiteSpace(request.HeroSubtitle))
            return (false, "专题正文、主标题和副标题不能为空");
        if (request.SortOrder < 0)
            return (false, "专题排序不能小于 0");
        if (!TryNormalizeLandingPath(request.CtaLink, out _))
            return (false, "专题 CTA 必须是站内公开路径");
        return (true, null);
    }

    private static int[] ParseCampaignResourceIds(Campaign campaign)
    {
        var ids = new HashSet<int>();
        if (!string.IsNullOrWhiteSpace(campaign.TargetResourceIds))
        {
            foreach (var part in campaign.TargetResourceIds.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (int.TryParse(part, out var id) && id > 0) ids.Add(id);
            }
        }
        if (campaign.TargetResourceId is > 0) ids.Add(campaign.TargetResourceId.Value);
        return ids.OrderBy(x => x).ToArray();
    }

    private static int[] ResolveCampaignResourceIds(AdminUpsertCampaignRequest request)
    {
        var ids = (request.TargetResourceIds ?? Array.Empty<int>()).Where(x => x > 0).Distinct().OrderBy(x => x).ToList();
        if (ids.Count == 0 && request.TargetResourceId is > 0) ids.Add(request.TargetResourceId.Value);
        return ids.ToArray();
    }

    private static (bool Success, string? ErrorMessage) ValidateCampaignRequest(AdminUpsertCampaignRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Title) || string.IsNullOrWhiteSpace(request.Slug) || string.IsNullOrWhiteSpace(request.Summary))
            return (false, "活动标题、slug 和摘要不能为空");
        if (string.IsNullOrWhiteSpace(request.Placement))
            return (false, "活动投放位置不能为空");
        if (request.SortOrder < 0)
            return (false, "活动排序不能小于 0");
        if (request.EndsAt is not null && request.EndsAt <= request.StartsAt)
            return (false, "活动结束时间必须晚于开始时间");
        if (!TryNormalizeLandingPath(request.LandingPath, out _))
            return (false, "活动跳转地址必须是站内公开路径");
        if (!Enum.TryParse<CampaignActivityType>(request.ActivityType ?? nameof(CampaignActivityType.Standard), true, out var activityType))
            return (false, "活动类型无效");
        if (activityType == CampaignActivityType.GroupBuy)
        {
            var targetResourceIds = (request.TargetResourceIds ?? Array.Empty<int>())
                .Where(x => x > 0)
                .Distinct()
                .ToArray();
            if (targetResourceIds.Length == 0 && request.TargetResourceId is > 0)
                targetResourceIds = [request.TargetResourceId.Value];
            if (targetResourceIds.Length == 0)
                return (false, "拼团活动必须至少选择一个目标资源");
            if (request.GroupSize is < 2 or > 100)
                return (false, "拼团人数必须在 2 到 100 之间");
            if (request.GroupPrice is null or <= 0)
                return (false, "拼团价必须大于 0");
            if (request.GroupExpireHours is < 1 or > 720)
                return (false, "拼团有效期必须在 1 到 720 小时之间");
        }
        return (true, null);
    }

    private static async Task<(bool Success, string? ErrorMessage)> ValidateBundleRequestAsync(AppDbContext db, AdminUpsertBundleRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Title) || string.IsNullOrWhiteSpace(request.Summary))
            return (false, "组合包标题和摘要不能为空");
        if (string.IsNullOrWhiteSpace(request.Description) || string.IsNullOrWhiteSpace(request.CtaText))
            return (false, "组合包说明和 CTA 文案不能为空");
        if (request.Price <= 0 || request.MemberPrice < 0)
            return (false, "组合包价格无效");
        if (request.MemberPrice > request.Price)
            return (false, "会员价不能高于组合包售价");
        if (request.SortOrder < 0)
            return (false, "组合包排序不能小于 0");
        var resourceIds = request.ResourceIds?.Where(x => x > 0).Distinct().ToArray() ?? Array.Empty<int>();
        if (resourceIds.Length == 0)
            return (false, "请至少选择一个资源加入组合包");
        var resourceCount = await db.Resources.CountAsync(x => resourceIds.Contains(x.Id));
        if (resourceCount != resourceIds.Length)
            return (false, "组合包中存在无效资源，请重新选择");
        return (true, null);
    }

    private static (bool Success, string? ErrorMessage) ValidatePaymentChannelRequest(AdminUpsertPaymentChannelRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.Code) || string.IsNullOrWhiteSpace(request.Provider))
            return (false, "支付通道名称、编码和提供方不能为空");
        if (request.SortOrder < 0)
            return (false, "支付通道排序不能小于 0");
        if (!request.SupportsMembership && !request.SupportsResource)
            return (false, "支付通道至少要支持一种订单类型");
        return (true, null);
    }

    private static void ApplyNotice(Notice notice, AdminUpsertNoticeRequest request)
    {
        Enum.TryParse<NoticeLevel>(request.Level, true, out var level);
        notice.Title = request.Title.Trim();
        notice.Summary = request.Summary.Trim();
        notice.Content = request.Content.Trim();
        notice.LinkUrl = request.LinkUrl.Trim();
        notice.Badge = request.Badge.Trim();
        notice.Level = level;
        notice.TargetScope = (request.TargetScope ?? string.Empty).Trim().ToLowerInvariant() switch
        {
            "admin" => "Admin",
            "vip" => "Vip",
            "user" => "User",
            _ => "All"
        };
        notice.Kind = NoticeKind.Announcement;
        notice.CloseMode = NormalizeAdOption(request.CloseMode, AllowedAdCloseModes, string.IsNullOrWhiteSpace(notice.CloseMode) ? "dismissible" : notice.CloseMode);
        notice.ConfirmText = string.IsNullOrWhiteSpace(request.ConfirmText) ? (string.IsNullOrWhiteSpace(notice.ConfirmText) ? "我知道了" : notice.ConfirmText) : request.ConfirmText.Trim();
        notice.ReopenPolicy = NormalizeAdOption(request.ReopenPolicy, AllowedAdReopenPolicies, string.IsNullOrWhiteSpace(notice.ReopenPolicy) ? "navigation" : notice.ReopenPolicy);
        notice.ReopenDelaySeconds = Math.Clamp(request.ReopenDelaySeconds, 0, 2592000);
        notice.SortOrder = request.SortOrder;
        notice.IsPinned = request.IsPinned;
        notice.IsPopup = request.IsPopup;
        notice.PopupAt = request.IsPopup ? (notice.PopupAt ?? DateTime.UtcNow) : null;
        notice.IsActive = request.IsActive;
    }

    private static void ApplyTopicPage(TopicPage topic, AdminUpsertTopicPageRequest request)
    {
        topic.Title = request.Title.Trim();
        topic.Slug = request.Slug.Trim();
        topic.Summary = request.Summary.Trim();
        topic.Content = request.Content.Trim();
        topic.CoverImage = request.CoverImage.Trim();
        topic.HeroTitle = request.HeroTitle.Trim();
        topic.HeroSubtitle = request.HeroSubtitle.Trim();
        topic.Badge = request.Badge.Trim();
        topic.CtaText = request.CtaText.Trim();
        topic.CtaLink = TryNormalizeLandingPath(request.CtaLink, out var normalizedLink) ? normalizedLink : "/topics";
        topic.ResourceIds = string.Join(',', request.ResourceIds.Distinct().OrderBy(x => x));
        topic.SortOrder = request.SortOrder;
        topic.IsFeatured = request.IsFeatured;
        topic.IsActive = request.IsActive;
    }

    private static void ApplyCampaign(Campaign campaign, AdminUpsertCampaignRequest request)
    {
        campaign.Title = request.Title.Trim();
        campaign.Slug = request.Slug.Trim();
        campaign.Summary = request.Summary.Trim();
        campaign.CoverImage = request.CoverImage.Trim();
        campaign.Badge = request.Badge.Trim();
        campaign.Placement = request.Placement.Trim();
        campaign.LandingPath = TryNormalizeLandingPath(request.LandingPath, out var normalizedLink) ? normalizedLink : "/";
        campaign.TopicSlug = request.TopicSlug?.Trim() ?? string.Empty;
        campaign.StartsAt = request.StartsAt;
        campaign.EndsAt = request.EndsAt;
        campaign.ActivityType = Enum.TryParse<CampaignActivityType>(request.ActivityType ?? nameof(CampaignActivityType.Standard), true, out var activityType)
            ? activityType
            : CampaignActivityType.Standard;
        var targetResourceIds = campaign.ActivityType == CampaignActivityType.GroupBuy
            ? (request.TargetResourceIds ?? Array.Empty<int>())
                .Where(x => x > 0)
                .Distinct()
                .OrderBy(x => x)
                .ToArray()
            : Array.Empty<int>();
        if (targetResourceIds.Length == 0 && campaign.ActivityType == CampaignActivityType.GroupBuy && request.TargetResourceId is > 0)
            targetResourceIds = [request.TargetResourceId.Value];
        campaign.TargetResourceIds = string.Join(',', targetResourceIds);
        campaign.TargetResourceId = targetResourceIds.Length > 0 ? targetResourceIds[0] : null;
        campaign.GroupSize = campaign.ActivityType == CampaignActivityType.GroupBuy ? request.GroupSize : null;
        campaign.GroupPrice = campaign.ActivityType == CampaignActivityType.GroupBuy ? request.GroupPrice : null;
        campaign.GroupExpireHours = campaign.ActivityType == CampaignActivityType.GroupBuy ? request.GroupExpireHours : null;
        campaign.ActivityNote = request.ActivityNote?.Trim() ?? string.Empty;
        campaign.SortOrder = request.SortOrder;
        campaign.IsActive = request.IsActive;
    }

    private const string BundleSlugAlphabet = "abcdefghijklmnopqrstuvwxyz0123456789";

    private static string GenerateBundleSlug()
        => string.Join('-', Enumerable.Range(0, 4).Select(_ => new string(Enumerable.Range(0, 4).Select(__ => BundleSlugAlphabet[Random.Shared.Next(BundleSlugAlphabet.Length)]).ToArray())));

    private static async Task<(bool Success, string Slug, string? ErrorMessage)> ResolveBundleSlugAsync(
        AppDbContext db,
        string? requestedSlug,
        int? excludeId = null,
        string? fallbackSlug = null)
    {
        if (string.IsNullOrWhiteSpace(requestedSlug))
        {
            if (!string.IsNullOrWhiteSpace(fallbackSlug))
                return (true, fallbackSlug.Trim(), null);

            for (var attempt = 0; attempt < 20; attempt++)
            {
                var generated = GenerateBundleSlug();
                if (!await db.ResourceBundles.AnyAsync(x => x.Slug == generated))
                    return (true, generated, null);
            }

            return (false, string.Empty, "无法生成唯一组合包 slug，请重试");
        }

        var slug = requestedSlug.Trim();
        var exists = await db.ResourceBundles.AnyAsync(x => x.Slug == slug && (!excludeId.HasValue || x.Id != excludeId.Value));
        return exists
            ? (false, string.Empty, "组合包 slug 已存在")
            : (true, slug, null);
    }

    private static void ApplyBundle(ResourceBundle bundle, AdminUpsertBundleRequest request, string slug)
    {
        bundle.Title = request.Title.Trim();
        bundle.Slug = slug;
        bundle.Summary = request.Summary.Trim();
        bundle.Description = request.Description.Trim();
        bundle.CoverImage = request.CoverImage.Trim();
        bundle.Badge = request.Badge.Trim();
        bundle.CtaText = request.CtaText.Trim();
        bundle.Price = request.Price;
        bundle.MemberPrice = request.MemberPrice;
        bundle.ResourceIds = string.Join(',', request.ResourceIds.Where(x => x > 0).Distinct().OrderBy(x => x));
        bundle.SortOrder = request.SortOrder;
        bundle.CarouselSortOrder = request.CarouselSortOrder;
        bundle.IsFeatured = request.IsFeatured;
        bundle.IsActive = request.IsActive;
    }

    private static void ApplyPaymentChannel(PaymentChannel channel, AdminUpsertPaymentChannelRequest request)
    {
        channel.Name = request.Name.Trim();
        channel.Code = request.Code.Trim().ToLowerInvariant();
        channel.Provider = request.Provider.Trim();
        channel.Description = request.Description.Trim();
        channel.Badge = request.Badge.Trim();
        channel.SortOrder = request.SortOrder;
        channel.IsActive = request.IsActive;
        channel.SupportsResource = request.SupportsResource;
        channel.SupportsMembership = request.SupportsMembership;
    }

    private static void ApplyArticle(Article article, AdminUpsertArticleRequest request)
    {
        article.Title = request.Title.Trim();
        article.Slug = request.Slug.Trim();
        article.Excerpt = request.Excerpt.Trim();
        article.Content = request.Content.Trim();
        article.CoverImage = request.CoverImage.Trim();
        article.Type = ParseArticleType(request.Type);
        article.IsPinned = request.IsPinned;
        if (request.ResourceIds is not null) article.ResourceIds = request.ResourceIds.Trim();
        article.UpdatedAt = DateTime.UtcNow;
    }

    private static bool IsValidHttpUrl(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        return Uri.TryCreate(value.Trim(), UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);
    }
}

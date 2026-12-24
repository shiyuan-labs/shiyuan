using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Growth;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static object ToUserDto(User user, AdminRole? adminRole = null, Organization? organization = null, Department? department = null, bool isVip = false) => new
    {
        user.Id,
        user.Name,
        user.Email,
        user.Role,
        user.WalletBalance,
        user.CheckInCoinBalance,
        avatarUrl = user.AvatarReviewStatus == ModerationStatus.PendingReview && !string.IsNullOrWhiteSpace(user.PendingAvatarUrl)
            ? user.PendingAvatarUrl
            : user.AvatarUrl,
        avatarType = user.AvatarType.ToString(),
        avatarKey = user.AvatarKey,
        avatarFrameKey = AvatarCatalog.ResolveFrameKey(user.AvatarFrameKey, user.Level, isVip),
        avatarFrameSelectedKey = user.AvatarFrameKey,
        level = user.Level,
        experience = user.Experience,
        isVip,
        approvedAvatarUrl = user.AvatarUrl,
        pendingAvatarUrl = user.AvatarReviewStatus == ModerationStatus.PendingReview ? user.PendingAvatarUrl : null,
        avatarReviewStatus = user.AvatarReviewStatus.ToString(),
        avatarReviewReason = user.AvatarReviewReason,
        banned = user.BannedAt.HasValue,
        banReason = user.BanReason,
        violationCount = user.ViolationCount,
        user.CreatedAt,
        user.TwoFactorEnabled,
        user.LastLoginAt,
        user.LastLoginIp,
        adminRoleId = user.AdminRoleId,
        adminRoleName = adminRole?.Name,
        organizationId = user.OrganizationId,
        organizationName = organization?.Name,
        departmentId = user.DepartmentId,
        departmentName = department?.Name,
        menuPermissions = GetMenuPermissions(adminRole)
    };
    private static object ToOrganizationDto(Organization organization) => new { organization.Id, organization.Name, organization.Code, organization.Description, organization.SortOrder, organization.IsActive, organization.CreatedAt };
    private static object ToDepartmentDto(Department department, string? leaderUserName = null) => new { department.Id, department.OrganizationId, department.Name, department.Code, department.Description, department.SortOrder, department.IsActive, department.LeaderUserId, leaderUserName, department.CreatedAt };
    private static object ToAdminRoleDto(AdminRole adminRole) => new
    {
        adminRole.Id,
        adminRole.Name,
        adminRole.Code,
        adminRole.Description,
        menuPermissions = GetMenuPermissions(adminRole),
        adminRole.SortOrder,
        adminRole.IsActive,
        adminRole.IsSuperAdmin,
        adminRole.CreatedAt
    };
    private static object ToMediaAssetDto(MediaAsset asset) => new
    {
        asset.Id,
        asset.Name,
        type = asset.Type.ToString(),
        asset.FileUrl,
        asset.ThumbnailUrl,
        asset.AltText,
        asset.UsageTag,
        asset.SortOrder,
        asset.IsActive,
        asset.ContentType,
        asset.FileSize,
        format = MediaAssetFormat(asset),
        asset.CreatedAt,
        updatedAt = asset.UpdatedAt.Year < 2000 ? asset.CreatedAt : asset.UpdatedAt
    };

    private static object ToMediaAssetVersionDto(MediaAssetVersion version) => new
    {
        version.Id,
        version.MediaAssetId,
        version.FileUrl,
        version.ThumbnailUrl,
        version.ContentType,
        version.FileSize,
        format = MediaAssetFormat(version.FileUrl, version.ContentType, "FILE"),
        version.Note,
        version.CreatedAt
    };


    private static string MediaAssetFormat(MediaAsset asset)
        => MediaAssetFormat(asset.FileUrl, asset.ContentType, asset.Type.ToString());

    private static string MediaAssetFormat(string fileUrl, string? contentType, string fallback)
    {
        if (!string.IsNullOrWhiteSpace(contentType) && contentType.Contains('/'))
            return contentType.Split('/', 2)[1].ToUpperInvariant();
        var path = fileUrl.Split('?', 2)[0];
        var extension = Path.GetExtension(path).TrimStart('.').ToUpperInvariant();
        return string.IsNullOrWhiteSpace(extension) ? fallback.ToUpperInvariant() : extension;
    }
    private static object ToCategoryDto(Category category) => new { category.Id, category.Name, category.Slug, category.Description, category.Icon, category.AccentColor };
    private static object ToMembershipPlanDto(MembershipPlan plan)
    {
        return new
        {
            plan.Id,
            plan.Name,
            plan.Slug,
            plan.DurationDays,
            plan.Price,
            discountRate = NormalizeVipDiscountRate(plan),
            maxDiscountRate = GetMaxVipDiscountRate(plan),
            plan.Description,
            plan.IsLifetime,
            plan.Badge
        };
    }
    private static object ToBannerDto(Banner banner) => new { banner.Id, banner.Title, banner.Subtitle, banner.ImageUrl, banner.LinkUrl, banner.LinkText, banner.Badge, banner.SortOrder, banner.IsActive, banner.CreatedAt };
    private static object ToSiteSettingsDto(SiteSettings settings) => new
    {
        settings.Id,
        settings.SiteName,
        settings.SiteTitle,
        settings.SiteDescription,
        settings.SiteKeywords,
        settings.HeroTitle,
        settings.HeroSubtitle,
        settings.LogoText,
        settings.ContactEmail,
        settings.CopyrightEmail,
        settings.OgImageUrl,
        settings.CanonicalBaseUrl,
        settings.Robots,
        settings.SitemapUrl,
        settings.DefaultThemeKey,
        settings.HomeLayoutVariant,
        settings.ListingDensityMode,
        settings.HeroPresentationMode,
        settings.CardStyleMode,
        settings.NavStyleMode,
        settings.AdminVisualDensity,
        settings.DecorationLevel,
        settings.FeaturedSectionOrder,
        settings.HiddenHomeSections,
        settings.UpdatedAt
    };

    /// <summary>
    /// Public projection intentionally omits admin-only presentation settings.
    /// </summary>
    private static object ToPublicSiteSettingsDto(SiteSettings settings) => new
    {
        settings.Id,
        settings.SiteName,
        settings.SiteTitle,
        settings.SiteDescription,
        settings.SiteKeywords,
        settings.HeroTitle,
        settings.HeroSubtitle,
        settings.LogoText,
        settings.ContactEmail,
        settings.CopyrightEmail,
        settings.OgImageUrl,
        settings.CanonicalBaseUrl,
        settings.Robots,
        settings.SitemapUrl,
        settings.DefaultThemeKey,
        settings.FeaturedSectionOrder,
        settings.HiddenHomeSections,
        settings.UpdatedAt
    };
    private static object ToTopicDto(TopicPage topic, bool includeContent = false) => new { topic.Id, topic.Title, topic.Slug, topic.Summary, content = includeContent ? topic.Content : null, topic.CoverImage, topic.HeroTitle, topic.HeroSubtitle, topic.Badge, topic.CtaText, topic.CtaLink, resourceIds = ParseTopicResourceIds(topic.ResourceIds), topic.SortOrder, topic.IsFeatured, topic.IsActive, topic.CreatedAt };
    private static object ToCampaignDto(Campaign campaign) => new { campaign.Id, campaign.Title, campaign.Slug, campaign.Summary, campaign.CoverImage, campaign.Badge, campaign.Placement, landingPath = campaign.LandingPath, topicSlug = string.IsNullOrWhiteSpace(campaign.TopicSlug) ? null : campaign.TopicSlug, campaign.StartsAt, campaign.EndsAt, activityType = campaign.ActivityType.ToString(), campaign.TargetResourceId, targetResourceIds = ParseCampaignResourceIds(campaign), campaign.GroupSize, campaign.GroupPrice, campaign.GroupExpireHours, campaign.ActivityNote, campaign.SortOrder, campaign.IsActive, campaign.CreatedAt };
    private static object ToBundleDto(
        ResourceBundle bundle,
        bool includeDescription,
        bool purchased,
        decimal currentPrice,
        decimal savingsAmount,
        bool favorite = false,
        bool hasPurchasedResource = false,
        decimal? remainingPrice = null,
        int? remainingResourceCount = null,
        int? ownedResourceCount = null,
        int? vipFreeResourceCount = null,
        int? chargeableResourceCount = null,
        decimal? vipFreeDeductedAmount = null) => new
    {
        bundle.Id,
        bundle.Title,
        bundle.Slug,
        bundle.Summary,
        description = includeDescription ? bundle.Description : null,
        bundle.CoverImage,
        bundle.Badge,
        bundle.CtaText,
        bundle.Price,
        bundle.MemberPrice,
        currentPrice,
        resourceIds = ParseBundleResourceIds(bundle.ResourceIds),
        bundle.SortOrder,
        bundle.CarouselSortOrder,
        bundle.IsFeatured,
        bundle.IsActive,
        bundle.CreatedAt,
        purchased,
        favorite,
        hasPurchasedResource,
        remainingPrice,
        remainingResourceCount,
        ownedResourceCount,
        vipFreeResourceCount,
        chargeableResourceCount,
        vipFreeDeductedAmount,
        savingsAmount,
        includedResourceCount = ParseBundleResourceIds(bundle.ResourceIds).Length
    };

    private static object ToPaymentChannelDto(PaymentChannel channel) => new { channel.Id, channel.Name, channel.Code, channel.Provider, channel.Description, channel.Badge, channel.SortOrder, channel.IsActive, channel.SupportsResource, channel.SupportsMembership, channel.CreatedAt };
    private static object ToNoticeDto(Notice notice, bool isRead) => new { notice.Id, notice.Title, notice.Summary, notice.Content, notice.LinkUrl, notice.Badge, level = notice.Level.ToString(), kind = notice.Kind.ToString().ToLowerInvariant(), notice.CloseMode, notice.ConfirmText, notice.ReopenPolicy, notice.ReopenDelaySeconds, notice.TargetScope, notice.ProcessingStatus, notice.ProcessedBy, notice.ProcessResult, notice.ProcessedAt, notice.ReferenceType, notice.ReferenceId, notice.SortOrder, notice.IsPinned, notice.IsPopup, notice.PopupAt, notice.IsActive, notice.CreatedAt, isRead };
    private static object ToAuditLogDto(AuditLog log) => new { log.Id, log.Action, log.OperatorUserId, log.OperatorName, targetType = log.TargetType, targetId = log.TargetId, detail = log.Detail, log.IpAddress, log.CreatedAt };
    private static object ToRiskEventDto(RiskEvent riskEvent) => new { riskEvent.Id, riskEvent.EventType, riskEvent.Severity, riskEvent.Summary, status = riskEvent.Status.ToString(), detail = riskEvent.Detail, riskEvent.SourceType, riskEvent.SourceId, riskEvent.CreatedAt, riskEvent.ResolvedAt };
    private static object ToLoginSecurityUserDto(User user) => new
    {
        user.Id,
        user.Name,
        user.Email,
        role = user.Role.ToString(),
        user.TwoFactorEnabled,
        user.FailedLoginAttempts,
        user.LastLoginAt,
        user.LastLoginIp,
        user.LastFailedLoginAt,
        user.LastFailedLoginIp,
        user.LockedUntil
    };
    private static object ToCouponDto(
        Coupon coupon,
        IReadOnlyDictionary<int, string>? categoryNames = null,
        IReadOnlyDictionary<int, string>? resourceTitles = null,
        int claimedCount = 0,
        int usedCount = 0)
    {
        var resourceIds = ParseCouponResourceIds(coupon);
        return new
        {
            coupon.Id,
            coupon.Name,
            coupon.Code,
            discountType = coupon.DiscountType.ToString(),
            coupon.DiscountValue,
            discountLabel = GetCouponDiscountLabel(coupon),
            coupon.MinimumOrderAmount,
            applicableOrderType = coupon.ApplicableOrderType?.ToString(),
            applicableResourceId = coupon.ApplicableResourceId,
            applicableResourceIds = resourceIds,
            applicableCategoryId = coupon.ApplicableCategoryId,
            scopeText = BuildCouponScopeText(coupon, categoryNames ?? new Dictionary<int, string>(), resourceTitles ?? new Dictionary<int, string>()),
            coupon.StartsAt,
            coupon.ExpiresAt,
            coupon.TotalQuantity,
            coupon.PerUserLimit,
            claimedCount,
            usedCount,
            coupon.IsActive,
            coupon.CreatedAt
        };
    }
    private static object ToTicketDto(CustomerServiceTicket ticket, IReadOnlyDictionary<int, OrderLinkInfo> orderNumbers) => new
    {
        ticket.Id,
        ticket.Subject,
        category = ticket.Category.ToString(),
        priority = ticket.Priority.ToString(),
        status = ticket.Status.ToString(),
        orderNo = ticket.OrderId.HasValue && orderNumbers.TryGetValue(ticket.OrderId.Value, out var orderLink) ? orderLink.OrderNo : null,
        resourceSlug = ticket.OrderId.HasValue && orderNumbers.TryGetValue(ticket.OrderId.Value, out var ticketOrder) ? ticketOrder.ResourceSlug : null,
        resourceTitle = ticket.OrderId.HasValue && orderNumbers.TryGetValue(ticket.OrderId.Value, out var ticketResource) ? ticketResource.ResourceTitle : null,
        ticket.Content,
        ticket.AdminReply,
        ticket.Assignee,
        ticket.RefundRequestId,
        ticket.FirstRespondedAt,
        ticket.HandledAt,
        canEdit = CanEditTicket(ticket),
        canClose = ticket.Status != TicketStatus.Closed,
        slaHours = GetTicketSlaHours(ticket.Priority),
        slaDueAt = ticket.CreatedAt.AddHours(GetTicketSlaHours(ticket.Priority)),
        slaBreached = ticket.FirstRespondedAt.HasValue
            ? ticket.FirstRespondedAt.Value > ticket.CreatedAt.AddHours(GetTicketSlaHours(ticket.Priority))
            : ticket.Status != TicketStatus.Resolved && ticket.Status != TicketStatus.Closed && DateTime.UtcNow > ticket.CreatedAt.AddHours(GetTicketSlaHours(ticket.Priority)),
        ticket.CreatedAt,
        ticket.UpdatedAt,
        ticket.ResolvedAt
    };

    private static int GetTicketSlaHours(TicketPriority priority) => priority switch
    {
        TicketPriority.Urgent => 1,
        TicketPriority.High => 4,
        TicketPriority.Low => 48,
        _ => 24
    };
    private static object ToRefundDto(RefundRequest refund, IReadOnlyDictionary<int, OrderLinkInfo> orderNumbers) => new
    {
        refund.Id,
        orderNo = orderNumbers.TryGetValue(refund.OrderId, out var orderLink) ? orderLink.OrderNo : null,
        resourceSlug = orderNumbers.TryGetValue(refund.OrderId, out var refundOrder) ? refundOrder.ResourceSlug : null,
        resourceTitle = orderNumbers.TryGetValue(refund.OrderId, out var refundResource) ? refundResource.ResourceTitle : null,
        status = refund.Status.ToString(),
        refundMethod = refund.RefundMethod.ToString(),
        refund.Amount,
        refund.CheckInCoinAmount,
        refund.RefundCny,
        refund.ProviderRefundNo,
        refund.ExternalRefundedAt,
        refund.Reason,
        refund.Detail,
        refund.AdminNote,
        refund.TicketId,
        refund.CreatedAt,
        refund.UpdatedAt,
        refund.ProcessedAt
    };
    private static object ToOrderDto(
        Order order,
        IReadOnlyDictionary<int, string>? resourceSlugMap = null,
        string? userName = null,
        string? userEmail = null,
        bool includeItems = false,
        string? couponName = null,
        IReadOnlyDictionary<int, decimal>? resourceMemberPriceMap = null)
    {
        var resourceItemIds = order.Items
            .Where(x => x.ResourceItemId.HasValue)
            .Select(x => x.ResourceItemId!.Value)
            .Distinct()
            .ToList();
        var resourceSlugs = resourceItemIds
            .Select(id => resourceSlugMap is not null && resourceSlugMap.TryGetValue(id, out var slug) ? slug : null)
            .Where(x => x is not null)
            .Cast<string>()
            .ToList();
        decimal? memberPrice = null;
        if (order.Type == OrderType.Resource
            && resourceItemIds.Count == 1
            && resourceMemberPriceMap is not null
            && resourceMemberPriceMap.TryGetValue(resourceItemIds[0], out var configuredMemberPrice)
            && configuredMemberPrice > 0)
        {
            memberPrice = configuredMemberPrice;
        }

        var dto = new Dictionary<string, object?>
        {
            ["id"] = order.Id,
            ["orderNo"] = order.OrderNo,
            ["userId"] = order.UserId,
            ["title"] = order.Title,
            ["type"] = order.Type,
            ["status"] = order.Status,
            ["originalAmount"] = order.OriginalAmount,
            ["memberPrice"] = memberPrice,
            ["discountAmount"] = order.DiscountAmount,
            ["couponDiscountAmount"] = order.CouponDiscountAmount,
            ["payableAmount"] = order.PayableAmount,
            ["checkInCoinUsed"] = order.CheckInCoinUsed,
            ["couponCode"] = order.CouponCode,
            ["couponName"] = couponName,
            ["resourceSlug"] = resourceSlugs.Count > 0 ? string.Join(",", resourceSlugs) : null,
            ["resourceSlugs"] = resourceSlugs.Count > 0 ? resourceSlugs : null,
            ["clientIp"] = order.ClientIp,
            ["deviceModel"] = order.DeviceModel,
            ["deviceFingerprint"] = order.DeviceFingerprint,
            ["location"] = order.Location,
            ["locationConsent"] = order.LocationConsent,
            ["createdAt"] = order.CreatedAt,
            ["paidAt"] = order.PaidAt,
            ["items"] = includeItems
                ? order.Items.Select(item => new { item.Id, item.ResourceItemId, item.MembershipPlanId, item.SnapshotTitle, item.Price, item.Quantity })
                : null,
            ["expiresAt"] = order.Status == OrderStatus.Pending ? OrderLifecycle.GetExpiresAt(order) : (DateTime?)null,
            ["cancellable"] = order.Status == OrderStatus.Pending,
        };

        // Only admin views pass user identity. Never emit the fields (even as
        // nulls) on a user-facing order response.
        if (!string.IsNullOrWhiteSpace(userName)) dto["userName"] = userName;
        if (!string.IsNullOrWhiteSpace(userEmail)) dto["userEmail"] = userEmail;

        return dto;
    }
    private static object ToArticleDto(Article article, bool includeContent = false, bool includeInternal = false)
    {
        var dto = new Dictionary<string, object?>
        {
            ["id"] = article.Id,
            ["title"] = article.Title,
            ["slug"] = article.Slug,
            ["excerpt"] = article.Excerpt,
            ["content"] = includeContent ? article.Content : null,
            ["coverImage"] = article.CoverImage,
            ["type"] = article.Type,
            ["isPinned"] = article.IsPinned,
            ["status"] = article.Status.ToString(),
            ["seoTitle"] = article.SeoTitle,
            ["seoDescription"] = article.SeoDescription,
            ["focusKeyword"] = article.FocusKeyword,
            ["publishedAt"] = article.PublishedAt,
            ["updatedAt"] = article.UpdatedAt,
            ["createdAt"] = article.CreatedAt,
            ["resourceIds"] = ParseArticleResourceIds(article.ResourceIds)
        };
        if (includeInternal)
        {
        }
        return dto;
    }
    private static object ToResourceCardDto(
        ResourceItem resource,
        bool includeAdmin,
        bool favorite,
        int? inventoryAvailable = null,
        decimal? currentPrice = null,
        bool? vipFree = null,
        bool? consignment = null,
        bool? purchased = null)
    {
        var isConsignment = consignment ?? IsConsignment(resource);
        var (seoScore, seoIssues) = includeAdmin
            ? EvaluateResourceSeo(resource)
            : (0, Array.Empty<string>());
        return new
        {
            resource.Id,
            resource.Title,
            resource.Slug,
            resource.Summary,
            description = includeAdmin ? resource.Description : null,
            resource.CoverImage,
            resource.Price,
            resource.MemberPrice,
            currentPrice = currentPrice ?? resource.Price,
            vipFree = vipFree ?? false,
            lifetimeMemberFree = resource.VipIncluded && !isConsignment,
            consignment = isConsignment,
            purchased = purchased ?? false,
            resource.IsFeatured,
            resource.VipIncluded,
            resource.IsActive,
            resource.Views,
            resource.Sales,
            publishedAt = resource.PublishedAt,
            tags = SplitTags(resource.Tags),
            version = resource.Version,
            updatedAt = resource.UpdatedAt,
            previewImages = SplitMultiValue(resource.PreviewImages),
            inventoryCapacity = resource.InventoryCapacity,
            inventoryAvailable = inventoryAvailable ?? GetInventoryAvailable(resource),
            deliveryExpireDays = resource.DeliveryExpireDays,
            deliveryMaxOpenCount = resource.DeliveryMaxOpenCount,
            deliveryWatermarkText = resource.DeliveryWatermarkText,
            category = resource.Category is null ? null : ToCategoryDto(resource.Category),
            favorite,
            admin = includeAdmin ? new
            {
                resource.PanUrl,
                resource.ExtractionCode,
                resource.DemoUrl,
                resource.FileList,
                resource.Compatibility,
                resource.Changelog,
                resource.SeoTitle,
                resource.SeoDescription,
                resource.FocusKeyword,
                faqItems = ParseResourceFaq(resource.FaqJson),
                seoScore,
                seoIssues
            } : null
        };
    }

    private static int[] ParseArticleResourceIds(string value)
        => value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(x => int.TryParse(x, out var id) ? id : 0)
            .Where(x => x > 0)
            .Distinct()
            .ToArray();

    private static string[] SplitTags(string tags)
        => tags.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static string[] SplitMultiValue(string value)
        => value.Split(new[] { '\n', '\r', ',' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static bool NoticeMatchesScope(Notice notice, UserRole role)
    {
        return notice.TargetScope.Trim().ToLowerInvariant() switch
        {
            "admin" => role == UserRole.Admin,
            "vip" => true,
            _ => true
        };
    }

}

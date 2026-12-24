using System.ComponentModel.DataAnnotations;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Contracts;

public record CaptchaChallengeRequest([property: MaxLength(InputLimits.CaptchaScope)] string? Scope = null, [property: MaxLength(InputLimits.CaptchaAccount)] string? Account = null);
public record OpsAlertRequest(string? Severity = null, string? Summary = null, string? Detail = null);
public record RegisterRequest(
    [property: MaxLength(InputLimits.Nickname)] string Name,
    string Email,
    string Password,
    string? VerificationCode = null,
    bool AcceptedTerms = false,
    string? CaptchaChallengeId = null,
    string? CaptchaAnswer = null);
public record VerificationCodeRequest([property: MaxLength(InputLimits.Email)] string Email, [property: MaxLength(32)] string? Purpose = null);
public record ChangePasswordRequest(string CurrentPassword, string NewPassword);
public record PasswordResetConfirmRequest([property: MaxLength(InputLimits.Email)] string Email, string VerificationCode, string NewPassword);
public record DeactivateAccountRequest(string Password, bool Confirm);
public record LoginRequest(
    [property: MaxLength(InputLimits.Email)] string Email,
    string Password,
    string? SecondaryCode = null,
    string? CaptchaChallengeId = null,
    string? CaptchaAnswer = null);
public record LoginWithCodeRequest(
    string Email,
    string VerificationCode,
    string? CaptchaChallengeId = null,
    string? CaptchaAnswer = null);
public record CreateOrderRequest(
    int ResourceId,
    string? CouponCode = null,
    string? ClientRequestId = null,
    string? DeviceModel = null,
    string? DeviceFingerprint = null,
    string? Location = null,
    bool LocationConsent = false);
public record CreateMembershipOrderRequest(
    int PlanId,
    string? CouponCode = null,
    string? ClientRequestId = null,
    string? DeviceModel = null,
    string? DeviceFingerprint = null,
    string? Location = null,
    bool LocationConsent = false);
public record CreateBundleOrderRequest(
    int BundleId,
    string? CouponCode = null,
    string? ClientRequestId = null,
    string? DeviceModel = null,
    string? DeviceFingerprint = null,
    string? Location = null,
    bool LocationConsent = false);
public record UpdateOrderLocationRequest(string? Location, bool LocationConsent = false);
public record CreateCommentRequest([property: MaxLength(InputLimits.Comment)] string Content, int? Rating = null);
public record FollowUpCommentRequest([property: MaxLength(InputLimits.Comment)] string Content);
public record CreateQuestionRequest(int? ResourceId, [property: MaxLength(InputLimits.Question)] string Content);

public record CreateResourceQuestionRequest([property: MaxLength(InputLimits.Question)] string Content);
public record CreateTicketRequest([property: MaxLength(InputLimits.TicketSubject)] string Subject, string Category, string Priority, string? OrderNo, [property: MaxLength(InputLimits.TicketContent)] string Content);
public record UpdateTicketRequest([property: MaxLength(InputLimits.TicketSubject)] string Subject, [property: MaxLength(InputLimits.TicketContent)] string Content);
public record BuiltInAvatarRequest(string AvatarKey);
public record AvatarFrameRequest(string? FrameKey);
public record ReplyTicketRequest(string Content);
public record CreateRefundRequest(string OrderNo, [property: MaxLength(InputLimits.RefundReason)] string Reason, [property: MaxLength(InputLimits.RefundDetail)] string Detail);
public record ResourceFaqItem(string Question, string Answer);

public record AdminUpsertResourceRequest(
    string Title,
    string Slug,
    string Summary,
    string Description,
    string CoverImage,
    int CategoryId,
    decimal Price,
    decimal MemberPrice,
    bool IsFeatured,
    bool VipIncluded,
    string DemoUrl,
    string PanUrl,
    string ExtractionCode,
    string Tags,
    string? Version = null,
    string? FileList = null,
    string? Compatibility = null,
    string? Changelog = null,
    string? PreviewImages = null,
    int? InventoryCapacity = null,
    int? DeliveryExpireDays = null,
    int? DeliveryMaxOpenCount = null,
    string? DeliveryWatermarkText = null,
    DateTime? PublishedAt = null,
    string? SeoTitle = null,
    string? SeoDescription = null,
    string? FocusKeyword = null,
    List<ResourceFaqItem>? FaqItems = null);
public record AdminCreateMediaFolderRequest(string? Path, string Name);
public record AdminResourceStatusRequest(bool IsActive);
public record AdminBatchStatusRequest(int[] Ids, bool IsActive);
public record AdminBatchPriceRequest(int[] Ids, string Mode, decimal Value, bool IncludeMemberPrice = false);
public record AdminUpsertCategoryRequest(
    string Name,
    string Slug,
    string Description,
    string Icon,
    string AccentColor);
public record AdminUpsertMembershipPlanRequest(
    string Name,
    string Slug,
    int DurationDays,
    decimal Price,
    decimal DiscountRate,
    string Description,
    bool IsLifetime,
    string Badge);
public record AdminUpsertBannerRequest(
    string Title,
    string Subtitle,
    string ImageUrl,
    string LinkUrl,
    string LinkText,
    string Badge,
    int SortOrder,
    bool IsActive);
public record AdminUpdateSiteSettingsRequest(
    string SiteName,
    string SiteTitle,
    string SiteDescription,
    string SiteKeywords,
    string HeroTitle,
    string HeroSubtitle,
    string LogoText,
    string OgImageUrl,
    string CanonicalBaseUrl,
    string Robots,
    string SitemapUrl,
    string DefaultThemeKey,
    string HomeLayoutVariant,
    string ListingDensityMode,
    string HeroPresentationMode,
    string CardStyleMode,
    string NavStyleMode,
    string AdminVisualDensity,
    string DecorationLevel,
    string FeaturedSectionOrder,
    string HiddenHomeSections,
    string? ContactEmail = null,
    string? CopyrightEmail = null);
public record AdminUpsertTopicPageRequest(
    string Title,
    string Slug,
    string Summary,
    string Content,
    string CoverImage,
    string HeroTitle,
    string HeroSubtitle,
    string Badge,
    string CtaText,
    string CtaLink,
    int SortOrder,
    bool IsFeatured,
    bool IsActive,
    int[] ResourceIds,
    int CarouselSortOrder = 0);
public record AdminUpsertCampaignRequest(
    string Title,
    string Slug,
    string Summary,
    string CoverImage,
    string Badge,
    string Placement,
    string LandingPath,
    string? TopicSlug,
    DateTime StartsAt,
    DateTime? EndsAt,
    int SortOrder,
    bool IsActive,
    string? ActivityType = null,
    int? GroupSize = null,
    decimal? GroupPrice = null,
    int? GroupExpireHours = null,
    string? ActivityNote = null,
    int? TargetResourceId = null,
    int[]? TargetResourceIds = null);
public record CreateGroupBuyTeamRequest(int? ResourceId = null);
public record AdminUpsertBundleRequest(
    string Title,
    string Slug,
    string Summary,
    string Description,
    string CoverImage,
    string Badge,
    string CtaText,
    decimal Price,
    decimal MemberPrice,
    int SortOrder,
    bool IsFeatured,
    bool IsActive,
    int[] ResourceIds,
    int CarouselSortOrder = 0);
public record AdminUpsertPaymentChannelRequest(
    string Name,
    string Code,
    string Provider,
    string Description,
    string Badge,
    int SortOrder,
    bool IsActive,
    bool SupportsResource,
    bool SupportsMembership);
public record YipayPayRequest(string ChannelCode);
public record AdminCommentVisibilityRequest(bool Hidden, string? Reason = null);
public record AdminCommentModerationRequest(string Status, string? Reason = null);
public record AdminAvatarModerationRequest(string Status, string? Reason = null);
public record UnbanAppealRequest(string RealName, string IdCardNumber, bool AcceptedAgreement);
public record AdminReviewUnbanAppealRequest(string Status, string? Note = null);
public record AdminResolveRiskEventRequest(string Note);
public record AdminHomeCarouselOrderItem(string? Type, int Id);
public record AdminHomeCarouselOrderRequest(List<AdminHomeCarouselOrderItem>? Items);
public record AdminUpsertNoticeRequest(
    string Title,
    string Summary,
    string Content,
    string LinkUrl,
    string Badge,
    string Level,
    string TargetScope,
    int SortOrder,
    bool IsPinned,
    bool IsPopup,
    bool IsActive,
    string? CloseMode = null,
    string? ConfirmText = null,
    string? ReopenPolicy = null,
    int ReopenDelaySeconds = 1800);
public record AdminUpsertArticleRequest(
    string Title,
    string Slug,
    string Excerpt,
    string Content,
    string CoverImage,
    string Type,
    bool IsPinned,
    string? ResourceIds = null);
public record AdminUpdateUserRequest(
    string Name,
    string Role,
    string? AvatarUrl = null,
    decimal? WalletBalance = null,
    int? AdminRoleId = null,
    int? OrganizationId = null,
    int? DepartmentId = null,
    bool? IsDisabled = null);
public record AdminWalletAdjustmentRequest(
    decimal Amount,
    [property: MaxLength(InputLimits.AdminNote)] string Reason,
    [property: MaxLength(100)] string RequestId);
public record AdminRechargeRefundRequest(
    decimal Amount,
    [property: MaxLength(InputLimits.AdminNote)] string Reason,
    [property: MaxLength(100)] string RequestId,
    [property: MaxLength(100)] string? ReferenceNo = null);
public record AdminResetUserPasswordRequest(string NewPassword);
public record AdminUpsertOrganizationRequest(
    string Name,
    string Code,
    string Description,
    int SortOrder,
    bool IsActive);
public record AdminUpsertDepartmentRequest(
    int OrganizationId,
    string Name,
    string Code,
    string Description,
    int SortOrder,
    bool IsActive,
    int? LeaderUserId = null);
public record AdminUpsertAdminRoleRequest(
    string Name,
    string Code,
    string Description,
    int SortOrder,
    bool IsActive,
    bool IsSuperAdmin,
    string[] MenuPermissions);
public record AdminCropMediaAssetRequest(int X, int Y, int Width, int Height);
public record AdminUpsertMediaAssetRequest(
    string Name,
    string Type,
    string FileUrl,
    string ThumbnailUrl,
    string AltText,
    string UsageTag,
    int SortOrder,
    bool IsActive);
public record AdminReplyQuestionRequest(
    string Reply,
    bool IsPublic);
public record AdminUpdateQuestionVisibilityRequest(bool IsPublic);
public record AdminUpdateTicketRequest(
    string Status,
    string Priority,
    string Assignee,
    string AdminReply);
public record AdminReviewRefundRequest(
    string Status,
    [property: MaxLength(InputLimits.AdminNote)] string AdminNote);
public record AdminCompleteExternalRefundRequest(
    [property: MaxLength(120)] string ProviderRefundNo,
    [property: MaxLength(InputLimits.AdminNote)] string? AdminNote = null);
public record AdminFailExternalRefundRequest(
    [property: MaxLength(InputLimits.AdminNote)] string? AdminNote = null);
public record CreateRechargeOrderRequest(int PackageId);
public record AdminUpsertRechargePackageRequest(
    string Name,
    [property: MaxLength(500)] string? Description,
    [property: MaxLength(40)] string? Badge,
    decimal PayAmountCny,
    decimal BonusStars,
    [property: MaxLength(500)] string? BonusResourceIds,
    int? BonusMembershipPlanId,
    int BonusMembershipDays,
    int SortOrder,
    bool IsActive);
public record AdminQuickRefundOrderRequest(
    string? Reason = null,
    string? AdminNote = null);
public record AdminUpsertCouponRequest(
    string Name,
    string Code,
    string DiscountType,
    decimal DiscountValue,
    decimal MinimumOrderAmount,
    string? ApplicableOrderType,
    bool IsActive,
    int? ApplicableResourceId = null,
    DateTime? StartsAt = null,
    DateTime? ExpiresAt = null,
    int TotalQuantity = 0,
    int PerUserLimit = 0,
    int? ApplicableCategoryId = null,
    int[]? ApplicableResourceIds = null);
public record RedeemCouponRequest(string Code);
public record AdminUpdateSettlementRequest(string Status, string Note);
public record AdminUpdateDeliveryPolicyRequest(int InventoryCapacity, int DeliveryExpireDays, int DeliveryMaxOpenCount, string DeliveryWatermarkText);
public record AdminUpdateLoginSecurityRequest(
    bool RequireAdminTwoFactor,
    int MaxFailedAttempts,
    int LockoutMinutes,
    bool? AdminIpAllowlistEnabled = null,
    string? AdminIpAllowlistCidrs = null);
public record AdminReissueDeliveryGrantRequest(string Reason, int? RemainingOpenCount = null, int? ExtendDays = null, bool ResetReissueCount = false);
public record AdminBatchReissueDeliveryGrantsRequest(int[] Ids, string Reason);
public record AdminGrantMembershipRequest(int PlanId, int? Days = null, string? Note = null);
public record AdminExtendMembershipRequest(int Days, string? Note = null);
public record AdminCancelMembershipRequest(string? Note = null);
public record AdminEmailRelayRequest(
    string Name,
    string Mode,
    bool IsEnabled,
    string Host,
    int Port,
    string Security,
    string Username,
    string Password,
    string ApiToken,
    string Endpoint,
    string FromAddress,
    string FromName,
    int DailyLimit);
public record AdminSendEmailRelayTestRequest(
    string Recipient,
    string? Subject = null,
    string? Body = null);
public record AdminEmailRelayTestTemplateRequest(string Subject, string Body);

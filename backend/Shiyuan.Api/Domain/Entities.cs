namespace Shiyuan.Api.Domain;

public enum UserRole { User, Admin }
public enum OrderType { Resource, Membership, Recharge }
public enum OrderStatus { Pending, Paid, Cancelled, Refunded }
public enum ArticleType { Guide, Announcement }
public enum ArticleStatus { Draft, Review, Published }
public enum CampaignActivityType { Standard, GroupBuy }
public enum GroupBuyTeamStatus { Open, Success, Expired }
public enum GroupBuyMemberStatus { Paid, Refunded }
public enum CouponDiscountType { FixedAmount, Percentage }

public enum UserCouponStatus { Available, Used }
public enum NoticeLevel { Info, Warning, Success }
public enum NoticeKind { Announcement, System }
public enum TicketCategory { General, AfterSales, Refund, Delivery, License }
public enum TicketPriority { Low, Medium, High, Urgent }
public enum TicketStatus { Open, Processing, Resolved, Closed }
public enum RefundStatus { Pending, Approved, Rejected, AwaitingExternalRefund, ExternalRefunded, ExternalRefundFailed }
public enum RefundMethod { Wallet, External }
public enum MediaAssetType { Image, Video, Document, Other }
public enum WalletTransactionType { Payment, Refund, Recharge, AdminAdjustment, CheckIn, RechargeRefund }
public enum PaymentAttemptStatus { Created, Succeeded, Failed }
public enum RiskEventStatus { Open, Resolved }
public enum ModerationStatus { Approved, PendingReview, Rejected }
public enum UnbanAppealStatus { Pending, Approved, Rejected }
public enum UserAvatarType { Initials, BuiltIn, Uploaded }

public class AdminRole
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string MenuPermissions { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsSuperAdmin { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Organization
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Department
{
    public int Id { get; set; }
    public int OrganizationId { get; set; }
    public Organization? Organization { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public int? LeaderUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class UserSession
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User? User { get; set; }
    public string RefreshTokenHash { get; set; } = string.Empty;
    public int TokenVersion { get; set; }
    public bool AdminPortal { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime ExpiresAt { get; set; }
    public DateTime? RevokedAt { get; set; }
    public DateTime? LastUsedAt { get; set; }
    public string IpAddress { get; set; } = string.Empty;
    public string UserAgent { get; set; } = string.Empty;
    public string ReplacedByHash { get; set; } = string.Empty;
}

public class User
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public UserRole Role { get; set; } = UserRole.User;
    public int? AdminRoleId { get; set; }
    public AdminRole? AdminRole { get; set; }
    public int? OrganizationId { get; set; }
    public Organization? Organization { get; set; }
    public int? DepartmentId { get; set; }
    public Department? Department { get; set; }
    public decimal WalletBalance { get; set; }
    /// <summary>Check-in coins. Same purchasing power as stars, but only earned by daily check-in.</summary>
    public decimal CheckInCoinBalance { get; set; }
    public string AvatarUrl { get; set; } = string.Empty;
    public bool TwoFactorEnabled { get; set; }
    public string TwoFactorCode { get; set; } = string.Empty;
    public int FailedLoginAttempts { get; set; }
    public DateTime? LastLoginAt { get; set; }
    public string LastLoginIp { get; set; } = string.Empty;
    public string LastLoginCountry { get; set; } = string.Empty;
    public string LastLoginDevice { get; set; } = string.Empty;
    public string LastLoginUserAgent { get; set; } = string.Empty;
    public string RegistrationIp { get; set; } = string.Empty;
    public string RegistrationCountry { get; set; } = string.Empty;
    public string RegistrationDevice { get; set; } = string.Empty;
    public string RegistrationUserAgent { get; set; } = string.Empty;
    public DateTime? LastFailedLoginAt { get; set; }
    public string LastFailedLoginIp { get; set; } = string.Empty;
    public DateOnly? EmailLoginDate { get; set; }
    public int EmailLoginCount { get; set; }
    public DateTime? LockedUntil { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? TermsAcceptedAt { get; set; }
    public int TokenVersion { get; set; }
    public DateTime? DisabledAt { get; set; }
    public string PendingAvatarUrl { get; set; } = string.Empty;
    public string PendingAvatarHash { get; set; } = string.Empty;
    public ModerationStatus AvatarReviewStatus { get; set; } = ModerationStatus.Approved;
    public string AvatarReviewReason { get; set; } = string.Empty;
    public DateTime? AvatarSubmittedAt { get; set; }
    public UserAvatarType AvatarType { get; set; } = UserAvatarType.Initials;
    public string AvatarKey { get; set; } = string.Empty;
    public string AvatarFrameKey { get; set; } = string.Empty;
    public decimal Experience { get; set; }
    public int Level { get; set; } = 1;
    public int CheckInStreak { get; set; }
    public DateOnly? LastCheckInDate { get; set; }
    public int ViolationCount { get; set; }
    public DateTime? BannedAt { get; set; }
    public string BanReason { get; set; } = string.Empty;
}

public class MediaAsset
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public MediaAssetType Type { get; set; } = MediaAssetType.Image;
    public string FileUrl { get; set; } = string.Empty;
    public string ThumbnailUrl { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long FileSize { get; set; }
    public string AltText { get; set; } = string.Empty;
    public string UsageTag { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class MediaAssetVersion
{
    public int Id { get; set; }
    public int MediaAssetId { get; set; }
    public string FileUrl { get; set; } = string.Empty;
    public string ThumbnailUrl { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long FileSize { get; set; }
    public string Note { get; set; } = string.Empty;
    public int? CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Category
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string Icon { get; set; } = string.Empty;
    public string AccentColor { get; set; } = string.Empty;
}

public class ResourceItem
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string CoverImage { get; set; } = string.Empty;
    public int CategoryId { get; set; }
    public Category? Category { get; set; }
    public decimal Price { get; set; }
    public decimal MemberPrice { get; set; }
    public bool IsFeatured { get; set; }
    public bool VipIncluded { get; set; }
    public bool IsActive { get; set; } = true;
    public string DemoUrl { get; set; } = string.Empty;
    public string PanUrl { get; set; } = string.Empty;
    public string ExtractionCode { get; set; } = string.Empty;
    public string Tags { get; set; } = string.Empty;
    public string Version { get; set; } = string.Empty;
    public string FileList { get; set; } = string.Empty;
    public string Compatibility { get; set; } = string.Empty;
    public string Changelog { get; set; } = string.Empty;
    public string PreviewImages { get; set; } = string.Empty;
    public DateTime? UpdatedAt { get; set; }
    public int InventoryCapacity { get; set; } = 999;
    public int DeliveryExpireDays { get; set; } = 30;
    public int DeliveryMaxOpenCount { get; set; } = 5;
    public string DeliveryWatermarkText { get; set; } = string.Empty;
    public string SeoTitle { get; set; } = string.Empty;
    public string SeoDescription { get; set; } = string.Empty;
    public string FocusKeyword { get; set; } = string.Empty;
    /// <summary>JSON array of { question, answer } used for FAQ rendering and schema.</summary>
    public string FaqJson { get; set; } = string.Empty;
    public int Views { get; set; }
    public int Sales { get; set; }
    public DateTime PublishedAt { get; set; } = DateTime.UtcNow;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class ResourceSlugAlias
{
    public int Id { get; set; }
    public int ResourceItemId { get; set; }
    public string Slug { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Article
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string Excerpt { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public string CoverImage { get; set; } = string.Empty;
    public string ResourceIds { get; set; } = string.Empty;
    public bool IsPinned { get; set; }
    public ArticleType Type { get; set; }
    public ArticleStatus Status { get; set; } = ArticleStatus.Published;
    public string SeoTitle { get; set; } = string.Empty;
    public string SeoDescription { get; set; } = string.Empty;
    public string FocusKeyword { get; set; } = string.Empty;
    public DateTime? PublishedAt { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class TopicPage
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public string CoverImage { get; set; } = string.Empty;
    public string HeroTitle { get; set; } = string.Empty;
    public string HeroSubtitle { get; set; } = string.Empty;
    public string Badge { get; set; } = string.Empty;
    public string CtaText { get; set; } = string.Empty;
    public string CtaLink { get; set; } = string.Empty;
    public string ResourceIds { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsFeatured { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Campaign
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string CoverImage { get; set; } = string.Empty;
    public string Badge { get; set; } = string.Empty;
    public string Placement { get; set; } = "HomeHero";
    public string LandingPath { get; set; } = string.Empty;
    public string TopicSlug { get; set; } = string.Empty;
    public DateTime StartsAt { get; set; } = DateTime.UtcNow;
    public DateTime? EndsAt { get; set; }
    public CampaignActivityType ActivityType { get; set; } = CampaignActivityType.Standard;
    /// <summary>旧版单资源字段，保留用于兼容；新逻辑读取 TargetResourceIds。</summary>
    public int? TargetResourceId { get; set; }
    /// <summary>拼团活动可选资源 ID 列表，逗号分隔。</summary>
    public string TargetResourceIds { get; set; } = string.Empty;
    public int? GroupSize { get; set; }
    public decimal? GroupPrice { get; set; }
    public int? GroupExpireHours { get; set; }
    public string ActivityNote { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class GroupBuyTeam
{
    public int Id { get; set; }
    public int CampaignId { get; set; }
    public int ResourceItemId { get; set; }
    public int LeaderUserId { get; set; }
    public int RequiredSize { get; set; }
    public decimal GroupPrice { get; set; }
    public GroupBuyTeamStatus Status { get; set; } = GroupBuyTeamStatus.Open;
    public DateTime ExpiresAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }
}

public class GroupBuyMember
{
    public int Id { get; set; }
    public int CampaignId { get; set; }
    public int TeamId { get; set; }
    public int UserId { get; set; }
    public GroupBuyMemberStatus Status { get; set; } = GroupBuyMemberStatus.Paid;
    public decimal PaidAmount { get; set; }
    public long? WalletTransactionId { get; set; }
    public int? OrderId { get; set; }
    public DateTime JoinedAt { get; set; } = DateTime.UtcNow;
    public DateTime? RefundedAt { get; set; }
}

public class ResourceBundle
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string CoverImage { get; set; } = string.Empty;
    public string Badge { get; set; } = string.Empty;
    public string CtaText { get; set; } = string.Empty;
    public decimal Price { get; set; }
    public decimal MemberPrice { get; set; }
    public string ResourceIds { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public int CarouselSortOrder { get; set; }
    public bool IsFeatured { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class PaymentChannel
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Provider { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string Badge { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public bool SupportsResource { get; set; } = true;
    public bool SupportsMembership { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Notice
{
    public int Id { get; set; }
    public int? UserId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public string LinkUrl { get; set; } = string.Empty;
    public string Badge { get; set; } = string.Empty;
    public NoticeLevel Level { get; set; } = NoticeLevel.Info;
    public NoticeKind Kind { get; set; } = NoticeKind.Announcement;
    public string CloseMode { get; set; } = "dismissible";
    public string ConfirmText { get; set; } = "我知道了";
    public string ReopenPolicy { get; set; } = "navigation";
    public int ReopenDelaySeconds { get; set; } = 1800;
    public string TargetScope { get; set; } = "All";
    /// <summary>后台处理类通知的状态：None / Pending / Processed。</summary>
    public string ProcessingStatus { get; set; } = "None";
    public string ProcessedBy { get; set; } = string.Empty;
    public string ProcessResult { get; set; } = string.Empty;
    public DateTime? ProcessedAt { get; set; }
    public string ReferenceType { get; set; } = string.Empty;
    public int? ReferenceId { get; set; }
    public int SortOrder { get; set; }
    public bool IsPinned { get; set; }
    public bool IsPopup { get; set; }
    public DateTime? PopupAt { get; set; }
    public bool IsActive { get; set; } = true;
    public Guid? EventId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class UserNoticeRead
{
    public int Id { get; set; }
    public int NoticeId { get; set; }
    public int UserId { get; set; }
    public DateTime ReadAt { get; set; } = DateTime.UtcNow;
}

public class MembershipPlan
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public int DurationDays { get; set; }
    public decimal Price { get; set; }
    public decimal DiscountRate { get; set; }
    public string Description { get; set; } = string.Empty;
    public bool IsLifetime { get; set; }
    public string Badge { get; set; } = string.Empty;
}

public class MembershipSubscription
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public int MembershipPlanId { get; set; }
    /// <summary>Order that granted this subscription, when it came from a recharge package.</summary>
    public int? SourceOrderId { get; set; }
    public DateTime StartsAt { get; set; } = DateTime.UtcNow;
    public DateTime? ExpiresAt { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime? ReminderSentAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class CustomerServiceTicket
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public int? OrderId { get; set; }
    public int? RefundRequestId { get; set; }
    public string Subject { get; set; } = string.Empty;
    public TicketCategory Category { get; set; } = TicketCategory.General;
    public TicketPriority Priority { get; set; } = TicketPriority.Medium;
    public TicketStatus Status { get; set; } = TicketStatus.Open;
    public string Content { get; set; } = string.Empty;
    public string AdminReply { get; set; } = string.Empty;
    public string Assignee { get; set; } = string.Empty;
    public DateTime? FirstRespondedAt { get; set; }
    /// <summary>首次被客服回复或变更状态的时间；为空表示用户仍可编辑主题和描述。</summary>
    public DateTime? HandledAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ResolvedAt { get; set; }
}

public class TicketMessage
{
    public int Id { get; set; }
    public int TicketId { get; set; }
    public int? UserId { get; set; }
    /// <summary>User / Admin / System</summary>
    public string SenderRole { get; set; } = "User";
    public string SenderName { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class TicketStatusHistory
{
    public int Id { get; set; }
    public int TicketId { get; set; }
    public TicketStatus FromStatus { get; set; }
    public TicketStatus ToStatus { get; set; }
    /// <summary>User / Admin / System</summary>
    public string ChangedByRole { get; set; } = "User";
    public string ChangedByName { get; set; } = string.Empty;
    public string Note { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class ExperienceTransaction
{
    public long Id { get; set; }
    public int UserId { get; set; }
    public decimal Amount { get; set; }
    public decimal BalanceAfter { get; set; }
    public string Type { get; set; } = string.Empty;
    public string ReferenceType { get; set; } = string.Empty;
    public string ReferenceId { get; set; } = string.Empty;
    public string IdempotencyKey { get; set; } = string.Empty;
    public string Note { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class UserCheckIn
{
    public long Id { get; set; }
    public int UserId { get; set; }
    public DateOnly CheckInDate { get; set; }
    public int RewardStars { get; set; }
    public int BonusStars { get; set; }
    public decimal Experience { get; set; }
    public decimal BonusExperience { get; set; }
    public int Streak { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class RefundRequest
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public int OrderId { get; set; }
    public int? TicketId { get; set; }
    public RefundStatus Status { get; set; } = RefundStatus.Pending;
    public RefundMethod RefundMethod { get; set; } = RefundMethod.Wallet;
    public decimal Amount { get; set; }
    /// <summary>Check-in coin portion restored separately from the star/CNY refund.</summary>
    public decimal CheckInCoinAmount { get; set; }
    public decimal RefundCny { get; set; }
    public string ProviderRefundNo { get; set; } = string.Empty;
    public DateTime? ExternalRefundedAt { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string Detail { get; set; } = string.Empty;
    public string AdminNote { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ProcessedAt { get; set; }
}

public class Order
{
    public int Id { get; set; }
    public string OrderNo { get; set; } = string.Empty;
    public string? ClientRequestId { get; set; }
    public int UserId { get; set; }
    public OrderType Type { get; set; }
    public OrderStatus Status { get; set; } = OrderStatus.Pending;
    public decimal OriginalAmount { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal CouponDiscountAmount { get; set; }
    public decimal PayableAmount { get; set; }
    /// <summary>Number of resources obtained through the lifetime VIP free-claim quota.</summary>
    public int VipFreeResourceCount { get; set; }
    /// <summary>Check-in coins applied when the order was paid; the remainder was paid with stars/online.</summary>
    public decimal CheckInCoinUsed { get; set; }
    public string CouponCode { get; set; } = string.Empty;
    public int? UserCouponId { get; set; }
    public string Title { get; set; } = string.Empty;
    /// <summary>Recharge package used by a recharge order; null for product orders.</summary>
    public int? RechargePackageId { get; set; }
    /// <summary>JSON snapshot of the recharge package benefits at purchase time.</summary>
    public string RechargeSnapshot { get; set; } = string.Empty;
    public string ClientIp { get; set; } = string.Empty;
    public string UserAgent { get; set; } = string.Empty;
    public string DeviceModel { get; set; } = string.Empty;
    public string DeviceFingerprint { get; set; } = string.Empty;
    public string Location { get; set; } = string.Empty;
    public bool LocationConsent { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? PaidAt { get; set; }
    public List<OrderItem> Items { get; set; } = new();
}

public class Coupon
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public CouponDiscountType DiscountType { get; set; }
    public decimal DiscountValue { get; set; }
    public decimal MinimumOrderAmount { get; set; }
    public OrderType? ApplicableOrderType { get; set; }
    /// <summary>旧版单资源范围，保留用于兼容历史数据；新逻辑读取 ApplicableResourceIds。</summary>
    public int? ApplicableResourceId { get; set; }
    public int? ApplicableCategoryId { get; set; }
    /// <summary>逗号分隔的资源 ID 列表，空字符串表示不按资源限定。</summary>
    public string ApplicableResourceIds { get; set; } = string.Empty;
    public DateTime? StartsAt { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public int TotalQuantity { get; set; }
    public int PerUserLimit { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class UserCoupon
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public int CouponId { get; set; }
    public UserCouponStatus Status { get; set; } = UserCouponStatus.Available;
    public DateTime ClaimedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ExpiresAt { get; set; }
    public DateTime? UsedAt { get; set; }
    public int? UsedOrderId { get; set; }
    public string UsedOrderNo { get; set; } = string.Empty;
}

public class OrderItem
{
    public int Id { get; set; }
    public int OrderId { get; set; }
    public Order? Order { get; set; }
    public int? ResourceItemId { get; set; }
    public int? MembershipPlanId { get; set; }
    public string SnapshotTitle { get; set; } = string.Empty;
    public decimal Price { get; set; }
    public int Quantity { get; set; } = 1;
}

public class RechargePackage
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string Badge { get; set; } = string.Empty;
    /// <summary>Amount charged in CNY. Base stars equal this amount at 1 CNY = 1 star.</summary>
    public decimal PayAmountCny { get; set; }
    /// <summary>Extra stars granted on top of the 1:1 base amount.</summary>
    public decimal BonusStars { get; set; }
    /// <summary>Comma-separated resource IDs granted as delivery entitlements.</summary>
    public string BonusResourceIds { get; set; } = string.Empty;
    public int? BonusMembershipPlanId { get; set; }
    /// <summary>0 means the plan's own duration (or lifetime when the plan is lifetime).</summary>
    public int BonusMembershipDays { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class ResourceDeliveryGrant
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public int ResourceItemId { get; set; }
    public int? OrderId { get; set; }
    public DateTime ExpiresAt { get; set; }
    public int RemainingOpenCount { get; set; }
    public int ReissueCount { get; set; }
    public DateTime? LastOpenedAt { get; set; }
    public DateTime? GraceUntil { get; set; }
    public DateTime? ReminderSentAt { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class ResourceDeliveryOpenLog
{
    public long Id { get; set; }
    public int GrantId { get; set; }
    public int UserId { get; set; }
    public int ResourceItemId { get; set; }
    public int? OrderId { get; set; }
    public string Result { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string IpAddress { get; set; } = string.Empty;
    public string UserAgent { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Favorite
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public int ResourceItemId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class BundleFavorite
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public int ResourceBundleId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Comment
{
    public int Id { get; set; }
    public int ResourceItemId { get; set; }
    public int UserId { get; set; }
    public string Content { get; set; } = string.Empty;
    public int? Rating { get; set; }
    public bool VerifiedPurchase { get; set; }
    public string FollowUpContent { get; set; } = string.Empty;
    public DateTime? FollowUpAt { get; set; }
    public bool IsHidden { get; set; }
    public DateTime? HiddenAt { get; set; }
    public string HiddenReason { get; set; } = string.Empty;
    public ModerationStatus ModerationStatus { get; set; } = ModerationStatus.Approved;
    public string ModerationReason { get; set; } = string.Empty;
    public DateTime? ModeratedAt { get; set; }
    public int? ModeratedByUserId { get; set; }
    public ModerationStatus FollowUpModerationStatus { get; set; } = ModerationStatus.Approved;
    public string FollowUpModerationReason { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class ResourceQuestion
{
    public int Id { get; set; }
    public int? ResourceItemId { get; set; }
    public int UserId { get; set; }
    public string Content { get; set; } = string.Empty;
    public string? Reply { get; set; }
    public bool IsPublic { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? RepliedAt { get; set; }
}

public class Banner
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Subtitle { get; set; } = string.Empty;
    public string ImageUrl { get; set; } = string.Empty;
    public string LinkUrl { get; set; } = string.Empty;
    public string LinkText { get; set; } = string.Empty;
    public string Badge { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class SiteSettings
{
    public int Id { get; set; }
    public string SiteName { get; set; } = string.Empty;
    public string SiteTitle { get; set; } = string.Empty;
    public string SiteDescription { get; set; } = string.Empty;
    public string SiteKeywords { get; set; } = string.Empty;
    public string HeroTitle { get; set; } = string.Empty;
    public string HeroSubtitle { get; set; } = string.Empty;
    public string LogoText { get; set; } = string.Empty;
    public string ContactEmail { get; set; } = "support@src.best";
    public string CopyrightEmail { get; set; } = "copyright@src.best";
    public string OgImageUrl { get; set; } = string.Empty;
    public string CanonicalBaseUrl { get; set; } = string.Empty;
    public string Robots { get; set; } = "index,follow";
    public string SitemapUrl { get; set; } = string.Empty;
    public string DefaultThemeKey { get; set; } = "tech-cool";
    public string HomeLayoutVariant { get; set; } = "split-dashboard";
    public string ListingDensityMode { get; set; } = "compact";
    public string HeroPresentationMode { get; set; } = "metric-focus";
    public string CardStyleMode { get; set; } = "glass";
    public string NavStyleMode { get; set; } = "solid-panel";
    public string AdminVisualDensity { get; set; } = "balanced";
    public string DecorationLevel { get; set; } = "medium";
    public string FeaturedSectionOrder { get; set; } = "search,categories,featuredResources,campaigns,feed";
    public string HiddenHomeSections { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class LoginSecuritySettings
{
    public int Id { get; set; }
    public bool RequireAdminTwoFactor { get; set; } = true;
    public int MaxFailedAttempts { get; set; } = 3;
    public int LockoutMinutes { get; set; } = 15;
    public bool AdminIpAllowlistEnabled { get; set; }
    public string AdminIpAllowlistCidrs { get; set; } = string.Empty;
    public DateTime AdminIpAllowlistUpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class AuditLog
{
    public int Id { get; set; }
    public string Action { get; set; } = string.Empty;
    public int? OperatorUserId { get; set; }
    public string OperatorName { get; set; } = string.Empty;
    public string TargetType { get; set; } = string.Empty;
    public string TargetId { get; set; } = string.Empty;
    public string Detail { get; set; } = string.Empty;
    public string IpAddress { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class RiskEvent
{
    public int Id { get; set; }
    public string EventType { get; set; } = string.Empty;
    public string Severity { get; set; } = "Info";
    public string Summary { get; set; } = string.Empty;
    public RiskEventStatus Status { get; set; } = RiskEventStatus.Open;
    public string Detail { get; set; } = string.Empty;
    public string SourceType { get; set; } = string.Empty;
    public string SourceId { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ResolvedAt { get; set; }
}

public class UserViolation
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string Type { get; set; } = string.Empty;
    public string TargetType { get; set; } = string.Empty;
    public string TargetId { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
    public int ViolationNumber { get; set; }
    public int? OperatorUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class UnbanAppeal
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string RealName { get; set; } = string.Empty;
    public string IdCardHash { get; set; } = string.Empty;
    public string IdCardMasked { get; set; } = string.Empty;
    public string AgreementVersion { get; set; } = string.Empty;
    public UnbanAppealStatus Status { get; set; } = UnbanAppealStatus.Pending;
    public string ReviewNote { get; set; } = string.Empty;
    public int? ReviewedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ReviewedAt { get; set; }
}

public class ImageHashBlocklist
{
    public int Id { get; set; }
    public string Hash { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class PageConfig
{
    public int Id { get; set; }
    public string PageId { get; set; } = string.Empty;
    public string ConfigKey { get; set; } = string.Empty;
    public string? Value { get; set; }
    public string DefaultValue { get; set; } = string.Empty;
    public string? Description { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public string? UpdatedBy { get; set; }
}

public class WalletTransaction
{
    public long Id { get; set; }
    public int UserId { get; set; }
    public decimal Amount { get; set; }
    public decimal BalanceAfter { get; set; }
    /// <summary>Signed change applied to the check-in coin balance.</summary>
    public decimal CheckInCoinAmount { get; set; }
    public decimal CheckInCoinBalanceAfter { get; set; }
    public WalletTransactionType Type { get; set; }
    public string ReferenceType { get; set; } = string.Empty;
    public string ReferenceId { get; set; } = string.Empty;
    public string ReferenceNo { get; set; } = string.Empty;
    public string IdempotencyKey { get; set; } = string.Empty;
    public string Note { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class PaymentAttempt
{
    public long Id { get; set; }
    public int OrderId { get; set; }
    public int UserId { get; set; }
    public string Provider { get; set; } = "wallet";
    public string ProviderReference { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public PaymentAttemptStatus Status { get; set; } = PaymentAttemptStatus.Created;
    public string IdempotencyKey { get; set; } = string.Empty;
    public string ErrorCode { get; set; } = string.Empty;
    public string ErrorMessage { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }
}

public class EmailTestTemplateSettings
{
    public int Id { get; set; }
    public string Subject { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int? UpdatedByUserId { get; set; }
}

public class EmailRelayProvider
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;

    /// <summary>Smtp, MailtrapApi or ResendApi.</summary>
    public string Mode { get; set; } = "Smtp";

    public bool IsEnabled { get; set; } = true;
    public string Host { get; set; } = string.Empty;
    public int Port { get; set; } = 587;
    public string Security { get; set; } = "starttls";
    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public string ApiToken { get; set; } = string.Empty;
    public string Endpoint { get; set; } = "https://send.api.mailtrap.io/api/send";
    public string FromAddress { get; set; } = string.Empty;
    public string FromName { get; set; } = string.Empty;
    public int DailyLimit { get; set; }
    public DateTime? DisabledUntil { get; set; }
    public string DisabledReason { get; set; } = string.Empty;
    public DateTime? LastSuccessAt { get; set; }
    public DateTime? LastFailureAt { get; set; }
    public string LastError { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class EmailSendLog
{
    public long Id { get; set; }
    public int? ProviderId { get; set; }
    public string ProviderName { get; set; } = string.Empty;
    public string ProviderMode { get; set; } = string.Empty;
    public string Destination { get; set; } = string.Empty;
    public string Purpose { get; set; } = string.Empty;
    public bool Success { get; set; }
    public string ErrorMessage { get; set; } = string.Empty;
    public int DurationMs { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

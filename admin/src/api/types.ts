export type AdminSessionUser = {
  id: number;
  name: string;
  email: string;
  role: string;
  menuPermissions?: string[];
};

export type AdminSession = {
  token?: string;
  expiresInSeconds?: number;
  expiresAt?: number;
  user: AdminSessionUser;
};

export type AdminDashboard = {
  users: number;
  resources: number;
  categories: number;
  membershipPlans: number;
  revenue: number;
  pendingRefunds: number;
  openTickets: number;
  bundles: number;
  orders?: number;
};

export type AdminOrder = {
  id?: number;
  orderNo: string;
  userId?: number;
  userName?: string | null;
  userEmail?: string | null;
  title: string;
  type: string;
  status: string;
  originalAmount?: number;
  discountAmount?: number;
  payableAmount: number;
  checkInCoinUsed?: number;
  couponCode?: string;
  clientIp?: string;
  deviceModel?: string;
  deviceFingerprint?: string;
  location?: string;
  locationConsent?: boolean;
  items?: Array<{
    id: number;
    resourceItemId?: number | null;
    membershipPlanId?: number | null;
    snapshotTitle: string;
    price: number;
    quantity: number;
  }> | null;
  createdAt: string;
  paidAt?: string | null;
};

export type AdminRefundRelatedResource = {
  id: number;
  title: string;
  slug: string;
  summary?: string;
  price: number;
  memberPrice?: number;
  coverImage?: string;
  sales?: number;
  inventoryAvailable?: number;
  isActive?: boolean;
  category?: string | null;
};

export type AdminRefundRelated = {
  refundId: number;
  order?: AdminOrder | null;
  resources: AdminRefundRelatedResource[];
};

export type AdminRefund = {
  id: number;
  orderNo?: string | null;
  resourceSlug?: string | null;
  resourceTitle?: string | null;
  status: string;
  refundMethod?: 'Wallet' | 'External' | string;
  amount: number;
  checkInCoinAmount?: number;
  refundCny?: number;
  providerRefundNo?: string | null;
  externalRefundedAt?: string | null;
  reason: string;
  detail?: string;
  adminNote?: string;
  createdAt: string;
  updatedAt?: string;
  processedAt?: string | null;
};

export type AdminResource = {
  id: number;
  title: string;
  slug: string;
  summary?: string;
  description?: string | null;
  coverImage?: string;
  price: number;
  memberPrice?: number;
  consignment?: boolean;
  sales?: number;
  views?: number;
  isFeatured?: boolean;
  vipIncluded?: boolean;
  isActive?: boolean;
  inventoryCapacity?: number;
  inventoryAvailable?: number;
  tags?: string[];
  deliveryExpireDays?: number;
  deliveryMaxOpenCount?: number;
  deliveryWatermarkText?: string;
  version?: string;
  fileList?: string;
  compatibility?: string;
  changelog?: string;
  previewImages?: string[];
  publishedAt?: string | null;
  updatedAt?: string;
  category?: { id: number; name: string; slug: string } | null;
  admin?: {
    panUrl?: string;
    extractionCode?: string;
    demoUrl?: string;
    fileList?: string;
    compatibility?: string;
    changelog?: string;
    seoTitle?: string;
    seoDescription?: string;
    focusKeyword?: string;
    faqItems?: { question: string; answer: string }[];
    seoScore?: number;
    seoIssues?: string[];
  };
};

export type PagedResult<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type AdminResourcePage = PagedResult<AdminResource>;

export type AdminResourceOption = {
  id: number;
  title: string;
  slug: string;
  isActive?: boolean;
};

export type AdminCategory = {
  id: number;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  accentColor?: string;
  resourceCount?: number;
};

export type AdminUser = {
  id: number;
  name: string;
  email: string;
  role: string;
  walletBalance: number;
  checkInCoinBalance?: number;
  avatarUrl?: string;
  createdAt: string;
  disabledAt?: string | null;
  isDeleted?: boolean;
  twoFactorEnabled?: boolean;
  termsAcceptedAt?: string | null;
  registrationIp?: string;
  registrationCountry?: string;
  registrationDevice?: string;
  registrationUserAgent?: string;
  lastLoginAt?: string | null;
  lastLoginIp?: string;
  lastLoginCountry?: string;
  lastLoginDevice?: string;
  lastLoginUserAgent?: string;
  lastFailedLoginAt?: string | null;
  lastFailedLoginIp?: string;
  failedLoginAttempts?: number;
  lockedUntil?: string | null;
  pendingAvatarUrl?: string | null;
  avatarReviewStatus?: string;
  banned?: boolean;
  banReason?: string | null;
  violationCount?: number;
  adminRoleId?: number | null;
  adminRoleName?: string | null;
  organizationId?: number | null;
  organizationName?: string | null;
  departmentId?: number | null;
  departmentName?: string | null;
  membership?: {
    planName?: string;
    expiresAt?: string | null;
    isActive?: boolean;
  } | null;
  paidOrderCount?: number;
};

export type AdminTicketResourceDetail = {
  ticketId: number;
  user?: { id: number; name: string; email: string } | null;
  order?: {
    id: number;
    orderNo: string;
    type: string;
    status: string;
    title: string;
    originalAmount: number;
    discountAmount: number;
    payableAmount: number;
    createdAt: string;
    paidAt?: string | null;
    items?: Array<{ id: number; resourceItemId?: number | null; membershipPlanId?: number | null; snapshotTitle: string; price: number; quantity: number }>;
  } | null;
  resource?: {
    id: number;
    title: string;
    slug: string;
    summary?: string | null;
    coverImage?: string | null;
    categoryName?: string | null;
    price: number;
    memberPrice: number;
    isActive: boolean;
    sales: number;
    inventoryAvailable: number;
    tags?: string | null;
    createdAt?: string | null;
  } | null;
  delivery?: {
    id: number;
    remainingOpenCount: number;
    expiresAt: string;
    lastOpenedAt?: string | null;
    reissueCount: number;
    graceUntil?: string | null;
    isActive: boolean;
    status: string;
  } | null;
  purchased: boolean;
  paidOrderCount?: number;
  lastPaidAt?: string | null;
  message?: string | null;
};

export type AdminTicket = {
  id: number;
  subject: string;
  content?: string;
  category: string;
  priority: string;
  status: string;
  assignee?: string;
  adminReply?: string;
  orderNo?: string | null;
  resourceSlug?: string | null;
  resourceTitle?: string | null;
  firstRespondedAt?: string | null;
  handledAt?: string | null;
  canEdit?: boolean;
  canClose?: boolean;
  slaDueAt?: string;
  slaBreached?: boolean;
  slaHours?: number;
  createdAt: string;
  updatedAt?: string;
  resolvedAt?: string | null;
};

export type AdminTicketMessage = {
  id: number;
  ticketId: number;
  senderRole: string;
  senderName: string;
  content: string;
  createdAt: string;
};

export type AdminTicketStatusHistory = {
  id: number;
  ticketId: number;
  fromStatus: string;
  toStatus: string;
  changedByRole: string;
  changedByName: string;
  note?: string;
  createdAt: string;
};

export type AdminTicketDetail = {
  ticket: AdminTicket;
  user?: { id: number; name: string; email: string } | null;
  order?: AdminOrder | null;
  resources: Array<{ id: number; title: string; slug: string; coverImage?: string | null; price: number }>;
  messages: AdminTicketMessage[];
  statusHistory: AdminTicketStatusHistory[];
};


export type AdminBundle = {
  id: number;
  title: string;
  slug: string;
  summary?: string;
  description?: string | null;
  coverImage?: string;
  badge?: string;
  ctaText?: string;
  price: number;
  memberPrice: number;
  resourceIds?: number[];
  sortOrder?: number;
  carouselSortOrder?: number;
  isFeatured?: boolean;
  isActive?: boolean;
  savingsAmount?: number;
  includedResourceCount?: number;
  createdAt?: string;
};

export type AdminMembershipPlan = {
  id: number;
  name: string;
  slug: string;
  durationDays: number;
  price: number;
  discountRate: number;
  maxDiscountRate?: number;
  description?: string;
  isLifetime?: boolean;
  badge?: string;
  activeSubscribers?: number;
};

export type AdminRechargePackage = {
  id: number;
  name: string;
  description?: string;
  badge?: string;
  payAmountCny: number;
  baseStars: number;
  bonusStars: number;
  totalStars: number;
  bonusResourceIds: number[];
  bonusMembershipPlanId?: number | null;
  bonusMembershipDays: number;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AdminCoupon = {
  id: number;
  name: string;
  code: string;
  discountType: 'FixedAmount' | 'Percentage' | string;
  discountValue: number;
  minimumOrderAmount: number;
  applicableOrderType?: 'Resource' | 'Membership' | string | null;
  applicableResourceId?: number | null;
  applicableCategoryId?: number | null;
  applicableResourceIds?: number[];
  discountLabel?: string;
  scopeText?: string;
  claimedCount?: number;
  usedCount?: number;
  startsAt?: string | null;
  expiresAt?: string | null;
  totalQuantity?: number;
  perUserLimit?: number;
  isActive?: boolean;
  createdAt?: string;
};


export type AdminRole = {
  id: number;
  name: string;
  code: string;
  isActive?: boolean;
};

export type AdminBanner = {
  id: number;
  title: string;
  subtitle?: string;
  imageUrl: string;
  linkUrl?: string;
  linkText?: string;
  badge?: string;
  sortOrder: number;
  isActive?: boolean;
  createdAt?: string;
};

export type AdminArticle = {
  id: number;
  title: string;
  slug: string;
  excerpt?: string;
  content?: string | null;
  coverImage?: string;
  type?: string;
  isPinned?: boolean;
  resourceIds?: number[];
  status?: string;
  seoTitle?: string;
  seoDescription?: string;
  focusKeyword?: string;
  publishedAt?: string | null;
  updatedAt?: string;
  createdAt?: string;
};

export type AdminTopic = {
  id: number;
  title: string;
  slug: string;
  summary?: string;
  content?: string | null;
  coverImage?: string | null;
  heroTitle?: string;
  heroSubtitle?: string;
  badge?: string;
  ctaText?: string;
  ctaLink?: string;
  resourceIds?: number[];
  sortOrder?: number;
  isFeatured?: boolean;
  isActive?: boolean;
  createdAt?: string;
};

export type AdminHomeCarouselItem = {
  type: 'banner' | 'bundle';
  id: number;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  sortOrder: number;
  isActive?: boolean;
};

export type AdminHomeCarouselResponse = {
  items: AdminHomeCarouselItem[];
};

export type AdminNotice = {
  id: number;
  title: string;
  summary?: string;
  content?: string;
  linkUrl?: string;
  badge?: string;
  level?: string;
  kind?: string;
  closeMode?: string;
  confirmText?: string;
  reopenPolicy?: string;
  reopenDelaySeconds?: number;
  targetScope?: string;
  sortOrder?: number;
  isPinned?: boolean;
  isPopup?: boolean;
  isActive?: boolean;
  createdAt?: string;
};

export type AdminComment = {
  id: number;
  resourceItemId: number;
  slug: string;
  resourceTitle: string;
  resourceSummary?: string | null;
  resourceCoverImage?: string | null;
  resourcePrice?: number | null;
  resourceMemberPrice?: number | null;
  resourceTags?: string | null;
  resourceIsActive?: boolean;
  resourceVipIncluded?: boolean;
  resourceInventoryCapacity?: number | null;
  resourceSales?: number | null;
  resourceCategoryId?: number | null;
  resourceCategoryName?: string | null;
  resourceCreatedAt?: string | null;
  userId: number;
  userName: string;
  userEmail: string;
  content: string;
  rating?: number | null;
  verifiedPurchase?: boolean;
  followUpContent?: string | null;
  followUpAt?: string | null;
  isHidden: boolean;
  hiddenReason?: string | null;
  hiddenAt?: string | null;
  moderationStatus?: string;
  moderationReason?: string | null;
  moderatedAt?: string | null;
  followUpModerationStatus?: string;
  followUpModerationReason?: string | null;
  createdAt: string;
};

export type AdminAvatarReview = {
  id: number;
  name: string;
  email: string;
  avatarUrl?: string;
  pendingAvatarUrl?: string;
  status: string;
  reason?: string;
  submittedAt?: string | null;
  violationCount: number;
  banned: boolean;
};

export type AdminUnbanAppeal = {
  id: number;
  userId: number;
  userName: string;
  userEmail: string;
  bannedAt?: string | null;
  banReason?: string;
  violationCount: number;
  realName: string;
  idCardMasked: string;
  agreementVersion: string;
  status: string;
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string | null;
};

export type AdminQuestion = {
  id: number;
  resourceItemId?: number | null;
  resourceTitle?: string | null;
  content: string;
  reply?: string | null;
  isPublic?: boolean;
  createdAt?: string;
  repliedAt?: string | null;
  user?: { id: number; name: string; email: string };
};

export type AdminCampaign = {
  id: number;
  title: string;
  slug: string;
  summary?: string;
  coverImage?: string;
  badge?: string;
  placement: string;
  landingPath?: string;
  topicSlug?: string | null;
  startsAt: string;
  endsAt?: string | null;
  activityType?: string;
  targetResourceId?: number | null;
  targetResourceIds?: number[];
  groupSize?: number | null;
  groupPrice?: number | null;
  groupExpireHours?: number | null;
  activityNote?: string | null;
  sortOrder: number;
  isActive?: boolean;
  createdAt?: string;
};

export type AdminMediaAsset = {
  id: number;
  name: string;
  type: string;
  fileUrl: string;
  thumbnailUrl?: string;
  altText?: string;
  usageTag?: string;
  contentType?: string;
  fileSize?: number;
  format?: string;
  sortOrder: number;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type AdminMediaAssetVersion = {
  id: number;
  mediaAssetId: number;
  fileUrl: string;
  thumbnailUrl?: string;
  contentType?: string;
  fileSize?: number;
  format?: string;
  note?: string;
  createdAt: string;
};

export type AdminPaymentChannel = {
  id: number;
  name: string;
  code: string;
  provider: string;
  description?: string;
  badge?: string;
  sortOrder: number;
  isActive?: boolean;
  supportsResource?: boolean;
  supportsMembership?: boolean;
  createdAt?: string;
};

export type AdminEmailRelay = {
  id: number;
  name: string;
  mode: string;
  isEnabled: boolean;
  host: string;
  port: number;
  security: string;
  username: string;
  endpoint: string;
  fromAddress: string;
  fromName: string;
  dailyLimit: number;
  todaySent: number;
  remaining?: number | null;
  status: 'available' | 'disabled' | 'fault' | 'limit' | string;
  statusText: string;
  hasPassword: boolean;
  hasApiToken: boolean;
  disabledUntil?: string | null;
  disabledReason?: string;
  lastSuccessAt?: string | null;
  lastFailureAt?: string | null;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
};

export type AdminEmailRelayList = {
  items: AdminEmailRelay[];
  summary: {
    total: number;
    available: number;
    disabled: number;
    fault: number;
    limitReached: number;
    todaySent: number;
  };
};

export type AdminEmailRelaySendLog = {
  id: number;
  destination: string;
  purpose: string;
  success: boolean;
  errorMessage: string;
  durationMs: number;
  createdAt: string;
};

export type AdminEmailRelayTestTemplate = {
  subject: string;
  body: string;
  placeholders: string[];
};

export type AdminEmailRelayTestResult = {
  success: boolean;
  message: string;
  durationMs: number;
};

export type AdminEmailRelayHistory = {
  provider: AdminEmailRelay;
  range: string;
  rangeStart?: string | null;
  totals: {
    total: number;
    success: number;
    failure: number;
    successRate: number;
  };
  items: AdminEmailRelaySendLog[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type AdminSiteSettings = {
  id: number;
  siteName: string;
  siteTitle: string;
  siteDescription: string;
  siteKeywords: string;
  heroTitle: string;
  heroSubtitle: string;
  logoText: string;
  contactEmail: string;
  copyrightEmail: string;
  ogImageUrl: string;
  canonicalBaseUrl: string;
  robots: string;
  sitemapUrl: string;
  defaultThemeKey: string;
  homeLayoutVariant: string;
  listingDensityMode: string;
  heroPresentationMode: string;
  cardStyleMode: string;
  navStyleMode: string;
  adminVisualDensity: string;
  decorationLevel: string;
  featuredSectionOrder: string;
  hiddenHomeSections: string;
  updatedAt?: string;
};

export type AdminOrganization = {
  id: number;
  name: string;
  code: string;
  description?: string;
  sortOrder: number;
  isActive?: boolean;
  memberCount?: number;
  departments?: AdminDepartment[];
  createdAt?: string;
};

export type AdminDepartment = {
  id: number;
  organizationId: number;
  organizationName?: string;
  name: string;
  code: string;
  description?: string;
  sortOrder: number;
  isActive?: boolean;
  leaderUserId?: number | null;
  leaderUserName?: string | null;
  memberCount?: number;
  createdAt?: string;
};

export type AdminAdminRole = {
  id: number;
  name: string;
  code: string;
  description?: string;
  menuPermissions: string[];
  sortOrder: number;
  isActive?: boolean;
  isSuperAdmin?: boolean;
  createdAt?: string;
};

export type LoginSecuritySettings = {
  requireAdminTwoFactor: boolean;
  maxFailedAttempts: number;
  lockoutMinutes: number;
  adminIpAllowlistEnabled: boolean;
  adminIpAllowlistCidrs: string;
  adminIpAllowlistUpdatedAt?: string;
  isSuperAdmin: boolean;
  updatedAt?: string;
  users: LoginSecurityUser[];
};

export type LoginSecurityUser = {
  id: number;
  name: string;
  email: string;
  role: string;
  twoFactorEnabled?: boolean;
  failedLoginAttempts: number;
  lastLoginAt?: string | null;
  lastLoginIp?: string | null;
  lastFailedLoginAt?: string | null;
  lastFailedLoginIp?: string | null;
  lockedUntil?: string | null;
};

export type AdminMediaLibraryEntry = {
  name: string;
  path: string;
  type: 'folder' | 'image' | 'video';
  size: number;
  modifiedAt: string;
  url?: string | null;
};

export type AdminMediaLibraryListing = {
  path: string;
  parent?: string | null;
  entries: AdminMediaLibraryEntry[];
  total: number;
};

export type PageConfigEntry = {
  value?: string | null;
  defaultValue?: string;
  description?: string | null;
  updatedAt?: string;
  updatedBy?: string | null;
};

export type PageConfigPage = {
  pageId: string;
  pageName: string;
  configs: Record<string, PageConfigEntry>;
};

export type FinanceTrendPoint = {
  period: string;
  paidOrders: number;
  refundedOrders: number;
  grossRevenue: number;
  refundAmount: number;
  netRevenue: number;
};

export type FinanceReport = {
  range: string;
  starsPerCny?: number;
  summary: {
    paidOrders: number;
    refundedOrders: number;
    grossRevenue: number;
    refundAmount: number;
    netRevenue: number;
    resourceRevenue: number;
    membershipRevenue: number;
    arpu: number;
  };
  trend: FinanceTrendPoint[];
  topResources: Array<{ resourceId?: number; title: string; revenue: number; sales: number }>;
};

export type ReconciliationIssue = {
  check?: string;
  severity?: string;
  message?: string;
  detail?: string;
  [key: string]: unknown;
};

export type ReconciliationResult = {
  checkedAt: string;
  issueCount: number;
  issues: ReconciliationIssue[];
};

export type AdminAuditLog = {
  id: number;
  action: string;
  operatorUserId?: number | null;
  operatorName?: string;
  targetType?: string;
  targetId?: string;
  detail?: string;
  ipAddress?: string;
  createdAt?: string;
};

export type AdminRiskEvent = {
  id: number;
  eventType: string;
  severity: string;
  summary: string;
  status: string;
  detail?: string;
  sourceType?: string;
  sourceId?: string;
  createdAt?: string;
  resolvedAt?: string | null;
};

export type AdminOutboxMessage = {
  id: number;
  eventId: string;
  eventType: string;
  status: string;
  retryCount: number;
  nextRetryAt?: string | null;
  lastError?: string;
  createdAt?: string;
  processedAt?: string | null;
};

export type OperationsCenter = {
  summary: {
    total: number;
    completed: number;
    inProgress: number;
    planned: number;
    live: {
      tickets: number;
      openTickets: number;
      refunds: number;
      pendingRefunds: number;
      openRiskEvents: number;
      auditLogs: number;
    };
  };
  phases: Array<{ key: string; title: string; status: string; scope: string[] }>;
  groups: Array<{
    key: string;
    title: string;
    description: string;
    items: Array<{ key: string; title: string; status: string; description: string }>;
  }>;
};

export type AdminDeliveryGrant = {
  id: number;
  userId: number;
  userName: string;
  userEmail: string;
  resourceItemId: number;
  resourceTitle: string;
  resourceSlug: string;
  maxOpenCount: number;
  deliveryExpireDays: number;
  orderId?: number | null;
  orderNo?: string | null;
  expiresAt: string;
  remainingOpenCount: number;
  reissueCount: number;
  lastOpenedAt?: string | null;
  graceUntil?: string | null;
  isActive?: boolean;
  createdAt?: string;
  status: string;
};

export type AdminMembershipSubscription = {
  id: number;
  userId: number;
  userName: string;
  userEmail: string;
  membershipPlanId: number;
  planName: string;
  planIsLifetime?: boolean;
  startsAt: string;
  expiresAt?: string | null;
  isActive?: boolean;
  createdAt?: string;
  reminderSentAt?: string | null;
  status: string;
};

export type AdminWalletTransaction = {
  id: number;
  userId: number;
  userName: string;
  userEmail: string;
  amount: number;
  balanceAfter: number;
  checkInCoinAmount: number;
  checkInCoinBalanceAfter: number;
  type: string;
  referenceType: string;
  referenceId: string;
  referenceNo: string;
  idempotencyKey: string;
  note: string;
  createdAt: string;
};

export type AdminPaymentAttempt = {
  id: number;
  orderId: number;
  orderNo: string;
  userName: string;
  userEmail: string;
  provider: string;
  providerReference: string;
  amount: number;
  status: string;
  idempotencyKey: string;
  errorCode: string;
  errorMessage: string;
  createdAt: string;
  completedAt?: string | null;
};

export type AdminCouponUsage = {
  id: number;
  orderNo: string;
  userId: number;
  userName: string;
  userEmail: string;
  type: string;
  status: string;
  originalAmount: number;
  discountAmount: number;
  couponDiscountAmount: number;
  payableAmount: number;
  createdAt: string;
  paidAt?: string | null;
};

export type AdminCouponUsagesResponse = {
  coupon: {
    id: number;
    name: string;
    code: string;
    totalQuantity: number;
    perUserLimit: number;
    isActive: boolean;
    startsAt?: string | null;
    expiresAt?: string | null;
  };
  usedCount: number;
  usedAmount: number;
  remaining?: number | null;
  items: AdminCouponUsage[];
  total: number;
  page: number;
  pageSize: number;
};

export type AdminDeliveryOpenLog = {
  id: number;
  grantId: number;
  userId: number;
  userName: string;
  userEmail: string;
  resourceItemId: number;
  resourceTitle: string;
  resourceSlug: string;
  orderId?: number | null;
  orderNo?: string | null;
  result: string;
  message: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
};

export type AdminUserSession = {
  id: number;
  createdAt: string;
  lastUsedAt?: string | null;
  expiresAt: string;
  adminPortal: boolean;
  ipAddress: string;
  userAgent: string;
};

export type AdminUserSessionsResponse = {
  items: AdminUserSession[];
};

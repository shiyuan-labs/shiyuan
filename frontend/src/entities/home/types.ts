export type HomeResource = {
  id: number;
  slug: string;
  title: string;
  summary?: string;
  price: number;
  memberPrice?: number;
  currentPrice?: number;
  vipFree?: boolean;
  lifetimeMemberFree?: boolean;
  consignment?: boolean;
  purchased?: boolean;
  coverUrl?: string;
  coverImage?: string;
  category?: string | { id: number; name: string; slug: string } | null;
  tags?: string[];
  sales?: number;
  views?: number;
  inventoryAvailable?: number;
  deliveryExpireDays?: number;
  deliveryMaxOpenCount?: number;
  isFeatured?: boolean;
  vipIncluded?: boolean;
  publishedAt?: string | null;
  updatedAt?: string | null;
};

export type HomeBundle = {
  id: number;
  slug: string;
  title: string;
  summary?: string;
  coverImage?: string;
  badge?: string;
  price?: number;
  memberPrice?: number;
  currentPrice?: number;
  remainingPrice?: number;
  remainingResourceCount?: number;
  ownedResourceCount?: number;
  vipFreeResourceCount?: number;
  chargeableResourceCount?: number;
  vipFreeDeductedAmount?: number;
  hasPurchasedResource?: boolean;
  purchased?: boolean;
  savingsAmount?: number;
  includedResourceCount?: number;
  resourceIds?: number[];
  ctaText?: string;
  carouselSortOrder?: number;
  isFeatured?: boolean;
};

export type HomeTopic = {
  id: number;
  slug: string;
  title: string;
  summary?: string;
  coverImage?: string;
  badge?: string;
};

export type HomeArticle = {
  id: number;
  slug: string;
  title: string;
  excerpt?: string;
  coverImage?: string;
  createdAt?: string;
};

export type HomeBanner = {
  id: string | number;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  linkUrl?: string;
  linkText?: string;
  badge?: string;
  sortOrder?: number;
};

export type HomeCampaign = {
  id: number;
  title: string;
  slug: string;
  summary?: string;
  coverImage?: string;
  badge?: string;
  placement?: string;
  landingPath?: string;
  topicSlug?: string | null;
  startsAt?: string;
  endsAt?: string | null;
  activityType?: 'Standard' | 'GroupBuy' | string;
  targetResourceId?: number | null;
  groupSize?: number | null;
  groupPrice?: number | null;
  groupExpireHours?: number | null;
  activityNote?: string | null;
};

export type HomeSiteSettings = {
  siteName?: string;
  heroTitle?: string;
  heroSubtitle?: string;
  logoText?: string;
  featuredSectionOrder?: string;
  hiddenHomeSections?: string;
};

export type HomePayload = {
  brand?: { name?: string; slogan?: string; heroTitle?: string; heroSubtitle?: string };
  siteSettings?: HomeSiteSettings;
  stats?: { resources?: number; categories?: number; articles?: number; members?: number };
  banners?: HomeBanner[];
  categories?: Array<{ id: number; name: string; slug: string }>;
  featuredResources?: HomeResource[];
  bundles?: HomeBundle[];
  topics?: HomeTopic[];
  guides?: HomeArticle[];
  announcements?: HomeArticle[];
  campaigns?: HomeCampaign[];
};

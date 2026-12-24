export type ResourceSort =
  | 'latest'
  | 'sales'
  | 'views'
  | 'price'
  | 'popular'
  | 'price_asc'
  | 'price_desc'
  | 'relevance';

export type ResourceSearchParams = {
  keyword?: string;
  tag?: string;
  category?: string;
  sort: ResourceSort;
  page: number;
  pageSize?: number;
  minPrice?: number;
  maxPrice?: number;
  vipOnly?: boolean;
  inStock?: boolean;
  excludeIds?: number[];
  maxItems?: number;
};

export type FetchResourcesParams = Partial<ResourceSearchParams>;

export type ResourceCategoryRef = {
  id: number;
  name: string;
  slug: string;
};

export type Resource = {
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
  category?: string | ResourceCategoryRef | null;
  tags?: string[];
  vipIncluded?: boolean;
  sales?: number;
  views?: number;
  inventoryAvailable?: number;
  deliveryExpireDays?: number;
  deliveryMaxOpenCount?: number;
  publishedAt?: string | null;
  updatedAt?: string | null;
};

export type ResourceCardData = Pick<
  Resource,
  | 'id'
  | 'slug'
  | 'title'
  | 'summary'
  | 'price'
  | 'memberPrice'
  | 'currentPrice'
  | 'vipFree'
  | 'lifetimeMemberFree'
  | 'consignment'
  | 'purchased'
  | 'coverUrl'
  | 'coverImage'
  | 'category'
  | 'tags'
  | 'vipIncluded'
  | 'sales'
  | 'views'
  | 'inventoryAvailable'
  | 'deliveryExpireDays'
  | 'deliveryMaxOpenCount'
  | 'publishedAt'
  | 'updatedAt'
>;

export type ResourceListPayload = {
  items: Resource[];
  total?: number;
  totalAvailable?: number;
  page?: number;
  pageSize?: number;
  suggestion?: string | null;
};

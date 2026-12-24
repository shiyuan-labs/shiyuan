import { useMemo } from 'react';
import { usePageConfig } from './hooks';

// ============================================================
// 通用工具：从 API 获取配置，合并默认值
// API 返回 PascalCase key（如 HeroTitle），前端使用 camelCase（如 heroTitle）
// ============================================================

function useConfigWithDefaults<T extends object>(
  pageId: string,
  defaults: T
): T {
  const { data: apiConfig } = usePageConfig(pageId);

  return useMemo(() => {
    if (!apiConfig?.configs) return defaults;

    const merged = { ...defaults } as Record<string, string>;
    for (const camelKey of Object.keys(defaults as Record<string, unknown>)) {
      // Try camelCase match first, then PascalCase
      const pascalKey = camelKey.charAt(0).toUpperCase() + camelKey.slice(1);
      const apiValue = apiConfig.configs[camelKey] ?? apiConfig.configs[pascalKey];
      if (apiValue !== undefined && apiValue !== null && apiValue !== '') {
        merged[camelKey] = apiValue;
      }
    }
    return merged as unknown as T;
  }, [apiConfig, defaults]);
}

function useConfig<T extends object>(pageId: string, defaults: T): T {
  return useConfigWithDefaults(pageId, defaults);
}

// ============================================================
// 首页（home）
// ============================================================

export interface HomePageConfig {
  heroTitle: string;
  heroSubtitle: string;
  heroDescription: string;
  section1Title: string;
  section2Title: string;
  loadingText: string;
  emptyText: string;
  errorText: string;
}

const HOME_DEFAULTS: HomePageConfig = {
  heroTitle: 'Shiyuan',
  heroSubtitle: '数字资源交易平台',
  heroDescription: '发现优质资源，快速搭建项目',
  section1Title: '分类快捷导航',
  section2Title: '精选资源推荐',
  loadingText: '加载中...',
  emptyText: '暂无数据',
  errorText: '加载失败',
};

export function useHomePageConfig(): HomePageConfig {
  return useConfig('home', HOME_DEFAULTS);
}

// ============================================================
// 资源商城（resources）
// ============================================================

export interface ResourcesPageConfig {
  heroTitle: string;
  heroSubtitle: string;
  heroDescription: string;
  loadingText: string;
  emptyText: string;
  errorText: string;
  bottomNavText1: string;
  bottomNavText2: string;
  bottomNavText3: string;
  bottomNavText4: string;
}

const RESOURCES_DEFAULTS: ResourcesPageConfig = {
  heroTitle: '资源商城',
  heroSubtitle: '精选数字资源',
  heroDescription: '发现源码、模板与插件工具，快速搭建你的下一个项目。',
  loadingText: '资源加载中...',
  emptyText: '暂无符合条件的资源',
  errorText: '资源加载失败，请稍后重试',
  bottomNavText1: '首页',
  bottomNavText2: '资源',
  bottomNavText3: '组合包',
  bottomNavText4: '我的',
};

export function useResourcesPageConfig(): ResourcesPageConfig {
  return useConfig('resources', RESOURCES_DEFAULTS);
}

// ============================================================
// 组合包（bundles）
// ============================================================

export interface BundlesPageConfig {
  heroTitle: string;
  heroSubtitle: string;
  heroDescription: string;
  loadingText: string;
  emptyText: string;
  errorText: string;
}

const BUNDLES_DEFAULTS: BundlesPageConfig = {
  heroTitle: '组合包',
  heroSubtitle: '超值套餐',
  heroDescription: '购买组合包，享受更多优惠',
  loadingText: '加载中...',
  emptyText: '暂无组合包',
  errorText: '加载失败',
};

export function useBundlesPageConfig(): BundlesPageConfig {
  return useConfig('bundles', BUNDLES_DEFAULTS);
}

// ============================================================
// 会员中心（vip）
// ============================================================

export interface VipPageConfig {
  heroTitle: string;
  heroSubtitle: string;
  heroDescription: string;
  section1Title: string;
  section2Title: string;
  loadingText: string;
  emptyText: string;
  errorText: string;
  ctaButton1Text: string;
}

const VIP_DEFAULTS: VipPageConfig = {
  heroTitle: '会员中心',
  heroSubtitle: 'Shiyuan VIP',
  heroDescription: '解锁会员专属权益，享受更多优惠',
  section1Title: '会员权益',
  section2Title: '会员套餐',
  loadingText: '加载中...',
  emptyText: '暂无套餐',
  errorText: '加载失败',
  ctaButton1Text: '立即开通',
};

export function useVipPageConfig(): VipPageConfig {
  return useConfig('vip', VIP_DEFAULTS);
}

// ============================================================
// 个人中心（dashboard）
// ============================================================

export interface DashboardPageConfig {
  heroTitle: string;
  heroSubtitle: string;
  heroDescription: string;
  tabMembership: string;
  tabOrders: string;
  tabFavorites: string;
  tabTickets: string;
  loadingText: string;
  loadingDescription: string;
  errorTitle: string;
  errorDescription: string;
  statsOrders: string;
  statsFavorites: string;
  statsMessages: string;
  membershipStatusTitle: string;
  membershipActiveText: string;
  membershipInactiveText: string;
  membershipExpiresText: string;
  membershipNoMemberText: string;
  starBalanceLabel: string;
  rechargeButtonText: string;
  changeAvatarText: string;
  avatarUploadError: string;
  avatarUploadSuccess: string;
  tabError: string;
  paymentError: string;
}

const DASHBOARD_DEFAULTS: DashboardPageConfig = {
  heroTitle: '个人中心',
  heroSubtitle: '用户中心',
  heroDescription: '管理您的订单、收藏、会员信息',
  tabMembership: '会员',
  tabOrders: '订单',
  tabFavorites: '收藏',
  tabTickets: '工单',
  loadingText: '个人中心加载中',
  loadingDescription: '正在同步你的订单、收藏和会员信息。',
  errorTitle: '暂时无法打开个人中心',
  errorDescription: '请稍后重试',
  statsOrders: '订单',
  statsFavorites: '收藏',
  statsMessages: '消息',
  membershipStatusTitle: '会员状态',
  membershipActiveText: '会员已开通',
  membershipInactiveText: '暂未开通会员',
  membershipExpiresText: '有效期至',
  membershipNoMemberText: '开通会员后可查看专属资源权益。',
  starBalanceLabel: '星星余额',
  rechargeButtonText: '充值',
  changeAvatarText: '更换头像',
  avatarUploadError: '头像上传失败，请稍后重试',
  avatarUploadSuccess: '头像上传成功',
  tabError: '当前栏目加载失败，请稍后重试',
  paymentError: '支付失败，请稍后重试',
};

export function useDashboardPageConfig(): DashboardPageConfig {
  return useConfig('dashboard', DASHBOARD_DEFAULTS);
}

// ============================================================
// 教程资讯（articles）
// ============================================================

export interface ArticlesPageConfig {
  heroEyebrow: string;
  heroTitle: string;
  heroDescription: string;
  loadingText: string;
  emptyText: string;
  errorText: string;
  bottomNavText1: string;
  bottomNavText2: string;
  bottomNavText3: string;
  bottomNavText4: string;
}

const ARTICLES_DEFAULTS: ArticlesPageConfig = {
  heroEyebrow: '内容发现',
  heroTitle: '教程资讯',
  heroDescription: '阅读资源使用指南、平台公告与交易建议，快速了解最新内容。',
  loadingText: '文章加载中...',
  emptyText: '暂无文章',
  errorText: '文章加载失败，请稍后重试',
  bottomNavText1: '首页',
  bottomNavText2: '资源',
  bottomNavText3: '组合包',
  bottomNavText4: '我的',
};

export function useArticlesPageConfig(): ArticlesPageConfig {
  return useConfig('articles', ARTICLES_DEFAULTS);
}

// ============================================================
// 文章详情（article-detail）
// ============================================================

export interface ArticleDetailPageConfig {
  backLinkText: string;
  loadingText: string;
  loadingDescription: string;
  errorText: string;
  returnLinkText: string;
  noContentText: string;
  pinnedBadgeText: string;
}

const ARTICLE_DETAIL_DEFAULTS: ArticleDetailPageConfig = {
  backLinkText: '返回文章列表',
  loadingText: '文章加载中...',
  loadingDescription: '正在获取文章详情',
  errorText: '文章详情加载失败，请稍后重试',
  returnLinkText: '返回文章列表',
  noContentText: '暂无正文内容',
  pinnedBadgeText: '置顶',
};

export function useArticleDetailPageConfig(): ArticleDetailPageConfig {
  return useConfig('article-detail', ARTICLE_DETAIL_DEFAULTS);
}

// ============================================================
// 公开问答（qa）
// ============================================================

export interface QaPageConfig {
  heroEyebrow: string;
  heroTitle: string;
  heroDescription: string;
  formTitle: string;
  formDescription: string;
  resourceIdLabel: string;
  resourceIdPlaceholder: string;
  contentLabel: string;
  contentPlaceholder: string;
  submitButtonText: string;
  submittingText: string;
  loadingText: string;
  emptyText: string;
  errorText: string;
  bottomNavText1: string;
  bottomNavText2: string;
  bottomNavText3: string;
  bottomNavText4: string;
  errorContentRequired: string;
  errorLoginRequired: string;
  errorSubmitFailed: string;
  successSubmitMessage: string;
  successSubmitRefreshFailed: string;
  badgeAnswered: string;
  badgePending: string;
  labelResource: string;
  labelPublicQuestion: string;
  replyLabel: string;
  pendingMessage: string;
}

const QA_DEFAULTS: QaPageConfig = {
  heroEyebrow: '内容发现',
  heroTitle: '公开问答',
  heroDescription: '浏览用户常见问题与回复，也可以提交新的资源相关问题。',
  formTitle: '提交问题',
  formDescription: '',
  resourceIdLabel: '关联资源（选填）',
  resourceIdPlaceholder: '搜索资源标题，可不选',
  contentLabel: '提问内容',
  contentPlaceholder: '例如：购买后是否支持商用或二次开发？',
  submitButtonText: '提交提问',
  submittingText: '提交中...',
  loadingText: '公开问答加载中...',
  emptyText: '暂无公开问答',
  errorText: '公开问答加载失败，请稍后重试',
  bottomNavText1: '首页',
  bottomNavText2: '资源',
  bottomNavText3: '组合包',
  bottomNavText4: '我的',
  errorContentRequired: '请输入提问内容',
  errorLoginRequired: '请先登录后再提交问题',
  errorSubmitFailed: '提问提交失败，请稍后重试',
  successSubmitMessage: '提问已提交',
  successSubmitRefreshFailed: '提问已提交，列表刷新失败，请稍后手动刷新',
  badgeAnswered: '已回复',
  badgePending: '等待回复',
  labelResource: '资源',
  labelPublicQuestion: '公共问题',
  replyLabel: '回复：',
  pendingMessage: '问题已提交，等待回复。',
};

export function useQaPageConfig(): QaPageConfig {
  return useConfig('qa', QA_DEFAULTS);
}

// ============================================================
// 搜索（search）
// ============================================================

export interface SearchPageConfig {
  heroEyebrow: string;
  heroTitle: string;
  heroDescription: string;
  searchPlaceholder: string;
  resultTitle: string;
  loadingText: string;
  emptyText: string;
  noResultText: string;
  errorText: string;
}

const SEARCH_DEFAULTS: SearchPageConfig = {
  heroEyebrow: '全站搜索',
  heroTitle: '搜索',
  heroDescription: '输入关键词，优先发现资源结果，并继续探索相关专题与组合包。',
  searchPlaceholder: '搜索资源、文章、组合包...',
  resultTitle: '资源结果',
  loadingText: '资源搜索中...',
  emptyText: '暂无匹配资源',
  noResultText: '暂无匹配资源',
  errorText: '搜索结果加载失败，请稍后重试',
};

export function useSearchPageConfig(): SearchPageConfig {
  return useConfig('search', SEARCH_DEFAULTS);
}

// ============================================================
// 登录（login）
// ============================================================

export interface LoginPageConfig {
  heroEyebrow: string;
  heroTitle: string;
  heroDescription: string;
  loginTabText: string;
  registerTabText: string;
  loginButtonText: string;
  registerButtonText: string;
  forgotPasswordLinkText: string;
  registerLinkText: string;
}

const LOGIN_DEFAULTS: LoginPageConfig = {
  heroEyebrow: 'Shiyuan 用户侧',
  heroTitle: '用户登录',
  heroDescription: '使用邮箱和密码登录；普通用户也可使用邮箱验证码登录，管理员还需额外输入邮箱验证码。',
  loginTabText: '登录',
  registerTabText: '注册账号',
  loginButtonText: '登录',
  registerButtonText: '注册',
  forgotPasswordLinkText: '忘记密码？',
  registerLinkText: '注册新账号',
};

export function useLoginPageConfig(): LoginPageConfig {
  return useConfig('login', LOGIN_DEFAULTS);
}

// ============================================================
// 订单详情（order-detail）
// ============================================================

export interface OrderDetailPageConfig {
  heroEyebrow: string;
  loadingTitle: string;
  loadingDescription: string;
  errorTitle: string;
  errorNotFound: string;
  errorLoadFailed: string;
  errorOrderNotFound: string;
  backLinkText: string;
  statusPendingPayment: string;
  statusPaid: string;
  statusCancelled: string;
  statusRefunding: string;
  statusRefunded: string;
  labelAmount: string;
  labelStatus: string;
  labelCreatedAt: string;
  labelOrderType: string;
  typeMembership: string;
  typeBundle: string;
  typeResource: string;
  resourcesSectionTitle: string;
  bundleResourcesSectionTitle: string;
  viewResourceLinkText: string;
}

const ORDER_DETAIL_DEFAULTS: OrderDetailPageConfig = {
  heroEyebrow: '订单详情',
  loadingTitle: '订单加载中',
  loadingDescription: '正在获取订单详情...',
  errorTitle: '订单不存在',
  errorNotFound: '未找到该订单',
  errorLoadFailed: '订单加载失败，请稍后重试',
  errorOrderNotFound: '订单不存在',
  backLinkText: '← 返回订单列表',
  statusPendingPayment: '待支付',
  statusPaid: '已支付',
  statusCancelled: '已取消',
  statusRefunding: '退款中',
  statusRefunded: '已退款',
  labelAmount: '金额',
  labelStatus: '状态',
  labelCreatedAt: '创建时间',
  labelOrderType: '订单类型',
  typeMembership: '会员',
  typeBundle: '组合包',
  typeResource: '资源',
  resourcesSectionTitle: '关联资源',
  bundleResourcesSectionTitle: '组合包资源',
  viewResourceLinkText: '查看资源详情',
};

export function useOrderDetailPageConfig(): OrderDetailPageConfig {
  return useConfig('order-detail', ORDER_DETAIL_DEFAULTS);
}

// ============================================================
// 交付凭证（delivery）
// ============================================================

export interface DeliveryPageConfig {
  noticeTitle: string;
  noticeContent: string;
}

const DELIVERY_DEFAULTS: DeliveryPageConfig = {
  noticeTitle: '交付凭证使用提醒',
  noticeContent: '请先转存到自己的网盘后再下载，避免链接失效。资源仅限本人在授权范围内使用，请勿传播、转售或用于违法用途。\n如链接失效、提取码错误或文件缺失，请通过订单详情申请补发或联系客服处理。',
};

export function useDeliveryPageConfig(): DeliveryPageConfig {
  return useConfig('delivery', DELIVERY_DEFAULTS);
}

// ============================================================
// 资源详情（resource-detail）
// ============================================================

export interface ResourceDetailPageConfig {
  loadingTitle: string;
  loadingDescription: string;
  errorTitle: string;
  errorDescription: string;
  errorLoadFailed: string;
  errorDeliveryFailed: string;
  errorOrderFailed: string;
  errorPaymentFailed: string;
  sectionDescription: string;
  emptyDescription: string;
  sectionInteraction: string;
  interactionHint: string;
  labelCurrentPrice: string;
  labelViews: string;
  labelSales: string;
  labelStock: string;
  stockSufficient: string;
  tagMemberResource: string;
  tagOutOfStock: string;
  memberPriceFormat: string;
  ctaLoginToBuy: string;
  ctaViewDelivery: string;
  ctaNotAvailable: string;
  ctaOutOfStock: string;
  ctaMemberFree: string;
  ctaBuyNow: string;
}

const RESOURCE_DETAIL_DEFAULTS: ResourceDetailPageConfig = {
  loadingTitle: '资源加载中...',
  loadingDescription: '正在获取资源详情',
  errorTitle: '加载失败',
  errorDescription: '未找到资源',
  errorLoadFailed: '资源详情加载失败，请稍后重试',
  errorDeliveryFailed: '交付打开失败，请稍后重试',
  errorOrderFailed: '下单失败，请稍后重试',
  errorPaymentFailed: '支付失败，请确认后重试',
  sectionDescription: '资源说明',
  emptyDescription: '暂无资源说明。',
  sectionInteraction: '资源互动',
  interactionHint: '收藏资源、分享使用反馈，或向卖家咨询资源细节。',
  labelCurrentPrice: '当前价格',
  labelViews: '浏览',
  labelSales: '销量',
  labelStock: '库存',
  stockSufficient: '充足',
  tagMemberResource: '会员资源',
  tagOutOfStock: '暂时缺货',
  memberPriceFormat: '会员价 {price}',
  ctaLoginToBuy: '登录后购买',
  ctaViewDelivery: '查看交付',
  ctaNotAvailable: '暂不可购买',
  ctaOutOfStock: '暂时缺货',
  ctaMemberFree: '会员免费获取',
  ctaBuyNow: '立即购买',
};

export function useResourceDetailPageConfig(): ResourceDetailPageConfig {
  return useConfig('resource-detail', RESOURCE_DETAIL_DEFAULTS);
}

// ============================================================
// 组合包详情（bundle-detail）
// ============================================================

export interface BundleDetailPageConfig {
  loadingTitle: string;
  loadingDescription: string;
  errorTitle: string;
  errorDescription: string;
  errorLoadFailed: string;
  errorOrderFailed: string;
  errorPaymentFailed: string;
  successUnlocked: string;
  backLinkText: string;
  tagUnlocked: string;
  emptyDescription: string;
  labelResourceCount: string;
  resourceCountFormat: string;
  labelSavings: string;
  savingsFormat: string;
  labelBundlePrice: string;
  bundlePriceFormat: string;
  labelMemberPrice: string;
  memberPriceFormat: string;
  labelCurrentPrice: string;
  currentPriceFormat: string;
  sectionResources: string;
  emptyResources: string;
  ctaBuyNow: string;
  ctaSubmitting: string;
  goToDashboard: string;
  paymentHint: string;
}

const BUNDLE_DETAIL_DEFAULTS: BundleDetailPageConfig = {
  loadingTitle: '组合包加载中...',
  loadingDescription: '正在获取组合包详情',
  errorTitle: '加载失败',
  errorDescription: '未找到组合包',
  errorLoadFailed: '组合包详情加载失败，请稍后重试',
  errorOrderFailed: '下单失败，请稍后重试',
  errorPaymentFailed: '支付失败，请确认后重试',
  successUnlocked: '支付成功，组合包已解锁',
  backLinkText: '返回组合包列表',
  tagUnlocked: '已解锁',
  emptyDescription: '暂无组合包说明。',
  labelResourceCount: '资源数量',
  resourceCountFormat: '{count} 个资源',
  labelSavings: '节省金额',
  savingsFormat: '节省 {amount}',
  labelBundlePrice: '套餐价',
  bundlePriceFormat: '套餐价 {amount}',
  labelMemberPrice: '会员价',
  memberPriceFormat: '会员价 {amount}',
  labelCurrentPrice: '当前价',
  currentPriceFormat: '当前价 {amount}',
  sectionResources: '包含资源',
  emptyResources: '暂无包含资源',
  ctaBuyNow: '一键购买',
  ctaSubmitting: '下单中...',
  goToDashboard: '进入个人中心',
  paymentHint: '支付成功后将解锁组合包内全部资源。',
};

export function useBundleDetailPageConfig(): BundleDetailPageConfig {
  return useConfig('bundle-detail', BUNDLE_DETAIL_DEFAULTS);
}

// ============================================================
// 星星充值（star-recharge）
// ============================================================

export interface StarRechargePageConfig {
  heroEyebrow: string;
  heroTitle: string;
  heroDescription: string;
  labelAmount: string;
  labelCurrency: string;
  estimatedStarsFormat: string;
  rateFormat: string;
  confirmHint: string;
  submitButtonText: string;
  submittingText: string;
}

const STAR_RECHARGE_DEFAULTS: StarRechargePageConfig = {
  heroEyebrow: '星币钱包',
  heroTitle: '充值星币',
  heroDescription: '星币用于资源、组合包、会员开通与补支付。选择充值套餐，支付成功后星币即时到账。',
  labelAmount: '充值金额',
  labelCurrency: '充值币种',
  estimatedStarsFormat: '预计到账 {stars} 星币',
  rateFormat: '汇率：1 {code} = {rate} 星币',
  confirmHint: '选择套餐后创建充值订单，支付成功后星币即时到账。',
  submitButtonText: '确认充值',
  submittingText: '充值中...',
};

export function useStarRechargePageConfig(): StarRechargePageConfig {
  return useConfig('star-recharge', STAR_RECHARGE_DEFAULTS);
}

// ============================================================
// 专题列表（topics）
// ============================================================

export interface TopicsPageConfig {
  heroEyebrow: string;
  heroTitle: string;
  heroDescription: string;
  loadingText: string;
  emptyText: string;
  errorText: string;
}

const TOPICS_DEFAULTS: TopicsPageConfig = {
  heroEyebrow: '内容发现',
  heroTitle: '专题页',
  heroDescription: '探索主题化资源专题，用精选内容快速定位适合你的交易资源。',
  loadingText: '专题加载中...',
  emptyText: '暂无专题',
  errorText: '专题加载失败，请稍后重试',
};

export function useTopicsPageConfig(): TopicsPageConfig {
  return useConfig('topics', TOPICS_DEFAULTS);
}

// ============================================================
// 专题详情（topic-detail）
// ============================================================

export interface TopicDetailPageConfig {
  heroEyebrow: string;
  loadingTitle: string;
  loadingDescription: string;
  errorText: string;
  backLinkText: string;
  emptyContent: string;
  sectionResources: string;
  emptyResources: string;
}

const TOPIC_DETAIL_DEFAULTS: TopicDetailPageConfig = {
  heroEyebrow: '内容发现',
  loadingTitle: '专题加载中...',
  loadingDescription: '正在获取专题详情',
  errorText: '专题详情加载失败，请稍后重试',
  backLinkText: '返回专题列表',
  emptyContent: '暂无专题正文',
  sectionResources: '关联资源',
  emptyResources: '暂无关联资源',
};

export function useTopicDetailPageConfig(): TopicDetailPageConfig {
  return useConfig('topic-detail', TOPIC_DETAIL_DEFAULTS);
}

// ============================================================
// 全局配置（global）
// ============================================================

export interface GlobalConfig {
  brandName: string;
  loginText: string;
  adminBackText: string;
  drawerBrandName: string;
  drawerCloseText: string;
  drawerLogoutText: string;
  drawerLoginText: string;
  adminDrawerTitle: string;
  adminDrawerCloseText: string;
  adminDrawerBackText: string;
}

const GLOBAL_DEFAULTS: GlobalConfig = {
  brandName: '拾源',
  loginText: '登录',
  adminBackText: '前台',
  drawerBrandName: '拾源',
  drawerCloseText: '关闭',
  drawerLogoutText: '退出登录',
  drawerLoginText: '登录 / 注册',
  adminDrawerTitle: '后台管理',
  adminDrawerCloseText: '关闭',
  adminDrawerBackText: '返回前台',
};

export function useGlobalConfig(): GlobalConfig {
  return useConfig('global', GLOBAL_DEFAULTS);
}

import { lazy, Suspense } from 'react';
import { Navigate, createBrowserRouter } from 'react-router-dom';
import { Spin } from 'antd';
import { AdminGuard } from './auth/AdminGuard';
import { AdminShell } from './layout/AdminShell';
import { LoginPage } from './pages/LoginPage';

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })));
const OrdersPage = lazy(() => import('./pages/OrdersPage').then((module) => ({ default: module.OrdersPage })));
const RefundsPage = lazy(() => import('./pages/RefundsPage').then((module) => ({ default: module.RefundsPage })));
const ResourcesPage = lazy(() => import('./pages/ResourcesPage').then((module) => ({ default: module.ResourcesPage })));
const CategoriesPage = lazy(() => import('./pages/CategoriesPage').then((module) => ({ default: module.CategoriesPage })));
const BundlesPage = lazy(() => import('./pages/BundlesPage').then((module) => ({ default: module.BundlesPage })));
const MembershipPage = lazy(() => import('./pages/MembershipPage').then((module) => ({ default: module.MembershipPage })));
const CouponsPage = lazy(() => import('./pages/CouponsPage').then((module) => ({ default: module.CouponsPage })));
const BannersPage = lazy(() => import('./pages/BannersPage').then((module) => ({ default: module.BannersPage })));
const ArticlesPage = lazy(() => import('./pages/ArticlesPage').then((module) => ({ default: module.ArticlesPage })));
const TopicsPage = lazy(() => import('./pages/TopicsPage').then((module) => ({ default: module.TopicsPage })));
const NoticesPage = lazy(() => import('./pages/NoticesPage').then((module) => ({ default: module.NoticesPage })));
const QuestionsPage = lazy(() => import('./pages/QuestionsPage').then((module) => ({ default: module.QuestionsPage })));
const CommentsPage = lazy(() => import('./pages/CommentsPage').then((module) => ({ default: module.CommentsPage })));
const AvatarReviewsPage = lazy(() => import('./pages/AvatarReviewsPage').then((module) => ({ default: module.AvatarReviewsPage })));
const UnbanAppealsPage = lazy(() => import('./pages/UnbanAppealsPage').then((module) => ({ default: module.UnbanAppealsPage })));
const CampaignsPage = lazy(() => import('./pages/CampaignsPage').then((module) => ({ default: module.CampaignsPage })));
const MediaAssetsPage = lazy(() => import('./pages/MediaAssetsPage').then((module) => ({ default: module.MediaAssetsPage })));
const PaymentChannelsPage = lazy(() => import('./pages/PaymentChannelsPage').then((module) => ({ default: module.PaymentChannelsPage })));
const RechargePackagesPage = lazy(() => import('./pages/RechargePackagesPage').then((module) => ({ default: module.RechargePackagesPage })));
const SiteSettingsPage = lazy(() => import('./pages/SiteSettingsPage').then((module) => ({ default: module.SiteSettingsPage })));
const PageConfigsPage = lazy(() => import('./pages/PageConfigsPage').then((module) => ({ default: module.PageConfigsPage })));
const OrganizationsPage = lazy(() => import('./pages/OrganizationsPage').then((module) => ({ default: module.OrganizationsPage })));
const AdminRolesPage = lazy(() => import('./pages/AdminRolesPage').then((module) => ({ default: module.AdminRolesPage })));
const LoginSecurityPage = lazy(() => import('./pages/LoginSecurityPage').then((module) => ({ default: module.LoginSecurityPage })));
const EmailRelaysPage = lazy(() => import('./pages/EmailRelaysPage').then((module) => ({ default: module.EmailRelaysPage })));
const FinancePage = lazy(() => import('./pages/FinancePage').then((module) => ({ default: module.FinancePage })));
const WalletTransactionsPage = lazy(() => import('./pages/WalletTransactionsPage').then((module) => ({ default: module.WalletTransactionsPage })));
const PaymentAttemptsPage = lazy(() => import('./pages/PaymentAttemptsPage').then((module) => ({ default: module.PaymentAttemptsPage })));
const AuditRiskPage = lazy(() => import('./pages/AuditRiskPage').then((module) => ({ default: module.AuditRiskPage })));
const OperationsCenterPage = lazy(() => import('./pages/OperationsCenterPage').then((module) => ({ default: module.OperationsCenterPage })));
const DeliveryGrantsPage = lazy(() => import('./pages/DeliveryGrantsPage').then((module) => ({ default: module.DeliveryGrantsPage })));
const DeliveryOpenLogsPage = lazy(() => import('./pages/DeliveryOpenLogsPage').then((module) => ({ default: module.DeliveryOpenLogsPage })));
const MembershipSubscriptionsPage = lazy(() => import('./pages/MembershipSubscriptionsPage').then((module) => ({ default: module.MembershipSubscriptionsPage })));
const UsersPage = lazy(() => import('./pages/UsersPage').then((module) => ({ default: module.UsersPage })));
const TicketsPage = lazy(() => import('./pages/TicketsPage').then((module) => ({ default: module.TicketsPage })));

function PageFallback() {
  return <div style={{ display: 'grid', placeItems: 'center', minHeight: 240 }}><Spin /></div>;
}

function page(element: React.ReactNode) {
  return <Suspense fallback={<PageFallback />}>{element}</Suspense>;
}

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <AdminGuard />,
    children: [
      {
        path: '/',
        element: <AdminShell />,
        children: [
          { index: true, element: page(<DashboardPage />) },
          { path: 'orders', element: page(<OrdersPage />) },
          { path: 'refunds', element: page(<RefundsPage />) },
          { path: 'resources', element: page(<ResourcesPage />) },
          { path: 'categories', element: page(<CategoriesPage />) },
          { path: 'bundles', element: page(<BundlesPage />) },
          { path: 'membership', element: page(<MembershipPage />) },
          { path: 'coupons', element: page(<CouponsPage />) },
          { path: 'banners', element: page(<BannersPage />) },
          { path: 'articles', element: page(<ArticlesPage />) },
          { path: 'topics', element: page(<TopicsPage />) },
          { path: 'notices', element: page(<NoticesPage />) },
          { path: 'questions', element: page(<QuestionsPage />) },
          { path: 'comments', element: page(<CommentsPage />) },
          { path: 'avatar-reviews', element: page(<AvatarReviewsPage />) },
          { path: 'unban-appeals', element: page(<UnbanAppealsPage />) },
          { path: 'campaigns', element: page(<CampaignsPage />) },
          { path: 'media-assets', element: page(<MediaAssetsPage />) },
          { path: 'payment-channels', element: page(<PaymentChannelsPage />) },
          { path: 'recharge-packages', element: page(<RechargePackagesPage />) },
          { path: 'site-settings', element: page(<SiteSettingsPage />) },
          { path: 'page-configs', element: page(<PageConfigsPage />) },
          { path: 'organizations', element: page(<OrganizationsPage />) },
          { path: 'admin-roles', element: page(<AdminRolesPage />) },
          { path: 'login-security', element: page(<LoginSecurityPage />) },
          { path: 'email-relays', element: page(<EmailRelaysPage />) },
          { path: 'finance', element: page(<FinancePage />) },
          { path: 'wallet-transactions', element: page(<WalletTransactionsPage />) },
          { path: 'payment-attempts', element: page(<PaymentAttemptsPage />) },
          { path: 'audit-risk', element: page(<AuditRiskPage />) },
          { path: 'operations-center', element: page(<OperationsCenterPage />) },
          { path: 'delivery-grants', element: page(<DeliveryGrantsPage />) },
          { path: 'delivery-open-logs', element: page(<DeliveryOpenLogsPage />) },
          { path: 'membership-subscriptions', element: page(<MembershipSubscriptionsPage />) },
          { path: 'users', element: page(<UsersPage />) },
          { path: 'tickets', element: page(<TicketsPage />) },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
], { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' });

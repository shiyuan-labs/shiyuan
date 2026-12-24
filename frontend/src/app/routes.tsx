/* eslint-disable react-refresh/only-export-components */
import * as React from 'react';
import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom';
import { MobileLayout } from '../widgets/MobileLayout';
import { RequireAuth } from '../features/auth/RequireAuth';

const HomePage = React.lazy(() => import('../pages/HomePage'));
const LoginPage = React.lazy(() => import('../pages/LoginPage'));
const ResourceListPage = React.lazy(() => import('../pages/ResourceListPage'));
const CategoriesPage = React.lazy(() => import('../pages/CategoriesPage'));
const CategoryPage = React.lazy(() => import('../pages/CategoryPage'));
const ResourceDetailPage = React.lazy(() => import('../pages/ResourceDetailPage'));
const SearchPage = React.lazy(() => import('../pages/SearchPage'));
const VipPage = React.lazy(() => import('../pages/VipPage'));
const FavoritesPage = React.lazy(() => import('../pages/FavoritesPage'));
const LibraryPage = React.lazy(() => import('../pages/LibraryPage'));
const DashboardPage = React.lazy(() => import('../pages/DashboardPage'));
const StarRechargePage = React.lazy(() => import('../pages/StarRechargePage'));
const ArticleDetailPage = React.lazy(() => import('../pages/ArticleDetailPage'));
const ArticlesPage = React.lazy(() => import('../pages/ArticlesPage'));
const TopicDetailPage = React.lazy(() => import('../pages/TopicDetailPage'));
const TopicsPage = React.lazy(() => import('../pages/TopicsPage'));
const BundlesPage = React.lazy(() => import('../pages/BundlesPage'));
const BundleDetailPage = React.lazy(() => import('../pages/BundleDetailPage'));
const QaPage = React.lazy(() => import('../pages/QaPage'));
const GroupBuyPage = React.lazy(() => import('../pages/GroupBuyPage'));
const OrderDetailPage = React.lazy(() => import('../pages/OrderDetailPage'));
const OnlinePaymentPage = React.lazy(() => import('../pages/OnlinePaymentPage'));
const PaymentReturnPage = React.lazy(() => import('../pages/PaymentReturnPage'));
const LegalPage = React.lazy(() => import('../pages/LegalPage'));
const ForgotPasswordPage = React.lazy(() => import('../pages/ForgotPasswordPage'));
const ChangePasswordPage = React.lazy(() => import('../pages/ChangePasswordPage'));
const SessionsPage = React.lazy(() => import('../pages/SessionsPage'));
const DeactivateAccountPage = React.lazy(() => import('../pages/DeactivateAccountPage'));
const UnbanPage = React.lazy(() => import('../pages/UnbanPage'));
const NotFoundPage = React.lazy(() => import('../pages/NotFoundPage'));

function PageFallback() {
  return <div className="page-card">页面加载中...</div>;
}

function withSuspense(element: React.ReactNode) {
  return <React.Suspense fallback={<PageFallback />}>{element}</React.Suspense>;
}

function HomeFeedLayout() {
  return (
    <>
      <React.Suspense fallback={<PageFallback />}>
        <HomePage />
      </React.Suspense>
      <Outlet />
    </>
  );
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: <MobileLayout />,
    children: [
      {
        element: <HomeFeedLayout />,
        children: [{ index: true }],
      },
      { path: 'login', element: withSuspense(<LoginPage />) },
      { path: 'forgot-password', element: withSuspense(<ForgotPasswordPage />) },
      { path: 'account/change-password', element: withSuspense(<ChangePasswordPage />) },
      { path: 'account/sessions', element: withSuspense(<SessionsPage />) },
      { path: 'account/deactivate', element: withSuspense(<DeactivateAccountPage />) },
      {
        path: 'resources',
        element: withSuspense(<ResourceListPage />),
      },
      {
        path: 'resources/:slug',
        element: withSuspense(<ResourceDetailPage />),
      },
      {
        path: 'categories',
        element: withSuspense(<CategoriesPage />),
      },
      {
        path: 'categories/:slug',
        element: withSuspense(<CategoryPage />),
      },
      {
        path: 'search',
        element: withSuspense(<SearchPage />),
      },
      {
        path: 'bundles',
        element: withSuspense(<BundlesPage />),
      },
      {
        path: 'bundles/:slug',
        element: withSuspense(<BundleDetailPage />),
      },
      {
        path: 'vip',
        element: withSuspense(<VipPage />),
      },
      {
        path: 'favorites',
        element: withSuspense(<FavoritesPage />),
      },
      {
        path: 'library',
        element: withSuspense(<LibraryPage />),
      },
      {
        path: 'articles',
        element: withSuspense(<ArticlesPage />),
      },
      {
        path: 'articles/:slug',
        element: withSuspense(<ArticleDetailPage />),
      },
      {
        path: 'topics',
        element: withSuspense(<TopicsPage />),
      },
      {
        path: 'topics/:slug',
        element: withSuspense(<TopicDetailPage />),
      },
      {
        path: 'qa',
        element: withSuspense(<QaPage />),
      },
      {
        path: 'activities/:slug',
        element: withSuspense(<GroupBuyPage />),
      },
      {
        path: 'orders/:orderNo',
        element: withSuspense(<OrderDetailPage />),
      },
      {
        path: 'pay/:orderNo',
        element: withSuspense(<RequireAuth><OnlinePaymentPage /></RequireAuth>),
      },
      {
        path: 'payment/return',
        element: withSuspense(<RequireAuth><PaymentReturnPage /></RequireAuth>),
      },
      {
        path: 'dashboard',
        element: withSuspense(<DashboardPage />),
      },
      {
        path: 'recharge',
        element: withSuspense(<StarRechargePage />),
      },
      {
        path: 'account/unban',
        element: withSuspense(<RequireAuth><UnbanPage /></RequireAuth>),
      },
      {
        path: 'legal/refund-policy',
        element: <Navigate to="/legal/terms" replace />,
      },
      {
        path: 'legal/:page',
        element: withSuspense(<LegalPage />),
      },
      {
        path: '*',
        element: withSuspense(<NotFoundPage />),
      },
    ],
  },
]);

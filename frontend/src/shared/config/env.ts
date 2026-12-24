const inferredAdminBaseUrl = typeof window === 'undefined'
  ? 'http://127.0.0.1:8082'
  : `${window.location.protocol}//${window.location.hostname}:8082`;

export const env = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
  adminBaseUrl: (import.meta.env.VITE_ADMIN_BASE_URL || inferredAdminBaseUrl).replace(/\/+$/, ''),
};

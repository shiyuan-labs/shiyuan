import type { ReactNode } from 'react';
import { useSyncExternalStore } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { hasUserSession } from './authStore';
import { USER_SESSION_EXPIRED_EVENT } from '../../shared/auth/sessionEvents';

type RequireAuthProps = {
  children: ReactNode;
};

function subscribe(callback: () => void) {
  // Do not react to manual clearUserSession(): the click handler owns the
  // navigation (logout -> home, switch account -> login). Only react to
  // server-confirmed expiration and changes made by other tabs.
  window.addEventListener(USER_SESSION_EXPIRED_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(USER_SESSION_EXPIRED_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

function getSnapshot() {
  return hasUserSession();
}

export function RequireAuth({ children }: RequireAuthProps) {
  const location = useLocation();
  const currentPath = `${location.pathname}${location.search}`;
  const authenticated = useSyncExternalStore(subscribe, getSnapshot, () => false);

  if (!authenticated) {
    return <Navigate to={`/login?redirect=${encodeURIComponent(currentPath)}`} replace />;
  }

  return <>{children}</>;
}

import { Spin } from 'antd';
import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ADMIN_SESSION_CHANGED_EVENT, getAdminSession, hydrateAdminSession } from '../api/client';

export function AdminGuard() {
  const location = useLocation();
  const [session, setSession] = useState(() => getAdminSession());
  const [checking, setChecking] = useState(() => !getAdminSession());

  useEffect(() => {
    const sync = () => setSession(getAdminSession());
    window.addEventListener('storage', sync);
    window.addEventListener(ADMIN_SESSION_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(ADMIN_SESSION_CHANGED_EVENT, sync);
    };
  }, []);

  useEffect(() => {
    if (session) {
      setChecking(false);
      return;
    }

    let active = true;
    setChecking(true);
    hydrateAdminSession()
      .then((restored) => {
        if (!active) return;
        setSession(restored ? getAdminSession() : null);
        setChecking(false);
      })
      .catch(() => {
        if (!active) return;
        setSession(null);
        setChecking(false);
      });

    return () => {
      active = false;
    };
  }, [session]);

  if (checking) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}

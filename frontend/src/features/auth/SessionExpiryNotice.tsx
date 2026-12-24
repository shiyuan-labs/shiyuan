import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { hasUserSession, USER_SESSION_CHANGED_EVENT } from './authStore';
import { USER_SESSION_EXPIRED_EVENT } from '../../shared/auth/sessionEvents';
import './SessionExpiryNotice.css';

export function SessionExpiryNotice() {
  const [visible, setVisible] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const handleExpired = () => setVisible(true);
    const handleChanged = () => {
      if (hasUserSession()) setVisible(false);
    };

    window.addEventListener(USER_SESSION_EXPIRED_EVENT, handleExpired);
    window.addEventListener(USER_SESSION_CHANGED_EVENT, handleChanged);
    window.addEventListener('storage', handleChanged);
    return () => {
      window.removeEventListener(USER_SESSION_EXPIRED_EVENT, handleExpired);
      window.removeEventListener(USER_SESSION_CHANGED_EVENT, handleChanged);
      window.removeEventListener('storage', handleChanged);
    };
  }, []);

  if (!visible || location.pathname.startsWith('/login')) return null;

  const redirect = `${location.pathname}${location.search}`;
  return (
    <div className="session-expiry-notice" role="status">
      <span>登录已过期，请重新登录后继续操作。</span>
      <div className="session-expiry-notice__actions">
        <button type="button" onClick={() => navigate(`/login?redirect=${encodeURIComponent(redirect)}`)}>
          重新登录
        </button>
        <button type="button" className="session-expiry-notice__dismiss" onClick={() => setVisible(false)}>
          稍后
        </button>
      </div>
    </div>
  );
}

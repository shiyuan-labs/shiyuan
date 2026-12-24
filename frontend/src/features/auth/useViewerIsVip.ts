import { useEffect, useState } from 'react';
import { getUserSession, USER_SESSION_CHANGED_EVENT } from './authStore';

/** Keeps marketing prices in sync with login/logout and membership refresh. */
export function useViewerIsVip() {
  const [isVip, setIsVip] = useState(() => Boolean(getUserSession()?.user.isVip));

  useEffect(() => {
    const refresh = () => setIsVip(Boolean(getUserSession()?.user.isVip));

    window.addEventListener(USER_SESSION_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(USER_SESSION_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  return isVip;
}

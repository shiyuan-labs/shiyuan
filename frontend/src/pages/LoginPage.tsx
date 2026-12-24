import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { LoginForm } from '../features/auth/LoginForm';
import { RegisterForm } from '../features/auth/RegisterForm';
import { hasUserSession, USER_SESSION_CHANGED_EVENT } from '../features/auth/authStore';
import { useLoginPageConfig } from '../entities/pageConfig/pageConfigHooks';
import './LoginPage.css';
import '../shared/styles/market-pages.css';

function getSafeRedirect(search: string) {
  const redirect = new URLSearchParams(search).get('redirect');

  if (!redirect) {
    return '/dashboard';
  }

  const normalizedRedirect = redirect.toLowerCase();

  if (!redirect.startsWith('/') || redirect.startsWith('//') || normalizedRedirect.startsWith('/admin')) {
    return '/dashboard';
  }

  return redirect;
}

export default function LoginPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const location = useLocation();
  const navigate = useNavigate();
  const redirectTo = useMemo(() => getSafeRedirect(location.search), [location.search]);
  const config = useLoginPageConfig();

  useEffect(() => {
    const sync = () => {
      if (hasUserSession()) navigate(redirectTo, { replace: true });
    };
    window.addEventListener(USER_SESSION_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(USER_SESSION_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [navigate, redirectTo]);

  if (hasUserSession()) {
    return <Navigate to={redirectTo} replace />;
  }

  function handleSuccess() {
    navigate(redirectTo, { replace: true });
  }

  return (
    <section className="login-page">
      <div className="login-page__hero">
        <p className="page-eyebrow">{config.heroEyebrow}</p>
        <h1>{config.heroTitle}</h1>
        <p>{config.heroDescription}</p>
      </div>

      <div className="login-page__auth">
      <div className="login-page__tabs" role="tablist" aria-label="登录注册切换">
        <button type="button" className={mode === 'login' ? 'login-page__tab login-page__tab--active' : 'login-page__tab'} onClick={() => setMode('login')}>{config.loginTabText}</button>
        <button type="button" className={mode === 'register' ? 'login-page__tab login-page__tab--active' : 'login-page__tab'} onClick={() => setMode('register')}>{config.registerTabText}</button>
      </div>

      <div className="login-page__panel">
        {mode === 'login' ? <LoginForm onSuccess={handleSuccess} config={config} /> : <RegisterForm onSuccess={handleSuccess} config={config} />}
      </div>
      </div>
    </section>
  );
}

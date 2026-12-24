import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../shared/ui/Button';
import { Card } from '../shared/ui/Card';
import { createApiError } from '../shared/api/http';
import { clearUserSession } from '../features/auth/authStore';
import { RequireAuth } from '../features/auth/RequireAuth';
import { fetchAccountSessions, logoutOtherDevices, revokeAccountSession, type AccountSession } from '../features/auth/sessionApi';
import './SessionsPage.css';

const dateFormatter = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });

function formatDate(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date);
}

function deviceLabel(session: AccountSession) {
  const ua = session.userAgent.toLowerCase();
  if (ua.includes('iphone')) return 'iPhone';
  if (ua.includes('ipad')) return 'iPad';
  if (ua.includes('android')) return 'Android';
  if (ua.includes('windows')) return 'Windows';
  if (ua.includes('mac os')) return 'macOS';
  if (ua.includes('linux')) return 'Linux';
  return '未知设备';
}

function SessionsContent() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<AccountSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setSessions(await fetchAccountSessions());
    } catch (loadError: unknown) {
      setError(createApiError(loadError).message || '登录设备加载失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function revoke(session: AccountSession) {
    if (busyId !== null) return;
    if (!window.confirm(session.isCurrent ? '退出当前设备？退出后需要重新登录。' : '确认退出该设备？')) return;
    setBusyId(session.id);
    setError('');
    setNotice('');
    try {
      const result = await revokeAccountSession(session.id);
      if (result.current) {
        clearUserSession();
        navigate('/login?redirect=%2Faccount%2Fsessions', { replace: true });
        return;
      }
      setSessions((current) => current.filter((item) => item.id !== session.id));
      setNotice('该设备已退出登录');
    } catch (revokeError: unknown) {
      setError(createApiError(revokeError).message || '退出设备失败');
    } finally {
      setBusyId(null);
    }
  }

  async function revokeOthers() {
    if (busyId !== null) return;
    if (!window.confirm('确认退出除当前设备外的所有登录设备？')) return;
    setBusyId(-1);
    setError('');
    setNotice('');
    try {
      const revoked = await logoutOtherDevices();
      setSessions((current) => current.filter((item) => item.isCurrent));
      setNotice(revoked > 0 ? `已退出 ${revoked} 台其他设备` : '没有其他需要退出的设备');
    } catch (revokeError: unknown) {
      setError(createApiError(revokeError).message || '退出其他设备失败');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="sessions-page">
      <div className="sessions-page__hero">
        <p className="page-eyebrow">账号安全</p>
        <h1>登录设备</h1>
        <p>查看当前账号的登录设备，发现异常时可立即退出其他设备。</p>
      </div>

      <Card className="sessions-page__card" as="article">
        <div className="sessions-page__toolbar">
          <Link to="/dashboard">返回个人中心</Link>
          <Button type="button" variant="secondary" onClick={() => void revokeOthers()} disabled={loading || busyId !== null || sessions.length <= 1}>
            退出其他设备
          </Button>
        </div>

        {loading ? <p className="sessions-page__muted">加载中...</p> : null}
        {error ? <p role="alert" className="sessions-page__error">{error}</p> : null}
        {notice ? <p role="status" className="sessions-page__notice">{notice}</p> : null}

        {!loading && sessions.length === 0 ? <p className="sessions-page__muted">暂无有效登录设备</p> : null}

        <ul className="sessions-page__list" aria-label="登录设备列表">
          {sessions.map((session) => (
            <li key={session.id} className="sessions-page__item">
              <div className="sessions-page__item-main">
                <strong>
                  {deviceLabel(session)}
                  {session.isCurrent ? <span className="sessions-page__current">当前设备</span> : null}
                </strong>
                <span>{session.ipAddress || 'IP 未知'}</span>
                <small>{session.userAgent || '浏览器信息未知'}</small>
              </div>
              <dl className="sessions-page__meta">
                <div><dt>最近使用</dt><dd>{formatDate(session.lastUsedAt || session.createdAt)}</dd></div>
                <div><dt>有效期至</dt><dd>{formatDate(session.expiresAt)}</dd></div>
              </dl>
              <Button type="button" variant="secondary" disabled={busyId !== null} onClick={() => void revoke(session)}>
                {busyId === session.id ? '退出中...' : '退出该设备'}
              </Button>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

export default function SessionsPage() {
  return (
    <RequireAuth>
      <SessionsContent />
    </RequireAuth>
  );
}

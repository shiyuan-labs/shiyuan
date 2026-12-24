import type { FormEvent } from 'react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../shared/ui/Button';
import { createApiError } from '../shared/api/http';
import { deactivateAccount } from '../features/auth/authApi';
import { RequireAuth } from '../features/auth/RequireAuth';
import { clearUserSession } from '../features/auth/authStore';
import './LoginPage.css';

function DeactivateAccountContent() {
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setError('');
    if (!password) {
      setError('请输入当前密码');
      return;
    }
    if (!confirmed) {
      setError('请确认你了解注销后果');
      return;
    }

    setSubmitting(true);
    try {
      await deactivateAccount({ password, confirm: true });
      clearUserSession();
      setCompleted(true);
    } catch (deactivateError: unknown) {
      setError(createApiError(deactivateError).message || '账号注销失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="login-page">
      <div className="login-page__hero">
        <p className="page-eyebrow">账号安全</p>
        <h1>注销账号</h1>
        <p>注销会匿名化账号信息并禁用登录。交易与财务记录按合规要求保留，无法恢复账号。</p>
      </div>

      <div className="login-page__auth">
        {completed ? (
          <div className="auth-result">
            <h2>账号已注销</h2>
            <p>所有登录状态已失效。感谢你曾经使用拾源。</p>
            <Link className="auth-result__link" to="/">返回首页</Link>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit}>
            <ul className="auth-result__notes">
              <li>钱包余额必须为 0，未完成订单、处理中退款和未关闭工单需先处理。</li>
              <li>昵称、头像和邮箱会被匿名化，账号将无法登录或找回。</li>
              <li>历史订单、支付与退款记录会按财务要求保留。</li>
            </ul>
            <label>
              <span>当前密码</span>
              <input value={password} onChange={(event) => setPassword(event.target.value)} placeholder="请输入当前密码确认身份" type="password" autoComplete="current-password" />
            </label>
            <label className="auth-consent">
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
              <span>我已了解注销后果，并确认注销此账号</span>
            </label>
            {error ? <p role="alert" className="auth-form__error">{error}</p> : null}
            <Button type="submit" variant="danger" disabled={submitting}>{submitting ? '注销中...' : '确认注销账号'}</Button>
            <p className="auth-form__hint"><Link className="auth-form__link" to="/dashboard">取消，返回个人中心</Link></p>
          </form>
        )}
      </div>
    </section>
  );
}

export default function DeactivateAccountPage() {
  return (
    <RequireAuth>
      <DeactivateAccountContent />
    </RequireAuth>
  );
}

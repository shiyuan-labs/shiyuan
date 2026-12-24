import type { FormEvent } from 'react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../shared/ui/Button';
import { createApiError } from '../shared/api/http';
import { PASSWORD_HINT, validatePassword } from '../shared/validation/password';
import { changePassword } from '../features/auth/authApi';
import { RequireAuth } from '../features/auth/RequireAuth';
import { clearUserSession } from '../features/auth/authStore';
import './LoginPage.css';

function ChangePasswordContent() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setError('');

    if (!currentPassword) {
      setError('请输入当前密码');
      return;
    }
    const passwordError = validatePassword(newPassword);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致');
      return;
    }

    setSubmitting(true);
    try {
      await changePassword({ currentPassword, newPassword });
      clearUserSession();
      setCompleted(true);
    } catch (changeError: unknown) {
      setError(createApiError(changeError).message || '密码修改失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="login-page">
      <div className="login-page__hero">
        <p className="page-eyebrow">账号安全</p>
        <h1>修改密码</h1>
        <p>修改成功后，当前账号在所有设备上的登录状态都会失效。</p>
      </div>

      <div className="login-page__auth">
        {completed ? (
          <div className="auth-result">
            <h2>密码已修改</h2>
            <p>旧登录状态已失效，请使用新密码重新登录。</p>
            <Link className="auth-result__link" to="/login">前往登录</Link>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit}>
            <label>
              <span>当前密码</span>
              <input value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} placeholder="请输入当前密码" type="password" autoComplete="current-password" />
            </label>
            <label>
              <span>新密码</span>
              <input value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="设置新密码" aria-label="新密码" type="password" autoComplete="new-password" />
              <small>{PASSWORD_HINT}</small>
            </label>
            <label>
              <span>确认新密码</span>
              <input value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="再次输入新密码" type="password" autoComplete="new-password" />
            </label>
            {error ? <p role="alert" className="auth-form__error">{error}</p> : null}
            <Button type="submit" disabled={submitting}>{submitting ? '保存中...' : '保存新密码'}</Button>
            <p className="auth-form__hint"><Link className="auth-form__link" to="/dashboard">返回个人中心</Link></p>
          </form>
        )}
      </div>
    </section>
  );
}

export default function ChangePasswordPage() {
  return (
    <RequireAuth>
      <ChangePasswordContent />
    </RequireAuth>
  );
}

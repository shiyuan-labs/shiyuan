import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../shared/ui/Button';
import { createApiError } from '../shared/api/http';
import { PASSWORD_HINT, validatePassword } from '../shared/validation/password';
import { requestPasswordResetCode, resetPassword } from '../features/auth/authApi';
import './LoginPage.css';

export default function ForgotPasswordPage() {
  const [account, setAccount] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [sendingCode, setSendingCode] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [codeMessage, setCodeMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((current) => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  async function handleRequestCode() {
    if (cooldown > 0 || sendingCode) return;
    setError('');
    setCodeMessage('');
    setDevCode('');

    const email = account.trim();
    if (!email || !email.includes('@')) {
      setError('请先填写有效邮箱');
      return;
    }

    setSendingCode(true);
    try {
      const result = await requestPasswordResetCode(email);
      setCooldown(result.cooldownSeconds);
      setCodeMessage('重置验证码已生成，10 分钟内有效。');
      if (result.devCode) {
        setDevCode(result.devCode);
        setVerificationCode(result.devCode);
      }
    } catch (requestError: unknown) {
      setError(createApiError(requestError).message || '验证码发送失败，请稍后重试');
    } finally {
      setSendingCode(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setError('');

    if (!account.trim() || !account.includes('@')) {
      setError('请输入有效邮箱');
      return;
    }
    if (verificationCode.trim().length !== 6) {
      setError('请输入 6 位邮箱验证码');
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
      await resetPassword({
        account: account.trim(),
        verificationCode: verificationCode.trim(),
        newPassword,
      });
      setCompleted(true);
    } catch (resetError: unknown) {
      setError(createApiError(resetError).message || '密码重置失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="login-page">
      <div className="login-page__hero">
        <p className="page-eyebrow">账号安全</p>
        <h1>找回密码</h1>
        <p>通过邮箱验证码重置密码。重置成功后，所有已登录设备都需要重新登录。</p>
      </div>

      <div className="login-page__auth">
        {completed ? (
          <div className="auth-result">
            <h2>密码已重置</h2>
            <p>旧密码和旧登录状态已失效，请使用新密码登录。</p>
            <Link className="auth-result__link" to="/login">返回登录</Link>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit}>
            <label>
              <span>注册邮箱</span>
              <input
                value={account}
                onChange={(event) => {
                  setAccount(event.target.value);
                  setVerificationCode('');
                  setDevCode('');
                  setCodeMessage('');
                }}
                placeholder="请输入注册邮箱"
                autoComplete="email"
                type="email"
              />
            </label>
            <label>
              <span>邮箱验证码</span>
              <div className="auth-code-row">
                <input
                  value={verificationCode}
                  onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6 位验证码"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                />
                <Button type="button" variant="secondary" onClick={() => void handleRequestCode()} disabled={cooldown > 0 || sendingCode}>
                  {sendingCode ? '发送中...' : cooldown > 0 ? `${cooldown}s 后重试` : '获取验证码'}
                </Button>
              </div>
            </label>
            {codeMessage ? <p className="auth-form__hint" role="status">{codeMessage}</p> : null}
            {devCode ? <p className="auth-form__hint">本次验证码：<strong>{devCode}</strong></p> : null}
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
            <Button type="submit" disabled={submitting}>{submitting ? '重置中...' : '重置密码'}</Button>
            <p className="auth-form__hint"><Link className="auth-form__link" to="/login">返回登录</Link></p>
          </form>
        )}
      </div>
    </section>
  );
}

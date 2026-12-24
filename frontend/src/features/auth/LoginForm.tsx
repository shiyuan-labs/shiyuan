import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../shared/ui/Button';
import { loginUser, loginWithCode, requestLoginCode } from './authApi';
import { saveUserSession } from './authStore';
import { createApiError } from '../../shared/api/http';
import { SliderCaptcha, type CaptchaValue } from '../../shared/ui/SliderCaptcha';
import type { LoginPageConfig } from '../../entities/pageConfig/pageConfigHooks';

type LoginFormProps = {
  onSuccess: () => void;
  config: LoginPageConfig;
};

type LoginMethod = 'password' | 'code';

export function LoginForm({ onSuccess, config }: LoginFormProps) {
  const [method, setMethod] = useState<LoginMethod>('password');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [codeMessage, setCodeMessage] = useState('');
  const [devCode, setDevCode] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captcha, setCaptcha] = useState<CaptchaValue | null>(null);
  const [captchaRefreshKey, setCaptchaRefreshKey] = useState(0);
  const [captchaError, setCaptchaError] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  function switchMethod(next: LoginMethod) {
    setMethod(next);
    setError('');
    if (next === 'password') {
      setVerificationCode('');
      setDevCode('');
    }
  }

  async function handleSendCode() {
    if (sendingCode || cooldown > 0) return;
    const email = account.trim();
    if (!email || !email.includes('@')) {
      setError('请先填写邮箱');
      return;
    }
    setSendingCode(true);
    setError('');
    setCodeMessage('');
    setDevCode('');
    try {
      const result = await requestLoginCode(email);
      setCooldown(Math.max(0, result.cooldownSeconds));
      setCodeMessage('验证码已发送，10 分钟内有效。');
      if (result.devCode) {
        setDevCode(result.devCode);
        setVerificationCode(result.devCode);
      }
    } catch (reason: unknown) {
      setError(createApiError(reason).message || '验证码获取失败，请稍后重试');
    } finally {
      setSendingCode(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) {
      return;
    }

    setError('');
    const email = account.trim();
    if (!email) {
      setError('请输入邮箱');
      return;
    }

    if (captchaRequired && !captcha) {
      setCaptchaError('请先完成滑块验证');
      return;
    }
    setCaptchaError('');

    if (method === 'password') {
      if (!password) {
        setError('请输入密码');
        return;
      }

      setSubmitting(true);
      try {
        const session = await loginUser({
          account: email,
          password,
          ...(captcha ? { captchaChallengeId: captcha.challengeId, captchaAnswer: captcha.answer } : {}),
        });
        saveUserSession(session);
        onSuccess();
      } catch (reason: unknown) {
        const apiError = createApiError(reason);
        setError(apiError.message || '登录失败，请检查邮箱或密码');
        if (apiError.captchaRequired) {
          setCaptchaRequired(true);
          setCaptcha(null);
          setCaptchaRefreshKey((value) => value + 1);
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (verificationCode.trim().length !== 6) {
      setError('请输入 6 位邮箱验证码');
      return;
    }

    setSubmitting(true);
    try {
      const session = await loginWithCode({
        account: email,
        verificationCode: verificationCode.trim(),
        ...(captcha ? { captchaChallengeId: captcha.challengeId, captchaAnswer: captcha.answer } : {}),
      });
      saveUserSession(session);
      onSuccess();
    } catch (reason: unknown) {
      const apiError = createApiError(reason);
      setError(apiError.message || '验证码登录失败，请稍后重试');
      if (apiError.captchaRequired) {
        setCaptchaRequired(true);
        setCaptcha(null);
        setCaptchaRefreshKey((value) => value + 1);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <div className="auth-method-switch" role="group" aria-label="登录方式">
        <button
          type="button"
          className={method === 'password' ? 'auth-method-switch__item auth-method-switch__item--active' : 'auth-method-switch__item'}
          aria-pressed={method === 'password'}
          onClick={() => switchMethod('password')}
        >
          密码登录
        </button>
        <button
          type="button"
          className={method === 'code' ? 'auth-method-switch__item auth-method-switch__item--active' : 'auth-method-switch__item'}
          aria-pressed={method === 'code'}
          onClick={() => switchMethod('code')}
        >
          邮箱验证码登录
        </button>
      </div>

      <label>
        <span>邮箱</span>
        <input
          value={account}
          onChange={(event) => setAccount(event.target.value)}
          placeholder="请输入邮箱"
          autoComplete="email"
          inputMode="email"
        />
      </label>

      {method === 'password' ? (
        <label>
          <span>密码</span>
          <input value={password} onChange={(event) => setPassword(event.target.value)} placeholder="请输入密码" type="password" autoComplete="current-password" />
        </label>
      ) : (
        <label>
          <span>邮箱验证码</span>
          <div className="auth-code-row">
            <input
              aria-label="邮箱验证码"
              value={verificationCode}
              onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="请输入 6 位验证码"
              autoComplete="one-time-code"
              maxLength={6}
              inputMode="numeric"
            />
            <Button type="button" variant="secondary" onClick={() => void handleSendCode()} disabled={sendingCode || cooldown > 0}>
              {sendingCode ? '发送中...' : cooldown > 0 ? `${cooldown}s 后重试` : '获取验证码'}
            </Button>
          </div>
        </label>
      )}

      <SliderCaptcha
        scope="login"
        account={account}
        active={captchaRequired}
        refreshKey={captchaRefreshKey}
        onChange={setCaptcha}
        error={captchaError}
      />
      {method === 'password' ? null : <p className="auth-form__hint">验证码会发送到注册邮箱，10 分钟内有效。每天最多使用 2 次验证码登录，超过后请使用密码登录或找回密码。</p>}
      {codeMessage ? <p className="auth-form__hint" role="status">{codeMessage}</p> : null}
      {devCode ? <p className="auth-form__hint" role="status">本次验证码：{devCode}</p> : null}
      <div className="auth-form__meta">
        <Link className="auth-form__link" to="/forgot-password">忘记密码？</Link>
      </div>
      {error ? <p role="alert" className="auth-form__error">{error}</p> : null}
      <Button type="submit" disabled={submitting}>
        {submitting ? '登录中...' : method === 'code' ? '验证码登录' : config.loginButtonText}
      </Button>
    </form>
  );
}

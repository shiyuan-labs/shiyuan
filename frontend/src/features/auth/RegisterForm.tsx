import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Button } from '../../shared/ui/Button';
import { createApiError } from '../../shared/api/http';
import { SliderCaptcha, type CaptchaValue } from '../../shared/ui/SliderCaptcha';
import { PASSWORD_HINT, validatePassword } from '../../shared/validation/password';
import { registerUser, requestVerificationCode } from './authApi';
import { saveUserSession } from './authStore';
import type { LoginPageConfig } from '../../entities/pageConfig/pageConfigHooks';

type RegisterFormProps = {
  onSuccess: () => void;
  config: LoginPageConfig;
};

export function RegisterForm({ onSuccess, config }: RegisterFormProps) {
  const [name, setName] = useState('');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [captcha, setCaptcha] = useState<CaptchaValue | null>(null);
  const [captchaError, setCaptchaError] = useState('');
  const [captchaRefreshKey, setCaptchaRefreshKey] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [sendingCode, setSendingCode] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [codeMessage, setCodeMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
      const result = await requestVerificationCode(email);
      setCooldown(result.cooldownSeconds);
      setCodeMessage('验证码已生成，10 分钟内有效。');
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

    if (submitting) {
      return;
    }

    setError('');

    if (!name.trim() || !account.trim()) {
      setError('请填写昵称、邮箱和密码');
      return;
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (verificationCode.trim().length !== 6) {
      setError('请输入 6 位邮箱验证码');
      return;
    }
    setCaptchaError('');
    if (!acceptedTerms) {
      setError('请先阅读并同意用户协议和隐私政策');
      return;
    }

    setSubmitting(true);
    try {
      const session = await registerUser({
        name: name.trim(),
        account: account.trim(),
        password,
        verificationCode: verificationCode.trim(),
        acceptedTerms,
        ...(captcha ? { captchaChallengeId: captcha.challengeId, captchaAnswer: captcha.answer } : {}),
      });
      saveUserSession(session);
      onSuccess();
    } catch (error: unknown) {
      const apiError = createApiError(error);
      setError(apiError.message || '注册失败，请稍后重试');
      if (apiError.captchaRequired) {
        setCaptcha(null);
        setCaptchaError(apiError.message);
        setCaptchaRefreshKey((value) => value + 1);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <label>
        <span>昵称</span>
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="用于展示的昵称" autoComplete="nickname" />
      </label>
      <label>
        <span>邮箱</span>
        <input
          value={account}
          onChange={(event) => {
            setAccount(event.target.value);
            setVerificationCode('');
            setDevCode('');
            setCodeMessage('');
          }}
          placeholder="用于登录和接收验证码"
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
        <span>密码</span>
        <input value={password} onChange={(event) => setPassword(event.target.value)} placeholder="设置登录密码" type="password" autoComplete="new-password" />
        <small>{PASSWORD_HINT}</small>
      </label>
      <label className="auth-consent">
        <input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} />
        <span>
          我已阅读并同意
          <Link to="/legal/terms" onClick={(event) => event.stopPropagation()}>《用户协议》</Link>
          和
          <Link to="/legal/privacy" onClick={(event) => event.stopPropagation()}>《隐私政策》</Link>
        </span>
      </label>
      <SliderCaptcha
        scope="register"
        account={account}
        active
        refreshKey={captchaRefreshKey}
        onChange={setCaptcha}
        error={captchaError}
      />
      {error ? <p role="alert" className="auth-form__error">{error}</p> : null}
      <Button type="submit" disabled={submitting}>{submitting ? '创建中...' : config.registerButtonText}</Button>
    </form>
  );
}

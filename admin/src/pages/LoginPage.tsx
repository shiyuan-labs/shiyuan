import { LockOutlined, MailOutlined, SafetyOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Form, Input, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ADMIN_SESSION_CHANGED_EVENT, ApiError, getAdminSession, loginAdmin, requestAdminVerificationCode, saveAdminSession } from '../api/client';
import { SliderCaptcha, type CaptchaValue } from '../components/SliderCaptcha';

type LoginForm = {
  email: string;
  password: string;
  secondaryCode?: string;
};

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [form] = Form.useForm<LoginForm>();
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [codeMessage, setCodeMessage] = useState('');
  const [devCode, setDevCode] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captcha, setCaptcha] = useState<CaptchaValue | null>(null);
  const [captchaRefreshKey, setCaptchaRefreshKey] = useState(0);
  const email = Form.useWatch('email', form) ?? '';

  useEffect(() => {
    const sync = () => {
      if (getAdminSession()) navigate('/', { replace: true });
    };
    window.addEventListener(ADMIN_SESSION_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(ADMIN_SESSION_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [navigate]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const submit = async (values: LoginForm) => {
    setSubmitting(true);
    setError('');
    try {
      const session = await loginAdmin({
        email: values.email.trim(),
        password: values.password,
        secondaryCode: values.secondaryCode?.trim() || undefined,
        ...(captcha ? { captchaChallengeId: captcha.challengeId, captchaAnswer: captcha.answer } : {}),
      });
      saveAdminSession(session);
      const target = (location.state as { from?: string } | null)?.from ?? '/';
      navigate(target, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请稍后重试');
      if (err instanceof ApiError && err.captchaRequired) {
        setCaptchaRequired(true);
        setCaptcha(null);
        setCaptchaRefreshKey((value) => value + 1);
      }
    } finally {
      setSubmitting(false);
    }
  };

  async function sendCode() {
    if (sendingCode || cooldown > 0) return;
    const email = String(form.getFieldValue('email') ?? '').trim();
    if (!email || !email.includes('@')) {
      setError('请先填写管理员邮箱');
      return;
    }

    setSendingCode(true);
    setError('');
    setCodeMessage('');
    setDevCode('');
    try {
      const result = await requestAdminVerificationCode(email);
      setCooldown(Math.max(0, result.cooldownSeconds));
      setCodeMessage('邮箱二次验证码已生成，10 分钟内有效。');
      if (result.devCode) {
        setDevCode(result.devCode);
        form.setFieldValue('secondaryCode', result.devCode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证码获取失败，请稍后重试');
    } finally {
      setSendingCode(false);
    }
  }

  return (
    <main className="admin-login">
      <Card className="admin-login__card">
        <div className="admin-login__brand">拾源 · SRC.BEST</div>
        <Typography.Title level={3} style={{ marginTop: 0 }}>管理后台</Typography.Title>
        <p className="admin-login__hint">仅限管理员账号。使用邮箱和密码登录，并输入邮箱二次验证码；敏感操作会写入审计日志。</p>
        {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} /> : null}
        <Form<LoginForm> form={form} layout="vertical" onFinish={submit} requiredMark={false}>
          <Form.Item name="email" label="管理员邮箱" rules={[{ required: true, message: '请输入邮箱' }]}>
            <Input prefix={<MailOutlined />} placeholder="admin@shiyuan.local" autoComplete="username" />
          </Form.Item>
          <Form.Item name="password" label="密码" rules={[{ required: true, message: '请输入密码' }]}>
            <Input.Password prefix={<LockOutlined />} autoComplete="current-password" />
          </Form.Item>
          <SliderCaptcha
            scope="admin_login"
            account={String(email)}
            active={captchaRequired}
            refreshKey={captchaRefreshKey}
            onChange={setCaptcha}
          />
          <Form.Item name="secondaryCode" label="邮箱二次验证码" rules={[{ required: true, message: '请输入邮箱二次验证码' }]}>
            <Input
              aria-label="邮箱二次验证码"
              prefix={<SafetyOutlined />}
              placeholder="6 位验证码"
              autoComplete="one-time-code"
              maxLength={6}
              suffix={(
                <Button
                  type="link"
                  size="small"
                  htmlType="button"
                  loading={sendingCode}
                  disabled={cooldown > 0}
                  onClick={() => void sendCode()}
                >
                  {sendingCode ? '发送中...' : cooldown > 0 ? `${cooldown}s 后重试` : '获取验证码'}
                </Button>
              )}
            />
          </Form.Item>
          {codeMessage ? <p className="admin-login__hint" role="status">{codeMessage}</p> : null}
          {devCode ? (
            <Alert
              type="info"
              showIcon
              message={`本次二次验证码：${devCode}`}
              style={{ marginBottom: 16 }}
            />
          ) : null}
          <Button type="primary" htmlType="submit" block loading={submitting}>
            登录后台
          </Button>
        </Form>
      </Card>
    </main>
  );
}

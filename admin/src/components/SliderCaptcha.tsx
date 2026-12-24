import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Input } from 'antd';
import { requestCaptcha, type CaptchaChallenge } from '../api/client';

export type CaptchaValue = {
  challengeId: string;
  answer: string;
};

type SliderCaptchaProps = {
  scope: 'login' | 'register' | 'admin_login';
  account: string;
  active: boolean;
  refreshKey?: number;
  onChange: (value: CaptchaValue | null) => void;
};

export function SliderCaptcha({ scope, account, active, refreshKey = 0, onChange }: SliderCaptchaProps) {
  const [challenge, setChallenge] = useState<CaptchaChallenge | null>(null);
  const [position, setPosition] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [textAnswer, setTextAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    if (!active || !account.includes('@')) {
      setChallenge(null);
      onChange(null);
      return;
    }
    setLoading(true);
    onChange(null);
    setPosition(0);
    setTextAnswer('');
    try {
      setChallenge(await requestCaptcha(scope, account));
    } catch {
      setChallenge(null);
    } finally {
      setLoading(false);
    }
  }, [account, active, onChange, scope]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 450);
    return () => window.clearTimeout(timer);
  }, [load, refreshKey]);

  function updatePosition(clientX: number) {
    const track = trackRef.current;
    if (!track || !challenge) return;
    const rect = track.getBoundingClientRect();
    const renderedPiece = (challenge.pieceSize / challenge.width) * rect.width;
    const next = Math.max(0, Math.min(rect.width - renderedPiece, clientX - rect.left - renderedPiece / 2));
    setPosition(next);
    onChange({
      challengeId: challenge.challengeId,
      answer: String(Math.round((next / rect.width) * challenge.width)),
    });
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!challenge || challenge.mode !== 'slider') return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    updatePosition(event.clientX);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragging) updatePosition(event.clientX);
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(false);
    updatePosition(event.clientX);
  }

  if (!active) return null;
  if (loading) return <p className="slider-captcha-hint">正在加载验证码…</p>;
  if (!challenge) {
    return <button type="button" className="slider-captcha-refresh" onClick={() => void load()}>验证码加载失败，点击重试</button>;
  }

  if (challenge.mode === 'image') {
    return (
      <div className="slider-captcha">
        <div className="slider-captcha-image-row">
          <img src={challenge.image ?? ''} alt="图形验证码" />
          <Input
            aria-label="图形验证码"
            value={textAnswer}
            maxLength={4}
            placeholder="输入图中字符"
            onChange={(event) => {
              const value = event.target.value.toUpperCase();
              setTextAnswer(value);
              onChange(value.length === 4 ? { challengeId: challenge.challengeId, answer: value } : null);
            }}
          />
          <button type="button" className="slider-captcha-refresh" onClick={() => void load()}>换一张</button>
        </div>
      </div>
    );
  }

  return (
    <div className="slider-captcha">
      <div
        ref={trackRef}
        className="slider-captcha-track"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <img className="slider-captcha-bg" src={challenge.background ?? ''} alt="滑块验证码背景" draggable={false} />
        <img
          className="slider-captcha-piece"
          src={challenge.piece ?? ''}
          alt=""
          draggable={false}
          style={{
            left: `${position}px`,
            top: `${(challenge.pieceY / challenge.height) * 100}%`,
            width: `${(challenge.pieceSize / challenge.width) * 100}%`,
          }}
        />
      </div>
      <div className="slider-captcha-footer">
        <span>拖动滑块完成拼图，验证码 2 分钟内有效</span>
        <button type="button" className="slider-captcha-refresh" onClick={() => void load()}>换一张</button>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { requestCaptcha, type CaptchaChallenge } from '../../features/auth/authApi';
import './SliderCaptcha.css';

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
  error?: string;
};

export function SliderCaptcha({ scope, account, active, refreshKey = 0, onChange, error }: SliderCaptchaProps) {
  const [challenge, setChallenge] = useState<CaptchaChallenge | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [position, setPosition] = useState(0);
  const [textAnswer, setTextAnswer] = useState('');
  const [dragging, setDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const answerRef = useRef<CaptchaValue | null>(null);

  const emit = useCallback((value: CaptchaValue | null) => {
    answerRef.current = value;
    onChange(value);
  }, [onChange]);

  const load = useCallback(async () => {
    if (!active || !account.includes('@')) {
      setChallenge(null);
      setPosition(0);
      setTextAnswer('');
      emit(null);
      return;
    }

    setLoading(true);
    setLoadError('');
    setPosition(0);
    setTextAnswer('');
    emit(null);
    try {
      const next = await requestCaptcha(scope, account.trim());
      setChallenge(next);
    } catch {
      setChallenge(null);
      setLoadError('验证码加载失败，请点击重试');
    } finally {
      setLoading(false);
    }
  }, [account, active, emit, scope]);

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
    const natural = Math.round((next / rect.width) * challenge.width);
    emit({ challengeId: challenge.challengeId, answer: String(natural) });
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!challenge || challenge.mode !== 'slider') return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    updatePosition(event.clientX);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    updatePosition(event.clientX);
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(false);
    updatePosition(event.clientX);
  }

  if (!active) return null;

  return (
    <div className="slider-captcha">
      {loading ? <p className="slider-captcha__hint">正在加载验证码…</p> : null}
      {loadError ? (
        <button type="button" className="slider-captcha__retry" onClick={() => void load()}>
          {loadError}
        </button>
      ) : null}

      {challenge?.mode === 'slider' ? (
        <>
          <div
            ref={trackRef}
            className="slider-captcha__track"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <img className="slider-captcha__background" src={challenge.background ?? ''} alt="滑块验证码背景" draggable={false} />
            <img
              className="slider-captcha__piece"
              src={challenge.piece ?? ''}
              alt=""
              draggable={false}
              style={{
                left: `${position}px`,
                top: `${(challenge.pieceY / challenge.height) * 100}%`,
                width: `${(challenge.pieceSize / challenge.width) * 100}%`,
              }}
            />
            <span className="slider-captcha__handle" style={{ left: `${position}px` }} aria-hidden="true">→</span>
          </div>
          <div className="slider-captcha__footer">
            <span className="slider-captcha__hint">按住滑块拖动，使拼图与背景缺口对齐</span>
            <button type="button" className="slider-captcha__refresh" onClick={() => void load()}>换一张</button>
          </div>
        </>
      ) : null}

      {challenge?.mode === 'image' ? (
        <div className="slider-captcha__image-row">
          <img className="slider-captcha__code" src={challenge.image ?? ''} alt="图形验证码" />
          <input
            aria-label="图形验证码"
            value={textAnswer}
            onChange={(event) => {
              const value = event.target.value.toUpperCase().slice(0, 4);
              setTextAnswer(value);
              emit(value.length === 4 ? { challengeId: challenge.challengeId, answer: value } : null);
            }}
            placeholder="输入图中字符"
            autoComplete="off"
          />
          <button type="button" className="slider-captcha__refresh" onClick={() => void load()}>换一张</button>
        </div>
      ) : null}

      {challenge ? <p className="slider-captcha__hint">验证码 2 分钟内有效，每个验证码最多尝试 3 次。</p> : null}
      {error ? <p className="slider-captcha__error" role="alert">{error}</p> : null}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { copyText } from '../clipboard/copyText';
import './CopyButton.css';

type CopyButtonProps = {
  value: string;
  label: string;
  className?: string;
};

type CopyState = 'idle' | 'copied' | 'failed';

export function CopyButton({ value, label, className = '' }: CopyButtonProps) {
  const [state, setState] = useState<CopyState>('idle');
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  async function handleCopy() {
    const copied = await copyText(value);
    setState(copied ? 'copied' : 'failed');
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 2000);
  }

  return (
    <>
      <button
        type="button"
        className={`copy-button ${className}`.trim()}
        onClick={() => void handleCopy()}
        aria-label={`复制${label}`}
      >
        {state === 'copied' ? '已复制' : '复制'}
      </button>
      {state !== 'idle'
        ? createPortal(
            <div className={`copy-feedback copy-feedback--${state}`} role="status">
              {state === 'copied' ? '已复制到粘贴板' : '复制失败，请重试'}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import {
  getGlobalLoadingCount,
  subscribeGlobalLoading,
} from '../api/loadingStore';
import { useBodyScrollLock } from './useBodyScrollLock';
import './GlobalLoadingOverlay.css';

const SHOW_DELAY_MS = 180;
const MIN_VISIBLE_MS = 520;

export function GlobalLoadingOverlay() {
  const count = useSyncExternalStore(subscribeGlobalLoading, getGlobalLoadingCount, () => 0);
  const [visible, setVisible] = useState(false);
  const showTimer = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);
  const shownAt = useRef(0);

  useBodyScrollLock(visible);

  useEffect(() => {
    if (count > 0) {
      if (hideTimer.current !== null) {
        window.clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      if (!visible && showTimer.current === null) {
        showTimer.current = window.setTimeout(() => {
          showTimer.current = null;
          shownAt.current = Date.now();
          setVisible(true);
        }, SHOW_DELAY_MS);
      }
      return;
    }

    if (showTimer.current !== null) {
      window.clearTimeout(showTimer.current);
      showTimer.current = null;
    }
    if (!visible || hideTimer.current !== null) return;

    const remaining = Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt.current));
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null;
      setVisible(false);
    }, remaining);
  }, [count, visible]);

  useEffect(() => () => {
    if (showTimer.current !== null) window.clearTimeout(showTimer.current);
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
  }, []);

  if (!visible) return null;

  return createPortal(
    <div className="global-loading" role="status" aria-live="polite" aria-busy="true">
      <div className="global-loading__backdrop" />
      <div className="global-loading__card">
        <div className="global-loading__orbit" aria-hidden="true">
          <span className="global-loading__ring global-loading__ring--outer" />
          <span className="global-loading__ring global-loading__ring--middle" />
          <span className="global-loading__ring global-loading__ring--inner" />
          <span className="global-loading__core" />
          <span className="global-loading__spark global-loading__spark--one" />
          <span className="global-loading__spark global-loading__spark--two" />
          <span className="global-loading__spark global-loading__spark--three" />
        </div>
        <strong>正在提交，请稍候</strong>
        <p>
          正在安全处理你的请求
          <span className="global-loading__dots" aria-hidden="true"><i /><i /><i /></span>
        </p>
      </div>
    </div>,
    document.body,
  );
}

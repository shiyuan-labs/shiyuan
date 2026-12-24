import { useRef, useState } from 'react';
import type { DragEvent, MouseEvent, PointerEvent } from 'react';

type SwipeNavigationOptions = {
  onPrevious: () => void;
  onNext: () => void;
  threshold?: number;
  disabled?: boolean;
};

const AXIS_SLOP = 8;

/**
 * Touch swipe and mouse drag navigation for single-slide carousels.
 *
 * The gesture only claims horizontal movement after a small slop, so vertical
 * page scrolling keeps working on touch devices. Clicks that follow a drag are
 * suppressed so the slide link does not open accidentally.
 */
export function useSwipeNavigation({
  onPrevious,
  onNext,
  threshold = 40,
  disabled = false,
}: SwipeNavigationOptions) {
  const startRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const axisRef = useRef<'x' | 'y' | null>(null);
  const movedRef = useRef(false);
  const suppressClickUntilRef = useRef(0);
  const [dragging, setDragging] = useState(false);

  function reset() {
    startRef.current = null;
    axisRef.current = null;
    movedRef.current = false;
    setDragging(false);
  }

  function handlePointerDown(event: PointerEvent<HTMLElement>) {
    if (disabled) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (startRef.current) return;

    startRef.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    axisRef.current = null;
    movedRef.current = false;
    setDragging(true);

    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // Pointer capture is unavailable in older WebViews; pointerup still works.
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>) {
    const start = startRef.current;
    if (!start) return;

    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;

    if (!axisRef.current) {
      if (Math.abs(deltaX) < AXIS_SLOP && Math.abs(deltaY) < AXIS_SLOP) return;
      axisRef.current = Math.abs(deltaX) > Math.abs(deltaY) ? 'x' : 'y';
    }

    if (axisRef.current !== 'x') return;

    if (Math.abs(deltaX) > AXIS_SLOP) {
      movedRef.current = true;
      suppressClickUntilRef.current = Date.now() + 350;
      if (event.pointerType === 'mouse') event.preventDefault();
    }
  }

  function handlePointerUp(event: PointerEvent<HTMLElement>) {
    const start = startRef.current;
    if (!start) return;

    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    const horizontal = axisRef.current === 'x'
      || Math.abs(deltaX) > Math.abs(deltaY) * 1.2;

    if (horizontal && (movedRef.current || Math.abs(deltaX) >= AXIS_SLOP)) {
      suppressClickUntilRef.current = Date.now() + 350;
    }

    if (horizontal && Math.abs(deltaX) >= threshold) {
      if (deltaX < 0) onNext();
      else onPrevious();
    }

    try {
      if (event.currentTarget.hasPointerCapture?.(start.pointerId)) {
        event.currentTarget.releasePointerCapture(start.pointerId);
      }
    } catch {
      // Ignore capture errors on older engines.
    }

    reset();
  }

  function handlePointerCancel() {
    if (movedRef.current) suppressClickUntilRef.current = Date.now() + 350;
    reset();
  }

  function handleClickCapture(event: MouseEvent<HTMLElement>) {
    if (Date.now() >= suppressClickUntilRef.current) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function handleDragStart(event: DragEvent<HTMLElement>) {
    event.preventDefault();
  }

  return {
    dragging,
    handlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
      onClickCapture: handleClickCapture,
      onDragStart: handleDragStart,
    },
  };
}

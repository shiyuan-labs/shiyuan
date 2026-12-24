/**
 * Disable pinch-zoom and double-tap zoom on touch devices.
 *
 * The viewport meta tag handles Android/modern browsers; Safari still allows
 * gestures on some versions, so the gesture/touch fallbacks are intentional.
 */
export function disableMobileZoom() {
  if (typeof document === 'undefined') return;

  const prevent = (event: Event) => event.preventDefault();
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, prevent, { passive: false });
  }

  document.addEventListener('touchmove', (event) => {
    if (event.touches.length > 1) event.preventDefault();
  }, { passive: false });

  let lastTouchEnd = 0;
  document.addEventListener('touchend', (event) => {
    const now = Date.now();
    if (now - lastTouchEnd <= 300) event.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
}

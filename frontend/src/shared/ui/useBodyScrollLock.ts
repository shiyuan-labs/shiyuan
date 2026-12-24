import { useEffect } from 'react';

let lockCount = 0;
let originalOverflow = '';

/**
 * Reference-counted body scroll lock. Nested sheets/modals can lock and
 * release independently without leaving the page stuck at overflow:hidden.
 */
export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) {
      return;
    }

    if (lockCount === 0) {
      originalOverflow = document.body.style.overflow;
    }
    lockCount += 1;
    document.body.style.overflow = 'hidden';

    return () => {
      lockCount = Math.max(0, lockCount - 1);
      if (lockCount === 0) {
        document.body.style.overflow = originalOverflow;
      }
    };
  }, [active]);
}

import { useEffect, useState } from 'react';
import { getRemainingSeconds } from '../format/countdown';

export function useCountdown(target?: string | null): number | null {
  const [remaining, setRemaining] = useState<number | null>(() => getRemainingSeconds(target));

  useEffect(() => {
    setRemaining(getRemainingSeconds(target));
    if (!target) return;

    const timer = window.setInterval(() => {
      setRemaining(getRemainingSeconds(target));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [target]);

  return remaining;
}

import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { getLocationConsent, setLastLocation, setLocationConsent, type LocationConsent } from './locationConsent';
import { requestOrderLocation } from '../purchase/orderClientMeta';
import { LocationConsentDialog } from './LocationConsentPopup';

/**
 * Asks for location consent at order submission time. The dialog is only shown
 * when this browser has no saved decision; accepted/rejected choices persist.
 */
export function useLocationConsentGate(): {
  ensureLocationConsent: () => Promise<LocationConsent>;
  locationConsentDialog: ReactNode;
} {
  const [open, setOpen] = useState(false);
  const resolverRef = useRef<((value: LocationConsent) => void) | null>(null);
  const pendingRef = useRef<Promise<LocationConsent> | null>(null);

  const ensureLocationConsent = useCallback((): Promise<LocationConsent> => {
    const saved = getLocationConsent();
    if (saved) return Promise.resolve(saved);
    if (pendingRef.current) return pendingRef.current;

    pendingRef.current = new Promise<LocationConsent>((resolve) => {
      resolverRef.current = resolve;
      setOpen(true);
    });
    return pendingRef.current;
  }, []);

  const settle = useCallback((value: LocationConsent) => {
    setLocationConsent(value);
    if (value === 'accepted') {
      // Browser permission is requested as part of the user's explicit click.
      // The order is created immediately and location is backfilled if needed.
      void requestOrderLocation(20000).then((location) => {
        if (location) setLastLocation(location);
      });
    } else {
      setLastLocation(null);
    }
    setOpen(false);
    resolverRef.current?.(value);
    resolverRef.current = null;
    pendingRef.current = null;
  }, []);

  return {
    ensureLocationConsent,
    locationConsentDialog: (
      <LocationConsentDialog
        open={open}
        onAccept={() => settle('accepted')}
        onReject={() => settle('rejected')}
      />
    ),
  };
}

export type LocationConsent = 'accepted' | 'rejected';

const LOCATION_CONSENT_KEY = 'shiyuan_location_consent';
const LAST_LOCATION_KEY = 'shiyuan_last_location';
const LAST_LOCATION_AT_KEY = 'shiyuan_last_location_at';

export function getLocationConsent(): LocationConsent | null {
  try {
    const value = window.localStorage.getItem(LOCATION_CONSENT_KEY);
    return value === 'accepted' || value === 'rejected' ? value : null;
  } catch {
    return null;
  }
}

export function setLocationConsent(value: LocationConsent): void {
  try {
    window.localStorage.setItem(LOCATION_CONSENT_KEY, value);
  } catch {
    // Ignore storage restrictions; the choice still applies for this page view.
  }
}

export function getLastLocation(): string | null {
  if (getLocationConsent() !== 'accepted') return null;

  try {
    const value = window.localStorage.getItem(LAST_LOCATION_KEY);
    if (value) return value;
  } catch {
    // Fall back to the current tab's legacy session cache.
  }

  try {
    return window.sessionStorage.getItem(LAST_LOCATION_KEY);
  } catch {
    return null;
  }
}

export function getLastLocationAt(): number | null {
  try {
    const value = window.localStorage.getItem(LAST_LOCATION_AT_KEY);
    if (!value) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function setLastLocation(value: string | null): void {
  try {
    if (value) {
      window.localStorage.setItem(LAST_LOCATION_KEY, value);
      window.localStorage.setItem(LAST_LOCATION_AT_KEY, String(Date.now()));
      // Keep the legacy session key in sync for an in-flight tab.
      window.sessionStorage.setItem(LAST_LOCATION_KEY, value);
    } else {
      window.localStorage.removeItem(LAST_LOCATION_KEY);
      window.localStorage.removeItem(LAST_LOCATION_AT_KEY);
      window.sessionStorage.removeItem(LAST_LOCATION_KEY);
    }
  } catch {
    // Ignore storage restrictions.
  }
}

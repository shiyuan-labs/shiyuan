import { getLastLocation, getLocationConsent, setLastLocation } from '../privacy/locationConsent';

export type OrderClientMeta = {
  deviceModel?: string;
  deviceFingerprint: string;
  location?: string;
  locationConsent: boolean;
};

const DEVICE_FINGERPRINT_KEY = 'shiyuan_device_fingerprint';
let memoryFingerprint: string | null = null;
let inFlightLocationRequest: Promise<string | undefined> | null = null;

function randomHex(length: number): string {
  const bytes = new Uint8Array(Math.ceil(length / 2));
  try {
    window.crypto.getRandomValues(bytes);
  } catch {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('').slice(0, length);
}

function hashSeed(value: string): string {
  // FNV-1a 64-bit, expressed as 16 hex characters. Used only as a stable, non-secret identifier.
  let hash = 0xcbf29ce484222325n;
  let result = '';
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value.charCodeAt(index));
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  const hex = hash.toString(16).padStart(16, '0');
  result = hex;
  return result;
}

/**
 * Returns a stable browser/device identifier for order dispute handling.
 * It is generated once and persisted in localStorage, so reloads, route changes
 * and future visits on the same browser profile keep the same value.
 * It is not a hardware MAC address (browsers cannot read MAC addresses) and it
 * is intentionally scoped to the current browser profile; clearing site data or
 * using a private window creates a new fingerprint.
 */
export function getDeviceFingerprint(): string {
  if (memoryFingerprint) return memoryFingerprint;

  try {
    const existing = window.localStorage.getItem(DEVICE_FINGERPRINT_KEY);
    if (existing && /^dfp_[0-9a-f]{32}$/.test(existing)) {
      memoryFingerprint = existing;
      return existing;
    }
  } catch {
    // Storage may be blocked; fall through to an in-memory fingerprint.
  }

  const traits = [
    navigator.userAgent,
    navigator.language,
    navigator.platform ?? '',
    String(screen.width),
    String(screen.height),
    String(screen.colorDepth),
    String(new Date().getTimezoneOffset()),
    String(navigator.hardwareConcurrency ?? 0),
    randomHex(24),
    String(Date.now()),
  ].join('|');
  const fingerprint = `dfp_${hashSeed(traits)}${randomHex(16)}`;

  memoryFingerprint = fingerprint;
  try {
    window.localStorage.setItem(DEVICE_FINGERPRINT_KEY, fingerprint);
  } catch {
    // Keep the in-memory value for this page session.
  }
  return fingerprint;
}

function normalizeAndroidModel(value?: string | null): string | null {
  const model = value?.replace(/\s+Build\/.*$/i, '').trim();
  if (!model) return null;
  // Android Chrome may deliberately reduce the UA model to "K" or "wv".
  if (/^(k|wv|android|android 设备|未知设备)$/i.test(model)) return null;
  if (model.length < 2) return null;
  return model;
}

export function detectDeviceModel(userAgent = navigator.userAgent): string {
  if (!userAgent) return '未知设备';
  if (/iPhone/i.test(userAgent)) return 'iPhone';
  if (/iPad/i.test(userAgent)) return 'iPad';
  const android = userAgent.match(/Android[^;]*;\s*([^;)]+)/i);
  if (android?.[1]) {
    return normalizeAndroidModel(android[1]) ?? 'Android 设备';
  }
  if (/Windows NT 10\.0/i.test(userAgent)) return 'Windows 10/11';
  if (/Windows NT/i.test(userAgent)) return 'Windows';
  if (/Macintosh/i.test(userAgent)) return 'macOS';
  if (/Linux/i.test(userAgent)) return 'Linux';
  return '其他设备';
}

type UserAgentDataLike = {
  getHighEntropyValues?: (hints: string[]) => Promise<{ model?: string }>;
};

/**
 * Chrome Android reduces the UA model to "K". User-Agent Client Hints expose
 * the real model without prompting; fall back to UA parsing for browsers that
 * do not implement it (Safari, Firefox, older WebViews).
 */
export async function detectDeviceModelAsync(): Promise<string> {
  const fallback = detectDeviceModel();
  const userAgentData = (navigator as Navigator & { userAgentData?: UserAgentDataLike }).userAgentData;
  if (!userAgentData?.getHighEntropyValues) return fallback;

  try {
    const values = await Promise.race([
      userAgentData.getHighEntropyValues(['model']),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 400)),
    ]);
    return normalizeAndroidModel(values?.model) ?? fallback;
  } catch {
    return fallback;
  }
}

export function requestOrderLocation(timeoutMs = 12000): Promise<string | undefined> {
  if (inFlightLocationRequest) return inFlightLocationRequest;
  if (!navigator.geolocation) return Promise.resolve(undefined);

  const request = new Promise<string | undefined>((resolve) => {
    let settled = false;
    const finish = (value?: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(), timeoutMs);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const value = `${position.coords.latitude.toFixed(6)}, ${position.coords.longitude.toFixed(6)}`;
        setLastLocation(value);
        finish(value);
      },
      () => finish(),
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 60000 },
    );
  });

  inFlightLocationRequest = request.finally(() => {
    inFlightLocationRequest = null;
  });
  return inFlightLocationRequest;
}

/**
 * Never waits for the GPS before creating the order. A cached coordinate is
 * attached immediately; if it is missing, the order is submitted first and the
 * location is synced in the background by syncOrderLocation().
 */
export async function buildOrderClientMeta(): Promise<OrderClientMeta> {
  const locationConsent = getLocationConsent() === 'accepted';
  const cachedLocation = locationConsent ? getLastLocation() : null;
  return {
    deviceModel: await detectDeviceModelAsync(),
    deviceFingerprint: getDeviceFingerprint(),
    locationConsent,
    ...(cachedLocation ? { location: cachedLocation } : {}),
  };
}

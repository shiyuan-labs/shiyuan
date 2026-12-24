import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildOrderClientMeta, detectDeviceModel, detectDeviceModelAsync, getDeviceFingerprint } from './orderClientMeta';
import { setLastLocation, setLocationConsent } from '../privacy/locationConsent';

describe('orderClientMeta', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.removeItem('shiyuan_location_consent');
    window.localStorage.removeItem('shiyuan_device_fingerprint');
    window.localStorage.removeItem('shiyuan_last_location');
    window.localStorage.removeItem('shiyuan_last_location_at');
    window.sessionStorage.removeItem('shiyuan_last_location');
    Reflect.deleteProperty(navigator, 'userAgentData');
  });

  it('detects common device models from user agents', () => {
    expect(detectDeviceModel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('iPhone');
    expect(detectDeviceModel('Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro Build/AP1A) AppleWebKit/537.36')).toBe('Pixel 8 Pro');
    expect(detectDeviceModel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')).toBe('Windows 10/11');
    expect(detectDeviceModel('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/155.0.0.0 Mobile Safari/537.36')).toBe('Android 设备');
    expect(detectDeviceModel('')).toBe('未知设备');
  });

  it('reads the real Android model from user-agent client hints', async () => {
    Object.defineProperty(navigator, 'userAgentData', {
      configurable: true,
      value: { getHighEntropyValues: vi.fn().mockResolvedValue({ model: 'Pixel 8 Pro' }) },
    });
    await expect(detectDeviceModelAsync()).resolves.toBe('Pixel 8 Pro');
  });

  it('keeps the same device fingerprint across calls and reloads', () => {
    const first = getDeviceFingerprint();
    const second = getDeviceFingerprint();
    expect(first).toMatch(/^dfp_[0-9a-f]{32}$/);
    expect(second).toBe(first);
    expect(window.localStorage.getItem('shiyuan_device_fingerprint')).toBe(first);
  });

  it('includes the device fingerprint in order client metadata', async () => {
    setLocationConsent('rejected');
    const meta = await buildOrderClientMeta();
    expect(meta.deviceFingerprint).toBe(getDeviceFingerprint());
  });

  it('does not include location when consent is rejected or missing', async () => {
    setLocationConsent('rejected');
    const meta = await buildOrderClientMeta();
    expect(meta.locationConsent).toBe(false);
    expect(meta.location).toBeUndefined();
    expect(meta.deviceModel).toBeTruthy();
  });

  it('reads the persisted coordinate without waiting for geolocation', async () => {
    setLocationConsent('accepted');
    setLastLocation('31.230416, 121.473701');
    const startedAt = Date.now();
    const meta = await buildOrderClientMeta();
    expect(Date.now() - startedAt).toBeLessThan(250);
    expect(meta.locationConsent).toBe(true);
    expect(meta.location).toBe('31.230416, 121.473701');
  });

  it('submits immediately when no coordinate is cached and location is missing', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: vi.fn() },
    });

    setLocationConsent('accepted');
    const startedAt = Date.now();
    const meta = await buildOrderClientMeta();
    expect(Date.now() - startedAt).toBeLessThan(250);
    expect(meta.location).toBeUndefined();
  });
});

import { describe, expect, it, vi } from 'vitest';
import { http } from '../../shared/api/http';
import { createResourceOrder, openResourceDelivery, payResourceOrder, syncOrderLocation } from './orderApi';
import { getLocationConsent } from '../privacy/locationConsent';
import { requestOrderLocation } from './orderClientMeta';

vi.mock('../../shared/api/http', () => ({
  http: {
    post: vi.fn(),
  },
}));

vi.mock('../privacy/locationConsent', () => ({
  getLocationConsent: vi.fn(),
}));

vi.mock('./orderClientMeta', () => ({
  requestOrderLocation: vi.fn(),
}));

const mockedPost = vi.mocked(http.post);

describe('resource order api', () => {
  it('creates a resource order with POST /orders/resource', async () => {
    mockedPost.mockResolvedValueOnce({ data: { orderNo: 'ORD-001' } });

    await expect(createResourceOrder({ resourceId: 42, slug: 'demo-resource' })).resolves.toEqual({ orderNo: 'ORD-001' });

    expect(mockedPost).toHaveBeenCalledWith('/orders/resource', { resourceId: 42, slug: 'demo-resource' });
  });

  it('pays a resource order with POST /orders/{orderNo}/pay', async () => {
    mockedPost.mockResolvedValueOnce({ data: { paid: true } });

    await expect(payResourceOrder('ORD-001')).resolves.toEqual({ paid: true });

    expect(mockedPost).toHaveBeenCalledWith('/orders/ORD-001/pay');
  });

  it('passes a custom check-in coin deduction to the payment endpoint', async () => {
    mockedPost.mockResolvedValueOnce({ data: { paid: true } });

    await payResourceOrder('ORD-001', 12.5);

    expect(mockedPost).toHaveBeenCalledWith('/orders/ORD-001/pay?checkInCoinAmount=12.50');
  });

  it('backfills the order location silently after creation', async () => {
    vi.mocked(getLocationConsent).mockReturnValue('accepted');
    vi.mocked(requestOrderLocation).mockResolvedValue('31.230416, 121.473701');
    mockedPost.mockResolvedValueOnce({ data: { updated: true } });

    await syncOrderLocation('ORD-001');

    expect(mockedPost).toHaveBeenCalledWith(
      '/orders/ORD-001/location',
      { location: '31.230416, 121.473701', locationConsent: true },
      { headers: { 'X-Silent-Loading': '1' } },
    );
  });

  it('opens resource delivery with POST /resources/{slug}/delivery-open', async () => {
    mockedPost.mockResolvedValueOnce({ data: { panUrl: 'https://pan.example.com/s/demo', extractionCode: 'ABCD' } });

    await expect(openResourceDelivery('demo-resource')).resolves.toEqual({
      panUrl: 'https://pan.example.com/s/demo',
      extractionCode: 'ABCD',
    });

    expect(mockedPost).toHaveBeenCalledWith('/resources/demo-resource/delivery-open');
  });
});

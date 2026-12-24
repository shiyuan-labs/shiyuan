import { describe, expect, it, vi } from 'vitest';
import { fetchHome } from './api';
import { http } from '../../shared/api/http';

describe('home api', () => {
  it('requests /home', async () => {
    const spy = vi.spyOn(http, 'get').mockResolvedValue({ data: { brand: { name: 'Shiyuan' } } });
    await fetchHome();
    expect(spy).toHaveBeenCalledWith('/home');
  });
});

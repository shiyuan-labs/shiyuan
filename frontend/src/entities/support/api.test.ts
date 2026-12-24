import { beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../../shared/api/http';
import { createRefund, createTicket, fetchRefunds, fetchTickets, mapRefund, refundStatusLabel } from './api';

vi.mock('../../shared/api/http', () => ({
  http: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('support api', () => {
  beforeEach(() => {
    vi.mocked(http.get).mockReset();
    vi.mocked(http.post).mockReset();
  });

  it('fetches and maps account tickets with fallback stage labels', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: [
        {
          id: 7,
          ticketNo: 'TK-007',
          subject: '无法下载资源',
          category: 'AfterSales',
          priority: 'High',
          orderNo: 'ORD-7',
          status: 'Processing',
          currentStage: '客服处理中',
          nextStep: '等待处理结果',
          createdAt: '2026-05-21T00:00:00Z',
        },
        {
          id: 8,
          subject: '授权咨询',
          status: 'Submitted',
        },
      ],
    });

    await expect(fetchTickets()).resolves.toEqual([
      {
        id: 7,
        ticketNo: 'TK-007',
        subject: '无法下载资源',
        category: 'AfterSales',
        priority: 'High',
        orderNo: 'ORD-7',
        status: 'Processing',
        currentStage: '客服处理中',
        nextStep: '等待处理结果',
        createdAt: '2026-05-21T00:00:00Z',
      },
      {
        id: 8,
        subject: '授权咨询',
        status: 'Submitted',
        currentStage: '已提交',
        nextStep: '等待客服受理',
      },
    ]);
    expect(http.get).toHaveBeenCalledWith('/account/tickets');
  });

  it('creates account tickets with the documented body', async () => {
    vi.mocked(http.post).mockResolvedValueOnce({ data: { id: 1, subject: '问题', status: 'Submitted' } });

    await createTicket({ subject: '问题', category: 'AfterSales', priority: 'High', orderNo: 'ORD-1', content: '内容' });

    expect(http.post).toHaveBeenCalledWith('/account/tickets', {
      subject: '问题',
      category: 'AfterSales',
      priority: 'High',
      orderNo: 'ORD-1',
      content: '内容',
    });
  });

  it('fetches and maps account refunds with current stage and next step', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: [
        { id: 9, refundNo: 'RF-9', orderNo: 'ORD-9', reason: '不符', detail: '说明', status: 'Approved', amount: 19, createdAt: '2026-05-21' },
      ],
    });

    await expect(fetchRefunds()).resolves.toEqual([
      {
        id: 9,
        refundNo: 'RF-9',
        orderNo: 'ORD-9',
        reason: '不符',
        detail: '说明',
        status: 'Approved',
        amount: 19,
        currentStage: '已通过',
        nextStep: '退款金额将原路返回',
        createdAt: '2026-05-21',
      },
    ]);
    expect(http.get).toHaveBeenCalledWith('/account/refunds');
  });

  it('maps external refund statuses and labels', () => {
    expect(refundStatusLabel('AwaitingExternalRefund')).toBe('待外部退款');
    expect(refundStatusLabel('ExternalRefunded')).toBe('已退款');
    expect(refundStatusLabel('ExternalRefundFailed')).toBe('退款未完成');

    const waiting = mapRefund({ id: 10, orderNo: 'ORD-10', reason: '外部退款', status: 'AwaitingExternalRefund', amount: 19, createdAt: '2026-05-21' });
    expect(waiting.currentStage).toBe('待外部退款');
    expect(waiting.nextStep).toBe('支付渠道处理中，到账时间以渠道为准');

    const completed = mapRefund({ id: 11, orderNo: 'ORD-11', reason: '外部退款', status: 'ExternalRefunded', amount: 19, createdAt: '2026-05-21' });
    expect(completed.currentStage).toBe('已退款');
    expect(completed.nextStep).toBe('原支付渠道退款已完成');
  });

  it('creates account refunds with the documented body', async () => {
    vi.mocked(http.post).mockResolvedValueOnce({ data: { id: 2, orderNo: 'ORD-2', reason: '不符', status: 'Submitted' } });

    await createRefund({ orderNo: 'ORD-2', reason: '不符', detail: '详细说明' });

    expect(http.post).toHaveBeenCalledWith('/account/refunds', { orderNo: 'ORD-2', reason: '不符', detail: '详细说明' });
  });
});

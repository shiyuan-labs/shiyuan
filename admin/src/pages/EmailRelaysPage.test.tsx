import { App } from 'antd';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailRelaysPage } from './EmailRelaysPage';
import { apiRequest } from '../api/client';
import type {
  AdminEmailRelayList,
  AdminEmailRelayHistory,
  AdminEmailRelayTestTemplate,
} from '../api/types';

vi.mock('../api/client', () => ({
  apiRequest: vi.fn(),
  getAdminSession: vi.fn(() => ({ user: { email: 'admin@example.com' } })),
}));

const provider = {
  id: 3,
  name: 'Mailtrap 主通道',
  mode: 'MailtrapApi',
  isEnabled: true,
  host: '',
  port: 587,
  security: 'starttls',
  username: '',
  endpoint: 'https://send.api.mailtrap.io/api/send',
  fromAddress: 'noreply@src.best',
  fromName: '拾源',
  dailyLimit: 5,
  todaySent: 2,
  remaining: 3,
  status: 'available',
  statusText: '可用',
  hasPassword: false,
  hasApiToken: true,
  lastSuccessAt: '2026-11-05T02:00:00Z',
  lastFailureAt: null,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-05T02:00:00Z',
};

const listPayload: AdminEmailRelayList = {
  items: [provider],
  summary: { total: 1, available: 1, disabled: 0, fault: 0, limitReached: 0, todaySent: 2 },
};

const templatePayload: AdminEmailRelayTestTemplate = {
  subject: '默认测试标题',
  body: '默认测试内容：{{provider}} / {{recipient}} / {{time}}',
  placeholders: ['{{provider}}', '{{recipient}}', '{{time}}'],
};

const historyPayload: AdminEmailRelayHistory = {
  provider,
  range: '7',
  rangeStart: '2026-10-30T00:00:00Z',
  totals: { total: 2, success: 1, failure: 1, successRate: 50 },
  items: [
    {
      id: 10,
      destination: 'user@example.com',
      purpose: 'register',
      success: true,
      errorMessage: '',
      durationMs: 120,
      createdAt: '2026-11-05T02:00:00Z',
    },
  ],
  total: 2,
  page: 1,
  pageSize: 10,
  totalPages: 1,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <App>
      <QueryClientProvider client={client}>
        <EmailRelaysPage />
      </QueryClientProvider>
    </App>,
  );
}

describe('EmailRelaysPage', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows configured providers, status, today count and daily limit', async () => {
    vi.mocked(apiRequest).mockImplementation((path) => {
      if (path.includes('test-template')) return Promise.resolve(templatePayload);
      return Promise.resolve(listPayload);
    });
    renderPage();

    expect(await screen.findByText('Mailtrap 主通道')).toBeInTheDocument();
    expect(screen.getByText('可用')).toBeInTheDocument();
    expect(screen.getByText('每日上限：5 封/天')).toBeInTheDocument();
    expect(screen.getAllByText('2').length).toBeGreaterThan(0);
  });

  it('opens history with a seven-day default range and success rate', async () => {
    vi.mocked(apiRequest).mockImplementation((path) => {
      if (path.includes('test-template')) return Promise.resolve(templatePayload);
      if (path.includes('/history')) return Promise.resolve(historyPayload);
      return Promise.resolve(listPayload);
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: '查看详情' }));
    const rateStatistic = (await screen.findByText('成功率')).closest('.ant-statistic');
    expect(rateStatistic?.textContent).toContain('50.0');
    expect(screen.getByText('近 7 天')).toBeInTheDocument();
    await waitFor(() => {
      expect(vi.mocked(apiRequest).mock.calls.some(([path]) => String(path).includes('range=7'))).toBe(true);
    });
    expect(screen.getAllByText('发送成功').length).toBeGreaterThan(0);
    expect(screen.getByText('user@example.com')).toBeInTheDocument();
  }, 15_000);

  it('sends an editable test email through the selected provider', async () => {
    const user = userEvent.setup();
    vi.mocked(apiRequest).mockImplementation((path) => {
      if (path.includes('test-template')) return Promise.resolve(templatePayload);
      if (path.endsWith('/test')) return Promise.resolve({ success: true, message: '测试邮件已发送', durationMs: 80 });
      return Promise.resolve(listPayload);
    });
    renderPage();

    expect(await screen.findByText('Mailtrap 主通道')).toBeInTheDocument();
    await waitFor(() => {
      expect(vi.mocked(apiRequest).mock.calls.some(([path]) => String(path).includes('test-template'))).toBe(true);
    });
    await user.click(screen.getByRole('button', { name: '测试邮件' }));

    const dialog = await screen.findByRole('dialog', { name: /测试邮件/ });
    expect(within(dialog).getByLabelText('收件邮箱')).toHaveValue('admin@example.com');
    expect(within(dialog).getByLabelText('邮件标题')).toHaveValue('默认测试标题');
    expect(within(dialog).getByLabelText('邮件内容')).toHaveValue(templatePayload.body);

    await user.clear(within(dialog).getByLabelText('收件邮箱'));
    await user.type(within(dialog).getByLabelText('收件邮箱'), 'qa@example.com');
    await user.clear(within(dialog).getByLabelText('邮件标题'));
    await user.type(within(dialog).getByLabelText('邮件标题'), '自定义测试标题');
    await user.clear(within(dialog).getByLabelText('邮件内容'));
    await user.type(within(dialog).getByLabelText('邮件内容'), '测试内容');
    await user.click(within(dialog).getByRole('button', { name: '发送测试邮件' }));

    await waitFor(() => {
      const call = vi.mocked(apiRequest).mock.calls.find(([path]) => String(path).endsWith('/test'));
      expect(call).toBeTruthy();
      expect(call![0]).toBe('/admin/email-relays/3/test');
      expect(call![1]?.method).toBe('POST');
      expect(JSON.parse(String(call![1]?.body))).toEqual({
        recipient: 'qa@example.com',
        subject: '自定义测试标题',
        body: '测试内容',
      });
    });
  }, 15_000);
});

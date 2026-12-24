import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchUnbanStatus, submitUnbanAppeal } from '../entities/account/unban';
import UnbanPage from './UnbanPage';

vi.mock('../entities/account/unban', () => ({
  fetchUnbanStatus: vi.fn(),
  submitUnbanAppeal: vi.fn(),
}));

describe('UnbanPage', () => {
  beforeEach(() => {
    vi.mocked(fetchUnbanStatus).mockResolvedValue({
      banned: true,
      banReason: '累计三次违规',
      violationCount: 3,
      canAppeal: true,
      agreementVersion: '2026-11-01',
    });
    vi.mocked(submitUnbanAppeal).mockResolvedValue({
      id: 1,
      message: '解封申请已提交，请等待人工审核',
      status: 'Pending',
      idCardMasked: '110105********002X',
    });
  });

  afterEach(() => {
    cleanup();
    vi.mocked(fetchUnbanStatus).mockReset();
    vi.mocked(submitUnbanAppeal).mockReset();
  });

  it('submits real name, id card and agreement for a banned account', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><UnbanPage /></MemoryRouter>);

    expect(await screen.findByText('账号已被封禁')).toBeInTheDocument();
    await user.type(screen.getByLabelText('真实姓名'), '张三');
    await user.type(screen.getByLabelText('身份证号'), '11010519491231002X');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: '提交解封申请' }));

    await waitFor(() => expect(submitUnbanAppeal).toHaveBeenCalledWith({
      realName: '张三',
      idCardNumber: '11010519491231002X',
      acceptedAgreement: true,
    }));
    expect(await screen.findByText('解封申请已提交')).toBeInTheDocument();
    expect(screen.getByText('110105********002X')).toBeInTheDocument();
  });

  it('rejects an invalid id card before calling the api', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><UnbanPage /></MemoryRouter>);

    await screen.findByText('账号已被封禁');
    await user.type(screen.getByLabelText('真实姓名'), '张三');
    await user.type(screen.getByLabelText('身份证号'), '110105194912310021');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: '提交解封申请' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('校验位不正确');
    expect(submitUnbanAppeal).not.toHaveBeenCalled();
  });

  it('shows a submitted appeal without offering a second application', async () => {
    vi.mocked(fetchUnbanStatus).mockResolvedValue({
      banned: true,
      banReason: '累计三次违规',
      violationCount: 3,
      canAppeal: false,
      agreementVersion: '2026-11-01',
      appeal: {
        id: 1,
        status: 'Pending',
        realName: '张三',
        idCardMasked: '110105********002X',
      },
    });

    render(<MemoryRouter><UnbanPage /></MemoryRouter>);

    expect(await screen.findByText('解封申请已提交')).toBeInTheDocument();
    expect(screen.getByText('110105********002X')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '提交解封申请' })).not.toBeInTheDocument();
  });
});

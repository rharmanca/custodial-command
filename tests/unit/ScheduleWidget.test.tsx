import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ScheduleWidget } from '@/components/dashboard/ScheduleWidget';

const authMocks = vi.hoisted(() => ({
  clearAdminToken: vi.fn(),
  getAdminToken: vi.fn(() => 'expired-token'),
}));

vi.mock('@/utils/adminAuth', () => authMocks);

describe('ScheduleWidget stale-session handling', () => {
  beforeEach(() => {
    authMocks.getAdminToken.mockReturnValue('expired-token');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    authMocks.clearAdminToken.mockClear();
  });

  it('clears an expired admin token instead of showing a dashboard error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }));

    render(<ScheduleWidget onNavigate={vi.fn()} />);

    await waitFor(() => expect(authMocks.clearAdminToken).toHaveBeenCalledOnce());
    expect(screen.queryByText('Schedule Error')).not.toBeInTheDocument();
    expect(screen.getByText('No scheduled inspections for today')).toBeInTheDocument();
  });

  it('renders schedule actions as explicit buttons with 48px minimum targets', async () => {
    authMocks.getAdminToken.mockReturnValue('valid-test-token');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({
        data: [
          {
            id: 1,
            scheduleId: 11,
            scheduleName: 'First inspection',
            school: 'main-campus',
            locationDescription: 'Main Hall',
            scheduledDate: new Date().toISOString().split('T')[0],
            status: 'pending',
          },
          {
            id: 2,
            scheduleId: 12,
            scheduleName: 'Second inspection',
            school: 'main-campus',
            locationDescription: 'Library',
            scheduledDate: new Date().toISOString().split('T')[0],
            status: 'pending',
          },
        ],
      }),
    }));

    render(<ScheduleWidget onNavigate={vi.fn()} maxItems={1} />);

    const scheduledAction = await screen.findByRole('button', {
      name: /First inspection at Main Campus - Main Hall/i,
    });
    expect(scheduledAction).toHaveAttribute('type', 'button');
    expect(scheduledAction).toHaveClass('min-h-[56px]');

    const expandAction = screen.getByRole('button', { name: 'Show 1 more scheduled items' });
    expect(expandAction).toHaveAttribute('type', 'button');
    expect(expandAction).toHaveClass('min-h-[48px]');
  });
});

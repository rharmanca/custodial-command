import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MobileBottomNav from '@/components/ui/MobileBottomNav';
import type { AppPage } from '@/navigation/appRoutes';

afterEach(() => {
  cleanup();
});

describe('MobileBottomNav', () => {
  it('renders all five named destinations and navigates with canonical pages', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn<(page: AppPage) => void>();

    render(<MobileBottomNav currentPage="Custodial" onNavigate={onNavigate} />);

    const navigation = screen.getByRole('navigation', { name: 'Main navigation' });
    for (const label of ['Home', 'Inspect', 'Building', 'Data', 'Admin']) {
      const button = screen.getByRole('button', { name: label });
      expect(button).toBeVisible();
      expect(button).toHaveClass('min-h-[56px]');
    }

    expect(screen.getByRole('button', { name: 'Home' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(navigation).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Inspect' }));
    expect(onNavigate).toHaveBeenCalledWith('Custodial Inspection');
  });

  it('marks the active section for canonical page aliases', () => {
    render(<MobileBottomNav currentPage="Custodial Notes" onNavigate={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Inspect' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('button', { name: 'Home' })).not.toHaveAttribute(
      'aria-current',
    );
  });
});

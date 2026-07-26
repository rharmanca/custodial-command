import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/layout/AppShell';

describe('AppShell', () => {
  it('renders compact semantic shell regions and accessible controls', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    const onIncreaseText = vi.fn();
    const onDecreaseText = vi.fn();

    render(
      <AppShell
        currentPage="Custodial"
        onNavigate={onNavigate}
        textSize="medium"
        onIncreaseText={onIncreaseText}
        onDecreaseText={onDecreaseText}
      >
        <p>Sample page content</p>
      </AppShell>,
    );

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: /primary navigation/i })).toBeInTheDocument();
    expect(screen.getByRole('main', { name: /main content/i })).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByText('Sample page content')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /home/i })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: /admin/i })).toHaveAttribute('href', '/admin-inspections');
    expect(screen.getByRole('button', { name: /decrease text size/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /increase text size/i })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveClass('pb-[calc(5rem+env(safe-area-inset-bottom))]');
    expect(screen.getByRole('contentinfo')).not.toHaveTextContent(/WCAG|certified|compliant/i);

    await user.click(screen.getByRole('link', { name: /home/i }));
    await user.click(screen.getByRole('link', { name: /admin/i }));
    await user.click(screen.getByRole('button', { name: /decrease text size/i }));
    await user.click(screen.getByRole('button', { name: /increase text size/i }));

    expect(onNavigate).toHaveBeenCalledWith('Custodial');
    expect(onNavigate).toHaveBeenCalledWith('admin-inspections');
    expect(onDecreaseText).toHaveBeenCalledOnce();
    expect(onIncreaseText).toHaveBeenCalledOnce();
  });

  it('announces network changes and enforces text-size boundaries', () => {
    const commonProps = {
      currentPage: 'admin-inspections' as const,
      onNavigate: vi.fn(),
      onIncreaseText: vi.fn(),
      onDecreaseText: vi.fn(),
    };
    const { container, rerender } = render(
      <AppShell {...commonProps} textSize="small">
        <p>Admin page</p>
      </AppShell>,
    );

    const app = within(container);
    expect(app.getByRole('link', { name: /admin/i })).toHaveAttribute('aria-current', 'page');
    expect(app.getByRole('button', { name: /decrease text size/i })).toBeDisabled();
    expect(app.getByRole('button', { name: /increase text size/i })).toBeEnabled();

    act(() => window.dispatchEvent(new Event('offline')));
    expect(app.getByRole('status', { name: 'Network status: Offline' })).toBeInTheDocument();

    act(() => window.dispatchEvent(new Event('online')));
    expect(app.getByRole('status', { name: 'Network status: Online' })).toBeInTheDocument();

    rerender(
      <AppShell {...commonProps} textSize="large">
        <p>Admin page</p>
      </AppShell>,
    );
    expect(app.getByRole('button', { name: /decrease text size/i })).toBeEnabled();
    expect(app.getByRole('button', { name: /increase text size/i })).toBeDisabled();
  });
});

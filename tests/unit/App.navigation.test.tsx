import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';

vi.mock('@/hooks/usePendingCount', () => ({
  usePendingCount: () => ({ pendingCount: 0 }),
}));

vi.mock('@/utils/csrf', () => ({
  initializeCsrf: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/hooks/usePendingInspections', () => ({
  usePendingInspections: () => ({
    inspections: [],
    isLoading: false,
    error: null,
    pagination: { totalCount: 0 },
  }),
}));

vi.mock('@/hooks/use-custom-notifications', () => ({
  useCustomNotifications: () => ({ notifications: [], removeNotification: vi.fn() }),
}));

vi.mock('@/components/ui/custom-notification', () => ({
  NotificationContainer: () => null,
}));

vi.mock('@/components/ui/enhanced-notifications', () => ({
  EnhancedNotifications: () => null,
  useEnhancedNotifications: () => ({
    notifications: [],
    removeEnhancedNotification: vi.fn(),
    removeNotification: vi.fn(),
    showSuccess: vi.fn(),
    showError: vi.fn(),
    showInfo: vi.fn(),
    showOffline: vi.fn(),
  }),
}));

vi.mock('@/components/ui/offline-status', () => ({
  OfflineStatus: () => null,
}));

vi.mock('@/components/ui/toaster', () => ({
  Toaster: () => null,
}));

vi.mock('@/components/ui/FloatingActionButton', () => ({
  FloatingActionButton: () => null,
}));

vi.mock('@/components/ui/AccessibilityEnhancements', () => ({
  SkipLink: ({
    children,
    className,
    href,
  }: {
    children: React.ReactNode;
    className?: string;
    href: string;
  }) => <a href={href} className={className}>{children}</a>,
  useAccessibilityTester: () => ({ runQuickAudit: () => ({ total: 0, score: 100, violations: [] }) }),
  useColorContrast: () => ({ meetsWCAGAA: true }),
  useKeyboardNavigation: () => undefined,
  useKeyboardNavigationEnhanced: () => undefined,
  useResponsiveText: () => ({
    textSize: 'medium',
    increaseTextSize: vi.fn(),
    decreaseTextSize: vi.fn(),
  }),
  useScreenReaderAnnouncer: () => ({ announce: vi.fn() }),
  useScreenReaderDetection: () => false,
}));

vi.mock('@/components/dashboard/CaptureSection', () => ({
  CaptureSection: ({ onNavigate }: { onNavigate: (page: string) => void }) => (
    <button type="button" onClick={() => onNavigate('Quick Capture')}>
      Open Quick Capture
    </button>
  ),
}));

vi.mock('@/components/dashboard/ReviewSection', () => ({
  ReviewSection: ({ onNavigate }: { onNavigate: (page: string, params?: { id: number }) => void }) => (
    <button type="button" onClick={() => onNavigate('Photo Review', { id: 42 })}>
      Review inspection 42
    </button>
  ),
}));

vi.mock('@/components/dashboard/AnalyzeSection', () => ({
  AnalyzeSection: () => null,
}));

vi.mock('@/pages/quick-capture', () => ({
  default: () => <h1>Quick Capture</h1>,
}));

vi.mock('@/pages/not-found', () => ({
  default: () => <h1>404 Page Not Found</h1>,
}));

vi.mock('@/pages/photo-first-review', () => ({
  default: () => <h1>Photo Review</h1>,
}));

describe('App navigation', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/');
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders the page selected by the URL on direct load', async () => {
    window.history.replaceState({}, '', '/quick-capture?source=shortcut');

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Quick Capture' })).toBeVisible();
    expect(window.location.search).toBe('?source=shortcut');
  });

  it('provides visible-navigation skip targets for desktop and compact layouts', () => {
    render(<App />);

    expect(screen.getByRole('link', { name: 'Skip to desktop navigation' })).toHaveAttribute(
      'href',
      '#navigation',
    );
    expect(screen.getByRole('link', { name: 'Skip to mobile navigation' })).toHaveAttribute(
      'href',
      '#mobile-navigation',
    );
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toHaveAttribute(
      'id',
      'mobile-navigation',
    );
  });

  it('keeps URL and visible page in sync across navigation and history', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Open Quick Capture' }));
    await waitFor(() => expect(window.location.pathname).toBe('/quick-capture'));
    expect(screen.getByRole('heading', { name: 'Quick Capture' })).toBeVisible();

    window.history.back();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open Quick Capture' })).toBeVisible());
    expect(window.location.pathname).toBe('/');

    window.history.forward();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Quick Capture' })).toBeVisible());
  });

  it('preserves query parameters when a dashboard item opens Photo Review', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Review inspection 42' }));
    await waitFor(() => expect(window.location.pathname).toBe('/photo-review'));

    expect(window.location.search).toBe('?id=42');
    expect(screen.getByRole('heading', { name: 'Photo Review' })).toBeVisible();
  });

  it('renders the not-found page for an unknown path', async () => {
    window.history.replaceState({}, '', '/not-real');

    render(<App />);

    expect(await screen.findByRole('heading', { name: '404 Page Not Found' })).toBeVisible();
  });
});

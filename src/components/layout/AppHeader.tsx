import { useEffect, useState, type MouseEvent } from 'react';
import { Minus, Plus, Wifi, WifiOff } from 'lucide-react';
import { OfflineStatus } from '@/components/ui/offline-status';
import { Button, buttonVariants } from '@/components/ui/button';
import { instanceConfig } from '@/config/instanceConfig';
import { pathForPage, type AppPage, type RenderedPage } from '@/navigation/appRoutes';

export type TextSize = 'small' | 'medium' | 'large';

interface AppHeaderProps {
  currentPage: RenderedPage;
  onNavigate: (page: AppPage) => void;
  textSize: TextSize;
  onIncreaseText: () => void;
  onDecreaseText: () => void;
}

function NetworkStatus() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const label = isOnline ? 'Online' : 'Offline';
  const Icon = isOnline ? Wifi : WifiOff;

  return (
    <span
      className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-2 text-xs font-medium text-muted-foreground"
      role="status"
      aria-label={`Network status: ${label}`}
      aria-live="polite"
    >
      <Icon className={isOnline ? 'h-4 w-4 text-success' : 'h-4 w-4 text-destructive'} aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
    </span>
  );
}

export function AppHeader({
  currentPage,
  onNavigate,
  textSize,
  onIncreaseText,
  onDecreaseText,
}: AppHeaderProps) {
  const handleNavigation = (event: MouseEvent<HTMLAnchorElement>, page: AppPage) => {
    if (
      event.defaultPrevented
      || event.button !== 0
      || event.altKey
      || event.ctrlKey
      || event.metaKey
      || event.shiftKey
    ) {
      return;
    }

    event.preventDefault();
    onNavigate(page);
  };

  return (
    <header
      className="sticky top-0 z-40 border-b border-border/70 bg-card/95 pt-[env(safe-area-inset-top)] shadow-sm backdrop-blur supports-[backdrop-filter]:bg-card/80"
      role="banner"
    >
      <div className="mx-auto flex min-h-14 w-full max-w-[1200px] items-center justify-between gap-2 px-3 sm:px-4 md:px-6">
        <div className="min-w-0 shrink">
          <p id="app-title" className="truncate text-sm font-bold tracking-tight text-foreground sm:text-base">
            {instanceConfig.appHeader}
          </p>
          <p className="hidden text-[11px] leading-tight text-muted-foreground sm:block">Field operations</p>
        </div>

        <nav
          id="navigation"
          className="hidden items-center gap-1 md:flex"
          aria-label="Primary navigation"
        >
          <a
            href={pathForPage('Custodial')}
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            aria-current={currentPage === 'Custodial' ? 'page' : undefined}
            onClick={(event) => handleNavigation(event, 'Custodial')}
          >
            Home
          </a>
          <a
            href={pathForPage('admin-inspections')}
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            aria-current={currentPage === 'admin-inspections' ? 'page' : undefined}
            onClick={(event) => handleNavigation(event, 'admin-inspections')}
          >
            Admin
          </a>
        </nav>

        <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Secondary controls">
          <div className="flex items-center">
            <NetworkStatus />
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-border/70 bg-muted/40 p-0.5" role="toolbar" aria-label="Text size controls">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shadow-none"
              aria-label="Decrease text size"
              onClick={onDecreaseText}
              disabled={textSize === 'small'}
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </Button>
            <span className="min-w-14 px-1 text-center text-xs font-medium text-muted-foreground" aria-live="polite">
              <span className="sr-only">Current text size: </span>
              {textSize}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shadow-none"
              aria-label="Increase text size"
              onClick={onIncreaseText}
              disabled={textSize === 'large'}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
      <OfflineStatus className="mx-auto w-full max-w-sm px-3 pb-2" />
    </header>
  );
}

export default AppHeader;

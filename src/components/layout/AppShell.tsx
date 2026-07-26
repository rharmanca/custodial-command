import type { ReactNode } from 'react';
import AppFooter from './AppFooter';
import AppHeader, { type TextSize } from './AppHeader';
import type { AppPage, RenderedPage } from '@/navigation/appRoutes';

export interface AppShellProps {
  currentPage: RenderedPage;
  onNavigate: (page: AppPage) => void;
  textSize: TextSize;
  onIncreaseText: () => void;
  onDecreaseText: () => void;
  children: ReactNode;
}

export function AppShell({
  currentPage,
  onNavigate,
  textSize,
  onIncreaseText,
  onDecreaseText,
  children,
}: AppShellProps) {
  return (
    <div className="min-h-screen bg-background pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
      <AppHeader
        currentPage={currentPage}
        onNavigate={onNavigate}
        textSize={textSize}
        onIncreaseText={onIncreaseText}
        onDecreaseText={onDecreaseText}
      />
      <main
        id="main-content"
        tabIndex={-1}
        aria-label="Main content"
        className="mx-auto w-full max-w-[1200px] px-3 py-4 pb-[calc(5rem+env(safe-area-inset-bottom))] outline-none sm:px-4 md:px-6 md:py-6 md:pb-6"
      >
        {children}
      </main>
      <AppFooter />
    </div>
  );
}

export default AppShell;

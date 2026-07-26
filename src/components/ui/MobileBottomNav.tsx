import React from 'react';
import { Home, Clipboard, Building, BarChart3, User, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AppPage, RenderedPage } from '@/navigation/appRoutes';

interface MobileBottomNavProps {
  className?: string;
  onNavigate: (page: AppPage) => void;
  currentPage: RenderedPage;
}

interface MobileNavItem {
  id: 'home' | 'inspect' | 'building' | 'data' | 'admin';
  label: string;
  icon: LucideIcon;
  page: AppPage;
  activeOn: readonly AppPage[];
}

const capturePages: readonly AppPage[] = [
  'Quick Capture',
  'Custodial Notes',
  'Custodial Inspection',
  'Whole Building Inspection',
];
const reviewPages: readonly AppPage[] = ['Photo Review', 'Inspection Data'];
const analyzePages: readonly AppPage[] = [
  'Scores Dashboard',
  'Analytics Dashboard',
  'Monthly Feedback',
  'Schedule Reports',
  'Schedule Management',
];

const sectionOf = (page: AppPage): 'capture' | 'review' | 'analyze' | 'home' => {
  if (capturePages.includes(page)) return 'capture';
  if (reviewPages.includes(page)) return 'review';
  if (analyzePages.includes(page)) return 'analyze';
  return 'home';
};

const activeClassMap: Record<string, string> = {
  capture: 'text-capture-accent bg-capture-bg',
  review: 'text-review-accent bg-review-bg',
  analyze: 'text-analyze-accent bg-analyze-bg',
  home: 'text-foreground bg-muted',
};

const focusRingMap: Record<string, string> = {
  capture: 'focus:ring-capture-accent/50',
  review: 'focus:ring-review-accent/50',
  analyze: 'focus:ring-analyze-accent/50',
  home: 'focus:ring-ring',
};

const navItems: readonly MobileNavItem[] = [
  {
    id: 'home',
    label: 'Home',
    icon: Home,
    page: 'Custodial',
    activeOn: ['Custodial'],
  },
  {
    id: 'inspect',
    label: 'Inspect',
    icon: Clipboard,
    page: 'Custodial Inspection',
    activeOn: ['Quick Capture', 'Custodial Notes', 'Custodial Inspection'],
  },
  {
    id: 'building',
    label: 'Building',
    icon: Building,
    page: 'Whole Building Inspection',
    activeOn: ['Whole Building Inspection'],
  },
  {
    id: 'data',
    label: 'Data',
    icon: BarChart3,
    page: 'Inspection Data',
    activeOn: ['Photo Review', 'Inspection Data'],
  },
  {
    id: 'admin',
    label: 'Admin',
    icon: User,
    page: 'admin-inspections',
    activeOn: ['admin-inspections'],
  },
];

const MobileBottomNav = ({ className, onNavigate, currentPage }: MobileBottomNavProps) => {
  return (
    <nav
      id="mobile-navigation"
      className={cn(
        "fixed bottom-0 left-0 right-0 bg-card/98 backdrop-blur border-t-2 border-border/70 shadow-2xl z-50 md:hidden",
        className
      )}
      aria-label="Main navigation"
    >
      <div className="flex items-stretch gap-1 px-2 py-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentPage !== 'Not Found' && item.activeOn.includes(currentPage);
          const itemSection = sectionOf(item.page);
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.label}
              aria-current={isActive ? "page" : undefined}
              onClick={() => onNavigate(item.page)}
              className={cn(
                "flex min-h-[56px] min-w-[48px] flex-1 flex-col items-center justify-center py-2 px-1 text-xs transition-all duration-200 touch-manipulation active:scale-95 rounded-xl focus:outline-none focus:ring-2",
                focusRingMap[itemSection],
                isActive
                  ? activeClassMap[itemSection]
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="mt-1 font-semibold text-[10px] leading-tight">{item.label}</span>
            </button>
          );
        })}
      </div>
      <div className="h-[env(safe-area-inset-bottom)] bg-background" aria-hidden="true" />
    </nav>
  );
};

export default MobileBottomNav;

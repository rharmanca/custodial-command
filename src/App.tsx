// ACCESSIBILITY STATUS: ✅ COMPLETE
// Semantic HTML: header, nav, main, footer with proper roles
// ARIA labels: Extensive coverage on all interactive elements
// Skip links: Implemented for keyboard navigation
// Screen reader support: Live regions, announcements, SR-only content
// Last verified: December 2025

import React, { useState, useEffect, Suspense, lazy } from "react";
import { useIsMobile } from "./hooks/use-mobile";
import { useCustomNotifications } from "@/hooks/use-custom-notifications";
import SafeLocalStorage from "@/utils/SafeLocalStorage";
import { Toaster } from "@/components/ui/toaster";
import { NotificationContainer } from "@/components/ui/custom-notification";
import { EnhancedNotifications, useEnhancedNotifications } from "@/components/ui/enhanced-notifications";
import { QueryClientProvider } from "@tanstack/react-query";
import { Router, useLocation } from "wouter";
import { queryClient } from "@/lib/queryClient";
import { instanceConfig } from "@/config/instanceConfig";
import { initKeyboardNavigationDetector } from "@/utils/keyboardNavigationDetector";
import {
  buildAppPath,
  pageFromPath,
  type AppPage,
  type NavigationParams,
} from "@/navigation/appRoutes";

// Phase 1 Enhancement Components
import MobileBottomNav from "@/components/ui/MobileBottomNav";
import { useIsMobile as useIsMobileEnhanced } from "@/hooks/use-mobile";
import {
  useScreenReaderAnnouncer,
  SkipLink,
  useKeyboardNavigation,
  useKeyboardNavigationEnhanced,
  useAccessibilityTester,
  useResponsiveText,
  useScreenReaderDetection,
} from "@/components/ui/AccessibilityEnhancements";
import { AppShell } from "@/components/layout/AppShell";
import { CaptureSection } from "@/components/dashboard/CaptureSection";
import { AnalyzeSection } from "@/components/dashboard/AnalyzeSection";
import custodialDutyImage from "./assets/assets_task_01k0ah80j5ebdamsccd7rpnaeh_1752700412_img_0_1752768056345.webp";
import sharedServicesImage from "./assets/assets_task_01k0ahgtr1egvvpjk9qvwtzvyg_1752700690_img_1_1752767788234.webp";

// Workflow integration components
import {
  FloatingActionButton,
} from "@/components/ui/FloatingActionButton";
import { ReviewSection } from "@/components/dashboard/ReviewSection";
import { usePendingCount } from "@/hooks/usePendingCount";

// Lazy load page components for code splitting - reduces initial bundle size
// Each page is loaded only when the user navigates to it
const CustodialInspectionPage = lazy(() => import("./pages/custodial-inspection"));
const InspectionDataPage = lazy(() => import("./pages/inspection-data"));
const CustodialNotesPage = lazy(() => import("./pages/custodial-notes"));
const WholeBuildingInspectionPage = lazy(() => import("./pages/whole-building-inspection"));
const RatingCriteriaPage = lazy(() => import("./pages/rating-criteria"));
const AdminInspectionsPage = lazy(() => import("./pages/admin-inspections"));
const MonthlyFeedbackPage = lazy(() => import("./pages/monthly-feedback"));
const ScoresDashboard = lazy(() => import("./pages/scores-dashboard"));
const AnalyticsDashboard = lazy(() => import("./pages/analytics-dashboard"));
const QuickCapturePage = lazy(() => import("./pages/quick-capture"));
const PhotoFirstReviewPage = lazy(() => import("./pages/photo-first-review"));
const ScheduleReportsPage = lazy(() => import("./pages/schedule-reports"));
const SchedulesPage = lazy(() => import("./pages/schedules"));
const NotFoundPage = lazy(() => import("./pages/not-found"));

// Loading skeleton component with accessibility support
const PageLoadingSkeleton = () => (
  <div 
    className="min-h-screen bg-background flex items-center justify-center p-4"
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <div className="text-center max-w-md mx-auto">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4" aria-hidden="true"></div>
      <h2 className="text-xl font-semibold text-foreground mb-2">Loading...</h2>
      <p className="text-muted-foreground">Please wait while we load the page.</p>
      <span className="sr-only">Page content is loading</span>
    </div>
  </div>
);

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-background flex items-center justify-center p-4">
          <div className="text-center max-w-md mx-auto">
            <h1 className="text-2xl font-bold text-red-600 mb-4">
              Something went wrong
            </h1>
            <p className="text-gray-600 mb-4">
              Please refresh the page to try again.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="modern-button bg-primary hover:bg-primary/90 border-primary text-primary-foreground"
            >
              Refresh Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function App() {
  const [location, setLocation] = useLocation();
  const currentPage = pageFromPath(location);
  const pageLabel = currentPage === "Custodial" ? "Home" : currentPage;
  const navigateTo = (page: AppPage, params: NavigationParams = {}) => {
    setLocation(buildAppPath(page, params));
  };
  const [isInstallSectionOpen, setIsInstallSectionOpen] = useState(false);
  const [isPWAInstalled, setIsPWAInstalled] = useState(false);
  const [showInstallSuccess, setShowInstallSuccess] = useState(false);
  
  // Scroll direction state for FAB visibility
  const [showFab, setShowFab] = useState(true);
  const [lastScrollY, setLastScrollY] = useState(0);

  // Phase 1: Enhanced mobile detection and accessibility
  const isMobile = useIsMobile();
  const { announce } = useScreenReaderAnnouncer();

  // Enhanced accessibility features
  useKeyboardNavigation();
  useKeyboardNavigationEnhanced();
  const { runQuickAudit } = useAccessibilityTester();
  const { textSize, increaseTextSize, decreaseTextSize } = useResponsiveText();
  const hasScreenReader = useScreenReaderDetection();
  const { pendingCount: pendingInspectionCount } = usePendingCount({ pollingMs: 30_000 });

  // Initialize CSRF protection on app load
  useEffect(() => {
    // Dynamically import to avoid circular dependencies
    import('@/utils/csrf').then(({ initializeCsrf }) => {
      initializeCsrf().catch((error) => {
        console.warn('[App] CSRF initialization failed:', error);
      });
    });
  }, []);

  // Development: Run accessibility audit in development mode
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      const auditInterval = setInterval(() => {
        const audit = runQuickAudit();
        if (audit.total > 0) {
          console.group('🔍 Accessibility Audit Results');
          console.log(`Score: ${audit.score}/100 (${audit.total} violations)`);
          audit.violations.forEach((violation, index) => {
            console.warn(`${index + 1}. ${violation}`);
          });
          console.groupEnd();
        }
      }, 10000); // Run audit every 10 seconds in development

      return () => clearInterval(auditInterval);
    }
  }, [runQuickAudit]);

  // Custom notifications hook
  const { notifications, removeNotification } = useCustomNotifications();

  // Enhanced notifications hook
  const {
    notifications: enhancedNotifications,
    removeNotification: removeEnhancedNotification,
    showSuccess,
    showError,
    showInfo,
    showOffline
  } = useEnhancedNotifications();

  // Initialize keyboard navigation detector for enhanced accessibility
  useEffect(() => {
    const cleanup = initKeyboardNavigationDetector();
    return cleanup;
  }, []);

  // Scroll direction detection for FAB visibility
  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      
      // Show FAB when scrolling up or near top, hide when scrolling down
      if (currentScrollY < 50) {
        setShowFab(true);
      } else if (currentScrollY > lastScrollY && currentScrollY > 100) {
        // Scrolling down and past threshold - hide FAB
        setShowFab(false);
      } else if (currentScrollY < lastScrollY) {
        // Scrolling up - show FAB
        setShowFab(true);
      }
      
      setLastScrollY(currentScrollY);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [lastScrollY]);

  // Keep document context, focus, and screen-reader announcements aligned with navigation.
  useEffect(() => {
    document.title = `${pageLabel} | ${instanceConfig.appName}`;

    const frameId = window.requestAnimationFrame(() => {
      document.getElementById('main-content')?.focus({ preventScroll: true });
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [currentPage]);

  // Phase 1: Announce page changes to screen readers
  useEffect(() => {
    announce(`Navigated to ${pageLabel}`);
  }, [currentPage, announce, pageLabel]);

  // Globally disable native HTML5 validation popups (Safari/iOS) and rely on our JS validation
  useEffect(() => {
    const applyGlobalNoValidate = () => {
      const forms = document.querySelectorAll('form');
      forms.forEach((form) => {
        // Disable built-in validation UI
        (form as HTMLFormElement).noValidate = true;
        // Soften overly strict inputs if any were authored with pattern attributes
        form.querySelectorAll('input[pattern]').forEach((el) => {
          // Keep attribute for semantics but prevent native popup by moving to data-* (optional)
          const input = el as HTMLInputElement;
          input.setAttribute('data-pattern', input.getAttribute('pattern') || '');
          input.removeAttribute('pattern');
        });
        // Prevent default invalid UI if any slips through
        form.addEventListener('invalid', (e) => {
          e.preventDefault();
        }, true);
      });
    };

    // Run now and after HMR/renders that may add forms
    applyGlobalNoValidate();
    const observer = new MutationObserver(applyGlobalNoValidate);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  // Detect PWA installation status
  useEffect(() => {
    const checkPWAStatus = () => {
      // Check if app is running in standalone mode (installed PWA)
      const isStandalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as any).standalone ||
        document.referrer.includes("android-app://");

      setIsPWAInstalled(isStandalone);

      // Show success message if just installed
      if (isStandalone && !SafeLocalStorage.getItem("pwa-install-shown")) {
        setShowInstallSuccess(true);
        SafeLocalStorage.setItem("pwa-install-shown", "true");
        setTimeout(() => setShowInstallSuccess(false), 5000);

        // Show enhanced notification
        showSuccess(
          `${instanceConfig.appName} Installed Successfully!`,
          `You can now access ${instanceConfig.appName} directly from your home screen.`,
          { duration: 5000 }
        );
      }
    };

    checkPWAStatus();

    // Automatic cache invalidation and version check
    const checkForUpdates = () => {
      const currentVersion = 'v5.2';
      const currentAppShellCache = `custodial-command-${currentVersion}`;
      const storedVersion = SafeLocalStorage.getItem('app-version');

      // Remove only stale app-shell caches. Cache-backed drafts/photos and
      // local form values are user data and must survive an app update.
      if (storedVersion && storedVersion !== currentVersion) {
        console.log('App version updated, clearing stale app shell caches...');

        if ('caches' in window) {
          caches.keys().then((cacheNames) => {
            cacheNames.forEach((cacheName) => {
              if (
                cacheName.startsWith('custodial-command-v') &&
                cacheName !== currentAppShellCache
              ) {
                caches.delete(cacheName);
              }
            });
          });
        }

        // Update version and reload
        SafeLocalStorage.setItem('app-version', currentVersion);
        showInfo('App Updated', '🔄 App updated! Reloading with latest version...');
        setTimeout(() => window.location.reload(), 2000);
        return;
      }

      // Store current version
      SafeLocalStorage.setItem('app-version', currentVersion);
    };

    checkForUpdates();

    // Listen for app install events
    const handleAppInstalled = () => {
      setIsPWAInstalled(true);
      setShowInstallSuccess(true);
      SafeLocalStorage.setItem("pwa-install-shown", "true");
      setTimeout(() => setShowInstallSuccess(false), 5000);

      // Show enhanced notification
      showSuccess(
        `${instanceConfig.appName} Installed Successfully!`,
        `You can now access ${instanceConfig.appName} directly from your home screen.`,
        { duration: 5000 }
      );
    };

    window.addEventListener("appinstalled", handleAppInstalled);

    // Listen for display mode changes
    const mediaQuery = window.matchMedia("(display-mode: standalone)");
    mediaQuery.addEventListener("change", checkPWAStatus);

    return () => {
      window.removeEventListener("appinstalled", handleAppInstalled);
      mediaQuery.removeEventListener("change", checkPWAStatus);
    };
  }, []);

  const renderPageContent = () => {
    try {
      switch (currentPage) {
        case "Custodial":
          return (
            <div className="px-3 pb-8 pt-3 sm:p-6 lg:p-8">
              {/* Dashboard Bento Grid — field workflow first on mobile */}
              <div className="dashboard-bento max-w-6xl mx-auto px-2 sm:px-4 md:pb-4">
                <CaptureSection
                  onNavigate={navigateTo}
                />
                <ReviewSection
                  className="bento-review"
                  onNavigate={navigateTo}
                />
                <AnalyzeSection
                  onNavigate={navigateTo}
                />
              </div>

              {/* PWA Installation Status */}
              <div className="mt-6 max-w-2xl mx-auto">
                {/* Success notification */}
                {showInstallSuccess && (
                  <div className="mb-4 p-4 bg-accent/20 border-2 border-accent/50 rounded-lg shadow-md">
                    <div className="flex items-center justify-center space-x-2">
                      <span className="text-2xl">✅</span>
                      <span className="text-lg font-bold text-accent-foreground">
                        {instanceConfig.appName} Successfully Installed!
                      </span>
                    </div>
                    <p className="text-center text-accent-foreground mt-2">
                      You can now access {instanceConfig.appName} directly from
                      your home screen.
                    </p>
                  </div>
                )}

                {/* Current status display */}
                {isPWAInstalled ? (
                  <div className="mb-4 p-4 bg-accent/20 border-2 border-accent/50 rounded-lg shadow-md">
                    <div className="flex items-center justify-center space-x-2">
                      <span className="text-xl">📱</span>
                      <span className="text-lg font-bold text-accent-foreground">
                        Running as Installed App
                      </span>
                      <span className="text-xl">✅</span>
                    </div>
                    <p className="text-center text-accent-foreground mt-1 text-sm">
                      App installed. Previously viewed pages and saved drafts may remain available without a connection.
                    </p>
                  </div>
                ) : (
                  <button
                    onClick={() =>
                      setIsInstallSectionOpen(!isInstallSectionOpen)
                    }
                    className="w-full p-4 bg-capture-bg border-2 border-capture-accent rounded-lg shadow-md hover:bg-capture-bg/80 transition-colors flex items-center justify-between"
                  >
                    <span className="text-lg font-bold text-foreground">
                      📱 Install on Your Mobile Device
                    </span>
                    <span className="text-foreground text-xl">
                      {isInstallSectionOpen ? "−" : "+"}
                    </span>
                  </button>
                )}

                {!isPWAInstalled && isInstallSectionOpen && (
                  <div className="mt-4 p-6 bg-capture-bg border-2 border-capture-accent rounded-lg shadow-md">
                    <div className="text-foreground space-y-3">
                      <div className="bg-white p-3 rounded border border-capture-accent/30">
                        <p className="font-semibold text-foreground mb-1">
                          iPhone/iPad:
                        </p>
                        <p className="text-sm">
                          1. Tap the Share button (□↗) in Safari
                        </p>
                        <p className="text-sm">
                          2. Scroll down and tap "Add to Home Screen"
                        </p>
                        <p className="text-sm">
                          3. Tap "Add" to install the app
                        </p>
                      </div>
                      <div className="bg-white p-3 rounded border border-capture-accent/30">
                        <p className="font-semibold text-foreground mb-1">
                          Android:
                        </p>
                        <p className="text-sm">
                          1. Tap the menu (⋮) in Chrome or your browser
                        </p>
                        <p className="text-sm">
                          2. Select "Add to Home screen" or "Install app"
                        </p>
                        <p className="text-sm">
                          3. Tap "Add" or "Install" to confirm
                        </p>
                      </div>
                      <p className="text-center text-sm font-medium text-muted-foreground mt-3">
                        Once installed, access the app directly from your home
                        screen like any other app!
                      </p>
                      <div className="mt-4 p-3 bg-accent/10 border border-accent/30 rounded">
                        <p className="text-center text-sm font-medium text-accent-foreground">
                          Previously viewed pages and saved drafts may remain available without a connection.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Tagline */}
              <p className="text-lg text-muted-foreground text-center mt-8">
                Cleanliness is a duty for all.
              </p>

              {/* Floating Action Button for Quick Capture (mobile only) */}
              <FloatingActionButton
                onClick={() => navigateTo("Quick Capture")}
                icon="camera"
                variant="capture"
                aria-label="Quick capture photos"
                badge={pendingInspectionCount > 0 ? pendingInspectionCount : undefined}
                visible={showFab}
              />
            </div>
          );
        case "Custodial Inspection":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <CustodialInspectionPage
                onBack={() => navigateTo("Custodial")}
              />
            </Suspense>
          );
        case "Inspection Data":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <InspectionDataPage onBack={() => navigateTo("Custodial")} />
            </Suspense>
          );
        case "Custodial Notes":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <CustodialNotesPage onBack={() => navigateTo("Custodial")} />
            </Suspense>
          );
        case "Whole Building Inspection":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <WholeBuildingInspectionPage
                onBack={() => navigateTo("Custodial")}
              />
            </Suspense>
          );
        case "Rating Criteria":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <RatingCriteriaPage onBack={() => navigateTo("Custodial")} />
            </Suspense>
          );
        case "admin-inspections":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <AdminInspectionsPage onBack={() => navigateTo("Custodial")} />
            </Suspense>
          );
        case "Monthly Feedback":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <MonthlyFeedbackPage onBack={() => navigateTo("Custodial")} />
            </Suspense>
          );
        case "Scores Dashboard":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <ScoresDashboard onBack={() => navigateTo("Custodial")} />
            </Suspense>
          );
        case "Analytics Dashboard":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <AnalyticsDashboard onBack={() => navigateTo("Custodial")} onNavigate={navigateTo} />
            </Suspense>
          );
        case "Quick Capture":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <QuickCapturePage onBack={() => navigateTo("Custodial")} />
            </Suspense>
          );
        case "Photo Review":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <PhotoFirstReviewPage />
            </Suspense>
          );
        case "Schedule Reports":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <ScheduleReportsPage
                onNavigate={navigateTo}
              />
            </Suspense>
          );
        case "Schedule Management":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <SchedulesPage
                onBack={() => navigateTo("Custodial")}
              />
            </Suspense>
          );
        case "Not Found":
          return (
            <Suspense fallback={<PageLoadingSkeleton />}>
              <NotFoundPage onBack={() => navigateTo("Custodial")} />
            </Suspense>
          );
        default:
          return null;
      }
    } catch (error) {
      console.error("Error rendering page:", error);
      return (
        <div className="p-8 text-center">
          <h1 className="text-2xl font-bold text-red-600">
            Error Loading Page
          </h1>
          <p className="mt-2 text-gray-600">
            Something went wrong. Please try again.
          </p>
          <button
            onClick={() => navigateTo("Custodial")}
            className="mt-4 modern-button bg-primary hover:bg-primary/90 border-primary text-primary-foreground"
          >
            Return Home
          </button>
        </div>
      );
    }
  };

  return (
    <ErrorBoundary>
      {/* QueryClientProvider and Router are now wrapped within ErrorBoundary */}
      <QueryClientProvider client={queryClient}>
        <Router>
          <div className="min-h-screen bg-background text-foreground" data-testid="app-container" lang="en">
            {/* Enhanced Skip Links for keyboard navigation */}
            <div role="navigation" aria-label="Skip links">
              <SkipLink href="#main-content">Skip to main content</SkipLink>
              <SkipLink href="#navigation" className="max-md:hidden">
                Skip to desktop navigation
              </SkipLink>
              <SkipLink href="#mobile-navigation" className="md:hidden">
                Skip to mobile navigation
              </SkipLink>
              <SkipLink href="#footer">Skip to footer</SkipLink>
            </div>

            <div className="sr-only" aria-live="polite">
              {hasScreenReader && "Screen reader mode detected"}
            </div>

            <AppShell
              currentPage={currentPage}
              onNavigate={navigateTo}
              textSize={textSize}
              onIncreaseText={increaseTextSize}
              onDecreaseText={decreaseTextSize}
            >
                {renderPageContent()}
            </AppShell>

            {/* Phase 1: Mobile Bottom Navigation - replaces sidebar on mobile */}
            <MobileBottomNav
              className="md:hidden"
              onNavigate={navigateTo}
              currentPage={currentPage}
            />

            {/* Enhanced notification region */}
            <div
              aria-live="polite"
              aria-label="Application notifications"
              role="region"
            >
              <Toaster />
              <NotificationContainer
                notifications={notifications}
                onRemove={removeNotification}
              />
              <EnhancedNotifications
                notifications={enhancedNotifications}
                onRemove={removeEnhancedNotification}
              />
            </div>

            {/* Screen reader announcements */}
            <div
              className="sr-only"
              aria-live="assertive"
              aria-atomic="true"
              id="screen-reader-announcements"
            />
          </div>
        </Router>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;

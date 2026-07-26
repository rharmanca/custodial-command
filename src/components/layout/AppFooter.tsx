import { instanceConfig } from '@/config/instanceConfig';

export function AppFooter() {
  return (
    <footer
      id="footer"
      className="border-t border-border/60 bg-card/60 px-3 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-center text-xs text-muted-foreground sm:px-4"
      role="contentinfo"
    >
      <div className="mx-auto w-full max-w-[1200px] space-y-1">
        <p>&copy; {new Date().getFullYear()} {instanceConfig.appName}. All rights reserved.</p>
        <p>
          Accessibility features include keyboard navigation, text-size controls, focus indicators, and screen-reader labels.
        </p>
      </div>
    </footer>
  );
}

export default AppFooter;

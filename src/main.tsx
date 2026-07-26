
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import "./styles/android-fixes.css";

const CACHEABLE_RESOURCE_TYPES = new Set(['script', 'link', 'css', 'font']);

function cacheLoadedAppAssets(): void {
  const controller = navigator.serviceWorker.controller;
  if (!controller) return;

  const urls = performance
    .getEntriesByType('resource')
    .filter((entry): entry is PerformanceResourceTiming => 'initiatorType' in entry)
    .filter(entry => CACHEABLE_RESOURCE_TYPES.has(entry.initiatorType))
    .map(entry => entry.name)
    .filter(url => new URL(url).origin === window.location.origin);

  controller.postMessage({
    type: 'CACHE_APP_SHELL_ASSETS',
    urls,
  });
}

// Register service worker for offline PWA capabilities
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.setTimeout(cacheLoadedAppAssets, 0);
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then(registration => {
        if (!registration) {
          console.info('Service Worker registration was blocked by the browser');
          return;
        }
        console.log('Service Worker registered successfully:', registration.scope);
        cacheLoadedAppAssets();

        // Check for updates periodically
        setInterval(() => {
          registration.update();
        }, 5 * 60 * 1000); // Check every 5 minutes
      })
      .catch(error => {
        console.warn('Service Worker registration failed:', error);
      });
  });
}

const container = document.getElementById("root");
if (!container) {
  throw new Error("Could not find root element");
}

const root = createRoot(container);
root.render(<App />);
console.log('App initializing...');

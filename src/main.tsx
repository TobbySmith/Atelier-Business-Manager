import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

let reloadingForSW = false;
let pendingSWReload = false;
if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadingForSW) return;
    if (!hadController && !pendingSWReload) return;
    reloadingForSW = true;
    window.location.reload();
  });
}

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    pendingSWReload = true;
    void updateSW(true);
  },
  onRegisterError() {
    // Ignore transient service worker registration errors in dev previews / restricted iframes
  },
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;

    let checking = false;
    let lastCheckAt = Date.now();

    const activateWaitingOrCheck = (force = false) => {
      if (registration.waiting) {
        pendingSWReload = true;
        void updateSW(true);
        return;
      }
      if (!navigator.onLine || checking || registration.installing) return;
      const now = Date.now();
      if (!force && now - lastCheckAt < 10_000) return;
      lastCheckAt = now;
      checking = true;
      registration
        .update()
        .catch(() => {
          // Ignore transient fetch errors when checking for updated service worker scripts
        })
        .finally(() => {
          checking = false;
        });
    };

    // Only activate an already-waiting SW immediately; avoid racing the initial registration fetch
    if (registration.waiting) {
      pendingSWReload = true;
      void updateSW(true);
    }

    window.setInterval(() => activateWaitingOrCheck(false), 30_000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        activateWaitingOrCheck(false);
      }
    });

    window.addEventListener('focus', () => activateWaitingOrCheck(false));
    window.addEventListener('pageshow', () => activateWaitingOrCheck(false));
    window.addEventListener('online', () => activateWaitingOrCheck(true));
  },
});

createRoot(document.getElementById('root')!).render(<App />);

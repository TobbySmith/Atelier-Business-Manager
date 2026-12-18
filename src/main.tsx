import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

let reloadingForSW = false;
if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloadingForSW) return;
    reloadingForSW = true;
    window.location.reload();
  });
}

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    void updateSW(true);
  },
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;

    const checkForUpdates = () => {
      if (navigator.onLine) {
        void registration.update();
      }
    };

    // Periodically check for updated builds in installed desktop/mobile PWAs
    window.setInterval(checkForUpdates, 30_000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    });

    window.addEventListener('focus', checkForUpdates);
    window.addEventListener('online', checkForUpdates);
  },
});

createRoot(document.getElementById('root')!).render(<App />);

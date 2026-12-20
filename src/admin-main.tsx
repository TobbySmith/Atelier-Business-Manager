import { createRoot } from 'react-dom/client';
import AdminApp from './AdminApp.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/admin-sw.js', { scope: '/admin' })
      .then((registration) => {
        const checkUpdate = () => {
          if (!navigator.onLine || registration.installing) return;
          registration.update().catch(() => {});
        };
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkUpdate();
          }
        });
        window.addEventListener('online', checkUpdate);
      })
      .catch(() => {
        // Ignore transient SW registration failures in restricted preview iframes
      });
  });
}

createRoot(document.getElementById('admin-root')!).render(<AdminApp />);

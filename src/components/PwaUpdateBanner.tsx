import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

/**
 * Viser varsel når ny versjon av PWA-en er tilgjengelig.
 * Dynamisk import av `virtual:pwa-register` sikrer at enhetstester i Vitest fungerer uten Vite PWA-plugin.
 */
export function PwaUpdateBanner() {
  const [updateFn, setUpdateFn] = useState<(() => void) | null>(null);

  useEffect(() => {
    let active = true;
    let intervalId: number | undefined;
    const isTest = typeof import.meta !== 'undefined' && import.meta.env.MODE === 'test';
    if (isTest || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    import('virtual:pwa-register')
      .then(({ registerSW }) => {
        if (!active) return;
        const updateSW = registerSW({
          onNeedRefresh() {
            if (active) setUpdateFn(() => () => void updateSW(true));
          },
          onRegisteredSW(_swUrl, registration) {
            if (!registration) return;
            intervalId = window.setInterval(() => {
              if (document.visibilityState === 'visible') {
                void registration.update();
              }
            }, 60 * 60 * 1000);
          }
        });
      })
      .catch(() => {
        // Ignorer dersom service worker ikke er tilgjengelig
      });

    return () => {
      active = false;
      if (intervalId) window.clearInterval(intervalId);
    };
  }, []);

  if (!updateFn) return null;

  return (
    <div className="banner" role="status">
      <span>En ny versjon av Grunkr er klar til bruk.</span>
      <button type="button" className="btn btn-primary btn-sm" onClick={updateFn}>
        <RefreshCw size={14} aria-hidden="true" />
        Oppdater nå
      </button>
    </div>
  );
}

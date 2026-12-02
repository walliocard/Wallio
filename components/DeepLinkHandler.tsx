"use client";

import { useEffect } from "react";

// Quand l'app native (client) est ouverte via un Universal Link (scan Comptoir),
// Capacitor charge d'abord server.url (domaine racine → redirect /mes-cartes) PUIS
// émet "appUrlOpen" avec l'URL scannée. On route alors la WebView vers le bon chemin.
// Via le pont global Capacitor → pas besoin d'importer @capacitor/app côté web.
export default function DeepLinkHandler() {
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const App = (window as any).Capacitor?.Plugins?.App;
    if (!App?.addListener) return;
    let remove: (() => void) | undefined;
    const handle = App.addListener("appUrlOpen", (data: { url?: string }) => {
      try {
        if (!data?.url) return;
        const u = new URL(data.url);
        // Seuls les chemins déclarés comme Universal Links (voir AASA) sont routés.
        if (u.pathname.startsWith("/nfc/") || u.pathname.startsWith("/cartes/")) {
          window.location.replace(u.pathname + u.search);
        }
      } catch { /* URL invalide → on ignore */ }
    });
    Promise.resolve(handle).then((h: { remove?: () => void }) => { remove = h?.remove; }).catch(() => {});
    return () => { try { remove?.(); } catch { /* */ } };
  }, []);
  return null;
}

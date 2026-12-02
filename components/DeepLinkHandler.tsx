"use client";

import { useEffect } from "react";

// Route la WebView vers le chemin scanné quand l'app native (client) est ouverte via un
// Universal Link (scan Comptoir). Deux cas à gérer :
//  - COLD launch (app fermée) : l'URL n'est PAS émise par "appUrlOpen" → App.getLaunchUrl().
//  - WARM (app déjà ouverte)  : événement "appUrlOpen".
// Via le pont global Capacitor → pas besoin d'importer @capacitor/app côté web.
function routeIfDeepLink(url?: string) {
  if (!url) return;
  try {
    const u = new URL(url);
    // Seuls les chemins déclarés comme Universal Links (voir AASA).
    if ((u.pathname.startsWith("/nfc/") || u.pathname.startsWith("/cartes/"))
        && window.location.pathname !== u.pathname) {
      window.location.replace(u.pathname + u.search);
    }
  } catch { /* URL invalide → on ignore */ }
}

export default function DeepLinkHandler() {
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const App = (window as any).Capacitor?.Plugins?.App;
    if (!App) return;
    // Cold launch : récupère l'URL avec laquelle l'app a été lancée.
    App.getLaunchUrl?.().then((res: { url?: string } | undefined) => routeIfDeepLink(res?.url)).catch(() => {});
    // Warm : app déjà ouverte en arrière-plan.
    let remove: (() => void) | undefined;
    const handle = App.addListener?.("appUrlOpen", (data: { url?: string }) => routeIfDeepLink(data?.url));
    Promise.resolve(handle).then((h: { remove?: () => void }) => { remove = h?.remove; }).catch(() => {});
    return () => { try { remove?.(); } catch { /* */ } };
  }, []);
  return null;
}

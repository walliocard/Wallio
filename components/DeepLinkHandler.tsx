"use client";

import { useEffect } from "react";

// Route la WebView vers le chemin scanné quand l'app native (client) est ouverte via un
// Universal Link (scan Comptoir). Deux cas :
//  - COLD launch (app fermée) : l'URL n'est PAS émise par "appUrlOpen" → App.getLaunchUrl().
//  - WARM (app déjà ouverte)  : événement "appUrlOpen".
// Via le pont global Capacitor → pas besoin d'importer @capacitor/app côté web.
// Dédoublonnage du lancement cold (getLaunchUrl) : getLaunchUrl() renvoie la MÊME url
// de lancement tant que le process vit. Si iOS évince + recharge la WebView, sessionStorage
// est vidé mais getLaunchUrl re-renvoie l'url périmée → re-route /nfc → re-tampon.
// On mémorise la dernière url de lancement consommée en localStorage (survit au reload)
// avec un TTL : un vrai tap à chaud (appUrlOpen) n'est JAMAIS dédoublonné.
const LAUNCH_CONSUMED_KEY = "wallio_nfc_launch_consumed";
const LAUNCH_TTL_MS = 12 * 60 * 60 * 1000; // 12h

function routeIfDeepLink(url?: string, fromLaunch = false) {
  if (!url) return;
  try {
    const u = new URL(url);
    const isDeep = u.pathname.startsWith("/nfc/") || u.pathname.startsWith("/cartes/");
    if (!isDeep) return;

    // Garde anti re-tampon : seulement pour le lancement cold vers /nfc (qui crédite).
    if (fromLaunch && u.pathname.startsWith("/nfc/")) {
      try {
        const raw = localStorage.getItem(LAUNCH_CONSUMED_KEY);
        if (raw) {
          const { url: consumedUrl, ts } = JSON.parse(raw) as { url: string; ts: number };
          if (consumedUrl === url && Date.now() - ts < LAUNCH_TTL_MS) return; // déjà consommé → pas de re-route
        }
        localStorage.setItem(LAUNCH_CONSUMED_KEY, JSON.stringify({ url, ts: Date.now() }));
      } catch { /* localStorage indispo → on route quand même */ }
    }

    if (window.location.pathname !== u.pathname) {
      window.location.replace(u.pathname + u.search);
    }
  } catch { /* URL invalide → on ignore */ }
}

export default function DeepLinkHandler() {
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const App = (window as any).Capacitor?.Plugins?.App;
    if (!App) return;

    // getLaunchUrl() renvoie la MÊME url de lancement pendant toute la session.
    // Il faut donc ne la traiter QU'UNE FOIS, sinon chaque navigation (X, Voir mes
    // cartes…) remonte le handler, relit cette url et re-route vers le scan (boucle).
    let alreadyHandled = false;
    try { alreadyHandled = sessionStorage.getItem("wallio_launch_handled") === "1"; } catch { /* */ }
    if (!alreadyHandled) {
      try { sessionStorage.setItem("wallio_launch_handled", "1"); } catch { /* */ }
      App.getLaunchUrl?.().then((res: { url?: string } | undefined) => routeIfDeepLink(res?.url, true)).catch(() => {});
    }

    // Warm : app déjà ouverte en arrière-plan → nouveau scan.
    let remove: (() => void) | undefined;
    const handle = App.addListener?.("appUrlOpen", (data: { url?: string }) => routeIfDeepLink(data?.url));
    Promise.resolve(handle).then((h: { remove?: () => void }) => { remove = h?.remove; }).catch(() => {});
    return () => { try { remove?.(); } catch { /* */ } };
  }, []);
  return null;
}

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

// Transitions de route façon iOS, UNIQUEMENT dans l'app cliente native (marqueur UA
// "WallioClient"). Pro (app native marchande) et le web/PWA ne sont pas affectés.
// Next.js remonte ce template à chaque changement de route → couvre toutes les
// navigations (cartes/map/découvrir → page marchand, et retour arrière/swipe).

// Direction : navigation popstate (bouton retour, router.back, swipe-back) = "pop",
// sinon (Link / router.push) = "push".
let navWasPop = false;
// Au tout premier rendu (hydratation SSR) on ne wrappe pas, pour éviter un mismatch
// d'hydratation ; le cold-open est de toute façon couvert par le splash.
let hasHydrated = false;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => { navWasPop = true; });
}

export default function Template({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const firstEver = !hasHydrated;
  useEffect(() => { hasHydrated = true; }, []);

  const [isClientApp] = useState(
    () => typeof navigator !== "undefined" && /WallioClient/.test(navigator.userAgent)
  );
  const [dir] = useState(() => {
    const d = navWasPop ? "pop" : "push";
    navWasPop = false; // consommé
    return d;
  });

  // Swipe-back gestuel (app cliente native) : glissé depuis le bord gauche → retour.
  // Déclenche history.back() → popstate → animation "pop". Seuil bord ≤ 24px pour ne
  // pas gêner le scroll horizontal (carrousels, pan de la map).
  useEffect(() => {
    if (!isClientApp) return;
    let sx = 0, sy = 0, track = false;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      track = t.clientX <= 24;
      sx = t.clientX; sy = t.clientY;
    };
    const onEnd = (e: TouchEvent) => {
      if (!track) return;
      track = false;
      const t = e.changedTouches[0];
      if (t.clientX - sx > 70 && Math.abs(t.clientY - sy) < 60) router.back();
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchend", onEnd);
    };
  }, [isClientApp, router]);

  if (firstEver || !isClientApp) return <>{children}</>; // 1er rendu / Pro / web : direct
  return (
    <div className={`route-trans route-${dir}`} style={{ minHeight: "100dvh" }}>
      {children}
    </div>
  );
}

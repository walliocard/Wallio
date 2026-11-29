"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

// Transitions de route façon iOS, UNIQUEMENT dans l'app cliente native (marqueur UA
// "WallioClient"). Pro (app native marchande) et le web/PWA ne sont pas affectés.
// Next.js remonte ce template à chaque changement de route → couvre toutes les
// navigations (cartes/map/découvrir → page marchand, et retour arrière/swipe).

// Direction : navigation popstate (bouton retour, router.back, swipe-back) = "pop",
// sinon (Link / router.push) = "push".
let navWasPop = false;
// Pose à true quand le pop vient d'un SWIPE interactif : la page a déjà glissé sous le
// doigt, on ne rejoue donc pas l'animation CSS route-pop (sinon double animation).
let interactivePop = false;
// Au tout premier rendu (hydratation SSR) on ne wrappe pas, pour éviter un mismatch
// d'hydratation ; le cold-open est de toute façon couvert par le splash.
let hasHydrated = false;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => { navWasPop = true; });
}

// Réglages du geste (ajustables au ressenti device)
const EDGE = 24;          // zone de départ depuis le bord gauche (px)
const COMMIT_RATIO = 0.35; // fraction de largeur pour valider le retour
const COMMIT_VEL = 0.5;    // vélocité (px/ms) qui valide même si < seuil
const SPRING = "transform .28s cubic-bezier(.32,.72,0,1), box-shadow .28s";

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
  // Ce rendu est-il le résultat d'un swipe interactif ? Si oui, pas d'anim CSS.
  const [skipAnim] = useState(() => { const s = interactivePop; interactivePop = false; return s; });

  const wrapRef = useRef<HTMLDivElement>(null);

  // Swipe-back interactif (app cliente native) : glissé depuis le bord gauche → la page
  // suit le doigt en temps réel, avec ombre de bord + fond assombri derrière. Relâché
  // au-delà du seuil (ou avec assez de vélocité) → retour ; sinon ressort en place.
  useEffect(() => {
    // iOS uniquement : la WebView Capacitor n'a pas de retour gestuel natif.
    // Sur Android, le swipe-bord + le bouton retour système s'en chargent déjà
    // (ils déclenchent history.back → popstate → anim route-pop), donc on
    // n'ajoute PAS notre geste pour éviter le double-retour.
    const isIOS = typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (!isClientApp || !isIOS) return;
    const el0 = wrapRef.current;
    if (!el0) return;
    const el: HTMLDivElement = el0;

    el.style.position = "relative";
    el.style.zIndex = "1";

    // Fond sombre placé derrière la page (donne la profondeur pendant le glissé).
    const backdrop = document.createElement("div");
    backdrop.style.cssText =
      "position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:0;transition:opacity .28s;";
    el.parentElement?.insertBefore(backdrop, el);

    const W = () => window.innerWidth || 390;
    let sx = 0, sy = 0, dx = 0, dragging = false, startT = 0, committed = false;

    function paint(x: number) {
      const p = Math.max(0, Math.min(1, x / W()));
      el.style.transform = x ? `translateX(${x}px)` : "";
      el.style.boxShadow = x ? `-14px 0 36px rgba(0,0,0,${0.18 * (1 - p)})` : "";
      // Le fond sombre n'apparaît QUE lorsque la page glisse (x>0) ; nul au repos.
      backdrop.style.opacity = `${0.28 * p}`;
    }

    function settleBack() {
      el.style.transition = SPRING;
      backdrop.style.transition = "opacity .28s";
      paint(0);
      window.setTimeout(() => {
        if (committed) return;
        el.style.transition = "";
        el.style.boxShadow = "";
        el.style.transform = ""; // retire le transform au repos (ne casse pas position:fixed)
      }, 300);
    }

    function commit() {
      committed = true;
      interactivePop = true;
      el.style.transition = SPRING;
      el.style.transform = `translateX(${W()}px)`;
      backdrop.style.opacity = "0";
      window.setTimeout(() => router.back(), 190);
    }

    const onStart = (e: TouchEvent) => {
      if (committed) return;
      const t = e.touches[0];
      if (t.clientX > EDGE) return;
      dragging = true; sx = t.clientX; sy = t.clientY; dx = 0; startT = Date.now();
      el.style.transition = "none";
      backdrop.style.transition = "none";
    };
    const onMove = (e: TouchEvent) => {
      if (!dragging) return;
      const t = e.touches[0];
      dx = Math.max(0, t.clientX - sx);
      // Mouvement vertical dominant au tout début → ce n'est pas un swipe-back.
      if (dx < 10 && Math.abs(t.clientY - sy) > 40) { dragging = false; settleBack(); return; }
      paint(dx);
    };
    const onEnd = () => {
      if (!dragging) return;
      dragging = false;
      const dt = Date.now() - startT;
      const v = dx / Math.max(1, dt); // px/ms
      if (dx > W() * COMMIT_RATIO || (v > COMMIT_VEL && dx > 40)) commit();
      else settleBack();
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
      backdrop.remove();
    };
  }, [isClientApp, router]);

  if (firstEver || !isClientApp) return <>{children}</>; // 1er rendu / Pro / web : direct
  // skipAnim : le pop vient d'un swipe → la page est déjà en place, pas d'anim CSS.
  const cls = skipAnim ? "route-trans" : `route-trans route-${dir}`;
  return (
    <div ref={wrapRef} className={cls} style={{ minHeight: "100dvh" }}>
      {children}
    </div>
  );
}

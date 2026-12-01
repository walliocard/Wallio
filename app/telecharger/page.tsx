"use client";

import { useEffect, useState } from "react";

// Page intelligente de téléchargement (cible du bouton des mails de lancement/bienvenue).
// Détecte l'appareil au clic et oriente vers le bon canal :
//  - iPhone/iPad → App Store (ouverture auto)
//  - Android     → instructions "Ajouter à l'écran d'accueil" (PWA ; pas encore de Play Store)
//  - Ordinateur  → inviter à ouvrir sur mobile + accès web
const APP_STORE_URL = "https://apps.apple.com/app/id6840326587"; // lien neutre (redirige vers le store local)
const WEB_APP_URL = "https://app.walliocard.com/mes-cartes";

type Platform = "ios" | "android" | "desktop";

export default function TelechargerPage() {
  const [platform, setPlatform] = useState<Platform | null>(null);

  useEffect(() => {
    const ua = navigator.userAgent || "";
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && "ontouchend" in document);
    const isAndroid = /Android/.test(ua);
    const p: Platform = isIOS ? "ios" : isAndroid ? "android" : "desktop";
    setPlatform(p);
    // iPhone : on ouvre l'App Store automatiquement (le bouton reste pour un 2e essai).
    if (p === "ios") {
      const t = setTimeout(() => { window.location.href = APP_STORE_URL; }, 900);
      return () => clearTimeout(t);
    }
  }, []);

  return (
    <main style={bg}>
      <div style={card}>
        <div style={logoWrap}>
          <img src="/wallio-instagram-profil.png" alt="Wallio" style={{ width: 64, height: 64, borderRadius: 16 }} />
        </div>

        {platform === "ios" && (
          <>
            <h1 style={h1}>Téléchargez Wallio</h1>
            <p style={sub}>Ouverture de l&apos;App Store…</p>
            <a href={APP_STORE_URL} style={btnPrimary}>Télécharger sur l&apos;App Store</a>
          </>
        )}

        {platform === "android" && (
          <>
            <h1 style={h1}>Ajoutez Wallio à votre écran d&apos;accueil</h1>
            <p style={sub}>
              L&apos;app Android arrive bientôt. En attendant, ajoutez Wallio à votre écran d&apos;accueil
              pour un accès instantané.
            </p>
            <a href={WEB_APP_URL} style={btnPrimary}>Ouvrir Wallio</a>
            <div style={steps}>
              <p style={stepsTitle}>Comment faire :</p>
              <p style={step}>1. Appuyez sur le menu <strong>⋮</strong> de votre navigateur</p>
              <p style={step}>2. Choisissez <strong>« Ajouter à l&apos;écran d&apos;accueil »</strong></p>
              <p style={step}>3. Confirmez — Wallio apparaît comme une app</p>
            </div>
          </>
        )}

        {platform === "desktop" && (
          <>
            <h1 style={h1}>Ouvrez Wallio sur votre téléphone</h1>
            <p style={sub}>
              Wallio est une application mobile. Ouvrez ce lien depuis votre iPhone pour la télécharger,
              ou accédez à vos cartes depuis le web.
            </p>
            <a href={APP_STORE_URL} style={btnPrimary}>Voir sur l&apos;App Store</a>
            <a href={WEB_APP_URL} style={btnSecondary}>Accéder à mes cartes sur le web</a>
          </>
        )}

        {platform === null && <p style={sub}>Chargement…</p>}
      </div>
    </main>
  );
}

const bg: React.CSSProperties = {
  minHeight: "100dvh",
  background: "linear-gradient(160deg,#EEF2FF 0%,#E8ECF8 50%,#F0EEF8 100%)",
  fontFamily: "-apple-system,'SF Pro Display',sans-serif",
  display: "flex", alignItems: "center", justifyContent: "center",
  padding: "24px",
  paddingTop: "max(24px, env(safe-area-inset-top))",
  paddingBottom: "max(24px, env(safe-area-inset-bottom))",
};
const card: React.CSSProperties = {
  background: "rgba(255,255,255,0.78)", backdropFilter: "blur(24px)", WebkitBackdropFilter: "blur(24px)",
  border: "1px solid rgba(255,255,255,0.9)", boxShadow: "0 8px 40px rgba(100,120,160,0.12)",
  borderRadius: 28, padding: "36px 28px", maxWidth: 390, width: "100%", textAlign: "center",
};
const logoWrap: React.CSSProperties = { marginBottom: 20 };
const h1: React.CSSProperties = { fontSize: 23, fontWeight: 700, letterSpacing: -0.5, color: "#1C2333", marginBottom: 10 };
const sub: React.CSSProperties = { fontSize: 14.5, color: "#6E7A95", lineHeight: 1.55, marginBottom: 22 };
const btnPrimary: React.CSSProperties = {
  display: "block", textAlign: "center", padding: "15px", borderRadius: 16,
  background: "linear-gradient(135deg,#5B7CFA,#7C5BFA)", color: "white",
  fontSize: 15, fontWeight: 600, textDecoration: "none", boxShadow: "0 8px 24px rgba(91,124,250,0.35)",
};
const btnSecondary: React.CSSProperties = {
  display: "block", textAlign: "center", padding: "13px", borderRadius: 16, marginTop: 10,
  background: "rgba(142,155,181,0.12)", color: "#5B7CFA", fontSize: 14, fontWeight: 600, textDecoration: "none",
};
const steps: React.CSSProperties = {
  marginTop: 22, textAlign: "left", background: "rgba(142,155,181,0.08)", borderRadius: 14, padding: "16px 18px",
};
const stepsTitle: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: "#1C2333", marginBottom: 8 };
const step: React.CSSProperties = { fontSize: 13, color: "#6E7A95", lineHeight: 1.8, margin: 0 };

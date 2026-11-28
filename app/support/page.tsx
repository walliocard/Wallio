import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Aide & support — Wallio",
  description: "Besoin d'aide avec Wallio ? Contactez notre équipe.",
};

const CONTACT = "wallio.card@gmail.com";

const FAQ = [
  {
    q: "Comment ajouter un tampon ?",
    a: "Rendez-vous chez un commerçant Wallio et scannez (QR ou NFC) au comptoir. Votre tampon s'ajoute instantanément à votre carte.",
  },
  {
    q: "Comment récupérer mes cartes sur un nouveau téléphone ?",
    a: "Ouvrez l'app, entrez votre numéro de téléphone et votre code PIN : toutes vos cartes de fidélité réapparaissent.",
  },
  {
    q: "Comment ajouter une carte à Apple Wallet ?",
    a: "Ouvrez une carte dans l'app puis appuyez sur « Ajouter à Apple Wallet ».",
  },
  {
    q: "J'ai oublié mon code PIN",
    a: "Sur l'écran de connexion, appuyez sur « Code oublié » pour le réinitialiser, ou écrivez-nous.",
  },
  {
    q: "Supprimer mon compte",
    a: "Dans l'app : Profil → « Supprimer mon compte ». Vos données sont alors effacées.",
  },
];

export default function SupportPage() {
  return (
    <main
      style={{
        minHeight: "100dvh",
        background: "#F7F7FA",
        color: "#1D1D1F",
        fontFamily: "var(--font-geist), -apple-system, system-ui, sans-serif",
        padding: "48px 20px 80px",
      }}
    >
      <div style={{ maxWidth: 640, margin: "0 auto" }}>
        <img
          src="/wallio-instagram-profil.png"
          alt="Wallio"
          width={64}
          height={64}
          style={{ borderRadius: 16, display: "block" }}
        />
        <h1 style={{ fontSize: 30, fontWeight: 700, marginTop: 20, letterSpacing: -0.5 }}>
          Aide &amp; support
        </h1>
        <p style={{ fontSize: 16, color: "#6E6E73", marginTop: 8, lineHeight: 1.5 }}>
          Une question, un souci avec vos cartes de fidélité ? Nous sommes là pour vous aider.
        </p>

        <div
          style={{
            marginTop: 24,
            padding: "20px 22px",
            background: "#FFFFFF",
            borderRadius: 18,
            border: "1px solid rgba(0,0,0,0.06)",
          }}
        >
          <p style={{ fontSize: 14, color: "#6E6E73", margin: 0 }}>Nous contacter par email</p>
          <a
            href={`mailto:${CONTACT}`}
            style={{
              display: "inline-block",
              marginTop: 6,
              fontSize: 19,
              fontWeight: 600,
              color: "#007AFF",
              textDecoration: "none",
            }}
          >
            {CONTACT}
          </a>
          <p style={{ fontSize: 13, color: "#8E8E93", marginTop: 10, marginBottom: 0 }}>
            Réponse sous 24 à 48 h.
          </p>
        </div>

        <h2 style={{ fontSize: 20, fontWeight: 700, marginTop: 40 }}>Questions fréquentes</h2>
        <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 14 }}>
          {FAQ.map((item) => (
            <div
              key={item.q}
              style={{
                padding: "16px 18px",
                background: "#FFFFFF",
                borderRadius: 16,
                border: "1px solid rgba(0,0,0,0.06)",
              }}
            >
              <p style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>{item.q}</p>
              <p style={{ fontSize: 14, color: "#6E6E73", margin: "6px 0 0", lineHeight: 1.5 }}>
                {item.a}
              </p>
            </div>
          ))}
        </div>

        <p style={{ fontSize: 13, color: "#A1A1A6", marginTop: 40 }}>
          Wallio — cartes de fidélité digitales.{" "}
          <a href="/privacy" style={{ color: "#A1A1A6" }}>Politique de confidentialité</a>
        </p>
      </div>
    </main>
  );
}

import { NextResponse } from "next/server";
import { adminDb, initAdmin } from "@/lib/admin";

// Route one-shot pour la campagne de lancement App Store.
// Protégée par CRON_SECRET (Bearer). À SUPPRIMER après la campagne.
// Modes (POST { mode }): "count" | "test" | "schedule".

const FROM = "Wallio <hello@walliocard.com>";
const TELECHARGER_URL = "https://app.walliocard.com/telecharger";
// Lien App Store direct : sur iPhone, Mail l'ouvre DIRECTEMENT dans l'App Store
// (universal link), sans passer par Safari. Les Android passent par le lien secondaire.
const APP_STORE_URL = "https://apps.apple.com/app/id6840326587";
const SUBJECT = "Wallio est maintenant sur l'App Store";
const TEST_EMAIL = "karimmejbar2003@gmail.com";
// Mercredi 2026-12-02, midi heure Maroc = 12h00 UTC (Maroc actuellement UTC+0).
const SCHEDULED_AT = "2026-12-02T12:00:00.000Z";

function buildHtml(prenom: string): string {
  const hi = prenom ? `Bonjour ${prenom} !` : "Bonjour !";
  return `
  <div style="font-family:-apple-system,'Helvetica Neue',sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#F5F5F7;border-radius:24px;">
    <div style="text-align:center;margin-bottom:20px;">
      <span style="display:inline-block;background:linear-gradient(135deg,#007AFF,#8B5CF6);border-radius:14px;padding:10px 22px;color:white;font-size:17px;font-weight:700;letter-spacing:3px;">WALLIO</span>
    </div>
    <div style="background:white;border-radius:16px;padding:24px;margin-bottom:16px;">
      <h2 style="color:#1D1D1F;margin:0 0 10px;font-size:19px;">${hi}</h2>
      <p style="color:#3C3C43;margin:0 0 16px;line-height:1.65;font-size:15px;">
        Wallio a maintenant sa propre application. Retrouvez toutes vos cartes de fidélité,
        vos tampons et vos récompenses en un seul endroit, toujours à portée de main.
      </p>
      <a href="${APP_STORE_URL}"
        style="display:block;text-align:center;padding:15px 24px;background:linear-gradient(135deg,#007AFF,#8B5CF6);color:white;border-radius:12px;text-decoration:none;font-weight:600;font-size:15px;margin-bottom:14px;">
        Télécharger sur l'App Store
      </a>
      <p style="color:#8E8E93;margin:0;line-height:1.55;font-size:13px;text-align:center;">
        Sur Android ? <a href="${TELECHARGER_URL}" style="color:#007AFF;text-decoration:none;font-weight:600;">Ajoutez Wallio à votre écran d'accueil</a>
      </p>
    </div>
    <p style="color:#AEAEB2;margin:0;text-align:center;font-size:12px;">Wallio — vos cartes de fidélité, en mieux.</p>
  </div>`;
}

type Recipient = { email: string; prenom: string };

async function getRecipients(): Promise<Recipient[]> {
  initAdmin();
  const db = adminDb();
  const [clients, users] = await Promise.all([
    db.collection("clients").get(),
    db.collection("wallio_users").get(),
  ]);
  const map = new Map<string, string>(); // email -> prénom (1re occurrence)
  const add = (email?: string, prenom?: string) => {
    const e = (email || "").trim().toLowerCase();
    if (e.includes("@") && !map.has(e)) map.set(e, (prenom || "").trim());
  };
  clients.forEach(d => { const x = d.data(); add(x.email as string, x.prenom as string); });
  users.forEach(d => { const x = d.data(); add(x.email as string, x.prenom as string); });
  return [...map.entries()].map(([email, prenom]) => ({ email, prenom }));
}

async function resend(path: string, key: string, payload: unknown) {
  const r = await fetch(`https://api.resend.com/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return { ok: r.ok, status: r.status, body: await r.text() };
}

export async function POST(req: Request) {
  if ((req.headers.get("authorization") || "") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const RESEND_KEY = process.env.RESEND_API_KEY;
  if (!RESEND_KEY) return NextResponse.json({ ok: false, error: "no_resend_key" });

  const { mode, ids } = (await req.json().catch(() => ({}))) as { mode?: string; ids?: string[] };

  // Annulation d'emails programmés (par IDs) — pour reprogrammer la campagne.
  if (mode === "cancel") {
    const list = Array.isArray(ids) ? ids : [];
    let ok = 0, fail = 0;
    let firstError: unknown = null;
    for (const id of list) {
      const r = await fetch(`https://api.resend.com/emails/${id}/cancel`, {
        method: "POST", headers: { Authorization: `Bearer ${RESEND_KEY}` },
      });
      if (r.ok) ok++; else { fail++; if (!firstError) firstError = { status: r.status, body: await r.text() }; }
    }
    return NextResponse.json({ mode, total: list.length, cancelled: ok, failed: fail, firstError });
  }

  const recipients = await getRecipients();

  if (mode === "count") {
    return NextResponse.json({ ok: true, count: recipients.length, sample: recipients.slice(0, 5).map(r => r.email) });
  }

  if (mode === "test") {
    const res = await resend("emails", RESEND_KEY, { from: FROM, to: [TEST_EMAIL], subject: SUBJECT, html: buildHtml("Karim") });
    return NextResponse.json({ mode, to: TEST_EMAIL, ...res });
  }

  if (mode === "schedule" || mode === "send") {
    // Resend batch (<=100 emails). Un email personnalisé par destinataire.
    const batch = recipients.map(r => ({
      from: FROM, to: [r.email], subject: SUBJECT, html: buildHtml(r.prenom),
      ...(mode === "schedule" ? { scheduled_at: SCHEDULED_AT } : {}),
    }));
    const res = await resend("emails/batch", RESEND_KEY, batch);
    return NextResponse.json({ mode, count: batch.length, scheduled_at: mode === "schedule" ? SCHEDULED_AT : null, ...res });
  }

  return NextResponse.json({ ok: false, error: "unknown_mode" });
}

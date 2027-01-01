import { NextResponse } from "next/server";
import { adminDb, initAdmin } from "@/lib/admin";
import { pushBadgeReset } from "@/lib/apple-wallet/apns";

// POST /api/client/clear-badge
// Body: { walletId: string }
// Remet la pastille de l'icône à 0 via un push silencieux (sans nouvelle version d'app).
// walletId sert de preuve de possession de la carte.
export async function POST(req: Request) {
  try {
    const { walletId } = await req.json();
    if (!walletId) return NextResponse.json({ error: "walletId requis" }, { status: 400 });

    initAdmin();
    const db = adminDb();
    const snap = await db.collection("clients").where("wallet_id", "==", walletId).limit(1).get();
    if (snap.empty) return NextResponse.json({ ok: true });

    const token = snap.docs[0].data().native_push_token as string | undefined;
    if (token) {
      await pushBadgeReset(token).catch(() => { /* non bloquant */ });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

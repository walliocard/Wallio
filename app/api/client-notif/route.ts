import { NextResponse } from "next/server";
import { adminDb, initAdmin } from "@/lib/admin";

// PATCH /api/client-notif
// Body: { walletId: string; fcm_token?: string | null; native_push_token?: string | null }
// Opt-in/out notifs (walletId sert de token d'auth). fcm_token = push web (Android/PWA),
// native_push_token = push de l'app native iOS.
export async function PATCH(req: Request) {
  try {
    const { walletId, fcm_token, native_push_token } = await req.json();
    if (!walletId) return NextResponse.json({ error: "walletId requis" }, { status: 400 });

    initAdmin();
    const db = adminDb();

    const snap = await db.collection("clients").where("wallet_id", "==", walletId).limit(1).get();
    if (snap.empty) return NextResponse.json({ error: "Client introuvable" }, { status: 404 });

    const update: Record<string, unknown> = {};
    if (fcm_token !== undefined) {
      update.fcm_token = fcm_token ?? null;
      // Désactivation web (token effacé) → couper AUSSI le push natif de l'app.
      if (!fcm_token) update.native_push_token = null;
    }
    if (native_push_token !== undefined) {
      update.native_push_token = native_push_token ?? null;
    }
    if (Object.keys(update).length > 0) await snap.docs[0].ref.update(update);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

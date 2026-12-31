import { NextResponse } from "next/server";
import { adminDb, initAdmin } from "@/lib/admin";

// DELETE /api/delete-account
// Body: { telephone: string, walletId: string }
// Supprime tous les documents clients avec ce numéro (tous marchands)
// Requiert walletId pour prouver que l'appelant possède bien ce compte
export async function DELETE(req: Request) {
  const { telephone, walletId } = await req.json();
  if (!telephone || typeof telephone !== "string") {
    return NextResponse.json({ error: "telephone requis" }, { status: 400 });
  }
  if (!walletId || typeof walletId !== "string") {
    return NextResponse.json({ error: "walletId requis" }, { status: 400 });
  }

  initAdmin();
  const db = adminDb();

  // Vérification croisée : le walletId doit appartenir à ce numéro de téléphone
  const verif = await db.collection("clients")
    .where("wallet_id", "==", walletId)
    .where("telephone", "==", telephone)
    .limit(1)
    .get();
  if (verif.empty) {
    return NextResponse.json({ error: "Identifiants invalides" }, { status: 403 });
  }

  const snap = await db.collection("clients")
    .where("telephone", "==", telephone)
    .get();

  const docs = snap.docs;
  const clientIds = docs.map(d => d.id);

  // 1. Supprimer les fiches clients (tous marchands) — max 499/batch
  for (let i = 0; i < docs.length; i += 499) {
    const batch = db.batch();
    docs.slice(i, i + 499).forEach(d => batch.delete(d.ref));
    await batch.commit();
  }

  // 2. Supprimer le profil wallio_users (prénom, nom, email, hash PIN)
  await db.collection("wallio_users").doc(telephone).delete().catch(() => {});

  // 3. Supprimer les passkeys (Face ID) liés à ce numéro
  try {
    const pk = await db.collection("passkeys").where("telephone", "==", telephone).get();
    for (let i = 0; i < pk.docs.length; i += 499) {
      const batch = db.batch();
      pk.docs.slice(i, i + 499).forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
  } catch { /* non bloquant */ }

  // 4. Anonymiser le nom dans l'historique marchand (on garde la ligne pour les stats,
  //    mais sans PII). collectionGroup "historique", par client_id.
  for (const cid of clientIds) {
    try {
      const hist = await db.collectionGroup("historique").where("client_id", "==", cid).get();
      for (let i = 0; i < hist.docs.length; i += 499) {
        const batch = db.batch();
        hist.docs.slice(i, i + 499).forEach(d => batch.update(d.ref, { client_prenom: "Client supprimé", client_nom: "" }));
        await batch.commit();
      }
    } catch { /* index collectionGroup éventuellement requis — non bloquant */ }
  }

  return NextResponse.json({ deleted: docs.length });
}

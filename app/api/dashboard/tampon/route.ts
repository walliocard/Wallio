import { adminAuth, adminDb } from "@/lib/admin";
import { getMarchandById, getClientByWalletId, ajouterTampon } from "@/lib/loyalty";

export async function POST(req: Request) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "");
    if (!token) return Response.json({ error: "Non autorisé" }, { status: 401 });

    const decoded = await adminAuth().verifyIdToken(token);
    const marchandId = decoded.uid;

    const { walletId, forceOverride } = await req.json();
    if (!walletId) return Response.json({ error: "walletId manquant" }, { status: 400 });

    const marchand = await getMarchandById(marchandId);
    if (!marchand) return Response.json({ error: "Marchand introuvable" }, { status: 404 });

    const client = await getClientByWalletId(walletId, marchandId);
    if (!client) return Response.json({ type: "not_found" });

    // Route serveur non authentifiée → journal via Admin SDK (bypass règles).
    // ajouterTampon gère seul l'auto-validation ; le reste est loggé ici.
    const tamponsAvant = client.tampons ?? 0;
    const result = await ajouterTampon(client, marchand, forceOverride === true);

    const choixBypass = result.type === "choix_requis" && !!client.choix_en_attente;
    if ((result.type === "ok" || result.type === "recompense" || result.type === "choix_requis") && !choixBypass) {
      const body = JSON.stringify({ walletId: client.wallet_id });
      const opts = { method: "POST", headers: { "Content-Type": "application/json" }, body };
      const base = process.env.NEXT_PUBLIC_APP_URL || "https://app.walliocard.com";
      fetch(`${base}/api/apple-wallet/push-update`, opts).catch(() => {});
      fetch(`${base}/api/google-wallet/push-update`, opts).catch(() => {});

      const { Timestamp: TS } = await import("firebase-admin/firestore");
      const apres = ((result as Record<string, unknown>).tampons as number) ?? tamponsAvant;
      adminDb().collection("marchands").doc(marchandId).collection("historique").add({
        client_id: client.id,
        client_prenom: client.prenom,
        client_nom: client.nom || "",
        delta: apres - tamponsAvant,
        tampons_apres: apres,
        objectif: ((result as Record<string, unknown>).objectif as number) ?? marchand.objectif_tampons,
        recompense: result.type === "recompense",
        type: "qr_gerant",
        added_by: marchand.nom,
        created_at: TS.now(),
      }).catch(() => {});
    }

    if (result.type === "anti_doublon") {
      const { Timestamp: TS2 } = await import("firebase-admin/firestore");
      adminDb().collection("marchands").doc(marchandId).collection("historique").add({
        client_id: client.id, client_prenom: client.prenom, client_nom: client.nom || "",
        delta: 0, tampons_apres: client.tampons, objectif: marchand.objectif_tampons,
        recompense: false, type: "anti_doublon", added_by: marchand.nom, created_at: TS2.now(),
      }).catch(() => {});
    }

    const mn = marchand as Record<string, unknown>;
    const r = result as Record<string, unknown>;
    return Response.json({
      ...result,
      clientId: client.id,
      walletId: client.wallet_id,
      prenom: client.prenom,
      objectif: (r.objectif as number | undefined) ?? (mn.objectif_tampons as number),
      prochain_recompense: (r.prochainRecompense as string) || (mn.nom_recompense as string) || "",
      mode_recompense: (mn.mode_recompense as string) || "cyclique",
      paliers_valides: (r.paliers_valides as boolean[] | undefined) ?? client.paliers_valides ?? [],
      total_paliers: ((mn.paliers as unknown[]) || []).length,
      palier_intermediaire: (mn.palier_intermediaire as number | undefined) ?? null,
      nom_recompense: (mn.nom_recompense as string) || "",
      nom_recompense_petit: (mn.nom_recompense_petit as string | undefined) ?? "",
      nom_recompense_grand: (mn.nom_recompense_grand as string | undefined) ?? "",
      choix_en_attente: result.type === "choix_requis" ? true : (client.choix_en_attente ?? false),
      choix_fait: client.choix_fait ?? null,
      recompense_en_attente: client.recompense_en_attente ?? false,
    });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500 });
  }
}

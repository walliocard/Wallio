import { adminDb } from "@/lib/admin";
import { verifierTokenEquipe } from "@/lib/equipe";
import { validerRecompense } from "@/lib/loyalty";

export async function POST(req: Request) {
  try {
    const equipeToken = req.headers.get("x-equipe-token") || "";
    const bearerToken = req.headers.get("authorization")?.replace("Bearer ", "") || "";

    let marchandId: string | null = null;
    let addedBy = "";
    let membreId: string | undefined;

    if (equipeToken) {
      const session = await verifierTokenEquipe(equipeToken);
      if (!session) return Response.json({ error: "Non autorisé" }, { status: 401 });
      marchandId = session.marchand_id;
      addedBy = session.prenom;
      membreId = session.membre_id;
    } else if (bearerToken) {
      const { getAuth } = await import("firebase-admin/auth");
      const decoded = await getAuth().verifyIdToken(bearerToken);
      marchandId = decoded.uid;
    } else {
      return Response.json({ error: "Non autorisé" }, { status: 401 });
    }

    const { clientId } = await req.json();
    if (!clientId) return Response.json({ error: "clientId manquant" }, { status: 400 });

    const clientDoc = await adminDb().collection("clients").doc(clientId).get();
    if (!clientDoc.exists) return Response.json({ error: "Client introuvable" }, { status: 404 });
    const clientData = clientDoc.data()!;

    if (clientData.marchand_id !== marchandId)
      return Response.json({ error: "Non autorisé" }, { status: 403 });

    if (!clientData.recompense_en_attente) return Response.json({ error: "Aucune récompense en attente" }, { status: 400 });

    const marchandDoc = await adminDb().collection("marchands").doc(marchandId).get();
    const marchandData = marchandDoc.data() || {};
    const mode = ((marchandData.mode_recompense as string) || "cyclique") as "cyclique" | "progressif" | "flex";

    let palierIndex: number | undefined;
    let paliersValides: boolean[] | undefined;
    let totalPaliers: number | undefined;
    let tamponsActuels: number | undefined;
    let seuilReset: number | undefined;

    if (mode === "flex") {
      const choixFait = clientData.choix_fait as "petit" | "grand" | undefined;
      if (!choixFait) return Response.json({ error: "Choix client manquant" }, { status: 400 });
      tamponsActuels = clientData.tampons as number;
      seuilReset = choixFait === "petit"
        ? (marchandData.palier_intermediaire as number | undefined)
        : (marchandData.objectif_tampons as number | undefined);
    } else if (mode === "progressif") {
      const paliers = (marchandData.paliers as { tampons: number; recompense: string }[]) || [];
      totalPaliers = paliers.length;
      const rawPV = clientData.paliers_valides as boolean[] | undefined;
      paliersValides = (rawPV && rawPV.length > 0) ? rawPV : new Array(paliers.length).fill(false);
      palierIndex = paliers.findIndex((p, i) =>
        clientData.tampons >= p.tampons && !paliersValides![i]
      );
      if (palierIndex === -1) palierIndex = undefined;
    }

    await validerRecompense(clientId, mode, palierIndex, paliersValides, totalPaliers, tamponsActuels, seuilReset);
    let nouveauxTampons: number;
    if (mode === "flex" && seuilReset !== undefined && tamponsActuels !== undefined) {
      nouveauxTampons = Math.max(0, tamponsActuels - seuilReset);
    } else if (mode === "progressif") {
      nouveauxTampons = clientData.tampons as number;
    } else {
      // Cyclique : le solde (surplus reporté) est inchangé par la validation.
      nouveauxTampons = (clientData.tampons as number) ?? 0;
    }

    // Journal « Récompense remise » via Admin SDK (route non authentifiée côté client).
    // Relecture du solde réel après validation (exact même au dernier palier progressif).
    const { Timestamp: TS } = await import("firebase-admin/firestore");
    const tamponsAvant = (clientData.tampons as number) ?? 0;
    const apres = ((await adminDb().collection("clients").doc(clientId).get()).data()?.tampons as number) ?? nouveauxTampons;
    adminDb().collection("marchands").doc(marchandId).collection("historique").add({
      client_id: clientId,
      client_prenom: (clientData.prenom as string) || "",
      client_nom: (clientData.nom as string) || "",
      delta: apres - tamponsAvant,
      tampons_apres: apres,
      objectif: (marchandData.objectif_tampons as number) ?? 10,
      recompense: true,
      type: "recompense_manuelle",
      added_by: addedBy || (marchandData.nom as string) || "Patron",
      ...(membreId ? { membre_id: membreId } : {}),
      created_at: TS.now(),
    }).catch(() => {});

    return Response.json({ ok: true, nouveauxTampons });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500 });
  }
}

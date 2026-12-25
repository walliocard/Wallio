import { adminDb, adminAuth } from "@/lib/admin";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) return Response.json({ error: "Non autorisé" }, { status: 401 });
    const decoded = await adminAuth().verifyIdToken(auth.slice(7));
    const { id } = await params;

    // Doc client — vérifie qu'il appartient bien à ce marchand
    const clientSnap = await adminDb().collection("clients").doc(id).get();
    const c = clientSnap.data();
    if (!clientSnap.exists || !c || c.marchand_id !== decoded.uid) {
      return Response.json({ error: "Introuvable" }, { status: 404 });
    }

    // Historique complet de ce client chez ce marchand
    // (égalité simple → pas d'index composite ; tri côté serveur)
    const histSnap = await adminDb()
      .collection("marchands").doc(decoded.uid)
      .collection("historique")
      .where("client_id", "==", id)
      .get();

    const entries = histSnap.docs
      .filter(d => !String(d.data().type || "").startsWith("choix_"))
      .map(d => {
        const data = d.data();
        return {
          id: d.id,
          delta: data.delta ?? undefined,
          objectif: data.objectif ?? undefined,
          tampons_apres: data.tampons_apres,
          tampons_avant: data.tampons_avant ?? undefined,
          recompense: data.recompense || false,
          type: data.type,
          added_by: data.added_by,
          created_at: data.created_at?.toDate?.()?.toISOString() || null,
        };
      })
      .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));

    return Response.json({
      client: {
        id,
        prenom: c.prenom || "",
        nom: c.nom || "",
        tampons: c.tampons ?? 0,
        recompense_en_attente: c.recompense_en_attente || false,
        date_inscription: c.date_inscription?.toDate?.()?.toISOString() || null,
        derniere_visite: c.derniere_visite?.toDate?.()?.toISOString() || null,
      },
      entries,
    });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500 });
  }
}

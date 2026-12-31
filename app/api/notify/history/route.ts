import { NextResponse } from "next/server";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { adminDb } from "@/lib/admin";

// GET /api/notify/history
// Auth : en-tête Authorization: Bearer <idToken Firebase du marchand>.
// Renvoie les derniers messages envoyés par CE marchand (trace).
export async function GET(req: Request) {
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }
    const idToken = authHeader.slice(7);

    let uid: string;
    try {
      const decoded = await getAdminAuth().verifyIdToken(idToken);
      uid = decoded.uid;
    } catch {
      return NextResponse.json({ error: "Token invalide" }, { status: 401 });
    }

    const snap = await adminDb()
      .collection("marchands").doc(uid).collection("notifs_envoyees")
      .orderBy("created_at", "desc")
      .limit(50)
      .get();

    const items = snap.docs.map(d => {
      const x = d.data();
      const ts = x.created_at as { toDate?: () => Date } | undefined;
      return {
        id: d.id,
        titre: (x.titre as string) || "",
        message: (x.message as string) || "",
        segment: (x.segment as string) || "tous",
        destinataires: (x.destinataires as number) ?? 0,
        date: ts?.toDate ? ts.toDate().toISOString() : null,
      };
    });

    return NextResponse.json({ items });
  } catch {
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

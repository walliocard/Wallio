import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { CACHET_PNG_B64 } from "@/lib/facture-cachet";

// GET /api/admin/facture-assets
// Renvoie les infos bancaires + le cachet pour la génération de facture.
// Réservé à l'admin (cookie wallio_admin) → ni le RIB ni le cachet ne sont
// dans le bundle navigateur ni téléchargeables publiquement.
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "wallio.card@gmail.com";
const SECRET = process.env.ADMIN_SECRET ?? process.env.CRON_SECRET ?? "";

async function checkAdmin() {
  const store = await cookies();
  const token = store.get("wallio_admin")?.value;
  const expected = Buffer.from(`${ADMIN_EMAIL}:${SECRET}`).toString("base64");
  return token === expected;
}

export async function GET() {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
  }
  return NextResponse.json({
    banque: process.env.WALLIO_FACTURE_BANQUE ?? "Attijariwafa Bank",
    titulaire: process.env.WALLIO_FACTURE_TITULAIRE ?? "M. Mohamed Karim Mejbar",
    rib: process.env.WALLIO_FACTURE_RIB ?? "007 010 0006682000480455 27",
    swift: process.env.WALLIO_FACTURE_SWIFT ?? "BCMAMAMC",
    cachet: `data:image/png;base64,${CACHET_PNG_B64}`,
  });
}

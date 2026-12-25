// Mesure LECTURE SEULE : combien de cartes ont un écart entre le compteur `tampons`
// et le solde (`tampons_apres`) de leur dernière ligne d'historique.
// Aucune écriture. Lancer : node --env-file=.env.local scripts/mesure-ecarts.mjs
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  }),
});
const db = getFirestore();

const marchandsSnap = await db.collection("marchands").get();
let totalClients = 0, sansLigne = 0, sansLigneAvecTampons = 0, ecartAvecLigne = 0, ok = 0;
const exemples = [];

for (const mDoc of marchandsSnap.docs) {
  const mid = mDoc.id;
  const nom = mDoc.data().nom || mid;

  const clientsSnap = await db.collection("clients").where("marchand_id", "==", mid).get();
  if (clientsSnap.empty) continue;

  const histSnap = await db.collection("marchands").doc(mid).collection("historique").get();
  // dernière ligne « à solde » par client (exclut choix_*)
  const dernierSolde = new Map();
  for (const h of histSnap.docs) {
    const d = h.data();
    if (String(d.type || "").startsWith("choix_")) continue;
    const t = d.created_at?.toMillis?.() ?? 0;
    const prev = dernierSolde.get(d.client_id);
    if (!prev || t > prev.t) dernierSolde.set(d.client_id, { t, solde: d.tampons_apres });
  }

  for (const c of clientsSnap.docs) {
    totalClients++;
    const tampons = c.data().tampons ?? 0;
    const last = dernierSolde.get(c.id);
    if (!last) {
      sansLigne++;
      if (tampons > 0) {
        sansLigneAvecTampons++;
        if (exemples.length < 15) exemples.push({ nom, client: c.id, compteur: tampons, derniereLigne: "—" });
      }
      continue;
    }
    if (typeof last.solde === "number" && last.solde !== tampons) {
      ecartAvecLigne++;
      if (exemples.length < 15) exemples.push({ nom, client: c.id, compteur: tampons, derniereLigne: last.solde, ecart: tampons - last.solde });
    } else {
      ok++;
    }
  }
}

console.log("\n===== MESURE LECTURE SEULE (aucune écriture) =====");
console.log("Marchands            :", marchandsSnap.size);
console.log("Clients (cartes)     :", totalClients);
console.log("Accordées (OK)       :", ok);
console.log("Écart AVEC historique:", ecartAvecLigne, "  ← cartes à corriger (compteur ≠ dernière ligne)");
console.log("Sans aucune ligne    :", sansLigne, " dont avec tampons>0 :", sansLigneAvecTampons, "  ← tampons d'avant le journal");
console.log("TOTAL désaccordées   :", ecartAvecLigne + sansLigneAvecTampons);
console.log("\nExemples (max 15) :");
for (const e of exemples) console.log(" ", e);
console.log("\n(fin)");
process.exit(0);

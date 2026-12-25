// Remet d'accord les cartes désaccordées : UNE ligne « Mise à niveau » par carte,
// solde = compteur réel actuel. N'invente aucun passage. Idempotent (une carte déjà
// accordée est ignorée). Lancer : node --env-file=.env.local scripts/corriger-ecarts.mjs
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  }),
});
const db = getFirestore();

const marchandsSnap = await db.collection("marchands").get();
let corrigees = 0, ignorees = 0;

for (const mDoc of marchandsSnap.docs) {
  const mid = mDoc.id;
  const objectif = mDoc.data().objectif_tampons ?? 10;

  const clientsSnap = await db.collection("clients").where("marchand_id", "==", mid).get();
  if (clientsSnap.empty) continue;

  const histSnap = await db.collection("marchands").doc(mid).collection("historique").get();
  const dernierSolde = new Map();
  for (const h of histSnap.docs) {
    const d = h.data();
    if (String(d.type || "").startsWith("choix_")) continue;
    const t = d.created_at?.toMillis?.() ?? 0;
    const prev = dernierSolde.get(d.client_id);
    if (!prev || t > prev.t) dernierSolde.set(d.client_id, { t, solde: d.tampons_apres });
  }

  for (const c of clientsSnap.docs) {
    const tampons = c.data().tampons ?? 0;
    const last = dernierSolde.get(c.id);
    const soldeLigne = last && typeof last.solde === "number" ? last.solde : (last ? null : 0);

    // Désaccordée ? (écart avec ligne, OU aucune ligne mais tampons>0)
    const desaccordee = (!last && tampons > 0) || (last && typeof last.solde === "number" && last.solde !== tampons);
    if (!desaccordee) { ignorees++; continue; }

    const base = soldeLigne ?? 0;
    await db.collection("marchands").doc(mid).collection("historique").add({
      client_id: c.id,
      client_prenom: c.data().prenom || "",
      client_nom: c.data().nom || "",
      delta: tampons - base,
      tampons_apres: tampons,
      objectif,
      recompense: false,
      type: "correction_gerant",
      added_by: "Mise à niveau",
      created_at: Timestamp.now(),
    });
    corrigees++;
  }
}

console.log("\n===== CORRECTION =====");
console.log("Cartes corrigées (1 ligne « Mise à niveau ») :", corrigees);
console.log("Cartes déjà accordées / ignorées            :", ignorees);
console.log("(fin)");
process.exit(0);

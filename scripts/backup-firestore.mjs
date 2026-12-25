import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { writeFileSync } from "fs";
initializeApp({ credential: cert({ projectId: process.env.FIREBASE_PROJECT_ID, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g,"\n") }) });
const db = getFirestore();
const ser = (data) => JSON.parse(JSON.stringify(data, (_k, v) =>
  (v && typeof v === "object" && typeof v.toDate === "function") ? { _ts: v.toDate().toISOString() } : v));

async function dumpColl(ref) {
  const snap = await ref.get();
  const out = {};
  for (const d of snap.docs) {
    out[d.id] = { _data: ser(d.data()) };
    const subs = await d.ref.listCollections();
    for (const s of subs) {
      const sub = await s.get();
      out[d.id][s.id] = Object.fromEntries(sub.docs.map(x => [x.id, ser(x.data())]));
    }
  }
  return out;
}

const roots = await db.listCollections();
const backup = { _exported_at: new Date().toISOString(), collections: {} };
for (const c of roots) {
  backup.collections[c.id] = await dumpColl(c);
  console.log("  dumped:", c.id, "(", Object.keys(backup.collections[c.id]).length, "docs )");
}
const dir = process.env.WALLIO_BACKUP_DIR || `${process.env.HOME}/Desktop`;
const path = `${dir}/wallio-data-backup-${new Date().toISOString().slice(0,10)}.json`;
writeFileSync(path, JSON.stringify(backup, null, 2));
console.log("\nOK ->", path);
process.exit(0);

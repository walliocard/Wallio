#!/usr/bin/env node
// Génère PROJECT_MAP.md — une carte compacte et À JOUR du code (routes, API, composants,
// fonctions lib). Déterministe, 100% local, aucune dépendance, aucun accès réseau.
// Ne scanne QUE le code applicatif (jamais ../_secrets).
// Régénéré automatiquement au début de chaque session (hook SessionStart) ou à la main :
//   node scripts/build-project-map.mjs
import { readdirSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const IGNORE = new Set(["node_modules", ".next", ".git", "out", "ios", "android", "native-client", "scripts", ".claude"]);

function walk(dir, exts, acc = []) {
  let entries;
  try { entries = readdirSync(dir); } catch { return acc; }
  for (const name of entries) {
    if (IGNORE.has(name)) continue;
    const full = join(dir, name);
    let st; try { st = statSync(full); } catch { continue; }
    if (st.isDirectory()) walk(full, exts, acc);
    else if (exts.some(e => name.endsWith(e))) acc.push(full);
  }
  return acc;
}

const EXPORT_RE = /export\s+(?:default\s+)?(?:async\s+)?(?:function|const|class)\s+([A-Za-z0-9_]+)/g;
function exportsOf(file) {
  let src = ""; try { src = readFileSync(file, "utf8"); } catch { return []; }
  const names = new Set(); let m;
  while ((m = EXPORT_RE.exec(src))) names.add(m[1]);
  if (/export\s+default\s+function\s*\(/.test(src)) names.add("default");
  return [...names];
}

// --- Routes (App Router) ---
const appDir = join(ROOT, "app");
const pages = walk(appDir, ["page.tsx", "page.ts"]).filter(f => !f.includes(`${sep}api${sep}`));
const apis = walk(appDir, ["route.ts", "route.tsx"]);

function routePath(file) {
  let p = relative(appDir, file).replace(/(^|[\\/])(page|route)\.tsx?$/, "");
  p = p.split(sep).filter(seg => !(seg.startsWith("(") && seg.endsWith(")"))).join("/");
  return "/" + p;
}
function apiMethods(file) {
  let src = ""; try { src = readFileSync(file, "utf8"); } catch { return []; }
  return ["GET", "POST", "PUT", "PATCH", "DELETE"].filter(m => new RegExp(`export\\s+(async\\s+)?function\\s+${m}\\b`).test(src));
}

const routeList = pages.map(f => ({ path: routePath(f) || "/", file: relative(ROOT, f) }))
  .sort((a, b) => a.path.localeCompare(b.path));
const apiList = apis.map(f => ({ path: routePath(f), methods: apiMethods(f), file: relative(ROOT, f) }))
  .sort((a, b) => a.path.localeCompare(b.path));

// --- Composants & lib ---
const comps = walk(join(ROOT, "components"), [".tsx"]).sort();
const libs = walk(join(ROOT, "lib"), [".ts", ".tsx"]).sort();

// --- Écriture ---
const now = new Date().toISOString().slice(0, 16).replace("T", " ");
let out = `# PROJECT_MAP — carte du code Wallio (généré)\n\n`;
out += `> Généré automatiquement par \`scripts/build-project-map.mjs\` le ${now} UTC.\n`;
out += `> NE PAS éditer à la main. Pour les règles métier stables, voir CLAUDE.md.\n\n`;

out += `## Pages (${routeList.length})\n\n`;
for (const r of routeList) out += `- \`${r.path}\` → ${r.file}\n`;

out += `\n## Routes API (${apiList.length})\n\n`;
for (const r of apiList) out += `- \`${r.path}\` [${r.methods.join(", ") || "?"}] → ${r.file}\n`;

out += `\n## Composants (${comps.length})\n\n`;
for (const f of comps) {
  const ex = exportsOf(f).filter(n => n !== "default");
  out += `- ${relative(ROOT, f)}${ex.length ? ` — ${ex.join(", ")}` : ""}\n`;
}

out += `\n## lib/ — fonctions & modules (${libs.length})\n\n`;
for (const f of libs) {
  const ex = exportsOf(f).filter(n => n !== "default");
  out += `- ${relative(ROOT, f)}${ex.length ? ` — ${ex.slice(0, 12).join(", ")}${ex.length > 12 ? "…" : ""}` : ""}\n`;
}

// --- Diagramme Mermaid (vue d'ensemble) ---
out += `\n## Vue d'ensemble (Mermaid)\n\n\`\`\`mermaid\nflowchart LR\n`;
out += `  Client["App cliente /mes-cartes, /c, /nfc, /cartes"] --> API\n`;
out += `  Dashboard["Dashboard marchand /dashboard"] --> API\n`;
out += `  Admin["/admin"] --> API\n`;
out += `  API["Routes API /api/*"] --> Firestore[(Firestore)]\n`;
out += `  API --> Wallet["Apple / Google / Samsung Wallet"]\n`;
out += `  API --> FCM["Notifs FCM / APNS"]\n`;
out += `\`\`\`\n`;

writeFileSync(join(ROOT, "PROJECT_MAP.md"), out);
console.log(`PROJECT_MAP.md généré : ${routeList.length} pages, ${apiList.length} routes API, ${comps.length} composants, ${libs.length} modules lib.`);

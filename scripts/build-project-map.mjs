#!/usr/bin/env node
// Génère PROJECT_MAP.md (carte texte pour Claude) + PROJECT_MAP.html (graphe "cerveau"
// interactif pour Karim). Déterministe, 100% local, aucun accès réseau à la génération.
// Ne scanne QUE le code applicatif (jamais ../_secrets).
//   node scripts/build-project-map.mjs
import { readdirSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep, dirname, resolve, basename } from "node:path";

const ROOT = process.cwd();
const IGNORE = new Set(["node_modules", ".next", ".git", "out", "ios", "android", "native-client", "scripts", ".claude"]);
const SCAN_DIRS = ["app", "components", "lib", "hooks"];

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

// --- Tous les fichiers internes (noeuds potentiels) ---
const allFiles = [];
for (const d of SCAN_DIRS) walk(join(ROOT, d), [".ts", ".tsx"], allFiles);
const files = allFiles.map(f => relative(ROOT, f)).filter(f => !f.endsWith(".d.ts"));

// index pour résoudre les imports (chemin sans extension -> id réel)
const byNoExt = new Map();
for (const id of files) {
  const noExt = id.replace(/\.tsx?$/, "");
  byNoExt.set(noExt, id);
  if (noExt.endsWith("/index")) byNoExt.set(noExt.slice(0, -6), id);
}
function resolveImport(spec, fromFile) {
  let cand = null;
  if (spec.startsWith("@/")) cand = spec.slice(2);
  else if (spec.startsWith(".")) cand = relative(ROOT, resolve(dirname(join(ROOT, fromFile)), spec)).split(sep).join("/");
  else return null; // externe
  // essais : tel quel, /index, /page, /route
  for (const t of [cand, cand + "/index", cand + "/page", cand + "/route"]) {
    if (byNoExt.has(t)) return byNoExt.get(t);
  }
  return null;
}

const IMPORT_RE = /import\s+(?:[^"']+?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
const edgeSet = new Set();
const edges = [];
for (const id of files) {
  let src = ""; try { src = readFileSync(join(ROOT, id), "utf8"); } catch { continue; }
  let m;
  while ((m = IMPORT_RE.exec(src))) {
    const spec = m[1] || m[2];
    const target = resolveImport(spec, id);
    if (target && target !== id) {
      const key = id + "→" + target;
      if (!edgeSet.has(key)) { edgeSet.add(key); edges.push({ from: id, to: target }); }
    }
  }
}

// --- Groupes & degré ---
function groupOf(id) {
  if (id.startsWith("app/api/") || id.endsWith("/route.ts")) return "api";
  if (id.endsWith("/page.tsx")) return "page";
  if (id.startsWith("components/")) return "component";
  if (id.startsWith("lib/")) return "lib";
  if (id.startsWith("hooks/")) return "hook";
  return "other";
}
const degree = new Map(files.map(f => [f, 0]));
for (const e of edges) { degree.set(e.from, (degree.get(e.from) || 0) + 1); degree.set(e.to, (degree.get(e.to) || 0) + 1); }

// Enrichissement sémantique (auto-dérivé) : rôle (commentaire d'en-tête) + collections Firestore touchées.
const roleOf = new Map(), collsOf = new Map(), exportsOf = new Map(), methodsOf = new Map();
const COLL_RE = /collection\(\s*(?:db|adminDb\(\))\s*,\s*["']([^"']+)["']|\.collection\(\s*["']([^"']+)["']/g;
const EX_RE = /export\s+(?:default\s+)?(?:async\s+)?(?:function|const|class)\s+([A-Za-z0-9_]+)/g;
for (const id of files) {
  let src = ""; try { src = readFileSync(join(ROOT, id), "utf8"); } catch { continue; }
  let role = "";
  for (const raw of src.split("\n").slice(0, 20)) {
    const t = raw.trim();
    if (!t) continue;
    if (/^["']use (client|server)["'];?$/.test(t)) continue;
    const m = t.match(/^\/\/\s?(.+)/);
    if (m) { role = m[1].trim(); break; }
    const b = t.match(/^\/\*+\s?(.+)/);
    if (b) { role = b[1].replace(/\*+\/?$/, "").trim(); break; }
    break; // première ligne de code réel → pas de rôle documenté
  }
  if (role) roleOf.set(id, role.slice(0, 160));
  const cs = new Set(); let cm; COLL_RE.lastIndex = 0;
  while ((cm = COLL_RE.exec(src))) cs.add(cm[1] || cm[2]);
  if (cs.size) collsOf.set(id, [...cs].sort());
  const exs = new Set(); let em; EX_RE.lastIndex = 0;
  while ((em = EX_RE.exec(src))) exs.add(em[1]);
  if (exs.size) exportsOf.set(id, [...exs]);
  if (id.startsWith("app/api/")) {
    const methods = ["GET", "POST", "PUT", "PATCH", "DELETE"].filter(mm => new RegExp("export\\s+(async\\s+)?function\\s+" + mm + "\\b").test(src));
    if (methods.length) methodsOf.set(id, methods);
  }
}

function labelOf(id) {
  if (id.endsWith("/page.tsx")) {
    let p = "/" + relative(join(ROOT, "app"), join(ROOT, id)).replace(/[\\/]page\.tsx$/, "").split(sep).filter(s => !(s.startsWith("(") && s.endsWith(")"))).join("/");
    return p === "/" ? "/ (accueil)" : p;
  }
  if (id.startsWith("app/api/")) return "/" + relative(join(ROOT, "app"), join(ROOT, id)).replace(/[\\/]route\.tsx?$/, "").split(sep).join("/");
  return basename(id);
}

// Description auto-générée (ce que c'est / à quoi ça sert), depuis les faits du code.
// Un commentaire d'en-tête (role) prime sur cette description quand il existe.
function describe(id) {
  const g = groupOf(id), colls = collsOf.get(id) || [], ex = exportsOf.get(id) || [];
  const data = colls.length ? ` Données : ${colls.join(", ")}.` : "";
  if (g === "api") {
    const meth = (methodsOf.get(id) || []).join(", ") || "?";
    return `Route API [${meth}] \`${labelOf(id)}\` — point d'entrée serveur appelé par le front.${data}`;
  }
  if (g === "page") return `Page \`${labelOf(id)}\` — écran affiché à cette URL.${data}`;
  if (g === "component") return `Composant d'interface réutilisable${ex.length ? ` (${ex.slice(0, 3).join(", ")})` : ""}.${data}`;
  if (g === "hook") return `Hook React (logique réutilisable)${ex.length ? ` : ${ex[0]}` : ""}.`;
  if (g === "lib") return `Module utilitaire / logique métier${ex.length ? ` — exporte : ${ex.slice(0, 8).join(", ")}${ex.length > 8 ? "…" : ""}` : ""}.${data}`;
  return `Fichier ${basename(id)}.${data}`;
}

// ====== PROJECT_MAP.md (texte) ======
const now = new Date().toISOString().slice(0, 16).replace("T", " ");
const pages = files.filter(f => groupOf(f) === "page");
const apis = files.filter(f => groupOf(f) === "api");
const comps = files.filter(f => groupOf(f) === "component");
const libs = files.filter(f => groupOf(f) === "lib");
let out = `# PROJECT_MAP — carte du code Wallio (généré)\n\n`;
out += `> Généré par \`scripts/build-project-map.mjs\` le ${now} UTC. NE PAS éditer à la main.\n`;
out += `> Visuel interactif : ouvrir PROJECT_MAP.html. Règles métier stables : voir CLAUDE.md.\n\n`;
out += `## Pages (${pages.length})\n\n` + pages.map(f => `- \`${labelOf(f)}\` → ${f}`).sort().join("\n") + "\n";
out += `\n## Routes API (${apis.length})\n\n` + apis.map(f => `- \`${labelOf(f)}\` → ${f}`).sort().join("\n") + "\n";
out += `\n## Composants (${comps.length})\n\n` + comps.map(f => `- ${f}`).sort().join("\n") + "\n";
out += `\n## lib/ (${libs.length})\n\n` + libs.map(f => `- ${f}`).sort().join("\n") + "\n";
writeFileSync(join(ROOT, "PROJECT_MAP.md"), out);

// ====== PROJECT_MAP.html (graphe "cerveau") ======
const COLORS = {
  page: "#5B7CFA", api: "#F7856E", component: "#34C789",
  lib: "#9B8FE8", hook: "#60B8E8", other: "#8E9BB5",
};
const LABELS = { page: "Pages", api: "Routes API", component: "Composants", lib: "lib/", hook: "hooks/", other: "autres" };
const nodes = files.map(id => ({
  id, label: labelOf(id), group: groupOf(id),
  value: (degree.get(id) || 0) + 1, title: id,
  role: roleOf.get(id) || "", desc: describe(id), colls: collsOf.get(id) || [],
}));
const legend = Object.entries(COLORS).map(([g, c]) =>
  `<span class="item"><span class="dot" style="background:${c}"></span>${LABELS[g]}</span>`).join("");
// Librairie de graphe embarquée (hors-ligne, pas de CDN). Fallback CDN si absente.
let visTag;
try {
  const visSrc = readFileSync(join(ROOT, "scripts/vendor/vis-network.min.js"), "utf8").replace(/<\/script>/g, "<\\/script>");
  visTag = `<script>${visSrc}</script>`;
} catch {
  visTag = `<script src="https://unpkg.com/vis-network@9.1.9/standalone/umd/vis-network.min.js"></script>`;
}
const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Wallio — carte du projet</title>
${visTag}
<style>
  html,body{margin:0;height:100%;background:#0d0d14;color:#e8e8f0;font-family:-apple-system,'SF Pro Display',sans-serif}
  #net{width:100vw;height:100vh}
  .panel{position:fixed;top:14px;left:14px;background:rgba(20,20,30,.82);backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:14px 16px;max-width:320px}
  .panel h1{font-size:15px;margin:0 0 4px}
  .panel p{font-size:12px;color:#9a9ab0;margin:0 0 10px;line-height:1.45}
  .legend{display:flex;flex-wrap:wrap;gap:8px 12px;margin-bottom:12px}
  .item{display:flex;align-items:center;gap:6px;font-size:12px}
  .dot{width:10px;height:10px;border-radius:50%;display:inline-block}
  #search{width:100%;box-sizing:border-box;padding:9px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#e8e8f0;font-size:13px;outline:none}
  #search::placeholder{color:#7a7a90}
  #results{list-style:none;margin:6px 0 0;padding:0;max-height:180px;overflow:auto}
  #results li{padding:6px 8px;border-radius:8px;font-size:12px;color:#c8c8d8;cursor:pointer}
  #results li:hover{background:rgba(255,255,255,.08)}
  .help{margin-top:12px;font-size:11px;color:#8a8aa0;line-height:1.5;border-top:1px solid rgba(255,255,255,.08);padding-top:10px}
  .help b{color:#c8c8d8}
  .hint{position:fixed;bottom:12px;left:14px;font-size:11px;color:#6a6a80}
  #details{position:fixed;top:14px;right:14px;width:320px;max-height:88vh;overflow:auto;background:rgba(20,20,30,.9);backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:16px;display:none}
  #details .close{float:right;cursor:pointer;color:#8a8aa0;font-size:16px;line-height:1}
  #details h2{font-size:14px;margin:0 6px 2px 0;word-break:break-word}
  #details .path{font-size:11px;color:#8a8aa0;margin-bottom:10px;word-break:break-all}
  #details .role{font-size:12.5px;color:#d8d8e4;background:rgba(255,255,255,.05);border-radius:10px;padding:9px 11px;line-height:1.45;margin-bottom:12px}
  #details .sec{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#7a7a90;margin:12px 0 6px}
  #details .tag{display:inline-block;font-size:11px;background:rgba(155,143,232,.18);color:#c5baf5;border-radius:6px;padding:2px 7px;margin:0 4px 4px 0}
  #details ul{list-style:none;margin:0;padding:0}
  #details li{font-size:12px;color:#c8c8d8;padding:3px 0;cursor:pointer;word-break:break-all}
  #details li:hover{color:#fff}
  #details .empty{font-size:12px;color:#6a6a80}
</style></head><body>
<div id="net"></div>
<div id="details"></div>
<div class="panel">
  <h1>Wallio — carte du code</h1>
  <p>${nodes.length} fichiers · ${edges.length} liens (imports). Chaque <b>point</b> = un fichier ; chaque <b>trait</b> = un import. Un gros point est très connecté (central).</p>
  <div class="legend">${legend}</div>
  <input id="search" type="text" placeholder="Rechercher un fichier… (ex. mes-cartes, loyalty)" autocomplete="off">
  <ul id="results"></ul>
  <div class="help">
    <b>Comment lire :</b><br>
    • Les fichiers liés se <b>regroupent</b> en grappes → chaque grappe = une zone (app client, dashboard, API…).<br>
    • <b>Couleur</b> = type de fichier (voir légende).<br>
    • <b>Gros point</b> = très utilisé par les autres → fichier central.<br>
    <b>Navigation :</b> molette = zoom · glisser = déplacer · survol = chemin · clic = isoler les voisins.
  </div>
</div>
<div class="hint">Astuce : tape dans la recherche puis clique un résultat pour zoomer dessus.</div>
<script>
  const C = ${JSON.stringify(COLORS)};
  const groups = {};
  for (const g in C) groups[g] = { color: { background: C[g], border: C[g] }, font: { color: '#e8e8f0' } };
  const nodes = new vis.DataSet(${JSON.stringify(nodes)});
  const edges = new vis.DataSet(${JSON.stringify(edges.map(e => ({ from: e.from, to: e.to })))});
  const net = new vis.Network(document.getElementById('net'), { nodes, edges }, {
    nodes: { shape: 'dot', scaling: { min: 5, max: 42 }, borderWidth: 0 },
    edges: { color: { color: 'rgba(255,255,255,.08)', highlight: 'rgba(255,255,255,.5)' }, width: 0.5, smooth: false },
    groups,
    physics: { solver: 'forceAtlas2Based', forceAtlas2Based: { gravitationalConstant: -45, springLength: 90, springConstant: 0.05 }, stabilization: { iterations: 200 } },
    interaction: { hover: true, tooltipDelay: 80, navigationButtons: false }
  });

  // --- Recherche ---
  function focusNode(id) {
    net.selectNodes([id]);
    net.focus(id, { scale: 1.4, animation: { duration: 500, easingFunction: 'easeInOutQuad' } });
  }
  const searchEl = document.getElementById('search');
  const resultsEl = document.getElementById('results');
  const all = nodes.get();
  searchEl.addEventListener('input', () => {
    const q = searchEl.value.trim().toLowerCase();
    resultsEl.innerHTML = '';
    if (!q) return;
    const hits = all.filter(n => (n.label + ' ' + n.id).toLowerCase().includes(q)).slice(0, 12);
    for (const n of hits) {
      const li = document.createElement('li');
      li.textContent = n.label + '  —  ' + n.id;
      li.onclick = () => focusNode(n.id);
      resultsEl.appendChild(li);
    }
  });
  searchEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const first = resultsEl.querySelector('li'); if (first) first.click(); }
  });

  // --- Panneau de détails au clic (rôle, collections, voisins) ---
  const uses = {}, usedBy = {};
  for (const e of edges.get()) { (uses[e.from] = uses[e.from] || []).push(e.to); (usedBy[e.to] = usedBy[e.to] || []).push(e.from); }
  const detailsEl = document.getElementById('details');
  function esc(s){ return String(s).replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }
  function liList(ids){
    if (!ids || !ids.length) return '<div class="empty">—</div>';
    return '<ul>' + ids.map(id => { const n = nodes.get(id); return '<li data-id="'+esc(id)+'">'+esc(n ? n.label : id)+'</li>'; }).join('') + '</ul>';
  }
  function showDetails(id){
    const n = nodes.get(id); if (!n) return;
    const colls = (n.colls && n.colls.length) ? n.colls.map(c => '<span class="tag">'+esc(c)+'</span>').join('') : '<div class="empty">aucune détectée</div>';
    detailsEl.innerHTML =
      '<span class="close">✕</span>' +
      '<h2>'+esc(n.label)+'</h2>' +
      '<div class="path">'+esc(n.id)+'</div>' +
      '<div class="role">'+esc(n.role || n.desc)+'</div>' +
      '<div class="sec">Collections Firestore</div>'+colls +
      '<div class="sec">Utilise ('+((uses[id]||[]).length)+')</div>'+liList(uses[id]) +
      '<div class="sec">Utilisé par ('+((usedBy[id]||[]).length)+')</div>'+liList(usedBy[id]);
    detailsEl.style.display = 'block';
    detailsEl.querySelector('.close').onclick = () => { detailsEl.style.display='none'; net.unselectAll(); };
    detailsEl.querySelectorAll('li[data-id]').forEach(li => li.onclick = () => { focusNode(li.dataset.id); showDetails(li.dataset.id); });
  }
  net.on('selectNode', p => { if (p.nodes.length) showDetails(p.nodes[0]); });
  net.on('deselectNode', () => { detailsEl.style.display = 'none'; });
</script></body></html>`;
writeFileSync(join(ROOT, "PROJECT_MAP.html"), html);

console.log(`PROJECT_MAP.md + PROJECT_MAP.html générés : ${nodes.length} fichiers, ${edges.length} liens.`);

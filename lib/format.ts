/** Capitalise chaque mot séparé par espace, tiret ou apostrophe. Ne modifie jamais Firebase. */
export function formatName(s: string): string {
  if (!s) return s;
  return s.toLowerCase().replace(/(^|[ \-''])([a-zàâãäéèêëíìîïóòôõöúùûüçñ])/gi, m => m.toUpperCase());
}

export function formatNum(n: number): string {
  return new Intl.NumberFormat("fr-FR").format(n);
}

// Indicatifs connus (plus longs d'abord) — l'ancienne version prenait bêtement 4 chiffres
// comme indicatif, d'où « +2126 5 47 68 19 1 » au lieu de « +212 6 54 76 81 91 ».
const INDICATIFS = ["212", "213", "216", "971", "351", "352", "353", "373", "33", "34", "39", "40", "41", "44", "49", "32", "31", "30", "20", "1", "7"];

export function formatPhone(raw: string | undefined): string {
  if (!raw) return "";
  const s = raw.replace(/[\s.]/g, "");
  const m = s.match(/^\+(\d+)$/);
  if (!m) return raw;
  const all = m[1];
  const code = [...INDICATIFS].sort((a, b) => b.length - a.length).find(c => all.startsWith(c)) || all.slice(0, 2);
  const nat = all.slice(code.length).replace(/^0+/, "");
  if (!nat) return `+${code}`;
  const groups = [nat[0], ...(nat.slice(1).match(/.{1,2}/g) || [])];
  return `+${code} ${groups.join(" ")}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

/** Nombre de jours CALENDAIRES entre une date passée et aujourd'hui (0 = aujourd'hui). */
export function joursCalendaires(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const d = new Date(iso); d.setHours(0, 0, 0, 0);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((t.getTime() - d.getTime()) / 86400000);
}

/** Date courte « 3 sept. 2026 » (année toujours affichée). */
export function formatDateCourt(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

/** « Dernière visite » : aujourd'hui / hier / il y a N jours (calendaires) / date courte. */
export function formatDerniereVisite(iso: string | null | undefined): string {
  const n = joursCalendaires(iso);
  if (n === null) return "jamais";
  if (n <= 0) return "aujourd'hui";
  if (n === 1) return "hier";
  if (n < 30) return `il y a ${n} jours`;
  return formatDateCourt(iso);
}

/** Ligne d'historique : « 24 déc. à 09:12 » (+ année si différente de l'année courante). */
export function formatLigneDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
  const date = d.toLocaleDateString("fr-FR", opts);
  const heure = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return `${date} à ${heure}`;
}

/** En-tête de mois « Décembre 2026 ». */
export function formatMois(iso: string | null | undefined): string {
  if (!iso) return "";
  const s = new Date(iso).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Anniversaire : « 7 janv. · dans 13 jours » (ou vide si inconnu). */
export function formatAnniversaire(dob: string | undefined): string {
  if (!dob) return "";
  const parts = dob.split("-");
  if (parts.length !== 3) return "";
  const mois = parseInt(parts[1], 10) - 1, jour = parseInt(parts[2], 10);
  if (isNaN(mois) || isNaN(jour)) return "";
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let prochain = new Date(today.getFullYear(), mois, jour);
  if (prochain < today) prochain = new Date(today.getFullYear() + 1, mois, jour);
  const dans = Math.round((prochain.getTime() - today.getTime()) / 86400000);
  const dateLabel = new Date(2000, mois, jour).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  if (dans === 0) return `${dateLabel} · aujourd'hui !`;
  if (dans === 1) return `${dateLabel} · demain`;
  return `${dateLabel} · dans ${dans} jours`;
}

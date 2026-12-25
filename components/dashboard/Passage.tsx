"use client";

import { formatLigneDate } from "@/lib/format";

// Un mouvement tel que renvoyé par les API historique.
export interface Mouvement {
  id: string;
  type: string;
  delta?: number;
  tampons_apres: number;
  objectif?: number;
  recompense?: boolean;
  added_by?: string;
  created_at: string | null;
}

export type Categorie = "nfc" | "manuel" | "auto";

// type en base → catégorie d'affichage (filtres NFC / Manuel / Auto)
export function categorie(type: string): Categorie {
  if (type === "nfc_client" || type === "anti_doublon") return "nfc";
  if (type === "auto_validation" || type === "parrainage") return "auto";
  return "manuel"; // qr_gerant, qr_equipe, manuel_equipe, correction_gerant, recompense_manuelle
}

const CAT_LABEL: Record<Categorie, string> = { nfc: "NFC", manuel: "Manuel", auto: "Auto" };
const CAT_COULEUR: Record<Categorie, { c: string; bg: string }> = {
  nfc: { c: "#0B7F86", bg: "#E3F7F8" },
  manuel: { c: "#A85A00", bg: "#FFF1DE" },
  auto: { c: "#1B7F3B", bg: "#E6F6EA" },
};

export const FILTRES: { key: "tout" | Categorie; label: string }[] = [
  { key: "tout", label: "Tout" },
  { key: "nfc", label: "NFC" },
  { key: "manuel", label: "Manuel" },
  { key: "auto", label: "Auto" },
];

// Titre humain de la ligne
export function titrePassage(m: Mouvement): string {
  if (m.type === "anti_doublon") return "Scan refusé";
  if (m.type === "auto_validation" || m.type === "recompense_manuelle") return "Récompense remise";
  if (m.added_by === "Mise à niveau") return "Mise à niveau";
  if (typeof m.delta === "number" && m.delta !== 0) {
    const n = Math.abs(m.delta);
    return `${m.delta > 0 ? "+" : "−"}${n} tampon${n > 1 ? "s" : ""}`;
  }
  return "Tampons modifiés";
}

function Icone({ cat }: { cat: Categorie }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (cat === "nfc") return (
    <svg {...common}><path d="M6 8.32a7.43 7.43 0 0 1 0 7.36" /><path d="M9.46 6.21a11.76 11.76 0 0 1 0 11.58" /><path d="M12.91 4.1a15.91 15.91 0 0 1 .01 15.8" /><path d="M16.37 2a20.16 20.16 0 0 1 0 20" /></svg>
  );
  if (cat === "auto") return (
    <svg {...common}><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13" /><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" /></svg>
  );
  return ( // manuel : crayon
    <svg {...common}><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.4 2.6a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z" /></svg>
  );
}

/** Ligne de passage — composant UNIQUE partagé par la fiche et l'historique. */
export function Passage({ m, objectifFallback }: { m: Mouvement; objectifFallback?: number }) {
  const cat = categorie(m.type);
  const col = CAT_COULEUR[cat];
  const objectif = m.objectif ?? objectifFallback;
  return (
    <div className="flex items-center gap-3 px-4" style={{ height: 58 }}>
      <span className="flex-none grid place-items-center" style={{ width: 34, height: 34, borderRadius: 10, color: col.c, background: col.bg }}>
        <Icone cat={cat} />
      </span>
      <span className="flex-1 min-w-0">
        <b className="block text-[14px] font-medium leading-5 truncate" style={{ color: "var(--fg)" }}>{titrePassage(m)}</b>
        <small className="block text-[12px] leading-[17px] tabular-nums" style={{ color: "var(--fg-secondary)" }}>
          {formatLigneDate(m.created_at)} · {CAT_LABEL[cat]}
        </small>
      </span>
      <span className="text-[14px] font-medium tabular-nums" style={{ color: "var(--fg)" }}>
        {m.tampons_apres}{objectif ? <i className="not-italic text-[12px] font-normal" style={{ color: "var(--fg-tertiary)" }}>/{objectif}</i> : null}
      </span>
    </div>
  );
}

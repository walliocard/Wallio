"use client";

import { useEffect, useState, use } from "react";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { useAuth } from "@/lib/auth-context";
import { getAuth } from "firebase/auth";
import { formatName } from "@/lib/format";

type SourceType = "qr_gerant" | "qr_equipe" | "manuel_equipe" | "nfc_client" | "auto_validation" | "anti_doublon" | "correction_gerant";

interface Entry {
  id: string;
  tampons_apres: number;
  tampons_avant?: number;
  recompense: boolean;
  type: SourceType;
  added_by: string;
  created_at: string | null;
}

interface ClientInfo {
  id: string;
  prenom: string;
  nom: string;
  tampons: number;
  recompense_en_attente: boolean;
  date_inscription: string | null;
  derniere_visite: string | null;
}

const TYPE_COLORS: Record<string, { bg: string; color: string }> = {
  qr_gerant:         { bg: "rgba(139,92,246,0.12)", color: "#8B5CF6" },
  qr_equipe:         { bg: "rgba(0,122,255,0.10)",  color: "#007AFF" },
  manuel_equipe:     { bg: "rgba(255,159,10,0.12)", color: "#FF9F0A" },
  nfc_client:        { bg: "rgba(0,199,190,0.10)",  color: "#00C7BE" },
  auto_validation:   { bg: "rgba(52,199,89,0.10)",  color: "#34C759" },
  anti_doublon:      { bg: "rgba(255,59,48,0.10)",  color: "#FF3B30" },
  correction_gerant: { bg: "rgba(255,149,0,0.10)",  color: "#FF9500" },
};

const TYPE_LABELS: Record<string, string> = {
  qr_gerant: "Patron",
  qr_equipe: "Équipe",
  manuel_equipe: "Manuel",
  nfc_client: "NFC client",
  auto_validation: "Auto",
  anti_doublon: "Refusé",
  correction_gerant: "Correction",
};

function SourceIcon({ type }: { type: string }) {
  const c = TYPE_COLORS[type]?.color || "#8E8E93";
  if (type === "qr_gerant" || type === "qr_equipe") return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round">
      <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
      <rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3m0 4h4v-4m-4 0h-3v4"/>
    </svg>
  );
  if (type === "nfc_client") return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round">
      <path d="M6 8.32a7.43 7.43 0 0 1 0 7.36"/><path d="M9.46 6.21a11.76 11.76 0 0 1 0 11.58"/>
      <path d="M12.91 4.1a15.91 15.91 0 0 1 .01 15.8"/><circle cx="17.5" cy="12" r="1.5" fill={c}/>
    </svg>
  );
  if (type === "manuel_equipe" || type === "correction_gerant") return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
    </svg>
  );
  if (type === "auto_validation") return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.5" strokeLinecap="round"><path d="M20 6 9 17l-5-5"/></svg>
  );
  if (type === "anti_doublon") return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>
    </svg>
  );
  return null;
}

function formatTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

function exportCSV(entries: Entry[], nom: string) {
  const rows = [
    ["Date", "Heure", "Tampons", "Type", "Membre"].join(";"),
    ...entries.map(e => [
      e.created_at ? new Date(e.created_at).toLocaleDateString("fr-FR") : "",
      formatTime(e.created_at),
      e.tampons_apres,
      e.type,
      e.added_by,
    ].join(";")),
  ].join("\n");
  const blob = new Blob(["﻿" + rows], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `historique-${nom}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ClientHistoriquePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user, marchand } = useAuth();
  const [client, setClient] = useState<ClientInfo | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!user) return;
    getAuth().currentUser?.getIdToken().then(token =>
      fetch(`/api/dashboard/client/${id}`, { headers: { Authorization: `Bearer ${token}` } })
        .then(r => r.ok ? r.json() : Promise.reject())
        .then(d => { setClient(d.client); setEntries(d.entries || []); setLoading(false); })
        .catch(() => { setNotFound(true); setLoading(false); })
    );
  }, [user, id]);

  // Compteurs
  const visitesReelles = entries.filter(e => e.type !== "anti_doublon" && e.type !== "auto_validation");
  const totalVisites = visitesReelles.length;
  const totalRecompenses = entries.filter(e => e.recompense).length;
  const counts = entries.reduce<Record<string, number>>((acc, e) => {
    acc[e.type] = (acc[e.type] || 0) + 1; return acc;
  }, {});

  // Groupement par jour
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
  const dayMap = new Map<string, Entry[]>();
  entries.forEach(e => {
    if (!e.created_at) { const k = "Sans date"; if (!dayMap.has(k)) dayMap.set(k, []); dayMap.get(k)!.push(e); return; }
    const d = new Date(e.created_at); d.setHours(0, 0, 0, 0);
    let label: string;
    if (d.getTime() === today.getTime()) label = "Aujourd'hui";
    else if (d.getTime() === yesterday.getTime()) label = "Hier";
    else label = new Date(e.created_at).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
    if (!dayMap.has(label)) dayMap.set(label, []);
    dayMap.get(label)!.push(e);
  });

  const objectif = marchand?.objectif_tampons;
  const nomComplet = client ? `${formatName(client.prenom)} ${client.nom ? client.nom[0].toUpperCase() + "." : ""}`.trim() : "";

  return (
    <div className="px-5 md:px-8 pb-36 md:pb-10 max-w-3xl" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 16px)" }}>
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <button onClick={() => router.back()} className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: "var(--glass-bg)", border: "1px solid var(--border)" }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--fg-secondary)" strokeWidth="2" strokeLinecap="round"><path d="M15 18l-6-6 6-6"/></svg>
        </button>
        <h1 className="flex-1 text-[22px] font-bold tracking-[-0.5px] truncate" style={{ color: "var(--fg)" }}>{nomComplet || "Client"}</h1>
        {entries.length > 0 && !Capacitor.isNativePlatform() && (
          <button onClick={() => exportCSV(entries, client?.prenom || "client")}
            className="w-9 h-9 rounded-xl flex items-center justify-center"
            style={{ background: "var(--glass-bg)", border: "1px solid var(--border)" }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--fg-secondary)" strokeWidth="2" strokeLinecap="round">
              <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>
            </svg>
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: "var(--accent)", borderTopColor: "transparent" }} />
        </div>
      ) : notFound || !client ? (
        <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
          <p className="text-[16px] font-semibold" style={{ color: "var(--fg)" }}>Client introuvable</p>
          <p className="text-[13px]" style={{ color: "var(--fg-tertiary)" }}>Ce client n'existe plus ou n'appartient pas à votre compte.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Carte résumé */}
          <div className="rounded-2xl p-5" style={{ background: "var(--glass-bg)", border: "1px solid var(--border)" }}>
            <div className="flex items-center gap-4">
              <div className="flex flex-col">
                <span className="text-[34px] font-bold leading-none tabular-nums" style={{ color: "var(--fg)" }}>
                  {client.tampons}{objectif ? <span className="text-[18px] font-semibold" style={{ color: "var(--fg-tertiary)" }}>/{objectif}</span> : null}
                </span>
                <span className="text-[12px] mt-1" style={{ color: "var(--fg-tertiary)" }}>tampons</span>
              </div>
              {client.recompense_en_attente && (
                <span className="text-[11px] font-semibold px-2 py-1 rounded-full" style={{ background: "rgba(52,199,89,0.12)", color: "#34C759" }}>
                  Récompense en attente
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 mt-4 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
              <div>
                <p className="text-[11px]" style={{ color: "var(--fg-tertiary)" }}>Visites</p>
                <p className="text-[17px] font-semibold tabular-nums" style={{ color: "var(--fg)" }}>{totalVisites}</p>
              </div>
              <div>
                <p className="text-[11px]" style={{ color: "var(--fg-tertiary)" }}>Récompenses</p>
                <p className="text-[17px] font-semibold tabular-nums" style={{ color: "var(--fg)" }}>{totalRecompenses}</p>
              </div>
              <div>
                <p className="text-[11px]" style={{ color: "var(--fg-tertiary)" }}>Inscrit le</p>
                <p className="text-[13px] font-medium" style={{ color: "var(--fg)" }}>{formatDate(client.date_inscription)}</p>
              </div>
              <div>
                <p className="text-[11px]" style={{ color: "var(--fg-tertiary)" }}>Dernière visite</p>
                <p className="text-[13px] font-medium" style={{ color: "var(--fg)" }}>{formatDate(client.derniere_visite)}</p>
              </div>
            </div>
            {/* Répartition par source */}
            {Object.keys(counts).length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-4 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
                {Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([type, n]) => {
                  const tc = TYPE_COLORS[type] || { bg: "rgba(142,142,147,0.10)", color: "#8E8E93" };
                  return (
                    <span key={type} className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg"
                      style={{ background: tc.bg, color: tc.color }}>
                      <SourceIcon type={type} />
                      {TYPE_LABELS[type] || type} · {n}
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Timeline */}
          {entries.length === 0 ? (
            <p className="text-[13px] text-center py-10" style={{ color: "var(--fg-tertiary)" }}>Aucun historique pour ce client.</p>
          ) : (
            Array.from(dayMap.entries()).map(([dayLabel, dayEntries]) => (
              <div key={dayLabel}>
                <p className="text-[12px] font-semibold mb-2" style={{ color: "var(--fg-tertiary)" }}>{dayLabel}</p>
                <div className="rounded-2xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
                  {dayEntries.map((e, i) => {
                    const tc = TYPE_COLORS[e.type] || { bg: "rgba(142,142,147,0.10)", color: "#8E8E93" };
                    return (
                      <div key={e.id} className="flex items-center gap-3 px-4 py-3"
                        style={{ borderBottom: i < dayEntries.length - 1 ? "1px solid var(--border)" : "none", background: "var(--glass-bg)" }}>
                        <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: tc.bg }}>
                          <SourceIcon type={e.type} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-[13px] font-medium" style={{ color: "var(--fg)" }}>{TYPE_LABELS[e.type] || e.type}</p>
                            {e.recompense && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full" style={{ background: "rgba(52,199,89,0.12)", color: "#34C759" }}>Récompense</span>
                            )}
                          </div>
                          <p className="text-[11px] mt-0.5" style={{ color: "var(--fg-tertiary)" }}>
                            {formatTime(e.created_at)}
                            {e.added_by && e.added_by !== "Client" && ` · ${e.added_by}`}
                          </p>
                        </div>
                        <span className="text-[15px] font-bold tabular-nums flex-shrink-0" style={{ color: "var(--fg)" }}>
                          {e.type === "correction_gerant" && e.tampons_avant !== undefined ? `${e.tampons_avant} → ${e.tampons_apres}` : e.tampons_apres}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

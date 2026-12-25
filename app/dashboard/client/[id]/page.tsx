"use client";

import { useEffect, useState, use, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { useAuth } from "@/lib/auth-context";
import { getAuth } from "firebase/auth";
import { formatName, formatMois, formatLigneDate } from "@/lib/format";
import { Passage, FILTRES, categorie, type Mouvement } from "@/components/dashboard/Passage";

interface ClientInfo {
  id: string;
  prenom: string;
  nom: string;
}

function exportCSV(entries: Mouvement[], nom: string) {
  const rows = [
    ["Date", "Variation", "Solde", "Type"].join(";"),
    ...entries.map(e => [
      formatLigneDate(e.created_at),
      e.delta ?? "",
      e.tampons_apres,
      e.type,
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
  const [entries, setEntries] = useState<Mouvement[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [filtre, setFiltre] = useState<"tout" | "nfc" | "manuel" | "auto">("tout");

  useEffect(() => {
    if (!user) return;
    getAuth().currentUser?.getIdToken().then(token =>
      fetch(`/api/dashboard/client/${id}`, { headers: { Authorization: `Bearer ${token}` } })
        .then(r => r.ok ? r.json() : Promise.reject())
        .then(d => { setClient(d.client); setEntries(d.entries || []); setLoading(false); })
        .catch(() => { setNotFound(true); setLoading(false); })
    );
  }, [user, id]);

  // Compteurs par catégorie sur TOUT l'historique (pas seulement l'affiché)
  const counts = useMemo(() => {
    const c = { tout: entries.length, nfc: 0, manuel: 0, auto: 0 };
    for (const e of entries) c[categorie(e.type)]++;
    return c;
  }, [entries]);

  const visibles = filtre === "tout" ? entries : entries.filter(e => categorie(e.type) === filtre);

  // Groupage par mois (entries déjà triées du + récent au + ancien par l'API)
  const parMois = useMemo(() => {
    const map = new Map<string, Mouvement[]>();
    for (const e of visibles) {
      const k = e.created_at ? formatMois(e.created_at) : "Sans date";
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(e);
    }
    return Array.from(map.entries());
  }, [visibles]);

  const nomComplet = client ? `${formatName(client.prenom)} ${formatName(client.nom)}`.trim() : "";
  const vide = !loading && !notFound && entries.length === 0;
  const objectif = marchand?.objectif_tampons;

  return (
    <div className="px-5 md:px-8 pb-36 md:pb-10 max-w-3xl mx-auto" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 10px)" }}>
      {/* En-tête */}
      <header className="flex items-center gap-3 mb-4" style={{ minHeight: 52 }}>
        <button onClick={() => router.back()} aria-label="Retour" className="flex-none grid place-items-center active:opacity-60"
          style={{ width: 44, height: 44, borderRadius: 13, background: "#FFF", border: "1px solid rgba(0,0,0,0.08)" }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1D1D1F" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-[24px] font-semibold tracking-[-0.5px] leading-7" style={{ color: "#1D1D1F" }}>Historique</h1>
          {nomComplet && <p className="text-[15px] leading-5 truncate" style={{ color: "#6E6E73" }}>{nomComplet}</p>}
        </div>
        {!vide && !Capacitor.isNativePlatform() && entries.length > 0 && (
          <button onClick={() => exportCSV(entries, client?.prenom || "client")} aria-label="Exporter" className="flex-none grid place-items-center active:opacity-60"
            style={{ width: 44, height: 44, borderRadius: 13, background: "#FFF", border: "1px solid rgba(0,0,0,0.08)" }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1D1D1F" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V3" /><path d="m8 7 4-4 4 4" /><path d="M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" /></svg>
          </button>
        )}
      </header>

      {loading ? (
        <div className="flex justify-center py-24">
          <div className="w-7 h-7 rounded-full border-2 animate-spin" style={{ borderColor: "#2F7BFF", borderTopColor: "transparent" }} />
        </div>
      ) : notFound || !client ? (
        <div className="flex flex-col items-center justify-center py-24 text-center gap-2">
          <p className="text-[16px] font-semibold" style={{ color: "#1D1D1F" }}>Client introuvable</p>
          <p className="text-[13px]" style={{ color: "#8E8E93" }}>Ce client n&apos;existe plus ou n&apos;appartient pas à votre compte.</p>
        </div>
      ) : vide ? (
        <div className="flex flex-col items-center justify-center text-center gap-1" style={{ minHeight: "60vh", color: "#6E6E73" }}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#8E8E93" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l4 2" /></svg>
          <h2 className="text-[18px] font-semibold mt-3.5 mb-1" style={{ color: "#1D1D1F" }}>Aucun passage pour l&apos;instant</h2>
          <p className="text-[14px]">Le premier tampon de {formatName(client.prenom)} apparaîtra ici</p>
        </div>
      ) : (
        <>
          {/* Filtres — seulement les catégories présentes */}
          <div className="flex gap-2 mb-4 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
            {FILTRES.filter(f => f.key === "tout" || counts[f.key] > 0).map(f => {
              const actif = filtre === f.key;
              return (
                <button key={f.key} onClick={() => setFiltre(f.key)}
                  className="flex-none font-medium active:opacity-70"
                  style={{
                    height: 44, padding: "0 14px", borderRadius: 13,
                    background: actif ? "#1D1D1F" : "#FFF",
                    border: `1px solid ${actif ? "#1D1D1F" : "rgba(0,0,0,0.08)"}`,
                    color: actif ? "#FFF" : "#1D1D1F",
                  }}>
                  {f.label} <i className="not-italic tabular-nums" style={{ color: actif ? "#C9C9CE" : "#6E6E73" }}>{counts[f.key]}</i>
                </button>
              );
            })}
          </div>

          {/* Lignes groupées par mois */}
          {parMois.map(([mois, items]) => (
            <div key={mois}>
              <h2 className="text-[15px] font-semibold mt-5 mb-2 ml-0.5" style={{ color: "#6E6E73" }}>{mois}</h2>
              <section className="rounded-2xl overflow-hidden" style={{ background: "#FFF", border: "1px solid rgba(0,0,0,0.08)" }}>
                {items.map((m, i) => (
                  <div key={m.id} style={{ borderTop: i > 0 ? "1px solid #E5E5EA" : "none" }}>
                    <Passage m={m} objectifFallback={objectif} />
                  </div>
                ))}
              </section>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

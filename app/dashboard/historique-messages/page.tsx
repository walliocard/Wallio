"use client";

import { useEffect, useState } from "react";
import BackButton from "@/components/dashboard/BackButton";
import { useAuth } from "@/lib/auth-context";
import { getAuth } from "firebase/auth";

interface Msg {
  id: string;
  titre: string;
  message: string;
  segment: string;
  destinataires: number;
  date: string | null;
}

const SEG_LABEL: Record<string, string> = { tous: "Tous", actifs: "Actifs", inactifs: "Inactifs", manuel: "Sélection" };

export default function HistoriqueMessagesPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    getAuth().currentUser?.getIdToken().then(token =>
      fetch("/api/notify/history", { headers: { Authorization: `Bearer ${token}` } })
        .then(r => r.json())
        .then(d => { setItems(Array.isArray(d.items) ? d.items : []); setLoading(false); })
        .catch(() => setLoading(false))
    );
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="px-5 md:px-8 pb-36 md:pb-10 max-w-3xl" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 16px)" }}>
      <div className="flex items-center gap-3 mb-5">
        <BackButton href="/dashboard/plus" />
        <h1 className="flex-1 text-[32px] font-bold tracking-[-1px]" style={{ color: "var(--fg)" }}>Messages envoyés</h1>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div style={{ width: 28, height: 28, borderRadius: "50%", border: "3px solid var(--border)", borderTopColor: "var(--accent)", animation: "spin 0.8s linear infinite" }} />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl p-6 text-center" style={{ background: "var(--glass-bg)", border: "1px solid var(--border)" }}>
          <p className="text-[14px] font-semibold" style={{ color: "var(--fg)", marginBottom: 4 }}>Aucun message envoyé</p>
          <p className="text-[13px]" style={{ color: "var(--fg-tertiary)" }}>Les messages que vous envoyez depuis l&apos;onglet Messages apparaîtront ici.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map(m => {
            const d = m.date ? new Date(m.date) : null;
            const dateStr = d ? `${d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })} · ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "";
            return (
              <div key={m.id} className="rounded-2xl p-4" style={{ background: "var(--glass-bg)", border: "1px solid var(--border)" }}>
                <div className="flex justify-between items-baseline gap-3 mb-1.5">
                  <p className="text-[14px] font-semibold truncate" style={{ color: "var(--fg)" }}>{m.titre}</p>
                  <span className="text-[11px] flex-shrink-0" style={{ color: "var(--fg-tertiary)", fontVariantNumeric: "tabular-nums" }}>{dateStr}</span>
                </div>
                <p className="text-[13px]" style={{ color: "var(--fg-secondary)", lineHeight: 1.5 }}>{m.message}</p>
                <p className="text-[11px] mt-2.5" style={{ color: "var(--fg-tertiary)" }}>
                  {SEG_LABEL[m.segment] || "Tous"} · {m.destinataires} destinataire{m.destinataires > 1 ? "s" : ""}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

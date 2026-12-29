"use client";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { collection, onSnapshot, query, where, getCountFromServer, orderBy, limit, Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import WallioLogo from "@/components/WallioLogo";
import AdminLocationMap from "@/components/AdminLocationMap";
import { drawPrintCard, drawPrintCardQROnly, drawPrintCardNFCOnly } from "@/lib/print-card-draw";
import { registerFcmToken } from "@/lib/fcm";

type AboType = "mensuel" | "6mois" | "annuel";
type Paiement = { date: number; type: AboType; montant: number };

type Marchand = {
  id: string; nom: string; email: string; actif: boolean;
  date_inscription?: { seconds: number }; nfc_id?: string;
  logo_url?: string; couleur_principale?: string; couleur_secondaire?: string;
  apple_bg_color?: string | null;
  comptoir_couleur?: "lavande" | "marchand" | "custom";
  comptoir_couleur_hex?: string;
  is_test?: boolean;
  abonnement_statut?: "actif" | "en_attente" | "suspendu";
  abonnement_type?: AboType;
  abonnement_debut?: number;
  abonnement_fin?: number;
  abonnement_paiements?: Paiement[];
  ville?: string;
  pays?: string;
  telephone?: string;
  equipe_actif?: boolean;
  code_etablissement?: string;
  maps_url?: string;
  latitude?: number | null;
  longitude?: number | null;
};

const VILLES_ADMIN: Record<string, string[]> = {
  Maroc: ["Agadir","Béni Mellal","Casablanca","El Jadida","Fès","Kénitra","Khouribga","Laâyoune","Marrakech","Meknès","Mohammedia","Nador","Oujda","Rabat","Safi","Salé","Settat","Tanger","Tétouan"],
  Roumanie: ["București","Cluj-Napoca","Timișoara","Iași","Arad"],
  France: ["Paris","Lyon","Marseille","Lille","Toulouse"],
  Espagne: ["Madrid","Barcelona","Valencia","Sevilla","Málaga"],
};

function slugify(str: string) {
  return str.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}
function genNfcId(nom: string) {
  return `${slugify(nom) || "marchand"}-${Math.random().toString(36).substring(2, 7)}`;
}
function formatDate(ts?: { seconds: number }) {
  if (!ts) return "—";
  return new Date(ts.seconds * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}
function formatDateSec(sec?: number) {
  if (!sec) return "—";
  return new Date(sec * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}
function calcAbonnementFin(debutSec: number, type: AboType): number {
  const d = new Date(debutSec * 1000);
  if (type === "mensuel") d.setMonth(d.getMonth() + 1);
  else if (type === "6mois") d.setMonth(d.getMonth() + 6);
  else d.setFullYear(d.getFullYear() + 1);
  return Math.floor(d.getTime() / 1000);
}
function getAboStatus(fin?: number): "actif" | "bientot" | "expire" | "aucun" {
  if (!fin) return "aucun";
  const ms = fin * 1000 - Date.now();
  if (ms < 0) return "expire";
  if (ms < 15 * 86400000) return "bientot";
  return "actif";
}
function daysLeft(fin?: number): number {
  if (!fin) return 0;
  return Math.ceil((fin * 1000 - Date.now()) / 86400000);
}
function getMontant(type: AboType): number {
  return type === "6mois" ? 1799 : type === "annuel" ? 2999 : 349;
}
function prixParFormule(type: AboType, devise: string): string {
  if (devise === "DH") return type === "6mois" ? "1 799" : type === "annuel" ? "2 999" : "349";
  if (devise === "€")  return type === "6mois" ? "259"   : type === "annuel" ? "399"   : "54";
  return type === "6mois" ? "1 299" : type === "annuel" ? "1 999" : "249"; // RON
}
const ABO_LABELS: Record<AboType, string> = { mensuel: "Mensuel", "6mois": "6 mois", annuel: "Annuel" };
const ABO_COLORS = {
  actif:  { bg: "rgba(52,199,89,0.10)",   fg: "#1C7A37",  label: "Actif" },
  bientot:{ bg: "rgba(255,159,10,0.12)",  fg: "#7A4A00",  label: "Expire bientôt" },
  expire: { bg: "rgba(255,59,48,0.10)",   fg: "#C0392B",  label: "Expiré" },
  aucun:  { bg: "rgba(0,0,0,0.05)",       fg: "#6E6E73",  label: "Aucun" },
};

// ── Palette (toujours clair) ─────────────────────────────────────────────────
const DANGER  = "#FF3B30";
const WARNING = "#FF9F0A";

const T = {
  bg: "#F5F5F7", surf: "rgba(255,255,255,0.72)", surfCard: "#FFFFFF", surfForm: "#F5F5F7",
  surfInput: "rgba(255,255,255,0.80)", label: "#111113", sec: "#6E6E73", tert: "#A1A1A6",
  border: "rgba(0,0,0,0.07)", borderInput: "rgba(0,0,0,0.10)",
  blur: "blur(28px) saturate(150%)", shadow: "0 2px 12px rgba(0,0,0,0.05), 0 1px 3px rgba(0,0,0,0.04)",
  shadowModal: "0 8px 40px rgba(0,0,0,0.12), 0 2px 8px rgba(0,0,0,0.06)",
  overlay: "rgba(0,0,0,0.18)",
  btnBg: "#111113", btnFg: "#FFFFFF",
  btnSecBg: "rgba(255,255,255,0.72)", btnSecBorder: "rgba(0,0,0,0.10)", btnSecFg: "#6E6E73",
  actifFg: "#1C7A37", actifDot: "#34C759", inactifFg: "#A1A1A6", inactifDot: "rgba(0,0,0,0.15)",
  paidBg: "rgba(52,199,89,0.10)", paidFg: "#1C7A37",
  waitBg: "rgba(255,159,10,0.10)", waitFg: "#7A4A00",
  nfcBg: "rgba(0,190,95,0.10)", nfcFg: "#1C7A37",
  drawerBg: "rgba(245,245,247,0.95)", drawerBlur: "blur(40px) saturate(160%)",
  drawerBorder: "rgba(0,0,0,0.07)", drawerShadow: "-4px 0 24px rgba(0,0,0,0.06)",
  tabsBg: "rgba(0,0,0,0.05)", tabActiveBg: "#FFFFFF", tabActiveFg: "#111113", tabInactiveFg: "#6E6E73",
  rowHover: "rgba(0,0,0,0.015)", sep: "rgba(0,0,0,0.07)",
  closeBtn: "rgba(0,0,0,0.06)", inputFocus: "rgba(0,0,0,0.20)",
};

export default function AdminPage() {
  const [marchands, setMarchands] = useState<Marchand[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Marchand | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [generatingNfc, setGeneratingNfc] = useState(false);
  const [updatingAbo, setUpdatingAbo] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloadingCard, setDownloadingCard] = useState(false);
  const [downloadingQR, setDownloadingQR] = useState(false);
  const [downloadingNFC, setDownloadingNFC] = useState(false);
  const [downloadingIns, setDownloadingIns] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [createNom, setCreateNom] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createTel, setCreateTel] = useState("");
  const [createPays, setCreatePays] = useState("Maroc");
  const [createVille, setCreateVille] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [tab, setTab] = useState<"marchands" | "comptabilite" | "documents" | "clients">("marchands");
  const [docType, setDocType] = useState<"contrat" | "facture">("contrat");
  type ClientEntry = { id: string; prenom: string; nom: string; telephone: string; marchand_id: string; date_inscription?: { seconds: number }; derniere_visite?: { seconds: number }; tampons: number };
  const [allClients, setAllClients] = useState<ClientEntry[]>([]);
  const [clientsLoaded, setClientsLoaded] = useState(false);
  const [clientSearch, setClientSearch] = useState("");
  const [newClientNotifs, setNewClientNotifs] = useState<{ prenom: string; nom: string; marchandNom: string }[]>([]);
  const touchStartY = useRef(0);
  const touchStartedInTabBar = useRef(false);
  const tabBarRef = useRef<HTMLDivElement>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | "unsupported">("default");
  // ── Facture ──
  const [faMarchandId, setFaMarchandId] = useState("");
  const [faRef,    setFaRef]    = useState(() => `FAC-${new Date().getFullYear()}-${Math.floor(1000+Math.random()*9000)}`);
  const [faDate,   setFaDate]   = useState(() => new Date().toISOString().slice(0,10));
  const [faEcheance, setFaEcheance] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0,10); });
  const [faType,   setFaType]   = useState<AboType>("mensuel");
  const [faPrix,   setFaPrix]   = useState("349");
  const [faDevise, setFaDevise] = useState("DH");
  const [faNom,    setFaNom]    = useState("");
  const [faEmail,  setFaEmail]  = useState("");
  const [faAdresse,setFaAdresse]= useState("");
  const [faPays,   setFaPays]   = useState("Maroc");
  const [faPaiement, setFaPaiement] = useState<"virement"|"especes"|"cheque">("virement");
  const [faStatut, setFaStatut] = useState<"emise"|"payee">("emise");
  const [faRemise, setFaRemise] = useState("");
  const [faRemiseLabel, setFaRemiseLabel] = useState("");
  // ── Contrat ──
  const [ctMarchandId, setCtMarchandId] = useState("");
  const [ctRef,    setCtRef]    = useState(() => `WAL-${new Date().getFullYear()}-${Math.floor(1000+Math.random()*9000)}`);
  const [ctDate,   setCtDate]   = useState(() => new Date().toISOString().slice(0,10));
  const [ctDebut,  setCtDebut]  = useState(() => new Date().toISOString().slice(0,10));
  const [ctType,   setCtType]   = useState<AboType>("mensuel");
  const [ctPrix,   setCtPrix]   = useState("349");
  const [ctDevise, setCtDevise] = useState("DH");
  const [ctNom,    setCtNom]    = useState("");
  const [ctEmail,  setCtEmail]  = useState("");
  const [ctAdresse,setCtAdresse]= useState("");
  const [ctPays,   setCtPays]   = useState("Maroc");
  const [downloadingDoc, setDownloadingDoc] = useState(false);
  const [drawerClientCount, setDrawerClientCount] = useState<number | null>(null);
  const [clientCounts, setClientCounts] = useState<Record<string, number>>({});
  const [showPaiement, setShowPaiement] = useState<Marchand | null>(null);
  const [paiementType, setPaiementType] = useState<AboType>("mensuel");
  const [paiementDebut, setPaiementDebut] = useState("");
  const [savingPaiement, setSavingPaiement] = useState(false);
  const [page, setPage] = useState(0);
  const [locPays, setLocPays] = useState("Maroc");
  const [locVille, setLocVille] = useState("");
  const [locTel, setLocTel] = useState("");
  const [locMaps, setLocMaps] = useState("");
  const [locLat, setLocLat] = useState("");
  const [locLng, setLocLng] = useState("");
  const [geoMsg, setGeoMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [recalcing, setRecalcing] = useState(false);
  const [savingLoc, setSavingLoc] = useState(false);
  const [cardFormat, setCardFormat] = useState<"A5" | "A6">("A5");
  const router = useRouter();

  useEffect(() => {
    let unsub: (() => void) | null = null;
    let timeout: ReturnType<typeof setTimeout>;
    async function init() {
      const res = await fetch("/api/admin/check");
      if (!res.ok) { router.push("/admin/login"); return; }
      // Notifs : enregistrer le token si déjà accordé, sinon afficher le bouton
      try {
        if (!("Notification" in window)) { setNotifPerm("unsupported"); }
        else if (Notification.permission === "granted") {
          setNotifPerm("granted");
          const token = await registerFcmToken();
          if (token) fetch("/api/admin/register-token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fcm_token: token }) }).catch(() => {});
        } else {
          setNotifPerm(Notification.permission);
        }
      } catch { setNotifPerm("unsupported"); }
      timeout = setTimeout(() => setLoadError(true), 15000);
      unsub = onSnapshot(collection(db, "marchands"), snap => {
        clearTimeout(timeout);
        const all = snap.docs.map(d => ({ id: d.id, nom: "", email: "", actif: false, ...d.data() } as Marchand));
        all.sort((a, b) => (b.date_inscription?.seconds ?? 0) - (a.date_inscription?.seconds ?? 0));
        setMarchands(all);
        setLoading(false);
        Promise.all(all.map(async m => {
          try {
            const snap2 = await getCountFromServer(query(collection(db, "clients"), where("marchand_id", "==", m.id)));
            return [m.id, snap2.data().count] as const;
          } catch { return [m.id, 0] as const; }
        })).then(results => setClientCounts(Object.fromEntries(results)));
      }, err => {
        clearTimeout(timeout);
        console.error("[Admin] Firestore error:", err.code, err.message);
        setLoadError(true);
      });
    }
    init();
    // Listener nouveaux clients — seulement ceux créés après l'ouverture de l'admin
    const mountTs = Timestamp.now();
    const unsubClients = onSnapshot(
      query(collection(db, "clients"), where("date_inscription", ">=", mountTs)),
      snap => {
        snap.docChanges().forEach(change => {
          if (change.type !== "added") return;
          const d = change.doc.data();
          setNewClientNotifs(prev => [...prev, {
            prenom: d.prenom || "",
            nom: d.nom || "",
            marchandNom: "",
          }]);
          // Résoudre le nom du marchand
          import("firebase/firestore").then(({ getDoc, doc: firestoreDoc }) =>
            getDoc(firestoreDoc(db, "marchands", d.marchand_id)).then(ms => {
              const nomMarchand = ms.exists() ? (ms.data().nom as string || d.marchand_id) : d.marchand_id;
              setNewClientNotifs(prev => prev.map((n, i) =>
                i === prev.length - 1 && n.marchandNom === "" ? { ...n, marchandNom: nomMarchand } : n
              ));
            })
          ).catch(() => {});
        });
      }
    );
    return () => { unsub?.(); unsubClients(); clearTimeout(timeout); };
  }, [router]);

  useEffect(() => {
    if (tab !== "clients" || clientsLoaded) return;
    const q = query(collection(db, "clients"), orderBy("date_inscription", "desc"), limit(500));
    onSnapshot(q, snap => {
      const rows = snap.docs.map(d => ({
        id: d.id,
        prenom: d.data().prenom || "",
        nom: d.data().nom || "",
        telephone: d.data().telephone || "",
        marchand_id: d.data().marchand_id || "",
        date_inscription: d.data().date_inscription,
        derniere_visite: d.data().derniere_visite,
        tampons: d.data().tampons ?? 0,
      }));
      rows.sort((a, b) => (b.derniere_visite?.seconds ?? 0) - (a.derniere_visite?.seconds ?? 0));
      setAllClients(rows);
      setClientsLoaded(true);
    });
  }, [tab, clientsLoaded]);

  async function adminPatch(marchandId: string, fields: Record<string, unknown>) {
    const res = await fetch("/api/admin/update-marchand", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ marchandId, fields }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
    return res.json().catch(() => ({})) as Promise<{ geo?: { lat: number; lng: number } | null; geoError?: string }>;
  }
  async function adminDelete(marchandId: string) {
    const res = await fetch("/api/admin/update-marchand", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ marchandId }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  }
  async function toggleActif(m: Marchand) {
    const newActif = !m.actif;
    const updated = { ...m, actif: newActif };
    setMarchands(prev => prev.map(x => x.id === m.id ? updated : x));
    if (selected?.id === m.id) setSelected(updated);
    setToggling(m.id);
    try { await adminPatch(m.id, { actif: newActif }); }
    catch { setMarchands(prev => prev.map(x => x.id === m.id ? m : x)); if (selected?.id === m.id) setSelected(m); }
    setToggling(null);
  }
  async function supprimerMarchand(id: string) {
    setDeleting(id);
    setMarchands(prev => prev.filter(m => m.id !== id));
    if (selected?.id === id) setSelected(null);
    setConfirmDelete(null);
    try { await adminDelete(id); }
    catch (e) { alert(`Erreur : ${e instanceof Error ? e.message : e}`); }
    setDeleting(null);
  }
  async function genererNfc(m: Marchand) {
    setGeneratingNfc(true);
    const nfc_id = genNfcId(m.nom);
    const updated = { ...m, nfc_id };
    setMarchands(prev => prev.map(x => x.id === m.id ? updated : x));
    setSelected(updated);
    try { await adminPatch(m.id, { nfc_id }); }
    catch { setMarchands(prev => prev.map(x => x.id === m.id ? m : x)); setSelected(m); }
    setGeneratingNfc(false);
  }
  async function openDrawer(m: Marchand) {
    setSelected(m);
    setLocPays(m.pays || "Maroc");
    setLocVille(m.ville || "");
    setLocTel(m.telephone || "");
    setLocMaps((m as Record<string, unknown>).maps_url as string || "");
    setLocLat(m.latitude != null ? String(m.latitude) : "");
    setLocLng(m.longitude != null ? String(m.longitude) : "");
    setGeoMsg(null);
    setDrawerClientCount(null);
    try {
      const snap = await getCountFromServer(query(collection(db, "clients"), where("marchand_id", "==", m.id)));
      setDrawerClientCount(snap.data().count);
    } catch { /* silent */ }
  }
  async function saveLocalisation() {
    if (!selected) return;
    setSavingLoc(true);
    setGeoMsg(null);
    const updated = { ...selected, pays: locPays, ville: locVille, telephone: locTel || undefined };
    setMarchands(prev => prev.map(x => x.id === selected.id ? updated : x));
    setSelected(updated);
    try {
      const r = await adminPatch(selected.id, { pays: locPays, ville: locVille, telephone: locTel || null, maps_url: locMaps || null });
      if (r?.geo) {
        setLocLat(String(r.geo.lat));
        setLocLng(String(r.geo.lng));
        const geoUpdated = { ...updated, latitude: r.geo.lat, longitude: r.geo.lng };
        setMarchands(prev => prev.map(x => x.id === selected.id ? geoUpdated : x));
        setSelected(geoUpdated);
        setGeoMsg({ ok: true, text: `Coordonnées trouvées : ${r.geo.lat.toFixed(5)}, ${r.geo.lng.toFixed(5)}` });
      } else if (r?.geoError) {
        setGeoMsg({ ok: false, text: r.geoError + " Saisissez-les à la main ci-dessous." });
      } else if (!locMaps) {
        setLocLat(""); setLocLng("");
      }
    }
    catch { setMarchands(prev => prev.map(x => x.id === selected.id ? selected : x)); setSelected(selected); }
    setSavingLoc(false);
  }
  async function saveCoordsManuelles() {
    if (!selected) return;
    const lat = parseFloat(locLat), lng = parseFloat(locLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) { setGeoMsg({ ok: false, text: "Latitude/longitude invalides." }); return; }
    setSavingLoc(true);
    const updated = { ...selected, latitude: lat, longitude: lng };
    setMarchands(prev => prev.map(x => x.id === selected.id ? updated : x));
    setSelected(updated);
    try { await adminPatch(selected.id, { latitude: lat, longitude: lng }); setGeoMsg({ ok: true, text: "Coordonnées enregistrées." }); }
    catch { setMarchands(prev => prev.map(x => x.id === selected.id ? selected : x)); setSelected(selected); }
    setSavingLoc(false);
  }
  async function recalcGeoTous() {
    if (recalcing) return;
    setRecalcing(true);
    try {
      const res = await fetch("/api/admin/recalc-geo", { method: "POST" });
      const d = await res.json();
      if (d.failed?.length) {
        alert(`Recalcul terminé : ${d.updated} mis à jour.\n\nÉchecs (${d.failed.length}) :\n` + d.failed.map((f: { nom: string }) => "· " + f.nom).join("\n"));
      } else {
        alert(`Recalcul terminé : ${d.updated} commerçant(s) mis à jour, aucun échec.`);
      }
    } catch { alert("Erreur pendant le recalcul."); }
    setRecalcing(false);
  }
  function openPaiementModal(m: Marchand) {
    let debutDefault = new Date();
    if (m.abonnement_fin && m.abonnement_fin * 1000 > Date.now()) {
      debutDefault = new Date(m.abonnement_fin * 1000);
    }
    setPaiementDebut(debutDefault.toISOString().slice(0, 10));
    setPaiementType(m.abonnement_type || "mensuel");
    setShowPaiement(m);
  }
  async function confirmerPaiement() {
    if (!showPaiement || !paiementDebut) return;
    setSavingPaiement(true);
    const debutSec = Math.floor(new Date(paiementDebut + "T00:00:00").getTime() / 1000);
    const finSec = calcAbonnementFin(debutSec, paiementType);
    const newPaiement: Paiement = { date: Math.floor(Date.now() / 1000), type: paiementType, montant: getMontant(paiementType) };
    const paiements = [...(showPaiement.abonnement_paiements || []), newPaiement];
    const updated = { ...showPaiement, abonnement_type: paiementType, abonnement_debut: debutSec, abonnement_fin: finSec, abonnement_paiements: paiements, abonnement_statut: "actif" as const };
    setMarchands(prev => prev.map(x => x.id === showPaiement.id ? updated : x));
    if (selected?.id === showPaiement.id) setSelected(updated);
    try {
      await adminPatch(showPaiement.id, { abonnement_type: paiementType, abonnement_debut: debutSec, abonnement_fin: finSec, abonnement_paiements: paiements, abonnement_statut: "actif" });
    } catch {
      setMarchands(prev => prev.map(x => x.id === showPaiement.id ? showPaiement : x));
      if (selected?.id === showPaiement.id) setSelected(showPaiement);
    }
    setShowPaiement(null);
    setSavingPaiement(false);
  }
  async function toggleAbonnement(m: Marchand) {
    setUpdatingAbo(true);
    const newStatut: Marchand["abonnement_statut"] = m.abonnement_statut === "actif" ? "en_attente" : "actif";
    const updated = { ...m, abonnement_statut: newStatut };
    setMarchands(prev => prev.map(x => x.id === m.id ? updated : x));
    setSelected(updated);
    try { await adminPatch(m.id, { abonnement_statut: newStatut }); }
    catch { setMarchands(prev => prev.map(x => x.id === m.id ? m : x)); setSelected(m); }
    setUpdatingAbo(false);
  }
  // iOS Safari ignore l'attribut download sur les blob/data URLs — ouvrir dans un nouvel onglet à la place
  function iosWin() {
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return ios ? window.open("", "_blank") : null;
  }
  function triggerDownload(win: Window | null, dataUri: string, filename: string) {
    if (win) {
      if (dataUri.startsWith("data:image")) {
        win.document.write(`<!DOCTYPE html><html><body style="margin:0;background:#1c1c1e;display:flex;align-items:center;justify-content:center;min-height:100vh"><img src="${dataUri}" style="max-width:100%;height:auto"></body></html>`);
        win.document.close();
      } else {
        win.location.href = dataUri;
      }
    } else {
      const a = document.createElement("a");
      a.download = filename; a.href = dataUri;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    }
  }

  // Options de personnalisation carte comptoir (admin only).
  // Logo + nom toujours ; couleur marchand seulement si le réglage = "marchand" (défaut = lavande).
  // Couleur de la carte de fidélité du marchand = fond de sa carte Wallet (apple_bg_color),
  // pas couleur_principale (souvent le bleu par défaut).
  const couleurMarchand = (m: Marchand) => m.apple_bg_color || m.couleur_principale || null;
  function comptoirOpts(m: Marchand) {
    return {
      couleur: m.comptoir_couleur === "marchand" ? couleurMarchand(m)
        : m.comptoir_couleur === "custom" ? (m.comptoir_couleur_hex || null)
        : null,
      logoUrl: m.logo_url,
      nom: m.nom,
    };
  }
  async function setComptoirCouleur(m: Marchand, mode: "lavande" | "marchand" | "custom") {
    const updated = { ...m, comptoir_couleur: mode };
    setMarchands(prev => prev.map(x => x.id === m.id ? updated : x));
    if (selected?.id === m.id) setSelected(updated);
    try { await adminPatch(m.id, { comptoir_couleur: mode }); }
    catch { setMarchands(prev => prev.map(x => x.id === m.id ? m : x)); if (selected?.id === m.id) setSelected(m); }
  }
  async function setComptoirHex(m: Marchand, hex: string) {
    const updated = { ...m, comptoir_couleur: "custom" as const, comptoir_couleur_hex: hex };
    setMarchands(prev => prev.map(x => x.id === m.id ? updated : x));
    if (selected?.id === m.id) setSelected(updated);
    try { await adminPatch(m.id, { comptoir_couleur: "custom", comptoir_couleur_hex: hex }); }
    catch { setMarchands(prev => prev.map(x => x.id === m.id ? m : x)); if (selected?.id === m.id) setSelected(m); }
  }

  async function telechargerCarte(m: Marchand) {
    if (!m.nfc_id) return;
    setDownloadingCard(true);
    const win = iosWin();
    const canvas = document.createElement("canvas");
    const lang = ((m as Record<string, unknown>).langue as "fr" | "ro" | "es") || "fr";
    const scale = cardFormat === "A6" ? 2.1 : 3;
    await drawPrintCard(canvas, `https://app.walliocard.com/nfc/${m.nfc_id}`, scale, lang, false, comptoirOpts(m));
    const fn = `wallio-carte-${cardFormat.toLowerCase()}-${slugify(m.nom || m.id)}.png`;
    triggerDownload(win, canvas.toDataURL("image/png"), fn);
    setDownloadingCard(false);
  }
  async function telechargerCarteQR(m: Marchand) {
    setDownloadingQR(true);
    const win = iosWin();
    const canvas = document.createElement("canvas");
    const lang = ((m as Record<string, unknown>).langue as "fr" | "ro" | "es") || "fr";
    const url = m.nfc_id ? `https://app.walliocard.com/nfc/${m.nfc_id}` : "https://app.walliocard.com";
    const scale = cardFormat === "A6" ? 2.1 : 3;
    await drawPrintCardQROnly(canvas, url, scale, lang, false, comptoirOpts(m));
    const fn = `wallio-qr-${cardFormat.toLowerCase()}-${slugify(m.nom || m.id)}.png`;
    triggerDownload(win, canvas.toDataURL("image/png"), fn);
    setDownloadingQR(false);
  }
  async function telechargerCarteNFC(m: Marchand) {
    setDownloadingNFC(true);
    const win = iosWin();
    const canvas = document.createElement("canvas");
    const lang = ((m as Record<string, unknown>).langue as "fr" | "ro" | "es") || "fr";
    const scale = cardFormat === "A6" ? 2.1 : 3;
    await drawPrintCardNFCOnly(canvas, scale, lang, comptoirOpts(m));
    const fn = `wallio-nfc-${cardFormat.toLowerCase()}-${slugify(m.nom || m.id)}.png`;
    triggerDownload(win, canvas.toDataURL("image/png"), fn);
    setDownloadingNFC(false);
  }
  async function telechargerCarteInscription(m: Marchand) {
    if (!m.nfc_id) return;
    setDownloadingIns(true);
    const win = iosWin();
    const canvas = document.createElement("canvas");
    const lang = ((m as Record<string, unknown>).langue as "fr" | "ro" | "es") || "fr";
    const scale = cardFormat === "A6" ? 2.1 : 3;
    await drawPrintCard(canvas, `https://app.walliocard.com/cartes/${m.nfc_id}`, scale, lang, true, comptoirOpts(m));
    const fn = `wallio-carte-inscription-${cardFormat.toLowerCase()}-${slugify(m.nom || m.id)}.png`;
    triggerDownload(win, canvas.toDataURL("image/png"), fn);
    setDownloadingIns(false);
  }
  async function telechargerQRInscription(m: Marchand) {
    if (!m.nfc_id) return;
    setDownloadingIns(true);
    const win = iosWin();
    const canvas = document.createElement("canvas");
    const lang = ((m as Record<string, unknown>).langue as "fr" | "ro" | "es") || "fr";
    await drawPrintCardQROnly(canvas, `https://app.walliocard.com/cartes/${m.nfc_id}`, 2.1, lang, true, comptoirOpts(m));
    const fn = `wallio-qr-inscription-a6-${slugify(m.nom || m.id)}.png`;
    triggerDownload(win, canvas.toDataURL("image/png"), fn);
    setDownloadingIns(false);
  }
  async function creerMarchand() {
    if (!createNom || !createEmail || !createPassword || !createVille) return;
    setCreating(true); setCreateError("");
    const res = await fetch("/api/admin/create-marchand", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nom: createNom, email: createEmail, password: createPassword, telephone: createTel || null, pays: createPays, ville: createVille }) });
    const data = await res.json();
    if (!res.ok) { setCreateError(data.error || "Erreur"); setCreating(false); return; }
    setShowCreate(false); setCreateNom(""); setCreateEmail(""); setCreatePassword(""); setCreateTel(""); setCreatePays("Maroc"); setCreateVille(""); setCreating(false);
    const { getDoc, doc } = await import("firebase/firestore");
    const snap = await getDoc(doc((await import("@/lib/firebase")).db, "marchands", data.uid));
    if (snap.exists()) setSelected({ id: snap.id, nom: "", email: "", actif: false, ...snap.data() } as Marchand);
  }
  async function copierNfc(nfc_id: string) {
    await navigator.clipboard.writeText(`https://app.walliocard.com/nfc/${nfc_id}`);
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  }
  async function logout() { await fetch("/api/admin/logout", { method: "POST" }); router.push("/admin/login"); }

  async function activerNotifs() {
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      if (perm === "granted") {
        const token = await registerFcmToken();
        if (token) {
          fetch("/api/admin/register-token", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fcm_token: token }),
          }).catch(() => {});
        }
      }
    } catch { /* non supporté */ }
  }

  function chargerMarchandContrat(id: string) {
    const m = marchands.find(x => x.id === id);
    if (!m) return;
    setCtMarchandId(id);
    setCtNom(m.nom || "");
    setCtEmail(m.email || "");
    setCtAdresse(`${m.ville || ""}${m.pays ? `, ${m.pays}` : ""}`);
    setCtPays(m.pays || "Maroc");
    setCtType(m.abonnement_type || "mensuel");
    const devise = m.pays === "Maroc" ? "DH" : "€";
    setCtDevise(devise);
    const prix = m.pays === "Maroc"
      ? (m.abonnement_type === "6mois" ? "1 799" : m.abonnement_type === "annuel" ? "2 999" : "349")
      : (m.abonnement_type === "6mois" ? "259" : m.abonnement_type === "annuel" ? "399" : "54");
    setCtPrix(prix);
  }

  function calcFin(debut: string, type: AboType): string {
    const d = new Date(debut + "T12:00:00");
    if (type === "mensuel") d.setMonth(d.getMonth() + 1);
    else if (type === "6mois") d.setMonth(d.getMonth() + 6);
    else d.setFullYear(d.getFullYear() + 1);
    d.setDate(d.getDate() - 1);
    return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  }

  async function downloadPDF(html: string, filename: string) {
    const win = iosWin();
    const { default: jsPDF } = await import("jspdf");
    const { default: html2canvas } = await import("html2canvas");
    const parsed = new DOMParser().parseFromString(html, "text/html");
    const wrap = document.createElement("div");
    wrap.style.cssText = "position:fixed;left:-9999px;top:0;width:820px;background:#F5F5F7;z-index:-1;";
    const style = document.createElement("style");
    style.textContent = Array.from(parsed.head.querySelectorAll("style")).map((s) => s.textContent).join("\n");
    wrap.appendChild(style);
    const body = document.createElement("div");
    body.innerHTML = parsed.body.innerHTML;
    body.querySelector(".actions")?.remove();
    wrap.appendChild(body);
    document.body.appendChild(wrap);
    try {
      const canvas = await html2canvas(wrap, { scale: 2, useCORS: true, backgroundColor: "#F5F5F7", logging: false });
      const A4W = 210, A4H = 297;
      const pdf = new jsPDF("p", "mm", "a4");
      const pxPerMM = canvas.width / A4W;
      const pageHpx = A4H * pxPerMM;
      let y = 0, page = 0;
      while (y < canvas.height) {
        if (page > 0) pdf.addPage();
        const sliceH = Math.min(pageHpx, canvas.height - y);
        const pc = document.createElement("canvas");
        pc.width = canvas.width; pc.height = pageHpx;
        const ctx = pc.getContext("2d")!;
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, pc.width, pc.height);
        ctx.drawImage(canvas, 0, y, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
        pdf.addImage(pc.toDataURL("image/jpeg", 0.93), "JPEG", 0, 0, A4W, A4H);
        y += pageHpx; page++;
      }
      triggerDownload(win, pdf.output("bloburl") as unknown as string, `${filename}.pdf`);
    } finally {
      document.body.removeChild(wrap);
    }
  }

  async function telechargerContrat() {
    const dureeLabel = ctType === "6mois" ? "6 mois" : ctType === "annuel" ? "1 an" : "1 mois";
    const dateFin = calcFin(ctDebut, ctType);
    const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Contrat Wallio — ${ctNom}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #1D1D1F; line-height: 1.75; font-size: 13.5px; background: #F5F5F7; }
  .actions { position: sticky; top: 0; z-index: 10; background: rgba(255,255,255,0.92); backdrop-filter: blur(12px); border-bottom: 1px solid #E5E5EA; padding: 12px 24px; display: flex; gap: 10px; align-items: center; }
  .actions button { padding: 8px 18px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; border: none; }
  .btn-back { background: #F2F2F7; color: #1D1D1F; }
  .btn-pdf { background: #007AFF; color: white; }
  .doc { max-width: 800px; margin: 32px auto; background: white; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08); }
  .accent-bar { height: 4px; background: linear-gradient(90deg, #007AFF, #8B5CF6); }
  .doc-inner { padding: 52px 64px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 40px; padding-bottom: 28px; border-bottom: 1px solid #E5E5EA; }
  .brand-name { font-size: 20px; font-weight: 800; letter-spacing: -0.5px; color: #007AFF; }
  .brand-sub { font-size: 11px; color: #AEAEB2; margin-top: 3px; }
  .doc-title { text-align: right; }
  .doc-title h1 { font-size: 18px; font-weight: 700; color: #1D1D1F; letter-spacing: -0.3px; }
  .doc-title .meta { font-size: 11px; color: #6E6E73; margin-top: 6px; line-height: 1.9; }
  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 0; margin-bottom: 36px; border: 1px solid #E5E5EA; border-radius: 12px; overflow: hidden; }
  .partie { padding: 20px 24px; }
  .partie:first-child { border-right: 1px solid #E5E5EA; }
  .partie h3 { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #007AFF; margin-bottom: 10px; }
  .partie p { font-size: 13px; line-height: 1.7; color: #3A3A3C; }
  .article { margin-bottom: 28px; }
  .article h2 { font-size: 13px; font-weight: 700; color: #1D1D1F; margin-bottom: 10px; padding-bottom: 6px; border-bottom: 1px solid #F2F2F7; display: flex; align-items: center; gap: 8px; }
  .article h2::before { content: ""; display: inline-block; width: 3px; height: 14px; background: #007AFF; border-radius: 2px; flex-shrink: 0; }
  .article p { color: #3A3A3C; margin-bottom: 6px; }
  .article ul { padding-left: 18px; color: #3A3A3C; }
  .article li { margin-bottom: 4px; }
  .tarif-box { background: #F2F2F7; border-radius: 10px; padding: 16px 20px; margin: 10px 0; }
  .tarif-box p { margin-bottom: 4px; }
  .signatures { margin-top: 52px; display: grid; grid-template-columns: 1fr 1fr; gap: 48px; }
  .sig-block { }
  .sig-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #6E6E73; margin-bottom: 6px; }
  .sig-name { font-size: 14px; font-weight: 600; color: #1D1D1F; margin-bottom: 48px; }
  .sig-line { border-top: 1px solid #1D1D1F; padding-top: 8px; font-size: 11px; color: #6E6E73; }
  .footer { margin-top: 48px; padding-top: 20px; border-top: 1px solid #F2F2F7; font-size: 11px; color: #AEAEB2; text-align: center; }
  @media (max-width: 620px) {
    .doc { margin: 0; border-radius: 0; }
    .doc-inner { padding: 28px 20px; }
    .header { flex-direction: column; gap: 14px; }
    .doc-title { text-align: left; }
    .parties { grid-template-columns: 1fr; }
    .partie:first-child { border-right: none; border-bottom: 1px solid #E5E5EA; }
    .signatures { grid-template-columns: 1fr; gap: 28px; }
  }
  @media print {
    .actions { display: none !important; }
    body { background: white; }
    .doc { box-shadow: none; border-radius: 0; margin: 0; }
    .doc-inner { padding: 40px 48px; }
    .accent-bar { display: none; }
  }
</style>
</head>
<body>
<div class="actions">
  <button class="btn-back" onclick="window.close()">← Fermer</button>
  <button class="btn-pdf" onclick="window.print()">Télécharger en PDF</button>
</div>
<div class="doc">
  <div class="accent-bar"></div>
  <div class="doc-inner">

    <div class="header">
      <div>
        <div class="brand-name">Wallio</div>
        <div class="brand-sub">Mohamed Karim Mejbar · Auto-entrepreneur</div>
        <div class="brand-sub">ICE 003655578000095 · IF 42798171</div>
      </div>
      <div class="doc-title">
        <h1>Contrat de service marchand</h1>
        <div class="meta">
          Réf : <strong>${ctRef}</strong><br>
          Date : ${new Date(ctDate).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}
        </div>
      </div>
    </div>

    <div class="parties">
      <div class="partie">
        <h3>Le Prestataire</h3>
        <p><strong>Mohamed Karim Mejbar</strong></p>
        <p>Auto-entrepreneur · Wallio</p>
        <p>ICE : 003655578000095</p>
        <p>IF : 42798171</p>
        <p>Sonaba, Secteur R, N°266<br>Agadir, Maroc</p>
        <p>wallio.card@gmail.com</p>
      </div>
      <div class="partie">
        <h3>Le Marchand (Client)</h3>
        <p><strong>${ctNom || "—"}</strong></p>
        <p>${ctEmail || "—"}</p>
        <p>${ctAdresse || "—"}</p>
        <p>${ctPays}</p>
      </div>
    </div>

    <div class="article">
      <h2>Article 1 — Objet</h2>
      <p>Le présent contrat définit les conditions dans lesquelles Wallio met à disposition du Marchand sa plateforme SaaS de fidélisation numérique, comprenant la création et gestion de cartes de fidélité Apple Wallet et Google Wallet, l'enregistrement des visites client par NFC et QR code, le dashboard marchand et le support technique.</p>
    </div>

    <div class="article">
      <h2>Article 2 — Durée</h2>
      <p>Le contrat prend effet le <strong>${new Date(ctDebut).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</strong> et est conclu pour une durée de <strong>${dureeLabel}</strong>, soit jusqu'au <strong>${dateFin}</strong>, renouvelable automatiquement jusqu'à résiliation par l'une des parties avec un préavis de 30 jours.</p>
    </div>

    <div class="article">
      <h2>Article 3 — Tarifs et paiement</h2>
      <div class="tarif-box">
        <p><strong>Formule :</strong> ${ABO_LABELS[ctType]}</p>
        <p><strong>Montant :</strong> ${ctPrix} ${ctDevise} par période</p>
        <p><strong>Paiement :</strong> Par virement bancaire, en avance de chaque période</p>
      </div>
      <p>Toute période entamée est due dans son intégralité. Aucun remboursement ne sera accordé en cas de résiliation anticipée. En cas de non-paiement, Wallio se réserve le droit de suspendre l'accès immédiatement.</p>
    </div>

    <div class="article">
      <h2>Article 4 — Obligations de Wallio</h2>
      <p>Wallio s'engage à mettre à disposition la plateforme avec soin et professionnalisme, à assurer la sécurité des données et à fournir un support réactif. Wallio est tenu à une obligation de moyens et non de résultat. Sa responsabilité est limitée au montant de l'abonnement mensuel du mois concerné.</p>
    </div>

    <div class="article">
      <h2>Article 5 — Obligations du Marchand</h2>
      <ul>
        <li>Fournir des informations exactes et à jour</li>
        <li>Utiliser le service conformément aux CGU et aux lois applicables</li>
        <li>Informer ses clients de la collecte de leurs données via Wallio</li>
        <li>Régler l'abonnement à l'échéance convenue</li>
        <li>Ne pas céder l'accès au service à un tiers sans accord écrit</li>
      </ul>
    </div>

    <div class="article">
      <h2>Article 6 — Propriété intellectuelle et données</h2>
      <p>La marque Wallio, le logo et le code source sont la propriété exclusive de Mohamed Karim Mejbar. Les données des clients finaux collectées via la plateforme restent la propriété du Marchand ; Wallio agit en qualité de sous-traitant au sens du RGPD.</p>
    </div>

    <div class="article">
      <h2>Article 7 — Résiliation</h2>
      <p><strong>Par le Marchand :</strong> préavis de 30 jours par email à wallio.card@gmail.com. Aucun remboursement pour la période en cours.</p>
      <p><strong>Par Wallio :</strong> résiliation immédiate sans préavis ni indemnité en cas de non-paiement, violation des CGU, usage frauduleux ou atteinte aux intérêts de Wallio.</p>
    </div>

    <div class="article">
      <h2>Article 8 — Droit applicable et juridiction</h2>
      <p>Le présent contrat est soumis au droit marocain. En cas de litige non résolu à l'amiable, le Tribunal de Commerce d'Agadir (Maroc) est seul compétent.</p>
    </div>

    <div class="article">
      <h2>Article 9 — Documents contractuels</h2>
      <p>Le présent contrat doit être lu conjointement avec les <strong>CGU</strong> et la <strong>Politique de confidentialité</strong> disponibles sur app.walliocard.com. En cas de contradiction, le présent contrat prévaut.</p>
    </div>

    <div class="signatures">
      <div class="sig-block">
        <div class="sig-label">Pour Wallio</div>
        <div class="sig-name">Mohamed Karim Mejbar</div>
        <div class="sig-line">Signature &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Date : ___________</div>
      </div>
      <div class="sig-block">
        <div class="sig-label">Pour le Marchand</div>
        <div class="sig-name">${ctNom || "_______________"}</div>
        <div class="sig-line">Signature &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Date : ___________</div>
      </div>
    </div>

    <div class="footer">
      Wallio · Mohamed Karim Mejbar · Auto-entrepreneur · ICE 003655578000095 · IF 42798171<br>
      Sonaba, Secteur R, N°266, Agadir, Maroc · wallio.card@gmail.com · app.walliocard.com
    </div>

  </div>
</div>
</body>
</html>`;

    await downloadPDF(html, `Contrat-Wallio-${ctNom || ctRef}`);
  }

  function chargerMarchandFacture(id: string) {
    const m = marchands.find(x => x.id === id);
    if (!m) return;
    setFaMarchandId(id);
    setFaNom(m.nom || "");
    setFaEmail(m.email || "");
    setFaAdresse(`${m.ville || ""}${m.pays ? `, ${m.pays}` : ""}`);
    setFaPays(m.pays || "Maroc");
    setFaType(m.abonnement_type || "mensuel");
    const devise = m.pays === "Maroc" ? "DH" : "€";
    setFaDevise(devise);
    const prix = m.pays === "Maroc"
      ? (m.abonnement_type === "6mois" ? "1 799" : m.abonnement_type === "annuel" ? "2 999" : "349")
      : (m.abonnement_type === "6mois" ? "259"   : m.abonnement_type === "annuel" ? "399"   : "54");
    setFaPrix(prix);
  }

  async function telechargerFacture() {
    const dureeLabel = faType === "6mois" ? "6 mois" : faType === "annuel" ? "1 an" : "1 mois";
    const dateFin = calcFin(faEcheance, faType);
    const paiementLabel = faPaiement === "virement" ? "Virement bancaire" : faPaiement === "especes" ? "Espèces" : "Chèque";
    const statutColor = faStatut === "payee" ? "#34C759" : "#FF9F0A";
    const statutLabel = faStatut === "payee" ? "PAYÉE" : "ÉMISE";
    const prixNum = parseFloat(faPrix.replace(/\s/g, "")) || 0;
    const remiseNum = parseFloat(faRemise.replace(/\s/g, "")) || 0;
    const totalNet = Math.max(0, prixNum - remiseNum);
    const fmt = (n: number) => n % 1 === 0 ? `${n}` : n.toFixed(2);

    const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Facture ${faRef} — ${faNom}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #1D1D1F; font-size: 13px; background: #F5F5F7; }
  .actions { position: sticky; top: 0; z-index: 10; background: rgba(255,255,255,0.92); backdrop-filter: blur(12px); border-bottom: 1px solid #E5E5EA; padding: 12px 24px; display: flex; gap: 10px; align-items: center; }
  .actions button { padding: 8px 18px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; border: none; }
  .btn-back { background: #F2F2F7; color: #1D1D1F; }
  .btn-pdf { background: #007AFF; color: white; }
  .doc { max-width: 820px; margin: 32px auto; background: white; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08); }
  .accent-bar { height: 4px; background: linear-gradient(90deg, #007AFF, #8B5CF6); }
  .doc-inner { padding: 52px 64px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 36px; }
  .brand-name { font-size: 22px; font-weight: 800; letter-spacing: -0.5px; color: #007AFF; }
  .brand-sub { font-size: 11px; color: #AEAEB2; margin-top: 3px; line-height: 1.8; }
  .facture-label { text-align: right; }
  .facture-label h1 { font-size: 30px; font-weight: 800; letter-spacing: -1px; color: #1D1D1F; }
  .facture-label .ref { font-size: 12px; color: #6E6E73; margin-top: 6px; line-height: 1.9; }
  .statut { display: inline-block; padding: 4px 12px; border-radius: 20px; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; color: ${statutColor}; background: ${faStatut === "payee" ? "rgba(52,199,89,0.10)" : "rgba(255,159,10,0.10)"}; margin-top: 8px; }
  .divider { height: 1px; background: #E5E5EA; margin: 0 0 32px; }
  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 0; margin-bottom: 36px; border: 1px solid #E5E5EA; border-radius: 12px; overflow: hidden; }
  .partie { padding: 20px 24px; }
  .partie:first-child { border-right: 1px solid #E5E5EA; }
  .partie h3 { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #007AFF; margin-bottom: 10px; }
  .partie p { font-size: 13px; line-height: 1.7; color: #3A3A3C; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 28px; border-radius: 10px; overflow: hidden; border: 1px solid #E5E5EA; }
  thead tr { background: #F2F2F7; }
  thead th { padding: 11px 16px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #6E6E73; text-align: left; }
  tbody td { padding: 16px; font-size: 13px; color: #1D1D1F; border-bottom: 1px solid #F2F2F7; }
  tbody tr:last-child td { border-bottom: none; }
  .totaux { display: flex; justify-content: flex-end; margin-bottom: 32px; }
  .totaux-inner { min-width: 280px; border: 1px solid #E5E5EA; border-radius: 10px; overflow: hidden; }
  .totaux-row { display: flex; justify-content: space-between; padding: 10px 16px; font-size: 13px; border-bottom: 1px solid #F2F2F7; }
  .totaux-row:last-child { border-bottom: none; }
  .totaux-row.total { background: #007AFF; color: white; font-size: 15px; font-weight: 700; }
  .infos-paiement { border: 1px solid #E5E5EA; border-radius: 12px; overflow: hidden; margin-bottom: 36px; }
  .infos-paiement-header { background: #F2F2F7; padding: 10px 20px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #6E6E73; }
  .infos-paiement-body { padding: 16px 20px; display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; }
  .infos-paiement-body p { font-size: 13px; line-height: 1.8; color: #3A3A3C; }
  .rib-box { grid-column: 1 / -1; background: #F9F9FB; border-radius: 8px; padding: 12px 16px; margin-top: 6px; }
  .rib-box p { font-size: 12px; line-height: 1.9; }
  .footer { font-size: 11px; color: #AEAEB2; text-align: center; padding-top: 24px; border-top: 1px solid #F2F2F7; }
  @media (max-width: 620px) {
    .doc { margin: 0; border-radius: 0; }
    .doc-inner { padding: 28px 20px; }
    .header { flex-direction: column; gap: 14px; }
    .facture-label { text-align: left; }
    .parties { grid-template-columns: 1fr; }
    .partie:first-child { border-right: none; border-bottom: 1px solid #E5E5EA; }
    .totaux { justify-content: stretch; }
    .totaux-inner { min-width: 100%; }
    .infos-paiement-body { grid-template-columns: 1fr; }
  }
  @media print {
    .actions { display: none !important; }
    body { background: white; }
    .doc { box-shadow: none; border-radius: 0; margin: 0; }
    .doc-inner { padding: 40px 48px; }
    .accent-bar { display: none; }
  }
</style>
</head>
<body>
<div class="actions">
  <button class="btn-back" onclick="window.close()">← Fermer</button>
  <button class="btn-pdf" onclick="window.print()">Télécharger en PDF</button>
</div>
<div class="doc">
  <div class="accent-bar"></div>
  <div class="doc-inner">

    <div class="header">
      <div>
        <div class="brand-name">Wallio</div>
        <div class="brand-sub">Mohamed Karim Mejbar · Auto-entrepreneur<br>ICE : 003655578000095 · IF : 42798171<br>Sonaba, Secteur R, N°266 · Agadir, Maroc<br>wallio.card@gmail.com · app.walliocard.com</div>
      </div>
      <div class="facture-label">
        <h1>FACTURE</h1>
        <div class="ref">
          N° <strong>${faRef}</strong><br>
          Date : ${new Date(faDate).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}<br>
          Début : ${new Date(faEcheance).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}
        </div>
        <span class="statut">${statutLabel}</span>
      </div>
    </div>

    <div class="divider"></div>

    <div class="parties">
      <div class="partie">
        <h3>Émetteur</h3>
        <p><strong>Mohamed Karim Mejbar</strong></p>
        <p>Auto-entrepreneur · Wallio</p>
        <p>ICE : 003655578000095</p>
        <p>IF : 42798171</p>
        <p>Sonaba, Secteur R, N°266<br>Agadir, Maroc</p>
      </div>
      <div class="partie">
        <h3>Facturé à</h3>
        <p><strong>${faNom || "—"}</strong></p>
        <p>${faEmail || "—"}</p>
        <p>${faAdresse || "—"}</p>
        <p>${faPays}</p>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th>Période</th>
          <th style="text-align:right">Qté</th>
          <th style="text-align:right">Montant HT</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <strong>Wallio — Abonnement ${ABO_LABELS[faType]}</strong><br>
            <span style="color:#6E6E73;font-size:12px;">Plateforme SaaS fidélité · Apple Wallet &amp; Google Wallet · Dashboard marchand</span>
          </td>
          <td style="color:#6E6E73">${dureeLabel}</td>
          <td style="text-align:right">1</td>
          <td style="text-align:right"><strong>${faPrix} ${faDevise}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="totaux">
      <div class="totaux-inner">
        <div class="totaux-row"><span>Sous-total HT</span><span>${faPrix} ${faDevise}</span></div>
        ${remiseNum > 0 ? `<div class="totaux-row" style="color:#FF3B30"><span>${faRemiseLabel || "Remise"}</span><span>− ${fmt(remiseNum)} ${faDevise}</span></div>` : ""}
        <div class="totaux-row"><span>TVA (auto-entrepreneur exonéré)</span><span>0,00 ${faDevise}</span></div>
        <div class="totaux-row total"><span>TOTAL TTC</span><span>${fmt(totalNet)} ${faDevise}</span></div>
      </div>
    </div>

    <div class="infos-paiement">
      <div class="infos-paiement-header">Informations de paiement</div>
      <div class="infos-paiement-body">
        <p><strong>Mode :</strong> ${paiementLabel}</p>
        <p><strong>Référence :</strong> ${faRef}</p>
        <p><strong>Début de période :</strong> ${new Date(faEcheance).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</p>
        <p><strong>Fin de période :</strong> ${dateFin}</p>
        ${faPaiement === "virement" ? `
        <div class="rib-box">
          <p><strong>Banque :</strong> Attijariwafa Bank</p>
          <p><strong>Titulaire :</strong> M. Mohamed Karim Mejbar</p>
          <p><strong>RIB :</strong> 007 010 0006682000480455 27</p>
          <p><strong>SWIFT/BIC :</strong> BCMAMAMC</p>
        </div>` : ""}
      </div>
    </div>

    <div class="footer">
      <p>Wallio · Mohamed Karim Mejbar · Auto-entrepreneur · ICE 003655578000095 · IF 42798171</p>
      <p style="margin-top:4px">Sonaba, Secteur R, N°266, Agadir, Maroc · wallio.card@gmail.com · app.walliocard.com</p>
      <p style="margin-top:8px;font-style:italic">En application de la franchise en base de TVA, la TVA n'est pas applicable.</p>
    </div>

  </div>
</div>
</body>
</html>`;

    await downloadPDF(html, `Facture-Wallio-${faNom || faRef}`);
  }

  // ── Palette active ──────────────────────────────────────────────────────────

  const G: React.CSSProperties = {
    background: T.surf,
    backdropFilter: T.blur,
    WebkitBackdropFilter: T.blur,
    border: `1px solid ${T.border}`,
    boxShadow: T.shadow,
  };
  const inputStyle: React.CSSProperties = {
    background: T.surfInput, border: `1px solid ${T.borderInput}`, color: T.label,
    borderRadius: 10, padding: "11px 14px", fontSize: 15, outline: "none", width: "100%", boxSizing: "border-box",
  };

  // Composants locaux (closure sur T)
  const Row = ({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "11px 0", borderBottom: `1px solid ${T.sep}` }}>
      <span style={{ fontSize: 14, color: T.sec }}>{label}</span>
      <span style={{ fontSize: 14, fontWeight: 500, color: valueColor || T.label }}>{value}</span>
    </div>
  );
  const SLabel = ({ children }: { children: React.ReactNode }) => (
    <p style={{ fontSize: 11, fontWeight: 600, color: T.tert, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 6, marginTop: 22 }}>{children}</p>
  );
  const Badge = ({ statut, fin }: { statut?: string; fin?: number }) => {
    // Un abonnement "actif" mais dont la date de fin est passée = paiement expiré → ne plus afficher "Payé".
    const expired = statut === "actif" && getAboStatus(fin) === "expire";
    if (expired) return <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 8px", borderRadius: 6, background: "rgba(255,59,48,0.12)", color: "#C0392B" }}>Expiré</span>;
    const paid = statut === "actif";
    return <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 8px", borderRadius: 6, background: paid ? T.paidBg : T.waitBg, color: paid ? T.paidFg : T.waitFg }}>{paid ? "Payé" : "Attente"}</span>;
  };

  if (loading) return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: T.bg }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      {loadError ? (
        <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <p style={{ fontSize: 15, color: T.sec }}>Connexion lente ou indisponible.</p>
          <button onClick={() => window.location.reload()}
            style={{ padding: "11px 28px", borderRadius: 12, background: T.btnBg, color: T.btnFg, fontSize: 14, fontWeight: 600, border: "none", cursor: "pointer" }}>
            Recharger la page
          </button>
          <button onClick={async () => { await fetch("/api/admin/logout", { method: "POST" }); router.push("/admin/login"); }}
            style={{ padding: "9px 22px", borderRadius: 12, background: "transparent", color: T.sec, fontSize: 13, fontWeight: 500, border: `1px solid ${T.border}`, cursor: "pointer" }}>
            Se reconnecter
          </button>
        </div>
      ) : (
        <div style={{ width: 22, height: 22, borderRadius: "50%", border: `2px solid ${T.border}`, borderTopColor: T.btnBg, animation: "spin 0.8s linear infinite" }} />
      )}
    </main>
  );

  const reel = (m: Marchand) => !m.is_test;
  const actifs = marchands.filter(m => m.actif && reel(m)).length;
  const aboActifs = marchands.filter(m => m.abonnement_statut === "actif" && reel(m) && getAboStatus(m.abonnement_fin) !== "expire").length;
  const now = new Date();
  const moisDebut = new Date(now.getFullYear(), now.getMonth(), 1).getTime() / 1000;
  const encaisseCeMois = marchands.filter(reel).reduce((sum, m) =>
    sum + (m.abonnement_paiements ?? []).filter(p => p.date >= moisDebut).reduce((s, p) => s + (p.montant || 0), 0), 0);
  const revenuTotal = marchands.filter(reel).reduce((sum, m) =>
    sum + (m.abonnement_paiements ?? []).reduce((s, p) => s + (p.montant || 0), 0), 0);
  const totalClients = Object.values(clientCounts).reduce((sum, c) => sum + c, 0);
  const filtered = marchands.filter(m =>
    !search || m.nom?.toLowerCase().includes(search.toLowerCase()) || m.email?.toLowerCase().includes(search.toLowerCase())
  );
  const PAGE_SIZE = 20;
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  return (
    <main style={{ height: "100dvh", overflow: "hidden", background: T.bg, color: T.label }}>
    <div
      style={{ height: "100dvh", overflowY: "auto", overflowX: "hidden", WebkitOverflowScrolling: "touch" } as React.CSSProperties}
      ref={el => { if (el) (el as HTMLDivElement & { _adminScroll: boolean })._adminScroll = true; }}
      onTouchStart={e => {
        touchStartY.current = e.touches[0].clientY;
        touchStartedInTabBar.current = !!(tabBarRef.current?.contains(e.target as Node));
      }}
      onTouchEnd={e => {
        if (touchStartedInTabBar.current) return;
        const dy = e.changedTouches[0].clientY - touchStartY.current;
        const target = e.currentTarget as HTMLDivElement;
        if (dy > 70 && target.scrollTop === 0 && !refreshing) {
          setRefreshing(true);
          setTimeout(() => window.location.reload(), 400);
        }
      }}
    >

      {/* Pull-to-refresh spinner */}
      {refreshing && (
        <div style={{ display: "flex", justifyContent: "center", padding: "16px 0 0", position: "fixed", top: 0, left: 0, right: 0, zIndex: 99 }}>
          <div style={{ width: 22, height: 22, borderRadius: "50%", border: `2px solid ${T.border}`, borderTopColor: "#007AFF", animation: "spin 0.7s linear infinite" }} />
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      )}

      {/* Notifications nouveau client */}
      {newClientNotifs.length > 0 && (
        <div style={{ position: "fixed", top: 16, right: 16, zIndex: 90, display: "flex", flexDirection: "column", gap: 8, maxWidth: 320 }}>
          {newClientNotifs.map((n, i) => (
            <div key={i} style={{ background: "#fff", borderRadius: 14, padding: "12px 14px", boxShadow: T.shadowModal, border: `1px solid ${T.border}`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, animation: "slide-in 0.3s ease" }}>
              <style>{`@keyframes slide-in{from{opacity:0;transform:translateX(20px)}to{opacity:1;transform:translateX(0)}}`}</style>
              <div>
                <p style={{ fontSize: 13, fontWeight: 600, color: T.label, margin: 0 }}>
                  {n.prenom} {n.nom} a rejoint {n.marchandNom || "…"}
                </p>
              </div>
              <button onClick={() => setNewClientNotifs(prev => prev.filter((_, j) => j !== i))}
                style={{ background: "none", border: "none", cursor: "pointer", color: T.tert, fontSize: 16, padding: 0, flexShrink: 0 }}>✕</button>
            </div>
          ))}
        </div>
      )}

      {/* ── Modal nouveau marchand ── */}
      {showCreate && (
        <div style={{ position: "fixed", inset: 0, zIndex: 50, display: "flex", alignItems: "flex-end", justifyContent: "center", background: T.overlay, backdropFilter: "blur(8px)" }}
          onClick={() => { setShowCreate(false); setCreateError(""); }}>
          <div style={{ width: "100%", maxWidth: 480, background: "#FFFFFF", borderRadius: "24px 24px 0 0", padding: "28px 24px 40px", boxShadow: T.shadowModal }}
            onClick={e => e.stopPropagation()}>
            <div style={{ width: 32, height: 4, background: T.border, borderRadius: 2, margin: "0 auto 22px" }} />
            <h3 style={{ fontSize: 18, fontWeight: 600, color: T.label, marginBottom: 3 }}>Nouveau marchand</h3>
            <p style={{ fontSize: 13, color: T.sec, marginBottom: 18 }}>Crée le compte + génère le NFC ID automatiquement</p>
            <div style={{ background: T.surfForm, borderRadius: 12, overflow: "hidden", marginBottom: 10 }}>
              {[
                { label: "Nom du commerce", value: createNom, set: setCreateNom, placeholder: "Café Central", type: "text" },
                { label: "Email", value: createEmail, set: setCreateEmail, placeholder: "contact@cafe.ma", type: "email" },
                { label: "Mot de passe", value: createPassword, set: setCreatePassword, placeholder: "Min. 8 caractères", type: "password" },
                { label: "Téléphone", value: createTel, set: setCreateTel, placeholder: "Téléphone (optionnel)", type: "tel" },
              ].map((f, i, arr) => (
                <div key={f.label}>
                  <input type={f.type} value={f.value} onChange={e => f.set(e.target.value)} placeholder={f.placeholder}
                    style={{ ...inputStyle, background: "transparent", borderRadius: 0, border: "none", padding: "13px 16px", fontSize: 15 }} />
                  {i < arr.length - 1 && <div style={{ height: 1, background: T.sep, marginLeft: 16 }} />}
                </div>
              ))}
            </div>
            <div style={{ background: T.surfForm, borderRadius: 12, overflow: "hidden", marginBottom: 10 }}>
              <select value={createPays} onChange={e => { setCreatePays(e.target.value); setCreateVille(""); }}
                style={{ ...inputStyle, background: "transparent", borderRadius: 0, border: "none", borderBottom: `1px solid ${T.sep}`, padding: "13px 16px", fontSize: 15, appearance: "none" }}>
                {Object.keys(VILLES_ADMIN).map(p => <option key={p} value={p}>{p}</option>)}
              </select>
              <select value={createVille} onChange={e => setCreateVille(e.target.value)} required
                style={{ ...inputStyle, background: "transparent", borderRadius: 0, border: "none", padding: "13px 16px", fontSize: 15, appearance: "none", color: createVille ? T.label : T.tert }}>
                <option value="">Sélectionner une ville *</option>
                {(VILLES_ADMIN[createPays] ?? []).map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            {createError && <p style={{ fontSize: 13, color: DANGER, marginBottom: 10 }}>{createError}</p>}
            <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
              <button onClick={() => { setShowCreate(false); setCreateError(""); }}
                style={{ flex: 1, padding: "13px 0", borderRadius: 12, background: T.surfForm, color: T.label, fontSize: 15, fontWeight: 500, border: `1px solid ${T.border}`, cursor: "pointer" }}>
                Annuler
              </button>
              <button onClick={creerMarchand} disabled={creating || !createNom || !createEmail || !createPassword || !createVille}
                style={{ flex: 1, padding: "13px 0", borderRadius: 12, background: T.btnBg, color: T.btnFg, fontSize: 15, fontWeight: 600, border: "none", cursor: "pointer", opacity: (!createNom || !createEmail || !createPassword || !createVille) ? 0.45 : 1 }}>
                {creating ? "Création…" : "Créer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal paiement ── */}
      {showPaiement && (() => {
        const debutSec = paiementDebut ? Math.floor(new Date(paiementDebut + "T00:00:00").getTime() / 1000) : 0;
        const finSec = debutSec ? calcAbonnementFin(debutSec, paiementType) : 0;
        const montant = getMontant(paiementType);
        return (
          <div style={{ position: "fixed", inset: 0, zIndex: 55, display: "flex", alignItems: "flex-end", justifyContent: "center", background: T.overlay, backdropFilter: "blur(8px)" }}
            onClick={() => setShowPaiement(null)}>
            <div style={{ width: "100%", maxWidth: 480, background: "#FFFFFF", borderRadius: "24px 24px 0 0", padding: "28px 24px 44px", boxShadow: T.shadowModal }}
              onClick={e => e.stopPropagation()}>
              <div style={{ width: 32, height: 4, background: T.border, borderRadius: 2, margin: "0 auto 22px" }} />
              <p style={{ fontSize: 11, fontWeight: 600, color: T.tert, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 4 }}>Nouveau paiement</p>
              <h3 style={{ fontSize: 18, fontWeight: 600, color: T.label, marginBottom: 20 }}>{showPaiement.nom}</h3>

              <p style={{ fontSize: 11, fontWeight: 600, color: T.tert, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>Type</p>
              <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
                {(["mensuel", "6mois", "annuel"] as AboType[]).map(t => (
                  <button key={t} onClick={() => setPaiementType(t)}
                    style={{ flex: 1, padding: "10px 8px", borderRadius: 10, fontSize: 13, fontWeight: 500, border: `1.5px solid ${paiementType === t ? "#007AFF" : T.border}`, background: paiementType === t ? "rgba(0,122,255,0.08)" : T.surfCard, color: paiementType === t ? "#007AFF" : T.sec, cursor: "pointer", transition: "all 0.15s" }}>
                    <span style={{ display: "block", fontWeight: 600 }}>{ABO_LABELS[t]}</span>
                    <span style={{ fontSize: 12, color: paiementType === t ? "#007AFF" : T.tert }}>{getMontant(t).toLocaleString("fr-FR")} DH</span>
                  </button>
                ))}
              </div>

              <p style={{ fontSize: 11, fontWeight: 600, color: T.tert, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>Date de début</p>
              <input type="date" value={paiementDebut} onChange={e => setPaiementDebut(e.target.value)}
                style={{ ...inputStyle, marginBottom: 14 }} />

              {finSec > 0 && (
                <div style={{ background: T.surfForm, borderRadius: 10, padding: "10px 14px", marginBottom: 18, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 13, color: T.sec }}>Fin calculée</span>
                  <span style={{ fontSize: 13, fontWeight: 600, color: T.label }}>{formatDateSec(finSec)}</span>
                </div>
              )}

              <div style={{ background: "rgba(0,122,255,0.08)", borderRadius: 10, padding: "10px 14px", marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 13, color: "#007AFF" }}>Montant reçu</span>
                <span style={{ fontSize: 15, fontWeight: 700, color: "#007AFF" }}>{montant.toLocaleString("fr-FR")} DH</span>
              </div>

              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={() => setShowPaiement(null)}
                  style={{ flex: 1, padding: "13px 0", borderRadius: 12, background: T.surfForm, color: T.label, fontSize: 15, fontWeight: 500, border: `1px solid ${T.border}`, cursor: "pointer" }}>
                  Annuler
                </button>
                <button onClick={confirmerPaiement} disabled={savingPaiement || !paiementDebut}
                  style={{ flex: 1, padding: "13px 0", borderRadius: 12, background: T.btnBg, color: T.btnFg, fontSize: 15, fontWeight: 600, border: "none", cursor: "pointer", opacity: !paiementDebut ? 0.45 : 1 }}>
                  {savingPaiement ? "Enregistrement…" : "Confirmer"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Modal suppression ── */}
      {confirmDelete && (
        <div style={{ position: "fixed", inset: 0, zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 32px", background: T.overlay, backdropFilter: "blur(8px)" }}>
          <div style={{ width: "100%", maxWidth: 290, background: "#FFFFFF", borderRadius: 20, overflow: "hidden", boxShadow: T.shadowModal, textAlign: "center" }}>
            <div style={{ padding: "22px 24px 0" }}>
              <p style={{ fontSize: 16, fontWeight: 600, color: T.label, marginBottom: 6 }}>Supprimer ce marchand ?</p>
              <p style={{ fontSize: 13, color: T.sec, lineHeight: 1.5 }}>Action irréversible. Compte et données supprimés définitivement.</p>
            </div>
            <div style={{ display: "flex", borderTop: `1px solid ${T.sep}`, marginTop: 20 }}>
              <button onClick={() => setConfirmDelete(null)}
                style={{ flex: 1, padding: "14px 0", background: "transparent", color: T.label, fontSize: 16, border: "none", borderRight: `1px solid ${T.sep}`, cursor: "pointer" }}>
                Annuler
              </button>
              <button onClick={() => supprimerMarchand(confirmDelete)} disabled={!!deleting}
                style={{ flex: 1, padding: "14px 0", background: "transparent", color: DANGER, fontSize: 16, fontWeight: 600, border: "none", cursor: "pointer" }}>
                {deleting ? "…" : "Supprimer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Drawer marchand ── */}
      {selected && (
        <div style={{ position: "fixed", inset: 0, zIndex: 40, display: "flex" }} onClick={() => setSelected(null)}>
          <div style={{ flex: 1, background: T.overlay, backdropFilter: "blur(4px)" }} />
          <div style={{ width: "100%", maxWidth: 400, height: "100%", overflowY: "auto", background: T.drawerBg, backdropFilter: T.drawerBlur, WebkitBackdropFilter: T.drawerBlur, borderLeft: `1px solid ${T.drawerBorder}`, boxShadow: T.drawerShadow }}
            onClick={e => e.stopPropagation()}>
            <div style={{ padding: "28px 22px 48px" }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 20 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: T.surfForm, border: `1px solid ${T.border}`, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 18, color: T.label, flexShrink: 0 }}>
                    {selected.logo_url
                      ? <img src={selected.logo_url} alt={selected.nom} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      : (selected.nom?.[0] || "?").toUpperCase()}
                  </div>
                  <div>
                    <p style={{ fontSize: 19, fontWeight: 600, color: T.label }}>{selected.nom || "Marchand"}</p>
                    <p style={{ fontSize: 13, color: T.sec, marginTop: 2 }}>{selected.email}</p>
                  </div>
                </div>
                <button onClick={() => setSelected(null)}
                  style={{ width: 28, height: 28, borderRadius: "50%", background: T.closeBtn, border: `1px solid ${T.border}`, color: T.sec, fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>✕</button>
              </div>

              <SLabel>Informations</SLabel>
              <div style={{ background: T.surfCard, borderRadius: 14, padding: "0 16px", border: `1px solid ${T.border}` }}>
                <Row label="Inscription" value={formatDate(selected.date_inscription)} />
                <Row label="Compte" value={selected.actif ? "Activé" : "Désactivé"} valueColor={selected.actif ? T.actifFg : WARNING} />
                <Row label="Clients" value={drawerClientCount === null ? "…" : String(drawerClientCount)} valueColor={drawerClientCount ? T.actifFg : T.sec} />
                <Row label="ID Firebase" value={selected.id.slice(0, 16) + "…"} />
              </div>

              <SLabel>Abonnement</SLabel>
              {(() => {
                const status = getAboStatus(selected.abonnement_fin);
                const col = ABO_COLORS[status];
                const days = daysLeft(selected.abonnement_fin);
                return (
                  <div style={{ background: T.surfCard, borderRadius: 14, border: `1px solid ${T.border}`, overflow: "hidden" }}>
                    <div style={{ padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: `1px solid ${T.sep}` }}>
                      <span style={{ fontSize: 12, fontWeight: 700, padding: "3px 9px", borderRadius: 6, background: col.bg, color: col.fg }}>{col.label}</span>
                      {selected.abonnement_type && <span style={{ fontSize: 13, color: T.sec }}>{ABO_LABELS[selected.abonnement_type]}</span>}
                    </div>
                    {selected.abonnement_fin ? (
                      <div style={{ padding: "10px 16px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                          <span style={{ fontSize: 13, color: T.sec }}>Début</span>
                          <span style={{ fontSize: 13, fontWeight: 500, color: T.label }}>{formatDateSec(selected.abonnement_debut)}</span>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                          <span style={{ fontSize: 13, color: T.sec }}>Fin</span>
                          <span style={{ fontSize: 13, fontWeight: 500, color: status === "expire" ? "#C0392B" : T.label }}>{formatDateSec(selected.abonnement_fin)}</span>
                        </div>
                        {status !== "expire" && (
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span style={{ fontSize: 13, color: T.sec }}>Jours restants</span>
                            <span style={{ fontSize: 13, fontWeight: 600, color: col.fg }}>{days}j</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p style={{ padding: "12px 16px", fontSize: 13, color: T.tert }}>Aucune période enregistrée.</p>
                    )}
                    {(selected.abonnement_paiements?.length ?? 0) > 0 && (
                      <div style={{ borderTop: `1px solid ${T.sep}`, padding: "10px 16px" }}>
                        <p style={{ fontSize: 11, fontWeight: 600, color: T.tert, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>Derniers paiements</p>
                        {[...(selected.abonnement_paiements || [])].reverse().slice(0, 3).map((p, i, arr) => (
                          <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
                            <span style={{ fontSize: 12, color: T.sec }}>{formatDateSec(p.date)} · {ABO_LABELS[p.type]}</span>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <span style={{ fontSize: 12, fontWeight: 600, color: T.paidFg }}>{p.montant.toLocaleString("fr-FR")} DH</span>
                              {i === 0 && (
                                <button onClick={async () => {
                                  if (!confirm("Supprimer ce paiement ?")) return;
                                  const allPaiements = selected.abonnement_paiements || [];
                                  const newPaiements = allPaiements.slice(0, allPaiements.length - 1);
                                  let patch: Record<string, unknown>;
                                  if (newPaiements.length === 0) {
                                    patch = { abonnement_paiements: [], abonnement_debut: null, abonnement_fin: null, abonnement_type: null, abonnement_statut: "en_attente" };
                                  } else {
                                    const last = newPaiements[newPaiements.length - 1];
                                    const newFin = calcAbonnementFin(last.date, last.type);
                                    patch = { abonnement_paiements: newPaiements, abonnement_fin: newFin, abonnement_type: last.type, abonnement_statut: newFin * 1000 > Date.now() ? "actif" : "en_attente" };
                                  }
                                  const updated = { ...selected, ...patch };
                                  setMarchands(prev => prev.map(x => x.id === selected.id ? updated as Marchand : x));
                                  setSelected(updated as Marchand);
                                  await adminPatch(selected.id, patch).catch(() => {});
                                }}
                                  style={{ background: "none", border: "none", cursor: "pointer", padding: "2px 4px", color: "#FF3B30", fontSize: 12, fontWeight: 600 }}>
                                  Retirer
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <div style={{ padding: "10px 16px", borderTop: `1px solid ${T.sep}` }}>
                      <button onClick={() => openPaiementModal(selected)}
                        style={{ width: "100%", padding: "11px 0", borderRadius: 10, background: T.btnBg, color: T.btnFg, fontSize: 13, fontWeight: 600, border: "none", cursor: "pointer" }}>
                        Confirmer paiement reçu
                      </button>
                    </div>
                  </div>
                );
              })()}

              <SLabel>Compte test</SLabel>
              <div style={{ background: T.surfCard, borderRadius: 14, padding: "12px 16px", border: `1px solid ${T.border}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 600, color: T.label, marginBottom: 2 }}>Marchand test</p>
                  <p style={{ fontSize: 12, color: T.tert }}>Exclu des stats et revenus</p>
                </div>
                {(() => {
                  const autreTest = marchands.find(m => m.is_test && m.id !== selected.id);
                  const disabled = !selected.is_test && !!autreTest;
                  return (
                    <button onClick={async () => {
                      if (disabled) return;
                      const val = !selected.is_test;
                      // Si on active, désactiver l'ancien test
                      if (val && autreTest) {
                        setMarchands(prev => prev.map(x => x.id === autreTest.id ? { ...x, is_test: false } : x));
                        await adminPatch(autreTest.id, { is_test: false }).catch(() => {});
                      }
                      const updated = { ...selected, is_test: val };
                      setMarchands(prev => prev.map(x => x.id === selected.id ? updated : x));
                      setSelected(updated);
                      await adminPatch(selected.id, { is_test: val }).catch(() => {});
                    }} style={{ padding: "7px 16px", borderRadius: 10, border: "none", cursor: disabled ? "not-allowed" : "pointer", fontSize: 13, fontWeight: 600, opacity: disabled ? 0.4 : 1, background: selected.is_test ? "rgba(255,59,48,0.10)" : "rgba(0,122,255,0.10)", color: selected.is_test ? "#FF3B30" : "#007AFF" }}>
                      {selected.is_test ? "Test activé — Désactiver" : disabled ? `Test = ${autreTest!.nom}` : "Marquer comme test"}
                    </button>
                  );
                })()}
              </div>

              <SLabel>Localisation & Contact</SLabel>
              <div style={{ background: T.surfCard, borderRadius: 14, padding: "14px 16px", border: `1px solid ${T.border}`, display: "flex", flexDirection: "column", gap: 10 }}>
                <select value={locPays} onChange={e => { setLocPays(e.target.value); setLocVille(""); }}
                  style={{ ...inputStyle }}>
                  {Object.keys(VILLES_ADMIN).map(p => <option key={p} value={p}>{p}</option>)}
                </select>
                <select value={locVille} onChange={e => setLocVille(e.target.value)}
                  style={{ ...inputStyle, color: locVille ? T.label : T.tert }}>
                  <option value="">Sélectionner une ville</option>
                  {(VILLES_ADMIN[locPays] ?? []).map(v => <option key={v} value={v}>{v}</option>)}
                </select>
                <input type="tel" placeholder="Téléphone" value={locTel} onChange={e => setLocTel(e.target.value)}
                  style={{ ...inputStyle }} />
                <input type="url" placeholder="Lien Google Maps (optionnel)" value={locMaps} onChange={e => setLocMaps(e.target.value)}
                  style={{ ...inputStyle }} />
                <button onClick={saveLocalisation} disabled={savingLoc}
                  style={{ padding: "11px 0", borderRadius: 10, background: T.btnBg, color: T.btnFg, fontSize: 13, fontWeight: 600, border: "none", cursor: "pointer" }}>
                  {savingLoc ? "Enregistrement…" : "Enregistrer"}
                </button>
                {geoMsg && <p style={{ fontSize: 12, color: geoMsg.ok ? "#2E9E5B" : "#E0533D", textAlign: "center" }}>{geoMsg.text}</p>}

                <AdminLocationMap
                  lat={locLat ? parseFloat(locLat) : null}
                  lng={locLng ? parseFloat(locLng) : null}
                  onChange={(la, ln) => { setLocLat(String(la)); setLocLng(String(ln)); }}
                />
                <div style={{ display: "flex", gap: 8 }}>
                  <input type="text" inputMode="decimal" placeholder="Latitude" value={locLat} onChange={e => setLocLat(e.target.value)} style={{ ...inputStyle, flex: 1 }} />
                  <input type="text" inputMode="decimal" placeholder="Longitude" value={locLng} onChange={e => setLocLng(e.target.value)} style={{ ...inputStyle, flex: 1 }} />
                </div>
                <button onClick={saveCoordsManuelles} disabled={savingLoc}
                  style={{ padding: "9px 0", borderRadius: 10, background: "transparent", color: T.sec, fontSize: 12, fontWeight: 600, border: `1px solid ${T.border}`, cursor: "pointer" }}>
                  Enregistrer les coordonnées manuelles
                </button>
                {selected.ville && <p style={{ fontSize: 12, color: T.tert, textAlign: "center" }}>Actuellement : {selected.ville}</p>}
                <button onClick={recalcGeoTous} disabled={recalcing}
                  style={{ padding: "9px 0", borderRadius: 10, background: "transparent", color: T.tert, fontSize: 12, fontWeight: 500, border: "none", cursor: "pointer", textDecoration: "underline" }}>
                  {recalcing ? "Recalcul en cours…" : "Recalculer les GPS pour tous les commerçants"}
                </button>
              </div>

              <SLabel>Tag NFC physique</SLabel>
              {selected.nfc_id ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ background: T.surfCard, borderRadius: 12, padding: "11px 14px", fontFamily: "monospace", fontSize: 12, color: T.sec, wordBreak: "break-all", border: `1px solid ${T.border}` }}>
                    app.walliocard.com/nfc/<span style={{ color: T.label, fontWeight: 600 }}>{selected.nfc_id}</span>
                  </div>
                  <button onClick={() => copierNfc(selected.nfc_id!)}
                    style={{ padding: "13px 0", borderRadius: 12, background: copied ? T.paidBg : T.btnBg, color: copied ? T.paidFg : T.btnFg, fontSize: 14, fontWeight: 600, border: "none", cursor: "pointer", transition: "all 0.15s" }}>
                    {copied ? "URL copiée" : "Copier l'URL NFC"}
                  </button>
                  <div style={{ background: T.surfCard, borderRadius: 12, padding: "14px 16px", border: `1px solid ${T.border}` }}>
                    <p style={{ fontSize: 11, fontWeight: 600, color: T.tert, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 10 }}>Programmer le tag — iPhone</p>
                    {["Copier l'URL ci-dessus", "NFC Tools → Write → Add a record → URL", "Coller l'URL → OK → Write", "Approcher le tag → Done"].map((t, i) => (
                      <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 7 }}>
                        <span style={{ width: 20, height: 20, borderRadius: "50%", background: T.surfForm, color: T.sec, fontSize: 11, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, border: `1px solid ${T.border}` }}>{i + 1}</span>
                        <span style={{ fontSize: 13, color: T.sec }}>{t}</span>
                      </div>
                    ))}
                  </div>
                  <button onClick={() => genererNfc(selected)} disabled={generatingNfc}
                    style={{ padding: "11px 0", borderRadius: 10, background: "transparent", color: WARNING, fontSize: 13, border: `1px solid rgba(255,159,10,0.25)`, cursor: "pointer" }}>
                    {generatingNfc ? "…" : "Régénérer l'ID NFC"}
                  </button>
                </div>
              ) : (
                <button onClick={() => genererNfc(selected)} disabled={generatingNfc}
                  style={{ width: "100%", padding: "13px 0", borderRadius: 12, background: T.btnBg, color: T.btnFg, fontSize: 14, fontWeight: 600, border: "none", cursor: "pointer" }}>
                  {generatingNfc ? "Génération…" : "Générer l'ID NFC"}
                </button>
              )}

              <SLabel>Équipe</SLabel>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: T.surfCard, borderRadius: 12, padding: "13px 16px", border: `1px solid ${T.border}` }}>
                  <div>
                    <p style={{ fontSize: 14, fontWeight: 600, color: T.label }}>Mode équipe</p>
                    <p style={{ fontSize: 12, color: T.tert, marginTop: 2 }}>Permet aux serveurs de scanner avec un PIN</p>
                  </div>
                  <button onClick={async () => {
                    const next = !selected.equipe_actif;
                    let code = selected.code_etablissement;
                    if (next && !code) {
                      const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
                      code = Array.from({length:6},()=>chars[Math.floor(Math.random()*chars.length)]).join("");
                    }
                    const fields: Record<string,unknown> = { equipe_actif: next };
                    if (code) fields.code_etablissement = code;
                    await adminPatch(selected.id, fields);
                    setSelected(prev => prev ? { ...prev, equipe_actif: next, code_etablissement: code } : prev);
                    setMarchands(prev => prev.map(m => m.id === selected.id ? { ...m, equipe_actif: next, code_etablissement: code } : m));
                  }}
                  style={{ padding: "8px 16px", borderRadius: 10, fontSize: 13, fontWeight: 600, border: "none", cursor: "pointer", background: selected.equipe_actif ? "rgba(255,59,48,0.1)" : T.btnBg, color: selected.equipe_actif ? "#FF3B30" : T.btnFg }}>
                    {selected.equipe_actif ? "Désactiver" : "Activer"}
                  </button>
                </div>
                {selected.equipe_actif && selected.code_etablissement && (
                  <div style={{ background: T.surfCard, borderRadius: 12, padding: "13px 16px", border: `1px solid ${T.border}` }}>
                    <p style={{ fontSize: 11, fontWeight: 600, color: T.tert, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 6 }}>Code établissement</p>
                    <p style={{ fontSize: 24, fontWeight: 700, letterSpacing: "0.25em", color: T.label, fontVariantNumeric: "tabular-nums" }}>{selected.code_etablissement}</p>
                  </div>
                )}
              </div>

              <SLabel>Carte comptoir imprimable</SLabel>
              {/* Couleur de la carte comptoir (admin only) — défaut lavande */}
              <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                {([["lavande", "Lavande"], ["marchand", "Marchand"], ["custom", "Perso."]] as const).map(([v, label]) => {
                  const mode = selected.comptoir_couleur === "marchand" ? "marchand" : selected.comptoir_couleur === "custom" ? "custom" : "lavande";
                  const active = mode === v;
                  return (
                    <button key={v} onClick={() => v === "custom" ? setComptoirHex(selected, selected.comptoir_couleur_hex || "#8A5CF6") : setComptoirCouleur(selected, v)}
                      style={{ flex: 1, padding: "8px 0", borderRadius: 8, fontSize: 12, fontWeight: 600, border: `1px solid ${active ? T.btnBg : T.border}`, background: active ? T.btnBg : "transparent", color: active ? T.btnFg : T.sec, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                      {v === "marchand" && <span style={{ width: 11, height: 11, borderRadius: "50%", background: couleurMarchand(selected) || "#8A5CF6", border: "1px solid rgba(0,0,0,0.15)" }} />}
                      {v === "custom" && <span style={{ width: 11, height: 11, borderRadius: "50%", background: selected.comptoir_couleur_hex || "#8A5CF6", border: "1px solid rgba(0,0,0,0.15)" }} />}
                      {label}
                    </button>
                  );
                })}
              </div>
              {selected.comptoir_couleur === "custom" && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <input type="color" value={selected.comptoir_couleur_hex || "#8A5CF6"}
                    onChange={e => setComptoirHex(selected, e.target.value)}
                    style={{ width: 44, height: 32, borderRadius: 8, border: `1px solid ${T.border}`, background: "transparent", cursor: "pointer", padding: 2 }} />
                  <span style={{ fontSize: 12, fontFamily: "monospace", color: T.sec }}>{(selected.comptoir_couleur_hex || "#8A5CF6").toUpperCase()}</span>
                </div>
              )}
              <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                {(["A5", "A6"] as const).map(f => (
                  <button key={f} onClick={() => setCardFormat(f)}
                    style={{ flex: 1, padding: "8px 0", borderRadius: 8, fontSize: 12, fontWeight: 600, border: `1px solid ${cardFormat === f ? T.btnBg : T.border}`, background: cardFormat === f ? T.btnBg : "transparent", color: cardFormat === f ? T.btnFg : T.sec, cursor: "pointer" }}>
                    {f}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button onClick={() => telechargerCarte(selected)} disabled={!selected.nfc_id || downloadingCard || downloadingQR || downloadingNFC || downloadingIns}
                  style={{ flex: 1, minWidth: "calc(50% - 4px)", padding: "12px 0", borderRadius: 12, background: T.surfCard, color: selected.nfc_id ? T.label : T.tert, fontSize: 13, fontWeight: 500, border: `1px solid ${T.border}`, cursor: selected.nfc_id ? "pointer" : "not-allowed" }}>
                  {downloadingCard ? "…" : "NFC + QR"}
                </button>
                <button onClick={() => telechargerCarteInscription(selected)} disabled={!selected.nfc_id || downloadingCard || downloadingQR || downloadingNFC || downloadingIns}
                  style={{ flex: 1, minWidth: "calc(50% - 4px)", padding: "12px 0", borderRadius: 12, background: T.surfCard, color: selected.nfc_id ? T.label : T.tert, fontSize: 13, fontWeight: 500, border: `1px solid ${T.border}`, cursor: selected.nfc_id ? "pointer" : "not-allowed" }}>
                  {downloadingIns ? "…" : "NFC + QR inscription"}
                </button>
                <button onClick={() => telechargerCarteQR(selected)} disabled={downloadingCard || downloadingQR || downloadingNFC || downloadingIns}
                  style={{ flex: 1, padding: "12px 0", borderRadius: 12, background: T.surfCard, color: T.label, fontSize: 13, fontWeight: 500, border: `1px solid ${T.border}`, cursor: "pointer" }}>
                  {downloadingQR ? "…" : "QR seul"}
                </button>
                <button onClick={() => telechargerQRInscription(selected)} disabled={!selected.nfc_id || downloadingCard || downloadingQR || downloadingNFC || downloadingIns}
                  style={{ flex: 1, padding: "12px 0", borderRadius: 12, background: T.surfCard, color: selected.nfc_id ? T.label : T.tert, fontSize: 13, fontWeight: 500, border: `1px solid ${T.border}`, cursor: selected.nfc_id ? "pointer" : "not-allowed" }}>
                  {downloadingIns ? "…" : "QR inscription A6"}
                </button>
                <button onClick={() => telechargerCarteNFC(selected)} disabled={downloadingCard || downloadingQR || downloadingNFC || downloadingIns}
                  style={{ flex: 1, padding: "12px 0", borderRadius: 12, background: T.surfCard, color: T.label, fontSize: 13, fontWeight: 500, border: `1px solid ${T.border}`, cursor: "pointer" }}>
                  {downloadingNFC ? "…" : "NFC seul"}
                </button>
              </div>
              <p style={{ fontSize: 11, color: T.tert, marginTop: 5 }}>4K · prêt imprimeur</p>

              <SLabel>Gestion du compte</SLabel>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <button onClick={() => toggleActif(selected)} disabled={toggling === selected.id}
                  style={{ padding: "13px 0", borderRadius: 12, background: T.surfCard, color: selected.actif ? DANGER : T.actifFg, fontSize: 14, fontWeight: 500, border: `1px solid ${T.border}`, cursor: "pointer" }}>
                  {toggling === selected.id ? "…" : selected.actif ? "Désactiver le compte" : "Activer le compte"}
                </button>
                <button onClick={() => setConfirmDelete(selected.id)}
                  style={{ padding: "13px 0", borderRadius: 12, background: T.surfCard, color: DANGER, fontSize: 14, fontWeight: 500, border: `1px solid ${T.border}`, cursor: "pointer" }}>
                  Supprimer le compte
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Contenu principal ── */}
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "52px 20px 48px" }}>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 32 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ width: 44, height: 44, borderRadius: 13, background: T.surfCard, border: `1px solid ${T.border}`, boxShadow: T.shadow, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <WallioLogo size={26} />
            </div>
            <div>
              <h1 style={{ fontSize: 21, fontWeight: 600, color: T.label, letterSpacing: "-0.3px", lineHeight: 1 }}>Administration</h1>
              <p style={{ fontSize: 13, color: T.sec, marginTop: 4 }}>
                <span style={{ color: T.actifFg, fontWeight: 500 }}>{actifs}</span> actif{actifs !== 1 ? "s" : ""} · {marchands.filter(reel).length} au total
              </p>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button onClick={() => setShowCreate(true)}
              style={{ padding: "9px 16px", borderRadius: 12, background: T.btnBg, color: T.btnFg, fontSize: 14, fontWeight: 600, border: `1px solid ${T.border}`, boxShadow: T.shadow, cursor: "pointer" }}>
              + Nouveau
            </button>
            {notifPerm !== "unsupported" && notifPerm !== "granted" && (
              <button onClick={activerNotifs}
                style={{ padding: "9px 14px", borderRadius: 12, background: notifPerm === "denied" ? "rgba(255,59,48,0.08)" : "rgba(0,122,255,0.08)", border: `1px solid ${notifPerm === "denied" ? "rgba(255,59,48,0.2)" : "rgba(0,122,255,0.2)"}`, color: notifPerm === "denied" ? "#FF3B30" : "#007AFF", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>
                {notifPerm === "denied" ? "Notifs bloquées" : "Activer notifs"}
              </button>
            )}
            <button onClick={logout}
              style={{ padding: "9px 14px", borderRadius: 12, background: T.btnSecBg, border: `1px solid ${T.btnSecBorder}`, color: T.btnSecFg, fontSize: 14, fontWeight: 500, cursor: "pointer" }}>
              Sortir
            </button>
          </div>
        </div>

        {/* Onglets */}
        <div
          ref={tabBarRef}
          style={{ display: "flex", marginBottom: 28, background: T.tabsBg, borderRadius: 10, padding: 3 }}
        >
          {([["marchands", "Marchands"], ["clients", "Clients"], ["comptabilite", "Compta"], ["documents", "Documents"]] as const).map(([key, label]) => (
            <button key={key} onClick={() => setTab(key)}
              style={{ flex: 1, padding: "7px 4px", borderRadius: 8, fontSize: 13, fontWeight: tab === key ? 600 : 400, background: tab === key ? T.tabActiveBg : "transparent", color: tab === key ? T.tabActiveFg : T.tabInactiveFg, border: "none", cursor: "pointer", boxShadow: tab === key ? T.shadow : "none", transition: "all 0.15s", whiteSpace: "nowrap" }}>
              {label}
            </button>
          ))}
        </div>

        {tab === "marchands" && <>
          {/* Stats */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, marginBottom: 20 }} className="md:grid-cols-3">
            {[
              { label: "Marchands total",  value: String(marchands.filter(reel).length),           color: T.label,    onClick: undefined },
              { label: "Actifs",           value: String(actifs),                                  color: T.actifFg,  onClick: undefined },
              { label: "En attente",       value: String(marchands.filter(m => m.abonnement_statut === "en_attente" && reel(m)).length), color: "#7A4A00", onClick: undefined },
              { label: "Clients total",    value: totalClients > 0 ? totalClients.toLocaleString("fr-FR") : "…", color: T.label, onClick: () => setTab("clients") },
              { label: "Encaissé ce mois", value: `${encaisseCeMois.toLocaleString("fr-FR")} DH`,   color: T.label,    onClick: undefined },
              { label: "Encaissé total",   value: `${revenuTotal.toLocaleString("fr-FR")} DH`,     color: T.actifFg,  onClick: undefined },
            ].map(s => (
              <div key={s.label} onClick={s.onClick} style={{ ...G, borderRadius: 18, padding: "18px 20px", cursor: s.onClick ? "pointer" : "default" }}>
                <p style={{ fontSize: 26, fontWeight: 600, color: s.color, letterSpacing: "-0.5px", lineHeight: 1 }}>{s.value}</p>
                <p style={{ fontSize: 12, color: T.sec, marginTop: 6, fontWeight: 400 }}>{s.label}</p>
              </div>
            ))}
          </div>

          {/* Recherche */}
          <div style={{ position: "relative", marginBottom: 14, maxWidth: 280 }}>
            <input type="text" placeholder="Rechercher…" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }}
              style={{ ...inputStyle, borderRadius: 10 }}
              onFocus={e => { e.target.style.borderColor = T.inputFocus; }}
              onBlur={e => { e.target.style.borderColor = T.borderInput; }} />
          </div>

          {filtered.length === 0 ? (
            <div style={{ ...G, borderRadius: 18, padding: "56px 0", textAlign: "center" }}>
              <p style={{ color: T.tert, fontSize: 15 }}>{search ? "Aucun résultat." : "Aucun marchand inscrit."}</p>
            </div>
          ) : (<>
            {/* Cards mobile */}
            <div className="md:hidden" style={{ ...G, borderRadius: 18, overflow: "hidden" }}>
              {paginated.map((m, i) => (
                <button key={m.id} onClick={() => openDrawer(m)}
                  style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", background: "transparent", border: "none", borderBottom: i < paginated.length - 1 ? `1px solid ${T.sep}` : "none", cursor: "pointer", textAlign: "left" }}>
                  <div style={{ width: 38, height: 38, borderRadius: "50%", background: T.surfForm, border: `1px solid ${T.border}`, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: 14, color: T.label, flexShrink: 0 }}>
                    {m.logo_url
                      ? <img src={m.logo_url} alt={m.nom} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      : (m.nom?.[0] || "?").toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 15, fontWeight: 500, color: T.label, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.nom || "—"}</p>
                    <p style={{ fontSize: 12, color: T.sec, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.email || "—"}</p>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
                    <Badge statut={m.abonnement_statut} fin={m.abonnement_fin} />
                    <span style={{ fontSize: 11, color: m.actif ? T.actifFg : T.inactifFg, fontWeight: 500 }}>{m.actif ? "● Actif" : "● Inactif"}</span>
                  </div>
                  <span style={{ color: T.tert, fontSize: 18, marginLeft: 2 }}>›</span>
                </button>
              ))}
            </div>

            {/* Table desktop */}
            <div className="hidden md:block" style={{ ...G, borderRadius: 18, overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ borderBottom: `1px solid ${T.sep}` }}>
                    {["Établissement", "Email", "Clients", "NFC", "Inscription", "Abonnement", "Compte", "Carte", ""].map(h => (
                      <th key={h} style={{ textAlign: "left", fontSize: 11, fontWeight: 600, color: T.tert, padding: "12px 20px", textTransform: "uppercase", letterSpacing: "0.06em" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((m, i) => (
                    <tr key={m.id} style={{ borderBottom: i < paginated.length - 1 ? `1px solid ${T.sep}` : "none", cursor: "pointer" }}
                      onMouseEnter={e => (e.currentTarget.style.background = T.rowHover)}
                      onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
                      onClick={() => openDrawer(m)}>
                      <td style={{ padding: "13px 20px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div style={{ width: 32, height: 32, borderRadius: "50%", background: T.surfForm, border: `1px solid ${T.border}`, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: 12, color: T.label, flexShrink: 0 }}>
                            {m.logo_url
                              ? <img src={m.logo_url} alt={m.nom} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                              : (m.nom?.[0] || "?").toUpperCase()}
                          </div>
                          <span style={{ fontSize: 15, fontWeight: 500, color: T.label, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 160 }}>{m.nom || "—"}</span>
                        </div>
                      </td>
                      <td style={{ padding: "13px 20px", maxWidth: 180 }}>
                        <span style={{ fontSize: 13, color: T.sec, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", display: "block" }}>{m.email || "—"}</span>
                      </td>
                      <td style={{ padding: "13px 20px", fontSize: 13, fontWeight: 600, color: T.label }}>
                        {clientCounts[m.id] !== undefined ? clientCounts[m.id] : <span style={{ color: T.tert }}>…</span>}
                      </td>
                      <td style={{ padding: "13px 20px" }}>
                        {m.nfc_id
                          ? <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 8px", borderRadius: 6, background: T.nfcBg, color: T.nfcFg }}>NFC</span>
                          : <span style={{ color: T.tert }}>—</span>}
                      </td>
                      <td style={{ padding: "13px 20px", fontSize: 13, color: T.sec }}>{formatDate(m.date_inscription)}</td>
                      <td style={{ padding: "13px 20px" }}><Badge statut={m.abonnement_statut} fin={m.abonnement_fin} /></td>
                      <td style={{ padding: "13px 20px" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 500, color: m.actif ? T.actifFg : T.inactifFg }}>
                          <span style={{ width: 6, height: 6, borderRadius: "50%", background: m.actif ? T.actifDot : T.inactifDot }} />
                          {m.actif ? "Actif" : "Inactif"}
                        </span>
                      </td>
                      <td style={{ padding: "13px 12px" }}>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button onClick={async e => { e.stopPropagation(); if (!m.nfc_id) return; const b = e.currentTarget; b.textContent = "…"; b.setAttribute("disabled","true"); await telechargerCarte(m); b.textContent = "NFC+QR"; b.removeAttribute("disabled"); }}
                            disabled={!m.nfc_id}
                            style={{ fontSize: 12, fontWeight: 500, padding: "6px 10px", borderRadius: 8, background: T.surfCard, color: m.nfc_id ? T.label : T.tert, border: `1px solid ${T.border}`, cursor: m.nfc_id ? "pointer" : "not-allowed", opacity: m.nfc_id ? 1 : 0.45 }}>
                            NFC+QR
                          </button>
                          <button onClick={async e => { e.stopPropagation(); const b = e.currentTarget; b.textContent = "…"; b.setAttribute("disabled","true"); await telechargerCarteQR(m); b.textContent = "QR"; b.removeAttribute("disabled"); }}
                            style={{ fontSize: 12, fontWeight: 500, padding: "6px 10px", borderRadius: 8, background: T.surfCard, color: T.label, border: `1px solid ${T.border}`, cursor: "pointer" }}>
                            QR
                          </button>
                          <button onClick={async e => { e.stopPropagation(); const b = e.currentTarget; b.textContent = "…"; b.setAttribute("disabled","true"); await telechargerCarteNFC(m); b.textContent = "NFC"; b.removeAttribute("disabled"); }}
                            style={{ fontSize: 12, fontWeight: 500, padding: "6px 10px", borderRadius: 8, background: T.surfCard, color: T.label, border: `1px solid ${T.border}`, cursor: "pointer" }}>
                            NFC
                          </button>
                        </div>
                      </td>
                      <td style={{ padding: "13px 12px" }}>
                        <button onClick={e => { e.stopPropagation(); openDrawer(m); }}
                          style={{ fontSize: 13, fontWeight: 500, padding: "7px 14px", borderRadius: 8, background: T.surfCard, color: T.sec, border: `1px solid ${T.border}`, cursor: "pointer" }}>
                          Voir →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          {/* Pagination */}
          {totalPages > 1 && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, marginTop: 16 }}>
              <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}
                style={{ padding: "8px 16px", borderRadius: 10, background: T.surfCard, border: `1px solid ${T.border}`, color: page === 0 ? T.tert : T.label, fontSize: 14, cursor: page === 0 ? "default" : "pointer" }}>
                ←
              </button>
              <span style={{ fontSize: 13, color: T.sec }}>
                {page + 1} / {totalPages} · {filtered.length} marchands
              </span>
              <button onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
                style={{ padding: "8px 16px", borderRadius: 10, background: T.surfCard, border: `1px solid ${T.border}`, color: page >= totalPages - 1 ? T.tert : T.label, fontSize: 14, cursor: page >= totalPages - 1 ? "default" : "pointer" }}>
                →
              </button>
            </div>
          )}
          </>)}
        </>}

        {/* ── Clients ── */}
        {tab === "clients" && (
          <div>
            <div style={{ marginBottom: 16 }}>
              <input
                placeholder="Rechercher par nom, prénom ou téléphone…"
                value={clientSearch}
                onChange={e => setClientSearch(e.target.value)}
                style={{ width: "100%", maxWidth: 400, padding: "10px 14px", borderRadius: 10, border: `1px solid ${T.border}`, background: T.surfCard, fontSize: 14, color: T.label, outline: "none", boxSizing: "border-box" }}
              />
            </div>
            {!clientsLoaded ? (
              <p style={{ color: T.tert, fontSize: 14 }}>Chargement…</p>
            ) : (
              <div style={{ background: T.surfCard, borderRadius: 14, border: `1px solid ${T.border}`, overflow: "hidden" }}>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                    <thead>
                      <tr style={{ borderBottom: `1px solid ${T.border}` }}>
                        {["Prénom", "Nom", "Téléphone", "Marchand", "Dernière visite", "Tampons"].map(h => (
                          <th key={h} style={{ textAlign: "left", padding: "10px 14px", color: T.tert, fontWeight: 600, whiteSpace: "nowrap" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {allClients
                        .filter(c => !clientSearch || `${c.prenom} ${c.nom} ${c.telephone}`.toLowerCase().includes(clientSearch.toLowerCase()))
                        .map((c, i, arr) => {
                          const marchand = marchands.find(m => m.id === c.marchand_id);
                          return (
                            <tr key={c.id} style={{ borderBottom: i < arr.length - 1 ? `1px solid ${T.border}` : "none", background: i % 2 === 0 ? "transparent" : "rgba(0,0,0,0.015)" }}>
                              <td style={{ padding: "10px 14px", color: T.label, fontWeight: 500 }}>{c.prenom}</td>
                              <td style={{ padding: "10px 14px", color: T.label }}>{c.nom}</td>
                              <td style={{ padding: "10px 14px", color: T.sec, fontFamily: "monospace" }}>{c.telephone}</td>
                              <td style={{ padding: "10px 14px", color: T.sec }}>{marchand?.nom || c.marchand_id}</td>
                              <td style={{ padding: "10px 14px", color: T.tert, whiteSpace: "nowrap" }}>{c.derniere_visite ? formatDate(c.derniere_visite) : "—"}</td>
                              <td style={{ padding: "10px 14px", color: T.label, textAlign: "center" }}>{c.tampons}</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
                <p style={{ fontSize: 12, color: T.tert, padding: "10px 14px", borderTop: `1px solid ${T.border}` }}>
                  {allClients.filter(c => !clientSearch || `${c.prenom} ${c.nom} ${c.telephone}`.toLowerCase().includes(clientSearch.toLowerCase())).length} clients · 500 max affichés
                </p>
              </div>
            )}
          </div>
        )}

        {/* ── Comptabilité ── */}
        {tab === "comptabilite" && (() => {
          const now = Date.now();
          const aboActifList = marchands.filter(m => getAboStatus(m.abonnement_fin) === "actif");
          const aboBientotList = marchands.filter(m => getAboStatus(m.abonnement_fin) === "bientot");
          const aboExpireList = marchands.filter(m => getAboStatus(m.abonnement_fin) === "expire");
          const mrrTotal = (aboActifList.length + aboBientotList.length) * 349;
          const comptaList = [...marchands].sort((a, b) => {
            if (!a.abonnement_fin && !b.abonnement_fin) return 0;
            if (!a.abonnement_fin) return 1;
            if (!b.abonnement_fin) return -1;
            return a.abonnement_fin - b.abonnement_fin;
          });
          return (
            <div>
              {/* Stats */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, marginBottom: 24 }}>
                {[
                  { label: "MRR estimé",    value: `${mrrTotal.toLocaleString("fr-FR")} DH`, color: T.label },
                  { label: "Abonnements actifs", value: String(aboActifList.length + aboBientotList.length), color: T.actifFg },
                  { label: "Expire < 15j",  value: String(aboBientotList.length), color: "#7A4A00" },
                  { label: "Expirés",       value: String(aboExpireList.length), color: DANGER },
                ].map(s => (
                  <div key={s.label} style={{ ...G, borderRadius: 18, padding: "18px 20px" }}>
                    <p style={{ fontSize: 26, fontWeight: 600, color: s.color, letterSpacing: "-0.5px", lineHeight: 1 }}>{s.value}</p>
                    <p style={{ fontSize: 12, color: T.sec, marginTop: 6 }}>{s.label}</p>
                  </div>
                ))}
              </div>

              {/* Cards mobile */}
              <div className="md:hidden" style={{ ...G, borderRadius: 18, overflow: "hidden" }}>
                {comptaList.map((m, i) => {
                  const status = getAboStatus(m.abonnement_fin);
                  const col = ABO_COLORS[status];
                  const days = daysLeft(m.abonnement_fin);
                  return (
                    <div key={m.id} style={{ padding: "14px 16px", borderBottom: i < comptaList.length - 1 ? `1px solid ${T.sep}` : "none" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                        <div style={{ width: 36, height: 36, borderRadius: "50%", background: T.surfForm, border: `1px solid ${T.border}`, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: 13, color: T.label, flexShrink: 0 }}>
                          {m.logo_url ? <img src={m.logo_url} alt={m.nom} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (m.nom?.[0] || "?").toUpperCase()}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 15, fontWeight: 600, color: T.label, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.nom || "—"}</p>
                          <p style={{ fontSize: 12, color: T.sec }}>{m.abonnement_type ? ABO_LABELS[m.abonnement_type] : "Pas d'abonnement"}</p>
                        </div>
                        <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 8px", borderRadius: 6, background: col.bg, color: col.fg, whiteSpace: "nowrap", flexShrink: 0 }}>
                          {col.label}{status === "bientot" || status === "actif" ? ` (${days}j)` : ""}
                        </span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: T.sec, marginBottom: 10 }}>
                        <span>{formatDateSec(m.abonnement_debut)} → <span style={{ color: status === "expire" ? "#C0392B" : T.sec }}>{formatDateSec(m.abonnement_fin)}</span></span>
                        <span>{m.abonnement_paiements?.length ? `${m.abonnement_paiements.length} paiement${m.abonnement_paiements.length > 1 ? "s" : ""}` : "—"}</span>
                      </div>
                      <button onClick={() => openPaiementModal(m)}
                        style={{ width: "100%", padding: "10px 0", borderRadius: 10, background: T.btnBg, color: T.btnFg, fontSize: 13, fontWeight: 600, border: "none", cursor: "pointer" }}>
                        + Paiement
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Table desktop */}
              <div className="hidden md:block" style={{ ...G, borderRadius: 18, overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${T.sep}` }}>
                      {["Établissement", "Type", "Début", "Fin", "Statut", "Paiements"].map(h => (
                        <th key={h} style={{ textAlign: "left", fontSize: 11, fontWeight: 600, color: T.tert, padding: "12px 16px", textTransform: "uppercase", letterSpacing: "0.06em" }}>{h}</th>
                      ))}
                      <th style={{ padding: "12px 16px" }} />
                    </tr>
                  </thead>
                  <tbody>
                    {comptaList.map((m, i) => {
                      const status = getAboStatus(m.abonnement_fin);
                      const col = ABO_COLORS[status];
                      const days = daysLeft(m.abonnement_fin);
                      return (
                        <tr key={m.id} style={{ borderBottom: i < comptaList.length - 1 ? `1px solid ${T.sep}` : "none", cursor: "pointer" }}
                          onMouseEnter={e => (e.currentTarget.style.background = T.rowHover)}
                          onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
                          onClick={() => openDrawer(m)}>
                          <td style={{ padding: "12px 16px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              <div style={{ width: 30, height: 30, borderRadius: "50%", background: T.surfForm, border: `1px solid ${T.border}`, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: 12, color: T.label, flexShrink: 0 }}>
                                {m.logo_url ? <img src={m.logo_url} alt={m.nom} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (m.nom?.[0] || "?").toUpperCase()}
                              </div>
                              <span style={{ fontSize: 14, fontWeight: 500, color: T.label }}>{m.nom || "—"}</span>
                            </div>
                          </td>
                          <td style={{ padding: "12px 16px", fontSize: 13, color: T.sec }}>{m.abonnement_type ? ABO_LABELS[m.abonnement_type] : "—"}</td>
                          <td style={{ padding: "12px 16px", fontSize: 13, color: T.sec }}>{formatDateSec(m.abonnement_debut)}</td>
                          <td style={{ padding: "12px 16px", fontSize: 13, color: status === "expire" ? "#C0392B" : T.sec }}>{formatDateSec(m.abonnement_fin)}</td>
                          <td style={{ padding: "12px 16px" }}>
                            <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 8px", borderRadius: 6, background: col.bg, color: col.fg, whiteSpace: "nowrap" }}>
                              {col.label}{status === "bientot" ? ` (${days}j)` : status === "actif" ? ` (${days}j)` : ""}
                            </span>
                          </td>
                          <td style={{ padding: "12px 16px", fontSize: 13, color: T.sec }}>
                            {m.abonnement_paiements?.length ? `${m.abonnement_paiements.length} paiement${m.abonnement_paiements.length > 1 ? "s" : ""}` : "—"}
                          </td>
                          <td style={{ padding: "12px 12px", textAlign: "right" }}>
                            <button onClick={e => { e.stopPropagation(); openPaiementModal(m); }}
                              style={{ fontSize: 12, fontWeight: 600, padding: "7px 12px", borderRadius: 8, background: T.btnBg, color: T.btnFg, border: "none", cursor: "pointer", whiteSpace: "nowrap" }}>
                              + Paiement
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}


        {/* ── Documents (Contrat + Facture) ── */}
        {tab === "documents" && (
          <div style={{ maxWidth: 680 }}>
            {/* Switch Contrat / Facture */}
            <div style={{ display: "flex", background: T.tabsBg, borderRadius: 10, padding: 3, marginBottom: 20, width: "fit-content" }}>
              {(["contrat", "facture"] as const).map(dt => (
                <button key={dt} onClick={() => setDocType(dt)}
                  style={{ padding: "7px 24px", borderRadius: 8, fontSize: 14, fontWeight: docType === dt ? 600 : 400, background: docType === dt ? T.tabActiveBg : "transparent", color: docType === dt ? T.tabActiveFg : T.tabInactiveFg, border: "none", cursor: "pointer", boxShadow: docType === dt ? T.shadow : "none", transition: "all 0.15s" }}>
                  {dt === "contrat" ? "Contrat" : "Facture"}
                </button>
              ))}
            </div>

            {docType === "contrat" && <>
              <div style={{ ...G, borderRadius: 18, padding: "24px 28px", marginBottom: 16 }}>
                <p style={{ fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: T.tert, marginBottom: 16 }}>Générer un contrat</p>

                <div style={{ marginBottom: 16 }}>
                  <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Marchand</p>
                  <select value={ctMarchandId} onChange={e => chargerMarchandContrat(e.target.value)} style={{ ...inputStyle, width: "100%" }}>
                    <option value="">Sélectionner un marchand…</option>
                    {marchands.map(m => <option key={m.id} value={m.id}>{m.nom || m.email}</option>)}
                  </select>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Référence contrat</p>
                    <input value={ctRef} onChange={e => setCtRef(e.target.value)} style={{ ...inputStyle }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Date du contrat</p>
                    <input type="date" value={ctDate} onChange={e => setCtDate(e.target.value)} style={{ ...inputStyle }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Date de début</p>
                    <input type="date" value={ctDebut} onChange={e => setCtDebut(e.target.value)} style={{ ...inputStyle }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Formule</p>
                    <select value={ctType} onChange={e => { const t = e.target.value as AboType; setCtType(t); setCtPrix(prixParFormule(t, ctDevise)); }} style={{ ...inputStyle }}>
                      <option value="mensuel">Mensuel</option>
                      <option value="6mois">6 mois</option>
                      <option value="annuel">Annuel</option>
                    </select>
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Montant</p>
                    <input value={ctPrix} onChange={e => setCtPrix(e.target.value)} style={{ ...inputStyle }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Devise</p>
                    <select value={ctDevise} onChange={e => { setCtDevise(e.target.value); setCtPrix(prixParFormule(ctType, e.target.value)); }} style={{ ...inputStyle }}>
                      <option value="DH">DH (Maroc)</option>
                      <option value="€">€ (Europe)</option>
                      <option value="RON">RON (Roumanie)</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 20 }}>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Nom du marchand</p>
                    <input value={ctNom} onChange={e => setCtNom(e.target.value)} placeholder="Nom de l'établissement" style={{ ...inputStyle }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Email</p>
                    <input value={ctEmail} onChange={e => setCtEmail(e.target.value)} placeholder="email@etablissement.com" style={{ ...inputStyle }} />
                  </div>
                  <div style={{ gridColumn: "1/-1" }}>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Adresse</p>
                    <input value={ctAdresse} onChange={e => setCtAdresse(e.target.value)} placeholder="Adresse, ville, pays" style={{ ...inputStyle }} />
                  </div>
                </div>

                <button onClick={async () => { setDownloadingDoc(true); await telechargerContrat(); setDownloadingDoc(false); }} disabled={downloadingDoc}
                  style={{ width: "100%", padding: "13px", borderRadius: 12, background: T.btnBg, color: T.btnFg, fontSize: 14, fontWeight: 600, border: "none", cursor: downloadingDoc ? "default" : "pointer", opacity: downloadingDoc ? 0.7 : 1 }}>
                  {downloadingDoc ? "Génération en cours…" : "Télécharger en PDF"}
                </button>
              </div>
              <p style={{ fontSize: 12, color: T.tert, textAlign: "center" }}>
                Le contrat s&apos;ouvre dans un nouvel onglet · Ctrl+P ou Cmd+P pour sauvegarder en PDF
              </p>
            </>}

            {docType === "facture" && <>
              <div style={{ ...G, borderRadius: 18, padding: "24px 28px", marginBottom: 16 }}>
                <p style={{ fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: T.tert, marginBottom: 16 }}>Générer une facture</p>

                <div style={{ marginBottom: 16 }}>
                  <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Marchand</p>
                  <select value={faMarchandId} onChange={e => chargerMarchandFacture(e.target.value)} style={{ ...inputStyle, width: "100%" }}>
                    <option value="">Sélectionner un marchand…</option>
                    {marchands.map(m => <option key={m.id} value={m.id}>{m.nom || m.email}</option>)}
                  </select>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>N° facture</p>
                    <input value={faRef} onChange={e => setFaRef(e.target.value)} style={{ ...inputStyle }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Date de facturation</p>
                    <input type="date" value={faDate} onChange={e => setFaDate(e.target.value)} style={{ ...inputStyle }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Début de période</p>
                    <input type="date" value={faEcheance} onChange={e => setFaEcheance(e.target.value)} style={{ ...inputStyle }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Formule</p>
                    <select value={faType} onChange={e => { const t = e.target.value as AboType; setFaType(t); setFaPrix(prixParFormule(t, faDevise)); }} style={{ ...inputStyle }}>
                      <option value="mensuel">Mensuel</option>
                      <option value="6mois">6 mois</option>
                      <option value="annuel">Annuel</option>
                    </select>
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Montant</p>
                    <input value={faPrix} onChange={e => setFaPrix(e.target.value)} style={{ ...inputStyle }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Devise</p>
                    <select value={faDevise} onChange={e => { setFaDevise(e.target.value); setFaPrix(prixParFormule(faType, e.target.value)); }} style={{ ...inputStyle }}>
                      <option value="DH">DH (Maroc)</option>
                      <option value="€">€ (Europe)</option>
                      <option value="RON">RON (Roumanie)</option>
                    </select>
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Mode de paiement</p>
                    <select value={faPaiement} onChange={e => setFaPaiement(e.target.value as "virement"|"especes"|"cheque")} style={{ ...inputStyle }}>
                      <option value="virement">Virement bancaire</option>
                      <option value="especes">Espèces</option>
                      <option value="cheque">Chèque</option>
                    </select>
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Statut</p>
                    <select value={faStatut} onChange={e => setFaStatut(e.target.value as "emise"|"payee")} style={{ ...inputStyle }}>
                      <option value="emise">Émise (en attente)</option>
                      <option value="payee">Payée</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 20 }}>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Nom du marchand</p>
                    <input value={faNom} onChange={e => setFaNom(e.target.value)} placeholder="Nom de l'établissement" style={{ ...inputStyle }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Email</p>
                    <input value={faEmail} onChange={e => setFaEmail(e.target.value)} placeholder="email@etablissement.com" style={{ ...inputStyle }} />
                  </div>
                  <div style={{ gridColumn: "1/-1" }}>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Adresse</p>
                    <input value={faAdresse} onChange={e => setFaAdresse(e.target.value)} placeholder="Adresse, ville, pays" style={{ ...inputStyle }} />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 20 }}>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Remise (montant)</p>
                    <input value={faRemise} onChange={e => setFaRemise(e.target.value)} placeholder={`0 ${faDevise}`} style={{ ...inputStyle }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 12, color: T.sec, marginBottom: 6 }}>Intitulé de la remise</p>
                    <input value={faRemiseLabel} onChange={e => setFaRemiseLabel(e.target.value)} placeholder="Ex : Remise lancement, Promo…" style={{ ...inputStyle }} />
                  </div>
                </div>

                {faRemise && parseFloat(faRemise) > 0 && (
                  <div style={{ background: "rgba(255,59,48,0.06)", border: "1px solid rgba(255,59,48,0.15)", borderRadius: 10, padding: "10px 14px", marginBottom: 16, fontSize: 13 }}>
                    <span style={{ color: T.sec }}>Total après remise : </span>
                    <strong style={{ color: T.label }}>{Math.max(0, (parseFloat(faPrix.replace(/\s/g,""))||0) - (parseFloat(faRemise.replace(/\s/g,""))||0))} {faDevise}</strong>
                  </div>
                )}

                <button onClick={async () => { setDownloadingDoc(true); await telechargerFacture(); setDownloadingDoc(false); }} disabled={downloadingDoc}
                  style={{ width: "100%", padding: "13px", borderRadius: 12, background: T.btnBg, color: T.btnFg, fontSize: 14, fontWeight: 600, border: "none", cursor: downloadingDoc ? "default" : "pointer", opacity: downloadingDoc ? 0.7 : 1 }}>
                  {downloadingDoc ? "Génération en cours…" : "Télécharger en PDF"}
                </button>
              </div>
              <p style={{ fontSize: 12, color: T.tert, textAlign: "center" }}>
                La facture s&apos;ouvre dans un nouvel onglet · Ctrl+P ou Cmd+P pour sauvegarder en PDF
              </p>
            </>}
          </div>
        )}

      </div>
    </div>
    </main>
  );
}

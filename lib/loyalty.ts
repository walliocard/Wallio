import { db } from "./firebase";
import {
  collection, doc, getDoc, getDocs, setDoc, addDoc,
  updateDoc, query, where, limit, serverTimestamp, Timestamp, deleteField,
} from "firebase/firestore";
import { v4 as uuid } from "uuid";

export type Marchand = {
  id: string;
  nom: string;
  actif: boolean;
  objectif_tampons: number;
  nom_recompense: string;
  icone_tampons: string;
  couleur_principale: string;
  couleur_secondaire: string;
  anti_doublon_delai: number;
  fuseau_horaire: string;
  nfc_id?: string;
  logo_url?: string;
  slogan?: string;
  template_id?: string;
  palette_id?: string;
  parrainage_actif?: boolean;
  mode_recompense?: "cyclique" | "progressif" | "flex";
  paliers?: { tampons: number; recompense: string }[];
  palier_intermediaire?: number;
  nom_recompense_petit?: string;
  nom_recompense_grand?: string;
};

export type Client = {
  id: string;
  prenom: string;
  nom: string;
  telephone: string;
  date_naissance: string;
  wallet_id: string;
  marchand_id: string;
  email?: string;
  tampons: number;
  date_inscription?: Timestamp;
  derniere_visite?: Timestamp;
  recompense_en_attente?: boolean;
  birthday_bonus?: boolean;
  apns_push_token?: string;
  apns_device_lib_id?: string;
  wallet_type?: "apple" | "google";
  fcm_token?: string;
  parrain_id?: string;
  parrain_recompense?: boolean;
  paliers_valides?: boolean[];
  choix_en_attente?: boolean;
  choix_fait?: "petit" | "grand";
  derniere_visite_force?: Timestamp;
};

export type TamponResult =
  | { type: "ok"; tampons: number; objectif: number; prenom: string; double?: boolean; birthday?: boolean; birthday_offre?: string; prochainRecompense?: string }
  | { type: "recompense"; prenom: string; nom_recompense: string; tampons: number; palier_index?: number; paliers_valides?: boolean[]; birthday?: boolean; birthday_offre?: string }
  | { type: "choix_requis"; prenom: string; tampons: number; palier_intermediaire: number; nom_recompense_petit: string; nom_recompense_grand: string; birthday?: boolean; birthday_offre?: string }
  | { type: "anti_doublon"; prenom: string; secondes_restantes: number; tampons: number; objectif: number }
  | { type: "not_found" };

// ─── Marchands ────────────────────────────────────────────────────────────────

export async function getMarchandByNfcId(nfcId: string): Promise<Marchand | null> {
  const q = query(collection(db, "marchands"), where("nfc_id", "==", nfcId));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return { id: snap.docs[0].id, ...snap.docs[0].data() } as Marchand;
}

export async function getMarchandById(id: string): Promise<Marchand | null> {
  const snap = await getDoc(doc(db, "marchands", id));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as Marchand;
}

export async function genererNfcId(marchandId: string): Promise<string> {
  const nfcId = uuid().replace(/-/g, "").slice(0, 12);
  await updateDoc(doc(db, "marchands", marchandId), { nfc_id: nfcId });
  return nfcId;
}

// ─── Clients ──────────────────────────────────────────────────────────────────

export async function getClientByWalletId(walletId: string, marchandId: string): Promise<Client | null> {
  const q = query(
    collection(db, "clients"),
    where("wallet_id", "==", walletId),
    where("marchand_id", "==", marchandId)
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return { id: snap.docs[0].id, ...snap.docs[0].data() } as Client;
}

function normaliseTel(tel: string): string {
  // Normalise vers +XXXXXXXXXXX pour comparaison
  const digits = tel.replace(/\D/g, "");
  if (tel.startsWith("+")) return `+${digits}`;
  // Numéro marocain local : 0XXXXXXXXX → +212XXXXXXXXX
  if (digits.startsWith("212") && digits.length === 12) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 10) return `+212${digits.slice(1)}`;
  return tel.trim();
}

export async function getClientByTelephone(telephone: string, marchandId: string): Promise<Client | null> {
  const telNorm = normaliseTel(telephone);
  // Requête directe par téléphone normalisé + marchand_id (index composé Firestore)
  const snap = await getDocs(query(
    collection(db, "clients"),
    where("marchand_id", "==", marchandId),
    where("telephone", "==", telNorm),
    limit(5)
  ));
  if (snap.empty) return null;
  const best = snap.docs.find(d => d.data().apns_push_token) ?? snap.docs[0];
  return { id: best.id, ...best.data() } as Client;
}

// Trouve le client Apple/Google Wallet actif (même téléphone, même marchand)
export async function getWalletClientByTelephone(telephone: string, marchandId: string): Promise<Client | null> {
  const telNorm = normaliseTel(telephone);
  const snap = await getDocs(query(
    collection(db, "clients"),
    where("marchand_id", "==", marchandId),
    where("telephone", "==", telNorm),
    limit(5)
  ));
  const clients = snap.docs.map(d => ({ id: d.id, ...d.data() } as Client));
  return clients.find(c => c.apns_push_token || c.wallet_type) ?? null;
}

export async function setClientEmail(telephone: string, email: string): Promise<void> {
  const q = query(collection(db, "clients"), where("telephone", "==", telephone));
  const snap = await getDocs(q);
  await Promise.all(snap.docs.map(d => updateDoc(d.ref, { email })));
}

export async function creerClient(data: {
  prenom: string;
  nom: string;
  telephone: string;
  date_naissance: string;
  marchand_id: string;
  parrain_wallet_id?: string;
  email?: string;
}): Promise<{ clientId: string; walletId: string }> {
  const { parrain_wallet_id, email, ...clientData } = data;
  const walletId = uuid();
  const ref = doc(collection(db, "clients"));
  const docData: Record<string, unknown> = {
    ...clientData,
    wallet_id: walletId,
    wallet_type: "apple",
    recompense_en_attente: false,
    date_inscription: serverTimestamp(),
    // derniere_visite intentionnellement absent : posé par ajouterTampon() au 1er vrai scan
  };
  if (email) docData.email = email;
  if (parrain_wallet_id) {
    docData.tampons = 1;          // tampon de bienvenue pour le filleul
    docData.parrain_id = parrain_wallet_id;
    docData.parrain_recompense = false;
    // derniere_visite absent intentionnellement : 1er vrai scan pas bloqué par anti-doublon
  } else {
    docData.tampons = 0;
  }
  await setDoc(ref, docData);
  return { clientId: ref.id, walletId };
}

// ─── Tampons ──────────────────────────────────────────────────────────────────

export async function ajouterTampon(
  client: Client,
  marchand: Marchand,
  forceOverride = false
): Promise<TamponResult> {
  // ── Mode flex : si choix en attente, on bypasse tout et on retourne choix_requis ─
  if (marchand.mode_recompense === "flex" && client.choix_en_attente) {
    // État incohérent : tampons retombés sous le palier suite à retrait manuel
    // → on efface le flag et on continue normalement
    if (client.tampons < marchand.palier_intermediaire!) {
      await updateDoc(doc(db, "clients", client.id), { choix_en_attente: deleteField() });
      client = { ...client, choix_en_attente: undefined };
    } else {
      return {
        type: "choix_requis",
        prenom: client.prenom,
        tampons: client.tampons,
        palier_intermediaire: marchand.palier_intermediaire!,
        nom_recompense_petit: marchand.nom_recompense_petit!,
        nom_recompense_grand: marchand.nom_recompense_grand!,
      };
    }
  }

  // Anti-doublon — ignoré si le marchand force manuellement
  if (!forceOverride && client.derniere_visite) {
    const maintenant = Date.now() / 1000;
    const ecoulee = maintenant - client.derniere_visite.seconds;
    if (ecoulee < marchand.anti_doublon_delai) {
      return {
        type: "anti_doublon",
        prenom: client.prenom,
        secondes_restantes: Math.ceil(marchand.anti_doublon_delai - ecoulee),
        tampons: client.tampons ?? 0,
        objectif: marchand.objectif_tampons,
      };
    }
  }

  // ── Auto-validation récompense non réclamée ──────────────────────────────
  // Si le client a une récompense en attente non validée depuis la visite
  // précédente, on la considère perdue et on repart proprement.
  if (client.recompense_en_attente) {
    const autoUpdate: Record<string, unknown> = { recompense_en_attente: false };
    let newTampons = client.tampons;
    let newPaliersValides = client.paliers_valides;

    if (marchand.mode_recompense === "flex") {
      const seuil = client.choix_fait === "grand"
        ? marchand.objectif_tampons
        : (marchand.palier_intermediaire ?? 0);
      newTampons = Math.max(0, client.tampons - seuil);
      autoUpdate.tampons = newTampons;
      autoUpdate.choix_fait = deleteField();
      autoUpdate.choix_en_attente = deleteField();
    } else if (marchand.mode_recompense === "progressif" && marchand.paliers?.length) {
      const paliers = marchand.paliers;
      const pv = [...(client.paliers_valides || [])];
      const pidx = paliers.findIndex((p, i) => !pv[i] && client.tampons >= p.tampons);
      if (pidx !== -1) {
        pv[pidx] = true;
        const cycleTermine = pv.filter(Boolean).length >= paliers.length;
        newPaliersValides = cycleTermine ? [] : pv;
        autoUpdate.paliers_valides = newPaliersValides;
        if (cycleTermine) { newTampons = 0; autoUpdate.tampons = 0; }
      }
    }
    // Cyclique : tampons déjà à 0 quand récompense déclenchée, rien à changer

    await updateDoc(doc(db, "clients", client.id), autoUpdate);
    addDoc(collection(db, "marchands", marchand.id, "historique"), {
      client_id: client.id,
      client_prenom: client.prenom,
      client_nom: client.nom || "",
      tampons_apres: newTampons,
      recompense: true,
      type: "auto_validation",
      added_by: "Client",
      created_at: serverTimestamp(),
    }).catch(() => {});

    client = {
      ...client,
      tampons: newTampons,
      recompense_en_attente: false,
      choix_fait: undefined,
      choix_en_attente: undefined,
      paliers_valides: newPaliersValides,
    };
  }

  const c = client as Record<string, unknown>;
  const m = marchand as Record<string, unknown>;

  // Bonus anniversaire — valide uniquement le jour même de l'anniversaire
  let birthdayBonus = c.birthday_bonus === true;
  if (birthdayBonus && client.date_naissance) {
    const today = new Date();
    const todaySuffix = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const dobSuffix = (client.date_naissance as string).slice(5, 10);
    if (dobSuffix !== todaySuffix) birthdayBonus = false; // pas aujourd'hui → pas de bonus
  }

  // Type d'offre anniversaire : "double" (défaut) ou "custom" (offre libre)
  const annivRaw = (m.automatisations as Record<string, unknown> | undefined)?.anniversaire as Record<string, unknown> | undefined;
  const birthdayType = (annivRaw?.type as string | undefined) ?? "double";
  const birthdayOffre = (annivRaw?.offre as string | undefined) ?? "";

  // Double tampons : actif si marchand.double_tampons_fin est dans le futur
  const doubleFin = m.double_tampons_fin as string | undefined;
  const doubleActif = doubleFin ? new Date(doubleFin) > new Date() : false;
  // Double tampon anniversaire uniquement si type = "double" (pas si offre custom)
  const birthdayDouble = birthdayBonus && birthdayType === "double";
  const increment = (doubleActif || birthdayDouble) ? 2 : 1;

  // Flags à nettoyer : birthday_bonus consommé + relance_pending réinitialisé
  const extraUpdate: Record<string, unknown> = {};
  // Mode "double" : auto-consommé au scan. Mode "custom" : reste true jusqu'à validation manuelle du marchand.
  if (birthdayBonus && birthdayType === "double") extraUpdate.birthday_bonus = false;
  if (c.relance_pending) extraUpdate.relance_pending = false;
  const nouveauxTampons = client.tampons + increment;

  // ── Mode progressif ────────────────────────────────────────────────────────
  if (marchand.mode_recompense === "progressif" && marchand.paliers?.length) {
    const paliers = marchand.paliers;
    const enrolling = client.paliers_valides === undefined;
    // Option C : tampons gagnés en cyclique avant le switch → paliers déjà dépassés
    // pré-marqués comme validés, sans les déclencher rétroactivement.
    // Si tous les paliers sont dépassés (objectif cyclique > dernier palier progressif),
    // on repart d'un cycle propre avec seulement le scan actuel.
    let pv: boolean[] = client.paliers_valides ?? [];
    let tamponsAEcrire = nouveauxTampons;
    if (enrolling && client.tampons > 0) {
      const pvCandidat = paliers.map(p => client.tampons >= p.tampons);
      if (pvCandidat.every(Boolean)) {
        pv = [];
        tamponsAEcrire = increment;
      } else {
        pv = pvCandidat;
      }
    }

    const palierIndex = paliers.findIndex((p, i) => !pv[i] && tamponsAEcrire >= p.tampons);

    if (palierIndex !== -1) {
      await updateDoc(doc(db, "clients", client.id), {
        tampons: tamponsAEcrire,
        recompense_en_attente: true,
        derniere_visite: serverTimestamp(),
        paliers_valides: pv,
        ...extraUpdate,
      });
      return {
        type: "recompense",
        prenom: client.prenom,
        nom_recompense: paliers[palierIndex].recompense,
        tampons: tamponsAEcrire,
        palier_index: palierIndex,
        paliers_valides: pv,
        birthday: birthdayBonus,
        ...(birthdayBonus && birthdayType === "custom" && birthdayOffre ? { birthday_offre: birthdayOffre } : {}),
      };
    }

    const prochainPalier = paliers.find((p, i) => !pv[i] && p.tampons > tamponsAEcrire)
      ?? paliers[paliers.length - 1];

    await updateDoc(doc(db, "clients", client.id), {
      tampons: tamponsAEcrire,
      derniere_visite: serverTimestamp(),
      paliers_valides: pv,
      ...extraUpdate,
    });
    return {
      type: "ok",
      tampons: tamponsAEcrire,
      objectif: prochainPalier.tampons,
      prenom: client.prenom,
      double: doubleActif && !birthdayBonus,
      birthday: birthdayBonus,
      prochainRecompense: prochainPalier.recompense,
      ...(birthdayBonus && birthdayType === "custom" && birthdayOffre ? { birthday_offre: birthdayOffre } : {}),
    };
  }

  // ── Mode flex ──────────────────────────────────────────────────────────────
  if (marchand.mode_recompense === "flex") {
    const palier = marchand.palier_intermediaire!;
    const objectif = marchand.objectif_tampons;
    const nomPetit = marchand.nom_recompense_petit!;
    const nomGrand = marchand.nom_recompense_grand!;
    const offreCustom = birthdayBonus && birthdayType === "custom" && birthdayOffre ? { birthday_offre: birthdayOffre } : {};

    // Chemin "grand" : client a choisi de continuer, vérifie l'objectif final
    if (client.choix_fait === "grand" && nouveauxTampons >= objectif) {
      await updateDoc(doc(db, "clients", client.id), {
        tampons: nouveauxTampons,
        recompense_en_attente: true,
        choix_en_attente: deleteField(),
        derniere_visite: serverTimestamp(),
        ...extraUpdate,
      });
      return {
        type: "recompense",
        prenom: client.prenom,
        nom_recompense: nomGrand,
        tampons: nouveauxTampons,
        birthday: birthdayBonus,
        ...offreCustom,
      };
    }

    // Palier intermédiaire atteint (pas encore choisi)
    if (nouveauxTampons >= palier && !client.choix_fait) {
      await updateDoc(doc(db, "clients", client.id), {
        tampons: nouveauxTampons,
        choix_en_attente: true,
        derniere_visite: serverTimestamp(),
        ...extraUpdate,
      });
      return {
        type: "choix_requis",
        prenom: client.prenom,
        tampons: nouveauxTampons,
        palier_intermediaire: palier,
        nom_recompense_petit: nomPetit,
        nom_recompense_grand: nomGrand,
        birthday: birthdayBonus,
        ...(birthdayBonus && birthdayType === "custom" && birthdayOffre ? { birthday_offre: birthdayOffre } : {}),
      };
    }

    // Progression normale
    const objectifAffiche = client.choix_fait === "grand" ? objectif : palier;
    await updateDoc(doc(db, "clients", client.id), {
      tampons: nouveauxTampons,
      derniere_visite: serverTimestamp(),
      choix_en_attente: deleteField(),
      ...extraUpdate,
    });
    return {
      type: "ok",
      tampons: nouveauxTampons,
      objectif: objectifAffiche,
      prenom: client.prenom,
      double: doubleActif && !birthdayBonus,
      birthday: birthdayBonus,
      prochainRecompense: client.choix_fait === "grand" ? nomGrand : nomPetit,
      ...offreCustom,
    };
  }

  // ── Mode cyclique (défaut) ─────────────────────────────────────────────────
  const objectif = marchand.objectif_tampons;
  if (nouveauxTampons >= objectif) {
    await updateDoc(doc(db, "clients", client.id), {
      tampons: 0,
      recompense_en_attente: true,
      derniere_visite: serverTimestamp(),
      ...extraUpdate,
    });
    const offreCustom = birthdayBonus && birthdayType === "custom" && birthdayOffre ? { birthday_offre: birthdayOffre } : {};
    return { type: "recompense", prenom: client.prenom, nom_recompense: marchand.nom_recompense, tampons: nouveauxTampons, birthday: birthdayBonus, ...offreCustom };
  }

  await updateDoc(doc(db, "clients", client.id), { tampons: nouveauxTampons, derniere_visite: serverTimestamp(), ...extraUpdate });
  const offreCustom = birthdayBonus && birthdayType === "custom" && birthdayOffre ? { birthday_offre: birthdayOffre } : {};
  return { type: "ok", tampons: nouveauxTampons, objectif, prenom: client.prenom, double: doubleActif && !birthdayBonus, birthday: birthdayBonus, ...offreCustom };
}

export async function validerRecompense(
  clientId: string,
  mode?: "cyclique" | "progressif" | "flex",
  palierIndex?: number,
  paliersValides?: boolean[],
  totalPaliers?: number,
  tamponsActuels?: number,
  seuilReset?: number,
) {
  if (mode === "flex" && seuilReset !== undefined && tamponsActuels !== undefined) {
    const nouveauxTampons = Math.max(0, tamponsActuels - seuilReset);
    await updateDoc(doc(db, "clients", clientId), {
      recompense_en_attente: false,
      choix_fait: deleteField(),
      choix_en_attente: deleteField(),
      tampons: nouveauxTampons,
    });
    return;
  }

  if (mode === "progressif" && palierIndex !== undefined) {
    const nouveauxPV = [...(paliersValides || [])];
    nouveauxPV[palierIndex] = true;
    // Dernier palier validé → repart à zéro (nouveau cycle)
    const cycleTermine = totalPaliers !== undefined && nouveauxPV.filter(Boolean).length >= totalPaliers;
    await updateDoc(doc(db, "clients", clientId), {
      recompense_en_attente: false,
      paliers_valides: cycleTermine ? [] : nouveauxPV,
      ...(cycleTermine ? { tampons: 0 } : {}),
    });
  } else if (mode === "progressif") {
    // palierIndex introuvable en mode progressif — ne jamais reset les tampons
    await updateDoc(doc(db, "clients", clientId), { recompense_en_attente: false });
  } else {
    await updateDoc(doc(db, "clients", clientId), { recompense_en_attente: false, tampons: 0 });
  }
}

// ─── Utils ────────────────────────────────────────────────────────────────────

export function formatTemps(secondes: number): string {
  if (secondes < 3600) return `${Math.ceil(secondes / 60)} min`;
  if (secondes < 86400) return `${Math.ceil(secondes / 3600)} h`;
  return `${Math.ceil(secondes / 86400)} jour${Math.ceil(secondes / 86400) > 1 ? "s" : ""}`;
}

export function formatTempsDepuis(ts?: { seconds: number } | null): string {
  if (!ts) return "jamais";
  const date = new Date(ts.seconds * 1000);
  const sec = (Date.now() - ts.seconds * 1000) / 1000;
  if (sec < 60) return "à l'instant";
  if (sec < 3600) return `il y a ${Math.floor(sec / 60)} min`;
  const now = new Date();
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
  const dateDay = new Date(date); dateDay.setHours(0, 0, 0, 0);
  const time = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (dateDay.getTime() === today.getTime()) return `aujourd'hui à ${time}`;
  if (dateDay.getTime() === yesterday.getTime()) return `hier à ${time}`;
  const days = Math.floor(sec / 86400);
  if (days < 7) return `il y a ${days} jours`;
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

export async function setTampons(clientId: string, tampons: number, paliersValides?: boolean[], clearChoix = false): Promise<void> {
  const val = Math.max(0, tampons);
  await updateDoc(doc(db, "clients", clientId), {
    tampons: val,
    ...(paliersValides !== undefined
      ? { paliers_valides: paliersValides }
      : val === 0 ? { paliers_valides: [] } : {}),
    ...(clearChoix ? { choix_en_attente: deleteField(), choix_fait: deleteField(), recompense_en_attente: false } : {}),
  });
}

export const WALLET_KEY = (marchandId: string) => `wallio_${marchandId}`;

// ─── Parrainage ───────────────────────────────────────────────────────────────

// Crédite 1 tampon fixe au parrain (bypass anti-doublon, jamais doublé).
// Retourne le wallet_id du parrain pour déclencher le push Wallet côté appelant.
export async function traiterParrainage(
  parrainWalletId: string,
  marchandId: string,
): Promise<{ walletId: string; recompense: boolean } | null> {
  const q = query(
    collection(db, "clients"),
    where("wallet_id", "==", parrainWalletId),
    where("marchand_id", "==", marchandId),
    limit(1),
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;

  const parrainDoc = snap.docs[0];
  const parrain = { id: parrainDoc.id, ...parrainDoc.data() } as Client;

  const marchandSnap = await getDoc(doc(db, "marchands", marchandId));
  if (!marchandSnap.exists()) return null;
  const marchand = { id: marchandSnap.id, ...marchandSnap.data() } as Marchand;

  // +1 fixe : jamais doublé par promo double_tampons, bypass anti-doublon
  // Ne met PAS à jour derniere_visite — c'est un bonus, pas une vraie visite
  const nouveaux = parrain.tampons + 1;

  // ── Mode progressif ──────────────────────────────────────────────────────────
  if (marchand.mode_recompense === "progressif" && marchand.paliers?.length) {
    const paliers = marchand.paliers;
    const enrolling = parrain.paliers_valides === undefined;
    const pv: boolean[] = enrolling && parrain.tampons > 0
      ? paliers.map(p => parrain.tampons >= p.tampons)
      : (parrain.paliers_valides ?? []);
    const palierIndex = paliers.findIndex((p, i) => !pv[i] && nouveaux >= p.tampons);

    if (palierIndex !== -1) {
      await updateDoc(doc(db, "clients", parrain.id), {
        tampons: nouveaux,
        recompense_en_attente: true,
        paliers_valides: pv,
      });
      return { walletId: parrainWalletId, recompense: true };
    }

    await updateDoc(doc(db, "clients", parrain.id), {
      tampons: nouveaux,
      paliers_valides: pv,
    });
    return { walletId: parrainWalletId, recompense: false };
  }

  // ── Mode flex ────────────────────────────────────────────────────────────────
  if (marchand.mode_recompense === "flex" && marchand.palier_intermediaire) {
    const palier = marchand.palier_intermediaire;
    // Chemin "grand" : parrain avait déjà choisi de continuer, atteint l'objectif
    if (parrain.choix_fait === "grand" && nouveaux >= marchand.objectif_tampons) {
      await updateDoc(doc(db, "clients", parrain.id), { tampons: nouveaux, recompense_en_attente: true });
      return { walletId: parrainWalletId, recompense: true };
    }
    // Palier intermédiaire atteint via parrainage (silencieux)
    if (nouveaux >= palier && !parrain.choix_fait && !parrain.choix_en_attente) {
      await updateDoc(doc(db, "clients", parrain.id), { tampons: nouveaux, choix_en_attente: true });
      return { walletId: parrainWalletId, recompense: false };
    }
    await updateDoc(doc(db, "clients", parrain.id), { tampons: nouveaux });
    return { walletId: parrainWalletId, recompense: false };
  }

  // ── Mode cyclique (défaut) ───────────────────────────────────────────────────
  const recompense = nouveaux >= marchand.objectif_tampons;
  await updateDoc(doc(db, "clients", parrain.id), recompense
    ? { tampons: 0, recompense_en_attente: true }
    : { tampons: nouveaux });
  return { walletId: parrainWalletId, recompense };
}

// Vérifie si le filleul a un parrain non encore récompensé et le récompense.
// Appelé après chaque tampon ajouté (NFC + QR). Bypass anti-doublon par design.
export async function checkEtRecompenseParrain(
  client: Client,
  marchandId: string,
): Promise<{ walletId: string; recompense: boolean } | null> {
  if (!client.parrain_id || client.parrain_recompense) return null;
  // Marquer immédiatement pour éviter un double-reward en cas de race condition
  await updateDoc(doc(db, "clients", client.id), { parrain_recompense: true });
  return traiterParrainage(client.parrain_id, marchandId);
}

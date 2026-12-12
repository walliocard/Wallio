import { adminDb } from "@/lib/admin";
import { buildPkpass } from "@/lib/apple-wallet/buildPass";
import { getWalletLang } from "@/lib/wallet-lang";

function prochainPalierInfo(m: Record<string, unknown>, client: Record<string, unknown>) {
  const paliers = (m.paliers as { tampons: number; recompense: string }[] | undefined) || [];
  if (m.mode_recompense === "progressif" && paliers.length > 0) {
    const pv = (client.paliers_valides as boolean[]) || [];
    const enrolled = client.paliers_valides !== undefined;
    const tampons = (client.tampons as number) || 0;
    const p = enrolled
      ? (paliers.find((x, i) => !pv[i]) ?? paliers[paliers.length - 1])
      : (paliers.find(x => x.tampons > tampons) ?? paliers[paliers.length - 1]);
    return { objectif: p.tampons, recompense: p.recompense };
  }
  if (m.mode_recompense === "flex") {
    const choixFait = client.choix_fait as string | undefined;
    const objectif = choixFait === "grand"
      ? ((m.objectif_tampons as number) || 10)
      : ((m.palier_intermediaire as number) || 5);
    const recompense = choixFait === "grand"
      ? ((m.nom_recompense_grand as string) || "")
      : ((m.nom_recompense_petit as string) || "");
    return { objectif, recompense };
  }
  return { objectif: (m.objectif_tampons as number) || 10, recompense: (m.nom_recompense as string) || "" };
}

// GET : Apple appelle cet endpoint après avoir reçu le push APNS pour télécharger le pass mis à jour
export async function GET(
  req: Request,
  { params }: { params: Promise<{ passTypeIdentifier: string; serialNumber: string }> }
) {
  const { serialNumber } = await params;

  const authHeader = req.headers.get("Authorization") ?? "";
  const authToken = authHeader.replace("ApplePass ", "").trim();
  const ifModifiedSince = req.headers.get("If-Modified-Since");

  const db = adminDb();

  const snap = await db
    .collection("clients")
    .where("wallet_id", "==", serialNumber)
    .where("apns_auth_token", "==", authToken)
    .limit(1)
    .get();

  // 410 Gone = Apple retire automatiquement la carte du Wallet du client
  if (snap.empty) return new Response(null, { status: 410 });

  const client = snap.docs[0].data();

  if (ifModifiedSince && client.apns_last_updated) {
    const sinceMs = new Date(ifModifiedSince).getTime();
    const updatedMs = new Date(client.apns_last_updated).getTime();
    if (updatedMs <= sinceMs) return new Response(null, { status: 304 });
  }

  const marchandDoc = await db.collection("marchands").doc(client.marchand_id).get();
  if (!marchandDoc.exists) return new Response(null, { status: 404 });
  const marchand = marchandDoc.data()!;

  const m = marchand;
  const ld = getWalletLang(m.langue as string | undefined);
  const palierInfo = prochainPalierInfo(m as Record<string, unknown>, client as Record<string, unknown>);

  // Sélection du message de notif par RÉCENCE : le plus récemment déclenché gagne CE push.
  // Candidats : message marchand (current_message / notif_sent_at), anniversaire (birthday_bonus_at),
  // relance (relance_pending_at). Chacun conserve son propre push APNS → tous finissent par être
  // délivrés ; au moment où le marchand envoie, son message est le plus récent donc il passe devant.
  const notifPick = (() => {
    const cands: { msg: string; at: number }[] = [];
    const cm = m.current_message as string | undefined;
    const cmExp = m.message_expires_at as string | undefined;
    const cmAt = m.notif_sent_at ? Date.parse(m.notif_sent_at as string) : NaN;
    if (cm && Number.isFinite(cmAt) && !(cmExp && new Date(cmExp) < new Date())) {
      cands.push({ msg: cm, at: cmAt });
    }
    if (client.birthday_bonus === true) {
      const a = (m.automatisations as Record<string, unknown> | undefined)?.anniversaire as Record<string, unknown> | undefined;
      cands.push({
        msg: (a?.message as string | undefined) || "Joyeux anniversaire !",
        at: client.birthday_bonus_at ? Date.parse(client.birthday_bonus_at as string) : 0,
      });
    }
    if (client.relance_pending === true) {
      const r = (m.automatisations as Record<string, unknown> | undefined)?.relance as Record<string, unknown> | undefined;
      const rm = r?.message as string | undefined;
      if (rm) cands.push({ msg: rm, at: client.relance_pending_at ? Date.parse(client.relance_pending_at as string) : 0 });
    }
    if (cands.length === 0) return { msg: undefined as string | undefined, at: undefined as string | undefined };
    const best = cands.sort((x, y) => y.at - x.at)[0];
    const atIso = Number.isFinite(best.at) && best.at > 0
      ? new Date(best.at).toISOString()
      : (m.notif_sent_at as string | undefined);
    return { msg: best.msg, at: atIso };
  })();

  const pkpass = await buildPkpass({
    walletId: serialNumber,
    authToken: client.apns_auth_token,
    merchantName: m.nom,
    logoUrl: m.logo_url || undefined,
    logoShape: (m.logo_shape as "square" | "round") || "square",
    logoCircleUrl: (m.logo_circle_url as string | undefined) || undefined,
    notifIconUrl: (m.apple_icon_url as string | undefined) || undefined,
    stripUrl: m.strip_url || undefined,
    backgroundColor: m.apple_bg_color || m.couleur_principale || "#1C1C1E",
    foregroundColor: m.apple_fg_color || undefined,
    labelColorHex: m.apple_label_color || undefined,
    stampsCurrent: client.tampons || 0,
    stampsObjective: palierInfo.objectif,
    rewardName: palierInfo.recompense || ld.reward,
    clientPrenom: client.prenom || "",
    clientNom: client.nom || "",
    primaryLabel: m.apple_primary_label || ld.stamps,
    rewardLabel: m.apple_reward_label || ld.reward,
    memberLabel: m.apple_member_label || ld.member,
    auxiliaryFields: [
      m.apple_aux1_value ? { label: m.apple_aux1_label || "INFO", value: m.apple_aux1_value } : null,
      m.apple_aux2_value ? { label: m.apple_aux2_label || "INFO", value: m.apple_aux2_value } : null,
    ].filter(Boolean) as { label: string; value: string }[],
    backInfo: (() => {
      const base = (m.apple_back_info as string | undefined) || "";
      if (m.mode_recompense === "flex" && client.choix_en_attente) {
        const petit = (m.nom_recompense_petit as string) || "Petite récompense";
        const grand = (m.nom_recompense_grand as string) || "Grande récompense";
        const msg = `Un choix vous attend au comptoir : ${petit} ou ${grand} ?`;
        return base ? `${msg}\n\n${base}` : msg;
      }
      return base || undefined;
    })(),
    description: m.apple_description || undefined,
    // Horodatage du dernier envoi → fait changer le champ déclencheur (last_notif) à chaque notif,
    // pour que le changeMessage parte même si le texte est identique (sinon notif générique).
    notifSentAt: notifPick.at,
    locations: m.apple_location ? [m.apple_location as { latitude: number; longitude: number; relevantText?: string }] : undefined,
    messagePush: notifPick.msg,
    stampsOnStrip:    m.apple_stamps_on_strip === true,
    stripStampStyle:  m.apple_strip_stamp_style || "dot",
    stampColor:       m.apple_stamp_color       || "#FFFFFF",
    stampPosition:    typeof m.apple_stamp_position === "number" ? m.apple_stamp_position : 50,
    stampSizePreset:  m.apple_stamp_size        || "m",
    stampThickness:   m.apple_stamp_thickness   ?? 2,
    stampText:        m.apple_stamp_text        || "",
    stampTextBold:    m.apple_stamp_text_bold   === true,
    stampTextItalic:  m.apple_stamp_text_italic === true,
    stampTextSize:    m.apple_stamp_text_size   ?? 1,
    stampLogoOpacity: m.apple_stamp_logo_opacity ?? 1,
  });

  const lastModified = client.apns_last_updated
    ? new Date(client.apns_last_updated).toUTCString()
    : new Date().toUTCString();

  return new Response(new Uint8Array(pkpass), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.apple.pkpass",
      "Last-Modified": lastModified,
      "Content-Length": String(pkpass.length),
      // Jamais de cache (Cloudflare/Vercel) : iOS doit toujours recevoir le pass frais,
      // sinon un pass périmé masque le changement → notif générique « carte modifiée ».
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      "Pragma": "no-cache",
    },
  });
}

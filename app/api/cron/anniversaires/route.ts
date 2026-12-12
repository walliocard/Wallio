import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { randomUUID } from "crypto";
import { adminDb, adminMessaging } from "@/lib/admin";
import { pushPassUpdate, pushAppAlert } from "@/lib/apple-wallet/apns";

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = adminDb();
  const messaging = adminMessaging();

  const today = new Date();
  const marchandsSnap = await db.collection("marchands")
    .where("actif", "==", true)
    .where("automatisations.anniversaire.actif", "==", true)
    .get();

  let traites = 0;

  for (const marchandDoc of marchandsSnap.docs) {
    const marchand = marchandDoc.data();
    const joursAvant = marchand.automatisations?.anniversaire?.jours_avant ?? 0;
    const message = marchand.automatisations?.anniversaire?.message as string | undefined;
    const logoUrl = marchand.logo_url as string | undefined;
    const fuseau = (marchand.fuseau_horaire as string) || "Africa/Casablanca";

    // "Aujourd'hui" dans le fuseau du marchand
    const localToday = new Date(today.toLocaleString("en-US", { timeZone: fuseau }));
    const dateRef = new Date(localToday);
    dateRef.setDate(dateRef.getDate() + joursAvant);
    const suffixRef = `${String(dateRef.getMonth() + 1).padStart(2, "0")}-${String(dateRef.getDate()).padStart(2, "0")}`;

    const clientsSnap = await db.collection("clients")
      .where("marchand_id", "==", marchandDoc.id)
      .get();

    const tokens: string[] = [];
    const clientIds: string[] = [];

    const currentYear = dateRef.getFullYear();

    for (const clientDoc of clientsSnap.docs) {
      const client = clientDoc.data();
      if (!client.date_naissance) continue;
      // Réinitialisation annuelle — on vérifie l'année, pas un flag permanent
      if (client.birthday_bonus_year === currentYear) continue;
      const dnSuffix = client.date_naissance.slice(5, 10);
      if (dnSuffix !== suffixRef) continue;

      const notifRecord = {
        id: randomUUID(),
        title: "Joyeux anniversaire !",
        body: message || "",
        marchandNom: (marchand.nom as string) || "",
        marchandId: marchandDoc.id,
        sentAt: new Date().toISOString(),
        read: false,
      };
      await clientDoc.ref.update({
        birthday_bonus: true,
        birthday_bonus_year: currentYear,
        birthday_bonus_at: new Date().toISOString(),
        notifs: FieldValue.arrayUnion(notifRecord),
      });

      if (client.fcm_token) {
        tokens.push(client.fcm_token);
        clientIds.push(clientDoc.id);
      }
      // Apple Wallet : push APNS pour que la carte se mette à jour avec le message d'anniv
      if (client.apns_push_token) {
        await clientDoc.ref.update({ apns_last_updated: new Date().toISOString() });
        pushPassUpdate(client.apns_push_token).catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes("410") || msg.includes("400")) {
            clientDoc.ref.update({ apns_push_token: null }).catch(() => {});
          }
        });
      }
      // App native iOS — notif push visible
      if (client.native_push_token && message) {
        pushAppAlert(client.native_push_token as string, "Joyeux anniversaire !", message, {
          url: "https://app.walliocard.com/mes-cartes",
        }).catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes("410") || msg.includes("400")) {
            clientDoc.ref.update({ native_push_token: null }).catch(() => {});
          }
        });
      }
      // Google Wallet : mise à jour du pass anniversaire
      const BASE = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.walliocard.com";
      if (client.wallet_type === "google" && client.wallet_id) {
        fetch(`${BASE}/api/google-wallet/push-update`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ walletId: client.wallet_id }),
        }).catch(() => {});
      }
      traites++;
    }

    if (tokens.length > 0 && message) {
      const batchRes = await messaging.sendEachForMulticast({
        tokens,
        notification: { title: `Joyeux anniversaire !`, body: message },
        webpush: {
          notification: { icon: logoUrl || "/wallio-instagram-profil.png", badge: "/favicon-32.png" },
          fcmOptions: { link: "https://app.walliocard.com/mes-cartes" },
        },
      });
      const invalid = ["messaging/registration-token-not-registered", "messaging/invalid-registration-token"];
      const cleanupBatch = db.batch();
      let hasCleanup = false;
      batchRes.responses.forEach((r, i) => {
        if (!r.success && r.error?.code && invalid.includes(r.error.code)) {
          cleanupBatch.update(db.collection("clients").doc(clientIds[i]), { fcm_token: null });
          hasCleanup = true;
        }
      });
      if (hasCleanup) await cleanupBatch.commit();
    }
  }

  return NextResponse.json({ ok: true, traites });
}

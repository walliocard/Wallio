import { Capacitor } from "@capacitor/core";

// App native cliente iOS uniquement : le push web (Notification/FCM) ne fonctionne PAS
// dans une WKWebView iOS → on passe par les push APNS natifs (@capacitor/push-notifications).
// Android reste en PWA (le web push y fonctionne), donc pas concerné ici.
export function isNativeIos(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";
  } catch {
    return false;
  }
}

// Demande la permission puis enregistre l'app auprès d'APNS.
// Résout avec le device token APNS (hex) ou null si refus / indisponible.
// Attend le device token APNS. IMPORTANT : on ATTEND que les écouteurs soient en place
// (await addListener) AVANT d'appeler register(), sinon l'événement "registration" peut
// partir avant qu'on l'écoute → token perdu → null. On retire les écouteurs à la fin
// (sinon ils s'accumulent à chaque ouverture).
// Diagnostic : dernier message d'erreur d'enregistrement APNS (lu côté serveur).
let _lastErr: string | null = null;
export function lastNativePushError(): string | null { return _lastErr; }

async function attendreToken(
  PushNotifications: typeof import("@capacitor/push-notifications").PushNotifications
): Promise<string | null> {
  _lastErr = null;
  return new Promise<string | null>((resolve) => {
    let done = false;
    const handles: { remove: () => Promise<void> }[] = [];
    const finish = async (v: string | null) => {
      if (done) return;
      done = true;
      for (const h of handles) { try { await h.remove(); } catch { /* */ } }
      resolve(v);
    };
    (async () => {
      handles.push(await PushNotifications.addListener("registration", (t) => { void finish(t.value); }));
      handles.push(await PushNotifications.addListener("registrationError", (e: unknown) => {
        try { _lastErr = (e && typeof e === "object" && "error" in e) ? String((e as { error: unknown }).error) : JSON.stringify(e); } catch { _lastErr = "registrationError"; }
        void finish(null);
      }));
      await PushNotifications.register();
    })().catch((e) => { _lastErr = `register_exception: ${String(e)}`; void finish(null); });
    setTimeout(() => { if (!done) _lastErr = _lastErr || "timeout_10s_sans_token"; void finish(null); }, 10000);
  });
}

export async function registerNativePush(): Promise<string | null> {
  if (!isNativeIos()) return null;
  const { PushNotifications } = await import("@capacitor/push-notifications");
  const perm = await PushNotifications.requestPermissions();
  if (perm.receive !== "granted") return null;
  return attendreToken(PushNotifications);
}

// Rafraîchit le token si la permission est DÉJÀ accordée (sans redemander).
// Les device tokens APNS peuvent changer → on remet à jour à chaque ouverture.
export async function refreshNativePushIfGranted(): Promise<string | null> {
  if (!isNativeIos()) return null;
  const { PushNotifications } = await import("@capacitor/push-notifications");
  const perm = await PushNotifications.checkPermissions();
  if (perm.receive !== "granted") return null;
  return attendreToken(PushNotifications);
}

// Navigation quand l'utilisateur tape sur la notif (data.url). À initialiser une fois.
export async function initNativePushTap(): Promise<void> {
  if (!isNativeIos()) return;
  const { PushNotifications } = await import("@capacitor/push-notifications");
  await PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
    const data = action.notification.data as Record<string, string> | undefined;
    const url = data?.url;
    if (url) { try { window.location.href = url; } catch { /* */ } }
  });
}

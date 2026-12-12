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
export async function registerNativePush(): Promise<string | null> {
  if (!isNativeIos()) return null;
  const { PushNotifications } = await import("@capacitor/push-notifications");
  const perm = await PushNotifications.requestPermissions();
  if (perm.receive !== "granted") return null;

  return new Promise<string | null>((resolve) => {
    let done = false;
    const finish = (v: string | null) => { if (!done) { done = true; resolve(v); } };
    PushNotifications.addListener("registration", (t) => finish(t.value));
    PushNotifications.addListener("registrationError", () => finish(null));
    PushNotifications.register();
    setTimeout(() => finish(null), 10000); // failsafe
  });
}

// Rafraîchit le token si la permission est DÉJÀ accordée (sans redemander).
// Les device tokens APNS peuvent changer → on remet à jour à chaque ouverture.
export async function refreshNativePushIfGranted(): Promise<string | null> {
  if (!isNativeIos()) return null;
  const { PushNotifications } = await import("@capacitor/push-notifications");
  const perm = await PushNotifications.checkPermissions();
  if (perm.receive !== "granted") return null;

  return new Promise<string | null>((resolve) => {
    let done = false;
    const finish = (v: string | null) => { if (!done) { done = true; resolve(v); } };
    PushNotifications.addListener("registration", (t) => finish(t.value));
    PushNotifications.addListener("registrationError", () => finish(null));
    PushNotifications.register();
    setTimeout(() => finish(null), 10000);
  });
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

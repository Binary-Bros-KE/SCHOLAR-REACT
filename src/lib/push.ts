import { useEffect, useState } from "react";
import { request, type Choice } from "./api";
import { contextQuery } from "./staff";
// Push notifications on this device (browser or installed app). The service worker (public/sw.js)
// only shows notifications and opens the right page; it caches nothing.
const CHANGED = "scholar:push-changed";
export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export function registerServiceWorker() {
  if (pushSupported()) navigator.serviceWorker.register("/sw.js").catch(() => {});
}
async function subscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}
const keyBytes = (base64url: string) => {
  const s = atob(base64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (base64url.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
export async function enablePush(choice: Choice, csrf: string) {
  if ((await Notification.requestPermission()) !== "granted") return false;
  const { publicKey } = await request<{ publicKey: string | null }>("/web/push/key?" + contextQuery(choice));
  if (!publicKey) throw new Error("PUSH_UNAVAILABLE");
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  await request("/web/push/commands?" + contextQuery(choice), { method: "POST", csrf, body: { action: "subscribe", subscription: sub.toJSON() } });
  window.dispatchEvent(new Event(CHANGED));
  return true;
}
// Turns push off here: the server forgets this device and the browser drops the subscription.
export async function disablePush(choice: Choice, csrf: string) {
  const sub = await subscription();
  if (!sub) return;
  try {
    await request("/web/push/commands?" + contextQuery(choice), { method: "POST", csrf, body: { action: "unsubscribe", endpoint: sub.endpoint } });
  } finally {
    await sub.unsubscribe();
    window.dispatchEvent(new Event(CHANGED));
  }
}
export type PushState = { supported: boolean; permission: NotificationPermission | "unsupported"; on: boolean };
// The current state on this device; updates when push is switched on or off anywhere in the app.
export function usePushState(): PushState | null {
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    const read = async () =>
      setState(
        pushSupported()
          ? { supported: true, permission: Notification.permission, on: Notification.permission === "granted" && !!(await subscription()) }
          : { supported: false, permission: "unsupported", on: false },
      );
    void read();
    window.addEventListener(CHANGED, read);
    return () => window.removeEventListener(CHANGED, read);
  }, []);
  return state;
}
// iPhone and iPad allow push only in the app added to the Home Screen.
export const appleNeedsInstall = () =>
  (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) &&
  !matchMedia("(display-mode: standalone)").matches;

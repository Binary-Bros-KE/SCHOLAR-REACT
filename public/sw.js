// School Desk service worker: shows push notifications and opens the right page when one is
// tapped. It deliberately caches nothing, so the app always shows live data.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: event.data?.text() };
  }
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // If the app is open and in front, its bell updates instead of a system pop-up.
      const visible = windows.find((w) => w.visibilityState === "visible" && w.focused);
      windows.forEach((w) => w.postMessage({ type: "notification" }));
      if (visible) return;
      await self.registration.showNotification(data.title || "School Desk", {
        body: data.body || "",
        icon: "/icon-192.png",
        badge: "/favicon-32.png",
        tag: data.id || undefined,
        data: { page: data.page || null },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const page = event.notification.data?.page;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows[0];
      if (open) {
        await open.focus();
        if (page) open.postMessage({ type: "open", page });
        return;
      }
      await self.clients.openWindow(page ? "/?open=" + encodeURIComponent(page) : "/");
    })(),
  );
});

const CACHE_NAME = "molinos-admin-v2";
const APP_SHELL = [
  "/admin",
  "/admin/admin.css",
  "/admin/admin.js",
  "/manifest.webmanifest",
  "/icons/molinos.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return;
  }
  event.respondWith(
    fetch(request).then((response) => {
      if (response.ok && APP_SHELL.includes(url.pathname)) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    }).catch(async () => (await caches.match(request)) || caches.match("/admin"))
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data?.text() || "" };
  }
  const url = getAppUrl(data.url);
  const orderUrl = data.orderUrl ? getAppUrl(data.orderUrl) : null;
  const showReviewAction = Boolean(orderUrl && orderUrl !== url);
  event.waitUntil(self.registration.showNotification(data.title || "Panadería Molinos", {
    body: data.body || "Hay una novedad en los pedidos.",
    icon: "/icons/molinos.svg",
    badge: "/icons/molinos.svg",
    tag: data.tag || "molinos-orders",
    data: {
      url,
      whatsappUrl: getWhatsAppUrl(data.whatsappUrl),
      orderUrl,
      openInNewWindow: Boolean(data.openInNewWindow)
    },
    actions: showReviewAction
      ? [{ action: "review-order", title: "Revisar pedido" }]
      : [],
    renotify: true
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = event.action === "review-order" && data.orderUrl
    ? getAppUrl(data.orderUrl)
    : getAppUrl(data.url);
  event.waitUntil((async () => {
    if (data.openInNewWindow && event.action !== "review-order") {
      if (data.whatsappUrl) {
        try {
          await self.clients.openWindow(data.whatsappUrl);
          return;
        } catch (error) {
          console.error("No se pudo abrir WhatsApp desde la notificación:", error);
        }
      }
      return self.clients.openWindow(target);
    }
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = clients.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) {
      await existing.navigate(target);
      return existing.focus();
    }
    return self.clients.openWindow(target);
  })());
});

function getAppUrl(value) {
  const fallback = new URL("/admin", self.location.origin);
  try {
    const url = new URL(value || fallback, self.location.origin);
    return url.origin === self.location.origin ? url.toString() : fallback.toString();
  } catch {
    return fallback.toString();
  }
}

function getWhatsAppUrl(value) {
  return typeof value === "string" && /^https:\/\/wa\.me\/[1-9]\d{7,14}$/.test(value)
    ? value
    : null;
}

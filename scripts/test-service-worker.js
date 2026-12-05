import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";

const serviceWorkerSource = await fs.readFile(
  new URL("../public/service-worker.js", import.meta.url),
  "utf8"
);
const appOrigin = "https://chatbotpanaderia-5ytr.onrender.com";

function createServiceWorkerHarness() {
  const listeners = new Map();
  const notifications = [];
  const openedWindows = [];
  const navigations = [];
  const focused = [];
  let windowClients = [];
  const self = {
    location: { origin: appOrigin },
    addEventListener: (type, listener) => listeners.set(type, listener),
    registration: {
      showNotification: async (...args) => notifications.push(args)
    },
    clients: {
      matchAll: async () => windowClients,
      openWindow: async (url) => openedWindows.push(url)
    }
  };
  vm.runInNewContext(serviceWorkerSource, {
    self,
    URL,
    Promise,
    caches: {
      open: async () => ({ addAll: async () => {}, put: async () => {} }),
      keys: async () => [],
      delete: async () => true,
      match: async () => null
    },
    fetch: async () => ({ ok: true, clone: () => ({}) })
  });
  return {
    listeners,
    notifications,
    openedWindows,
    navigations,
    focused,
    setWindowClients(clients) {
      windowClients = clients;
    },
    createWindowClient(url) {
      return {
        url,
        navigate: async (target) => navigations.push(target),
        focus: async () => focused.push(url)
      };
    }
  };
}

function dispatchNotificationClick(harness, data, action = "") {
  let pending;
  let closed = false;
  harness.listeners.get("notificationclick")({
    action,
    notification: {
      data,
      close: () => { closed = true; }
    },
    waitUntil: (promise) => { pending = promise; }
  });
  return { pending, isClosed: () => closed };
}

test("muestra la acción para volver al pedido en avisos que abren WhatsApp", async () => {
  const harness = createServiceWorkerHarness();
  let pending;
  harness.listeners.get("push")({
    data: {
      json: () => ({
        title: "Comprobante recibido",
        url: "/api/admin/orders/order-1/whatsapp-chat",
        orderUrl: "/admin?order=order-1",
        openInNewWindow: true
      })
    },
    waitUntil: (promise) => { pending = promise; }
  });
  await pending;

  const [, options] = harness.notifications[0];
  assert.deepEqual(
    JSON.parse(JSON.stringify(options.actions)),
    [{ action: "review-order", title: "Revisar pedido" }]
  );
  assert.equal(options.data.openInNewWindow, true);
});

test("el clic abre el enlace al chat en una ventana separada", async () => {
  const harness = createServiceWorkerHarness();
  const click = dispatchNotificationClick(harness, {
    url: "/api/admin/orders/order-1/whatsapp-chat",
    orderUrl: "/admin?order=order-1",
    openInNewWindow: true
  });
  await click.pending;

  assert.equal(click.isClosed(), true);
  assert.deepEqual(harness.openedWindows, [
    `${appOrigin}/api/admin/orders/order-1/whatsapp-chat`
  ]);
  assert.deepEqual(harness.navigations, []);
});

test("la acción Revisar pedido enfoca el detalle del pedido en el panel", async () => {
  const harness = createServiceWorkerHarness();
  const existingClient = harness.createWindowClient(`${appOrigin}/admin`);
  harness.setWindowClients([existingClient]);
  const click = dispatchNotificationClick(harness, {
    url: "/api/admin/orders/order-1/whatsapp-chat",
    orderUrl: "/admin?order=order-1",
    openInNewWindow: true
  }, "review-order");
  await click.pending;

  assert.deepEqual(harness.navigations, [`${appOrigin}/admin?order=order-1`]);
  assert.deepEqual(harness.focused, [existingClient.url]);
  assert.deepEqual(harness.openedWindows, []);
});

test("rechaza destinos de notificación fuera del origen de la aplicación", async () => {
  const harness = createServiceWorkerHarness();
  let pending;
  harness.listeners.get("push")({
    data: {
      json: () => ({
        url: "https://example.com/",
        orderUrl: "/admin?order=order-1"
      })
    },
    waitUntil: (promise) => { pending = promise; }
  });
  await pending;

  const [, options] = harness.notifications[0];
  assert.equal(options.data.url, `${appOrigin}/admin`);
  assert.deepEqual(
    JSON.parse(JSON.stringify(options.actions)),
    [{ action: "review-order", title: "Revisar pedido" }]
  );
});

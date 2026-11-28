import assert from "node:assert/strict";
import { test } from "node:test";

process.env.DATA_BACKEND = "supabase";
process.env.SUPABASE_URL = "https://supabase.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test-key-not-a-secret";

const orders = new Map();
const objects = new Map();
const subscriptions = new Map();

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" }
  });
}

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  const method = init.method || "GET";

  if (url.pathname === "/rest/v1/orders") {
    const idFilter = url.searchParams.get("id");
    const versionFilter = url.searchParams.get("version");
    if (method === "POST") {
      const order = JSON.parse(init.body);
      orders.set(order.id, order);
      return new Response(null, { status: 201 });
    }

    if (method === "GET") {
      const id = idFilter?.replace(/^eq\./, "");
      const selectedOrders = id
        ? [orders.get(id)].filter(Boolean)
        : [...orders.values()];
      const rows = selectedOrders.map((order) =>
        url.searchParams.get("select") === "order_data,version"
          ? { order_data: order.order_data, version: order.version }
          : { order_data: order.order_data }
      );
      return jsonResponse(rows);
    }

    if (method === "PATCH") {
      const id = idFilter?.replace(/^eq\./, "");
      const version = Number(versionFilter?.replace(/^eq\./, ""));
      const current = orders.get(id);
      if (!current || current.version !== version) return jsonResponse([]);
      orders.set(id, { ...current, ...JSON.parse(init.body) });
      return jsonResponse([{ id }]);
    }
  }

  if (url.pathname === "/rest/v1/admin_push_subscriptions") {
    if (method === "GET") {
      return jsonResponse([...subscriptions.values()].map(({ subscription }) => ({ subscription })));
    }
    if (method === "POST") {
      const row = JSON.parse(init.body);
      subscriptions.set(row.endpoint, row);
      return new Response(null, { status: 201 });
    }
    if (method === "DELETE") {
      const endpoint = url.searchParams.get("endpoint")?.replace(/^eq\./, "");
      subscriptions.delete(endpoint);
      return jsonResponse([]);
    }
  }

  const objectPrefix = "/storage/v1/object/transfer-proofs/";
  if (url.pathname.startsWith(objectPrefix)) {
    const filename = decodeURIComponent(url.pathname.slice(objectPrefix.length));
    if (method === "POST") {
      objects.set(filename, Buffer.from(init.body));
      return jsonResponse({ Key: `transfer-proofs/${filename}` });
    }
    if (method === "GET") {
      const content = objects.get(filename);
      return content
        ? new Response(content, { headers: { "content-type": "application/octet-stream" } })
        : jsonResponse({ message: "Not found" }, 404);
    }
  }

  if (url.pathname === "/storage/v1/object/transfer-proofs" && method === "DELETE") {
    const { prefixes = [] } = JSON.parse(init.body);
    for (const prefix of prefixes) objects.delete(prefix);
    return jsonResponse(prefixes.map((name) => ({ name })));
  }

  return jsonResponse({ message: `Unexpected request: ${method} ${url.pathname}` }, 500);
};

const { pathToFileURL } = await import("node:url");
const { resolve } = await import("node:path");
const repositoryUrl = pathToFileURL(resolve("src/repositories/orders-supabase.js")).href;
const repository = await import(repositoryUrl);
const notificationsUrl = pathToFileURL(
  resolve("src/repositories/admin-notifications-supabase.js")
).href;
const notifications = await import(notificationsUrl);

test("persists orders with optimistic updates and private proof objects", async () => {
  const order = {
    id: "c2c75a17-047d-4632-8208-c9e2a577167d",
    numero: "SUPABASE-TEST",
    creado_en: "2026-11-28T12:00:00.000Z",
    estado: "pendiente"
  };
  await repository.insertOrder(order);
  assert.deepEqual(await repository.getOrder(order.id), order);
  assert.deepEqual(await repository.listOrders(), [order]);

  const updated = await repository.updateOrder(order.id, (current) => {
    current.estado = "impreso";
    return { value: current };
  });
  assert.equal(updated.estado, "impreso");
  assert.equal(orders.get(order.id).version, 2);

  const filename = await repository.saveProofFile(
    order.id,
    ".png",
    Buffer.from("test image"),
    "image/png"
  );
  assert.match(filename, new RegExp(`^${order.id}/.*\\.png$`));
  assert.equal((await repository.readProofFile(filename)).toString(), "test image");
  await repository.deleteProofFile(filename);
  await assert.rejects(repository.readProofFile(filename), /No se pudo leer/);
});

test("persists and removes push subscriptions", async () => {
  const subscription = {
    endpoint: "https://push.example.test/device-1",
    keys: { p256dh: "public-key", auth: "auth-secret" }
  };
  await notifications.savePushSubscription(subscription);
  assert.deepEqual(await notifications.listPushSubscriptions(), [subscription]);
  await notifications.removePushSubscription(subscription.endpoint);
  assert.deepEqual(await notifications.listPushSubscriptions(), []);
});

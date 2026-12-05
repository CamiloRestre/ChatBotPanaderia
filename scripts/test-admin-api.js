import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { generateVAPIDKeys } from "web-push";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const projectDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "molinos-admin-api-"));
const serverPath = path.join(projectDirectory, "src", "server.js");
await fs.cp(path.join(projectDirectory, "public"), path.join(temporaryDirectory, "public"), {
  recursive: true
});
let server;
let output = "";

async function findPort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => {
    listener.close((error) => error ? reject(error) : resolve());
  });
  return port;
}

const port = await findPort();
const baseUrl = `http://127.0.0.1:${port}`;
const vapidKeys = generateVAPIDKeys();
server = spawn(process.execPath, [serverPath], {
  cwd: temporaryDirectory,
  env: {
    ...process.env,
    PORT: String(port),
    ORDERS_DATA_DIR: temporaryDirectory,
    API_TOKEN: "test-api-token",
    MAKE_SECRET: "test-make-secret",
    ADMIN_USERNAME: "test-admin",
    ADMIN_PASSWORD: "test-password",
    ADMIN_SESSION_SECRET: "test-session-secret-with-at-least-32-characters",
    VAPID_PUBLIC_KEY: vapidKeys.publicKey,
    VAPID_PRIVATE_KEY: vapidKeys.privateKey,
    VAPID_SUBJECT: "mailto:test@example.invalid"
  },
  stdio: ["ignore", "pipe", "pipe"]
});
server.stdout.setEncoding("utf8").on("data", (chunk) => { output += chunk; });
server.stderr.setEncoding("utf8").on("data", (chunk) => { output += chunk; });

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`El servidor terminó al iniciar.\n${output}`);
    }
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error(`El servidor no inició a tiempo.\n${output}`);
}

after(async () => {
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
  }
  await fs.rm(temporaryDirectory, { recursive: true, force: true });
});

test("protege el panel y mantiene transferencia fuera de la cola de impresión", async () => {
  await waitForServer();

  const panelResponse = await fetch(`${baseUrl}/admin`);
  assert.equal(panelResponse.status, 200);
  assert.match(panelResponse.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.match(await panelResponse.text(), /Panel de pedidos/);
  const adminScriptResponse = await fetch(`${baseUrl}/admin/admin.js`);
  assert.equal(adminScriptResponse.status, 200);
  const adminScript = await adminScriptResponse.text();
  assert.ok(adminScript.includes('return digits ? `/whatsapp-chat/${digits}` : null;'));
  assert.ok(!adminScript.includes('/api/admin/orders/${encodeURIComponent(order.id)}/whatsapp-chat'));
  const manifestResponse = await fetch(`${baseUrl}/manifest.webmanifest`);
  assert.equal(manifestResponse.status, 200);

  const unauthorized = await fetch(`${baseUrl}/api/admin/orders`);
  assert.equal(unauthorized.status, 401);
  const unauthorizedHistory = await fetch(`${baseUrl}/api/admin/orders/history`);
  assert.equal(unauthorizedHistory.status, 401);
  const unauthorizedPushTest = await fetch(`${baseUrl}/api/admin/push-test`, {
    method: "POST"
  });
  assert.equal(unauthorizedPushTest.status, 401);
  const malformedSession = await fetch(`${baseUrl}/api/admin/session`, {
    headers: { Cookie: "panaderia_admin=%" }
  });
  assert.equal(malformedSession.status, 401);

  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "test-admin", password: "test-password" })
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const sessionResponse = await fetch(`${baseUrl}/api/admin/session`, {
    headers: { Cookie: cookie }
  });
  assert.equal(sessionResponse.status, 200);
  const session = await sessionResponse.json();

  const pushTestWithoutCsrf = await fetch(`${baseUrl}/api/admin/push-test`, {
    method: "POST",
    headers: {
      Cookie: cookie,
      "Content-Type": "application/json"
    },
    body: "{}"
  });
  assert.equal(pushTestWithoutCsrf.status, 403);

  const pushTestResponse = await fetch(`${baseUrl}/api/admin/push-test`, {
    method: "POST",
    headers: {
      Cookie: cookie,
      "X-CSRF-Token": session.csrf,
      "Content-Type": "application/json"
    },
    body: "{}"
  });
  assert.equal(pushTestResponse.status, 409);
  const pushTestResult = await pushTestResponse.json();
  assert.equal(pushTestResult.result.subscriptions, 0);
  assert.match(pushTestResult.error, /No hay dispositivos registrados/);

  const orderPayload = (numero, metodo_pago) => ({
    numero,
    cliente: "Cliente API",
    telefono: "3001234567",
    direccion: "Calle 1 #2-3",
    productos: [{ cantidad: 1, nombre: "Pan de prueba", precio_unitario: 2000, subtotal: 2000 }],
    subtotal: 2000,
    domicilio: 1000,
    total: 3000,
    metodo_pago
  });
  const create = (payload) => fetch(`${baseUrl}/pedidos`, {
    method: "POST",
    headers: {
      Authorization: "Bearer test-api-token",
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  const transferResponse = await create(orderPayload("API-TRANSFER", "transferencia"));
  assert.equal(transferResponse.status, 201);
  const transfer = (await transferResponse.json()).pedido;
  assert.equal(transfer.estado, "pendiente_pago");
  const publicWhatsAppRedirect = await fetch(`${baseUrl}/whatsapp-chat/573001234567`, {
    redirect: "manual"
  });
  assert.equal(publicWhatsAppRedirect.status, 303);
  assert.equal(publicWhatsAppRedirect.headers.get("location"), "https://wa.me/573001234567");
  const invalidWhatsAppRedirect = await fetch(`${baseUrl}/whatsapp-chat/not-a-number`, {
    redirect: "manual"
  });
  assert.equal(invalidWhatsAppRedirect.status, 404);
  const pendingTransferChat = await fetch(
    `${baseUrl}/api/admin/orders/${encodeURIComponent(transfer.id)}/whatsapp-chat`,
    { headers: { Cookie: cookie }, redirect: "manual" }
  );
  assert.equal(pendingTransferChat.status, 303);
  assert.equal(
    pendingTransferChat.headers.get("location"),
    `/admin?order=${encodeURIComponent(transfer.id)}`
  );

  const cashResponse = await create(orderPayload("API-CASH", "efectivo"));
  assert.equal(cashResponse.status, 201);
  const cash = (await cashResponse.json()).pedido;

  const historyResponse = await fetch(`${baseUrl}/api/admin/orders/history`, {
    headers: { Cookie: cookie }
  });
  assert.equal(historyResponse.status, 200);
  const history = (await historyResponse.json()).orders;
  assert.deepEqual(
    history.map((order) => [order.id, order.metodo_pago]).sort(),
    [[cash.id, "efectivo"], [transfer.id, "transferencia"]].sort()
  );
  assert.ok(history.some((order) => order.id === cash.id && order.estado === "pendiente"));
  assert.ok(history.some((order) => order.id === transfer.id && order.estado === "pendiente_pago"));

  const printQueueResponse = await fetch(`${baseUrl}/pedidos/pendientes`, {
    headers: { Authorization: "Bearer test-api-token" }
  });
  const printQueue = (await printQueueResponse.json()).pedidos;
  assert.deepEqual(printQueue.map((order) => order.id), [cash.id]);
  const prematurePrintAck = await fetch(`${baseUrl}/pedidos/${transfer.id}/impreso`, {
    method: "POST",
    headers: { Authorization: "Bearer test-api-token" }
  });
  assert.equal(prematurePrintAck.status, 409);

  const confirmWithoutProof = await fetch(
    `${baseUrl}/api/admin/orders/${transfer.id}/confirm-payment`,
    {
      method: "POST",
      headers: {
        Cookie: cookie,
        "X-CSRF-Token": session.csrf,
        "Content-Type": "application/json"
      },
      body: "{}"
    }
  );
  assert.equal(confirmWithoutProof.status, 409);

  const imageWithoutMediaData = await fetch(`${baseUrl}/make`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-make-secret": "test-make-secret"
    },
    body: JSON.stringify({
      messages: [{
        id: "image-without-media-id",
        from: "3001234567",
        type: "image"
      }]
    })
  });
  assert.equal(imageWithoutMediaData.status, 200);
  assert.equal((await imageWithoutMediaData.json()).ok, true);

  const receivedOrderResponse = await fetch(
    `${baseUrl}/api/admin/orders/${transfer.id}`,
    { headers: { Cookie: cookie } }
  );
  assert.equal(receivedOrderResponse.status, 200);
  const receivedOrder = (await receivedOrderResponse.json()).order;
  assert.equal(receivedOrder.payment_status, "comprobante_recibido");
  assert.equal(receivedOrder.proof_status, "recibido");
  assert.equal(receivedOrder.comprobante, null);
  await assert.rejects(fs.access(path.join(temporaryDirectory, "comprobantes")));

  const receivedProofChat = await fetch(
    `${baseUrl}/api/admin/orders/${encodeURIComponent(transfer.id)}/whatsapp-chat`,
    { headers: { Cookie: cookie }, redirect: "manual" }
  );
  assert.equal(receivedProofChat.status, 303);
  assert.equal(receivedProofChat.headers.get("location"), "https://wa.me/573001234567");

  const confirmReceived = await fetch(
    `${baseUrl}/api/admin/orders/${transfer.id}/confirm-payment`,
    {
      method: "POST",
      headers: {
        Cookie: cookie,
        "X-CSRF-Token": session.csrf,
        "Content-Type": "application/json"
      },
      body: "{}"
    }
  );
  assert.equal(confirmReceived.status, 200);
  const confirmedOrder = (await confirmReceived.json()).order;
  assert.equal(confirmedOrder.payment_confirmed, true);
  assert.equal(confirmedOrder.comprobante, null);

  const badCsrf = await fetch(
    `${baseUrl}/api/admin/orders/${transfer.id}/confirm-payment`,
    {
    method: "POST",
    headers: {
      Cookie: cookie,
      "X-CSRF-Token": "invalid",
      "Content-Type": "application/json"
    },
    body: "{}"
  });
  assert.equal(badCsrf.status, 403);
});

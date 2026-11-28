import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";

const originalDirectory = process.cwd();
const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "molinos-orders-"));
process.env.ORDERS_DATA_DIR = temporaryDirectory;
process.chdir(temporaryDirectory);

const ordersModuleUrl = pathToFileURL(
  path.resolve(originalDirectory, "src/services/orders.js")
).href;
const orders = await import(ordersModuleUrl);

after(async () => {
  process.chdir(originalDirectory);
  await fs.rm(temporaryDirectory, { recursive: true, force: true });
});

function payload(number, payment, phone = "3001112233", whatsappPhone = phone) {
  return {
    numero: number,
    cliente: "Cliente de prueba",
    telefono: phone,
    whatsapp_phone: whatsappPhone,
    direccion: "Calle 1 #2-3",
    productos: [{
      cantidad: 2,
      nombre: "Pan de prueba",
      precio_unitario: 2500,
      subtotal: 5000
    }],
    subtotal: 5000,
    domicilio: 1500,
    total: 6500,
    metodo_pago: payment
  };
}

test("mantiene efectivo en cola y bloquea transferencias hasta decisión manual", async () => {
  const cashOrder = await orders.createOrder(payload("EFECTIVO-1", "efectivo"));
  const transferOrder = await orders.createOrder(
    payload("TRANSFER-1", "transferencia", "3112223344", "3001112233")
  );

  assert.equal(cashOrder.estado, "pendiente");
  assert.equal(cashOrder.payment_status, undefined);
  assert.equal(transferOrder.estado, "pendiente_pago");
  assert.equal(transferOrder.estado_pedido, "pendiente_pago");
  assert.equal(transferOrder.productos[0].precio_unitario, 2500);
  assert.deepEqual((await orders.listPendingOrders()).map((order) => order.id), [cashOrder.id]);
  assert.equal((await orders.markOrderAsPrinted(transferOrder.id)).statusCode, 409);

  const proof = {
    content: Buffer.from("test image"),
    extension: ".png",
    mimeType: "image/png",
    mediaId: "media-test-1",
    caption: ""
  };
  const received = await orders.receiveTransferProof("573001112233", proof);
  assert.equal(received.status, "received");
  assert.equal(received.order.payment_status, "comprobante_recibido");

  const confirmed = await orders.confirmTransferPayment(transferOrder.id, "admin");
  assert.equal(confirmed.alreadyConfirmed, false);
  assert.equal(confirmed.order.payment_confirmed_by, "admin");
  assert.equal(confirmed.order.estado, "pendiente");
  assert.equal(confirmed.order.estado_pedido, "en_preparacion");

  const repeatedConfirmation = await orders.confirmTransferPayment(transferOrder.id, "admin");
  assert.equal(repeatedConfirmation.alreadyConfirmed, true);
  assert.equal((await orders.listPendingOrders()).filter((order) => order.id === transferOrder.id).length, 1);
  assert.equal((await orders.markOrderReady(transferOrder.id, "admin")).statusCode, 409);

  await orders.markOrderAsPrinted(transferOrder.id);
  await orders.markOrderAsPrinted(transferOrder.id);
  assert.equal((await orders.getAdminOrder(transferOrder.id)).order_printed, true);
  const ready = await orders.markOrderReady(transferOrder.id, "admin");
  assert.equal(ready.estado_pedido, "listo");
  assert.equal((await orders.markOrderReady(transferOrder.id, "admin")).alreadyReady, true);
});

test("un rechazo mantiene la transferencia fuera de impresión y admite otro comprobante", async () => {
  const transferOrder = await orders.createOrder(payload("TRANSFER-2", "Transferencia"));
  const noProof = await orders.confirmTransferPayment(transferOrder.id, "admin");
  assert.equal(noProof.statusCode, 409);

  await orders.receiveTransferProof("3001112233", {
    content: Buffer.from("first proof"),
    extension: ".jpg",
    mimeType: "image/jpeg",
    mediaId: "media-test-2",
    caption: ""
  });
  const rejected = await orders.rejectTransferPayment(transferOrder.id, "admin", "Imagen borrosa");
  assert.equal(rejected.order.payment_status, "rechazado");
  assert.equal(rejected.order.payment_rejection_reason, "Imagen borrosa");
  assert.equal((await orders.listPendingOrders()).some((order) => order.id === transferOrder.id), false);

  assert.equal((await orders.rejectTransferPayment(transferOrder.id, "admin")).alreadyRejected, true);
  const secondProof = await orders.receiveTransferProof("3001112233", {
    content: Buffer.from("second proof"),
    extension: ".jpg",
    mimeType: "image/jpeg",
    mediaId: "media-test-3",
    caption: ""
  });
  assert.equal(secondProof.status, "received");
  assert.equal(secondProof.order.proof_status, "recibido");
});

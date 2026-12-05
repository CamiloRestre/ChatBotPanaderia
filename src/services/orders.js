import crypto from "node:crypto";
import {
  deleteProofFile,
  getOrder as readOrder,
  insertOrder,
  listOrders as readOrders,
  readProofFile,
  saveProofFile,
  updateOrder
} from "../repositories/orders-repository.js";

const requiredFields = [
  "numero",
  "cliente",
  "telefono",
  "direccion",
  "productos",
  "total",
  "metodo_pago"
];

function isTransfer(order) {
  return String(order.metodo_pago || "").trim().toLowerCase() === "transferencia";
}

function normalizeOrder(payload) {
  const order = payload && typeof payload === "object" ? payload : {};
  const missing = requiredFields.filter((field) => {
    if (field === "productos") return !Array.isArray(order[field]);
    return order[field] === undefined || order[field] === null || String(order[field]).trim() === "";
  });

  if (missing.length > 0) {
    const error = new Error(`Faltan campos obligatorios: ${missing.join(", ")}`);
    error.statusCode = 400;
    throw error;
  }

  if (order.productos.length === 0 || order.productos.some(
    (product) => !product || product.cantidad === undefined || !String(product.nombre || "").trim()
  )) {
    const error = new Error("productos debe contener cantidad y nombre en cada elemento.");
    error.statusCode = 400;
    throw error;
  }

  return {
    numero: String(order.numero).trim(),
    fecha: order.fecha ? String(order.fecha) : new Date().toISOString(),
    cliente: String(order.cliente ?? "").trim(),
    telefono: String(order.telefono ?? "").trim(),
    whatsapp_phone: String(order.whatsapp_phone ?? order.telefono ?? "").trim(),
    direccion: String(order.direccion ?? "").trim(),
    referencia: String(order.referencia ?? "").trim(),
    neighborhood: String(order.neighborhood ?? "").trim(),
    deliveryMethod: String(order.deliveryMethod ?? "").trim(),
    productos: order.productos.map((product) => {
      const quantity = Number(product.cantidad);
      const subtotal = product.subtotal ?? null;
      return {
        cantidad: String(product.cantidad).trim(),
        nombre: String(product.nombre).trim(),
        nota: String(product.nota ?? "").trim(),
        precio_unitario: product.precio_unitario ??
          (subtotal !== null && Number.isFinite(quantity) && quantity > 0
            ? Number(subtotal) / quantity
            : null),
        subtotal
      };
    }),
    notas: String(order.notas ?? "").trim(),
    metodo_pago: String(order.metodo_pago).trim(),
    subtotal: order.subtotal ?? null,
    domicilio: order.domicilio ?? order.deliveryCost ?? null,
    total: order.total,
    paga_con: order.paga_con === undefined || order.paga_con === null
      ? ""
      : String(order.paga_con).trim()
  };
}

function addHistory(order, action, actor, details = "") {
  order.historial = Array.isArray(order.historial) ? order.historial : [];
  order.historial.push({
    fecha: new Date().toISOString(),
    accion: action,
    actor,
    ...(details ? { detalles: details } : {})
  });
}

export async function createTransferPaymentSimulation(actor) {
  const now = new Date().toISOString();
  const order = {
    id: crypto.randomUUID(),
    numero: `PRUEBA-${Date.now()}`,
    fecha: now,
    creado_en: now,
    cliente: "SIMULACIÓN - NO PREPARAR",
    telefono: "0000000000",
    whatsapp_phone: "0000000000",
    direccion: "PEDIDO DE PRUEBA - NO ENTREGAR",
    referencia: "Simulación del panel administrativo",
    neighborhood: "",
    deliveryMethod: "",
    productos: [{
      cantidad: "1",
      nombre: "Producto de simulación (NO PREPARAR)",
      nota: "No preparar ni entregar",
      precio_unitario: 1000,
      subtotal: 1000
    }],
    notas: "SIMULACIÓN. No contactar al cliente ni preparar, entregar o imprimir.",
    metodo_pago: "Transferencia",
    subtotal: 1000,
    domicilio: 0,
    total: 1000,
    paga_con: "",
    estado: "pendiente",
    estado_pedido: "en_preparacion",
    payment_status: "confirmado",
    payment_confirmed: true,
    payment_confirmed_at: now,
    payment_confirmed_by: actor,
    proof_status: "simulacion",
    order_printed: false,
    comanda_generada: false,
    whatsapp_confirmation_status: "no_aplica",
    test_order: true,
    historial: [
      { fecha: now, accion: "pedido_recibido", actor: "sistema" },
      { fecha: now, accion: "metodo_pago_transferencia", actor: "cliente" },
      {
        fecha: now,
        accion: "pago_confirmado",
        actor,
        detalles: "Simulación visual; no se recibió ni verificó un pago."
      }
    ]
  };
  return insertOrder(order);
}

function normalizePhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.startsWith("57") && digits.length === 12 ? digits.slice(2) : digits;
}

function transferCandidates(orders, phone) {
  const normalizedPhone = normalizePhone(phone);
  return orders.filter((order) =>
    isTransfer(order) &&
    !order.test_order &&
    normalizePhone(order.whatsapp_phone || order.telefono) === normalizedPhone &&
    !order.payment_confirmed &&
    ["pendiente", "comprobante_recibido", "rechazado"].includes(order.payment_status) &&
    order.estado_pedido !== "cancelado"
  );
}

export async function createOrder(payload) {
  const order = normalizeOrder(payload);
  const transfer = isTransfer(order);
  const now = new Date().toISOString();
  const savedOrder = {
    id: crypto.randomUUID(),
    ...order,
    estado: transfer ? "pendiente_pago" : "pendiente",
    creado_en: now,
    ...(transfer ? {
      estado_pedido: "pendiente_pago",
      payment_status: "pendiente",
      payment_confirmed: false,
      proof_status: "esperando_comprobante",
      historial: [
        { fecha: now, accion: "pedido_recibido", actor: "sistema" },
        { fecha: now, accion: "metodo_pago_transferencia", actor: "cliente" },
        { fecha: now, accion: "pendiente_pago", actor: "sistema" }
      ]
    } : {})
  };
  return insertOrder(savedOrder);
}

export async function listPendingOrders() {
  const orders = await readOrders();
  return orders.filter((order) =>
    order.estado === "pendiente" &&
    !order.test_order &&
    (!isTransfer(order) || order.payment_confirmed === true)
  );
}

export async function markOrderAsPrinted(id) {
  return updateOrder(id, (order) => {
    if (order.test_order) {
      return { write: false, value: { error: "Las simulaciones no se pueden enviar a impresión.", statusCode: 409 } };
    }
    if (isTransfer(order) && !order.payment_confirmed) {
      return { write: false, value: { error: "No se puede confirmar la impresión de una transferencia sin pago aprobado.", statusCode: 409 } };
    }
    if (order.estado !== "impreso") {
      order.estado = "impreso";
      order.impreso_en = new Date().toISOString();
      if (isTransfer(order)) {
        order.estado_pedido = "en_preparacion";
        order.comanda_generada = true;
        order.order_printed = true;
        addHistory(order, "comanda_enviada_a_impresion", "agente_impresion");
      }
    }
    return order;
  });
}

export async function listAdminOrders() {
  const orders = await readOrders();
  return orders
    .filter(isTransfer)
    .sort((a, b) => {
      const priority = (order) => !order.payment_confirmed
        ? 0
        : order.estado_pedido === "en_preparacion" ? 1 : 2;
      const stateDifference = priority(a) - priority(b);
      return stateDifference || new Date(b.creado_en || b.fecha) - new Date(a.creado_en || a.fecha);
    });
}

export async function getAdminOrder(id) {
  const order = await readOrder(id);
  return order && isTransfer(order) ? order : null;
}

export async function receiveTransferProof(phone, proof, orderNumber, actor = "cliente") {
  let candidates = transferCandidates(await readOrders(), phone);
  if (orderNumber) candidates = candidates.filter((order) => order.numero === orderNumber);
  if (!candidates.length) return { status: "not_found" };
  candidates.sort((a, b) => new Date(a.creado_en) - new Date(b.creado_en));
  const order = candidates[0];
  const filename = await saveProofFile(
    order.id,
    proof.extension,
    proof.content,
    proof.mimeType
  );
  try {
    const result = await updateOrder(order.id, (currentOrder) => {
      if (
        !isTransfer(currentOrder) ||
        currentOrder.payment_confirmed ||
        !["pendiente", "comprobante_recibido", "rechazado"].includes(currentOrder.payment_status)
      ) {
        return { write: false, value: { status: "not_found" } };
      }

      const now = new Date().toISOString();
      currentOrder.comprobante = {
        filename,
        mime_type: proof.mimeType,
        size: proof.content.length,
        recibido_en: now,
        media_id: proof.mediaId,
        caption: proof.caption || ""
      };
      currentOrder.proof_status = "recibido";
      currentOrder.payment_status = "comprobante_recibido";
      currentOrder.estado_pedido = "pendiente_pago";
      delete currentOrder.whatsapp_rejection_status;
      delete currentOrder.whatsapp_rejection_at;
      addHistory(currentOrder, "comprobante_recibido", actor);
      return { value: { status: "received", order: currentOrder } };
    });
    if (result?.status !== "received") await deleteProofFile(filename);
    return result || { status: "not_found" };
  } catch (error) {
    await deleteProofFile(filename);
    throw error;
  }
}

export async function confirmTransferPayment(id, actor) {
  return updateOrder(id, (order) => {
    if (!isTransfer(order)) return { write: false, value: null };
    if (order.test_order) {
      return { write: false, value: { error: "No se puede confirmar el pago de una simulación.", statusCode: 409 } };
    }
    if (order.payment_confirmed) {
      return { write: false, value: { order, alreadyConfirmed: true } };
    }
    if (order.proof_status !== "recibido" || !order.comprobante?.filename) {
      return {
        write: false,
        value: { error: "Se debe recibir un comprobante antes de confirmar el pago.", statusCode: 409 }
      };
    }

    const now = new Date().toISOString();
    order.payment_status = "confirmado";
    order.payment_confirmed = true;
    order.payment_confirmed_at = now;
    order.payment_confirmed_by = actor;
    order.estado = "pendiente";
    order.estado_pedido = "en_preparacion";
    order.comanda_generada = false;
    order.order_printed = false;
    order.whatsapp_confirmation_status = "pendiente";
    addHistory(order, "pago_confirmado", actor, `Valor: ${order.total}`);
    return { value: { order, alreadyConfirmed: false } };
  });
}

export async function rejectTransferPayment(id, actor, reason = "") {
  return updateOrder(id, (order) => {
    if (!isTransfer(order)) return { write: false, value: null };
    if (order.test_order) {
      return { write: false, value: { error: "No se puede rechazar el pago de una simulación.", statusCode: 409 } };
    }
    if (order.payment_confirmed) {
      return {
        write: false,
        value: { error: "El pago ya fue confirmado y no se puede rechazar.", statusCode: 409 }
      };
    }
    if (order.proof_status === "rechazado") {
      return { write: false, value: { order, alreadyRejected: true } };
    }
    if (order.proof_status !== "recibido") {
      return {
        write: false,
        value: { error: "No hay un comprobante recibido para rechazar.", statusCode: 409 }
      };
    }

    const now = new Date().toISOString();
    order.payment_status = "rechazado";
    order.proof_status = "rechazado";
    order.payment_rejected_at = now;
    order.payment_rejected_by = actor;
    order.payment_rejection_reason = String(reason).trim().slice(0, 500);
    order.estado = "pendiente_pago";
    order.estado_pedido = "pendiente_comprobante";
    order.whatsapp_rejection_status = "pendiente";
    addHistory(order, "comprobante_rechazado", actor, order.payment_rejection_reason);
    return { value: { order, alreadyRejected: false } };
  });
}

export async function markWhatsAppNotice(id, notice, status) {
  return updateOrder(id, (order) => {
    order[`${notice}_status`] = status;
    order[`${notice}_at`] = new Date().toISOString();
    return order;
  });
}

export async function claimWhatsAppNotice(id, notice) {
  return updateOrder(id, (order) => {
    const key = `${notice}_status`;
    const sentAt = Date.parse(order[`${notice}_at`] || "");
    const claimIsActive = order[key] === "enviando" &&
      Number.isFinite(sentAt) &&
      Date.now() - sentAt < 2 * 60 * 1000;
    if (order[key] === "enviado" || claimIsActive) {
      return { write: false, value: { order, claimed: false } };
    }
    order[key] = "enviando";
    order[`${notice}_at`] = new Date().toISOString();
    return { value: { order, claimed: true } };
  });
}

export async function markOrderReady(id, actor) {
  return updateOrder(id, (order) => {
    if (!isTransfer(order)) return { write: false, value: null };
    if (order.test_order) {
      return { write: false, value: { error: "Las simulaciones no se pueden marcar como listas.", statusCode: 409 } };
    }
    if (order.estado_pedido === "listo") {
      return { write: false, value: { ...order, alreadyReady: true } };
    }
    if (
      !order.payment_confirmed ||
      order.estado !== "impreso" ||
      order.estado_pedido !== "en_preparacion"
    ) {
      return {
        write: false,
        value: { error: "Solo se puede marcar listo un pedido confirmado cuya comanda ya se imprimió.", statusCode: 409 }
      };
    }
    order.estado_pedido = "listo";
    order.listo_en = new Date().toISOString();
    order.listo_por = actor;
    order.whatsapp_ready_status = "pendiente";
    addHistory(order, "pedido_listo", actor);
    return order;
  });
}

export async function readOrderProof(id) {
  const order = await getAdminOrder(id);
  if (!order?.comprobante?.filename) return null;
  return {
    order,
    content: await readProofFile(order.comprobante.filename)
  };
}

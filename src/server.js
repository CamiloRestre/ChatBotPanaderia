// server.js
import crypto from "node:crypto";
import express from "express";
import dotenv from "dotenv";
import path from "node:path";
import {
  finalizeHumanAttention,
  handleIncomingMessage
} from "./services/conversation.js";
import {
  confirmTransferPayment,
  claimWhatsAppNotice,
  createOrder,
  getAdminOrder,
  listAdminOrders,
  listAdminOrderHistory,
  listPendingOrders,
  markOrderAsPrinted,
  markOrderReady,
  markWhatsAppNotice,
  readOrderProof,
  receiveTransferProof,
  rejectTransferPayment
} from "./services/orders.js";
import {
  adminCookieName,
  adminCookieOptions,
  createAdminSession,
  isAdminAuthConfigured,
  verifyAdminCredentials,
  verifyAdminSession
} from "./services/admin-auth.js";
import {
  getAdminNotificationConfig,
  notifyAdminTransfer,
  registerAdminPushSubscription,
  sendAdminPushTest
} from "./services/admin-notifications.js";
import { publishAdminEvent, subscribeAdminEvents } from "./services/admin-events.js";
import { extractInboundMessage, extractIncomingText } from "./services/inbound-message.js";
import { downloadWhatsAppImage } from "./services/whatsapp-media.js";
import { sendWhatsAppMessage } from "./config/whatsapp.js";
import { createWhatsAppChatUrl } from "./utils/whatsapp-chat.js";

dotenv.config({ override: false });

const app = express();
app.set("trust proxy", 1);

const processedMessageIds = new Map();
const MESSAGE_ID_TTL_MS = 24 * 60 * 60 * 1000;
const MESSAGE_ID_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

function captureRawBody(req, _res, buffer) {
  req.rawBody = Buffer.from(buffer);
}

app.use(express.json({ limit: "50kb", verify: captureRawBody }));

const PORT = process.env.PORT || 3000;
const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || "cambia_este_token";
const META_APP_SECRET = process.env.META_APP_SECRET;
const MAKE_SECRET = process.env.MAKE_SECRET;
const API_TOKEN = process.env.API_TOKEN;

function hasValidApiToken(req) {
  const authorization = req.get("authorization") || "";
  const provided = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";
  return Boolean(API_TOKEN && provided && provided === API_TOKEN);
}

function requireApiToken(req, res, next) {
  if (!hasValidApiToken(req)) {
    return res.status(401).json({ ok: false, error: "Token inválido." });
  }
  return next();
}

const messageIdCleanupTimer = setInterval(() => {
  const expiration = Date.now() - MESSAGE_ID_TTL_MS;

  for (const [messageId, processedAt] of processedMessageIds) {
    if (processedAt <= expiration) {
      processedMessageIds.delete(messageId);
    }
  }
}, MESSAGE_ID_CLEANUP_INTERVAL_MS);
messageIdCleanupTimer.unref();

function hasProcessedMessage(messageId) {
  if (!messageId) return false;

  const processedAt = processedMessageIds.get(messageId);
  if (!processedAt) return false;

  if (processedAt <= Date.now() - MESSAGE_ID_TTL_MS) {
    processedMessageIds.delete(messageId);
    return false;
  }

  return true;
}

function markMessageAsProcessed(messageId) {
  if (messageId) {
    processedMessageIds.set(messageId, Date.now());
  }
}

function isValidMetaSignature(req) {
  const signature = req.get("x-hub-signature-256");

  if (!META_APP_SECRET || !signature || !req.rawBody) {
    return false;
  }

  const expectedSignature = `sha256=${crypto
    .createHmac("sha256", META_APP_SECRET)
    .update(req.rawBody)
    .digest("hex")}`;
  const provided = Buffer.from(signature, "utf8");
  const expected = Buffer.from(expectedSignature, "utf8");

  return (
    provided.length === expected.length &&
    crypto.timingSafeEqual(provided, expected)
  );
}

function hasValidMakeSecret(req) {
  const providedSecret = req.get("x-make-secret");

  if (!MAKE_SECRET || !providedSecret) {
    return false;
  }

  const provided = Buffer.from(providedSecret, "utf8");
  const expected = Buffer.from(MAKE_SECRET, "utf8");

  return (
    provided.length === expected.length &&
    crypto.timingSafeEqual(provided, expected)
  );
}

function getCookie(req, name) {
  const cookies = String(req.headers.cookie || "").split(";");
  const cookie = cookies.map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!cookie) return "";
  try {
    return decodeURIComponent(cookie.slice(name.length + 1));
  } catch {
    return "";
  }
}

function requireAdmin(req, res, next) {
  if (!isAdminAuthConfigured()) {
    return res.status(503).json({
      ok: false,
      error: "El acceso administrativo no está configurado en el servidor."
    });
  }
  const session = verifyAdminSession(getCookie(req, adminCookieName()));
  if (!session) {
    return res.status(401).json({ ok: false, error: "Sesión administrativa requerida." });
  }
  req.adminSession = session;
  return next();
}

function requireAdminCsrf(req, res, next) {
  const provided = String(req.get("x-csrf-token") || "");
  const expected = String(req.adminSession?.csrf || "");
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  if (
    !expected ||
    providedBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return res.status(403).json({ ok: false, error: "Token CSRF inválido." });
  }
  return next();
}

function safeOrder(order) {
  if (!order) return null;
  const { comprobante, ...safe } = order;
  return {
    ...safe,
    comprobante: comprobante ? {
      mime_type: comprobante.mime_type,
      size: comprobante.size,
      recibido_en: comprobante.recibido_en,
      caption: comprobante.caption,
      url: `/api/admin/orders/${encodeURIComponent(order.id)}/proof`
    } : null
  };
}

function orderCounts(orders) {
  return {
    pendingPayment: orders.filter((order) =>
      !order.payment_confirmed &&
      ["pendiente", "comprobante_recibido", "rechazado"].includes(order.payment_status)
    ).length,
    preparing: orders.filter((order) => order.estado_pedido === "en_preparacion").length,
    ready: orders.filter((order) => order.estado_pedido === "listo").length
  };
}

async function handleInboundImage(phone, image) {
  if (!image?.id) {
    console.warn("⚠️ Se recibió una imagen sin identificador multimedia; revisa el mapeo del payload de Make.");
    await sendWhatsAppMessage(
      phone,
      "Recibí tu imagen, pero el sistema no pudo acceder al archivo. El pago aún no está validado: el personal revisa cada comprobante. Envíala nuevamente como foto o comunícate con el personal."
    );
    return { ok: false, reason: "missing_media_id" };
  }

  try {
    const proof = await downloadWhatsAppImage(image.id, image.caption || "");
    const orderNumber = String(image.caption || "").match(/(?:pedido|#)\s*([A-Z0-9-]+)/i)?.[1];
    const result = await receiveTransferProof(phone, proof, orderNumber);
    if (result.status === "not_found") {
      await sendWhatsAppMessage(
        phone,
        "No encontré un pedido pendiente de transferencia asociado a este número. Verifica el número del pedido o comunícate con el personal."
      );
      return { ok: false, reason: "no_pending_transfer" };
    }

    publishAdminEvent("proof_received", result.order.id);
    await notifyAdminTransfer(result.order, true);
    await sendWhatsAppMessage(
      phone,
      `✅ Recibimos el comprobante del pedido #${result.order.numero}. El personal lo revisará y te confirmará el pago.`
    );
    return { ok: true, orderId: result.order.id };
  } catch (error) {
    console.error("❌ No se pudo guardar el comprobante de transferencia:", error.message);
    await sendWhatsAppMessage(
      phone,
      "No pudimos procesar la imagen del comprobante. El pago aún no está validado: el personal revisa cada comprobante. Intenta enviarla de nuevo o comunícate con el personal."
    );
    return { ok: false, reason: "proof_processing_failed" };
  }
}

function extractMakeFinalization(payload) {
  const data = payload?.data || {};
  const phone =
    payload?.phone ??
    payload?.from ??
    payload?.to ??
    payload?.contactPhone ??
    data.phone ??
    data.from ??
    data.to ??
    data.contactPhone ??
    null;
  const text =
    payload?.text ??
    payload?.message ??
    payload?.body ??
    data.text ??
    data.message ??
    data.body ??
    null;

  return { phone, text };
}

app.get("/", (req, res) => {
  res.send("Bot de la panadería funcionando ✅");
});

app.get("/health", (_req, res) => {
  res.status(200).send("OK");
});

app.post("/pedidos", requireApiToken, async (req, res) => {
  try {
    const order = await createOrder(req.body);
    if (order.payment_status === "pendiente") {
      publishAdminEvent("transfer_created", order.id);
      void notifyAdminTransfer(order, false).catch((error) => {
        console.error("❌ No se pudo enviar el aviso de nuevo pedido:", error.message);
      });
    }
    return res.status(201).json({ ok: true, pedido: order });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    console.error("❌ Error guardando pedido:", error.message);
    return res.status(statusCode).json({
      ok: false,
      error: statusCode === 500 ? "No se pudo guardar el pedido." : error.message
    });
  }
});

app.get("/pedidos/pendientes", requireApiToken, async (_req, res) => {
  try {
    const orders = await listPendingOrders();
    return res.status(200).json({ ok: true, pedidos: orders });
  } catch (error) {
    console.error("❌ Error leyendo pedidos pendientes:", error.message);
    return res.status(500).json({ ok: false, error: "No se pudieron leer los pedidos." });
  }
});

app.post("/pedidos/:id/impreso", requireApiToken, async (req, res) => {
  try {
    const order = await markOrderAsPrinted(req.params.id);
    if (!order) {
      return res.status(404).json({ ok: false, error: "Pedido no encontrado." });
    }
    if (order.error) {
      return res.status(order.statusCode).json({ ok: false, error: order.error });
    }
    if (order.payment_confirmed) publishAdminEvent("order_printed", order.id);
    return res.status(200).json({ ok: true, pedido: order });
  } catch (error) {
    console.error("❌ Error marcando pedido como impreso:", error.message);
    return res.status(500).json({ ok: false, error: "No se pudo marcar el pedido." });
  }
});

app.use("/api/admin", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return next();
});

const loginAttempts = new Map();
const LOGIN_ATTEMPT_LIMIT = 8;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

app.post("/api/admin/login", (req, res) => {
  if (!isAdminAuthConfigured()) {
    return res.status(503).json({
      ok: false,
      error: "Configura ADMIN_USERNAME, ADMIN_PASSWORD y ADMIN_SESSION_SECRET."
    });
  }
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const attempt = loginAttempts.get(ip);
  if (attempt?.lockedUntil > Date.now()) {
    return res.status(429).json({ ok: false, error: "Demasiados intentos. Espera 15 minutos." });
  }

  const username = String(req.body?.username || "");
  const password = String(req.body?.password || "");
  if (!verifyAdminCredentials(username, password)) {
    const failures = (attempt?.failures || 0) + 1;
    loginAttempts.set(ip, {
      failures,
      lockedUntil: failures >= LOGIN_ATTEMPT_LIMIT ? Date.now() + LOGIN_LOCK_MS : 0
    });
    return res.status(401).json({ ok: false, error: "Usuario o contraseña incorrectos." });
  }

  loginAttempts.delete(ip);
  const session = createAdminSession(username);
  res.setHeader(
    "Set-Cookie",
    `${adminCookieName()}=${encodeURIComponent(session.token)}; ${adminCookieOptions(req.secure)}`
  );
  return res.json({ ok: true });
});

app.get("/api/admin/session", requireAdmin, (req, res) => {
  return res.json({
    ok: true,
    username: req.adminSession.username,
    csrf: req.adminSession.csrf,
    notifications: getAdminNotificationConfig()
  });
});

app.post("/api/admin/logout", requireAdmin, requireAdminCsrf, (req, res) => {
  res.setHeader(
    "Set-Cookie",
    `${adminCookieName()}=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0;${req.secure ? " Secure" : ""}`
  );
  return res.json({ ok: true });
});

app.get("/api/admin/orders", requireAdmin, async (_req, res) => {
  try {
    const orders = await listAdminOrders();
    return res.json({
      ok: true,
      counts: orderCounts(orders),
      orders: orders.map(safeOrder)
    });
  } catch (error) {
    console.error("❌ Error leyendo pedidos para el panel:", error.message);
    return res.status(500).json({ ok: false, error: "No se pudieron leer los pedidos." });
  }
});

app.get("/api/admin/orders/history", requireAdmin, async (_req, res) => {
  try {
    const orders = await listAdminOrderHistory();
    return res.json({ ok: true, orders: orders.map(safeOrder) });
  } catch (error) {
    console.error("❌ Error leyendo el historial de pedidos:", error.message);
    return res.status(500).json({ ok: false, error: "No se pudo leer el historial de pedidos." });
  }
});

app.get("/api/admin/orders/:id/whatsapp-chat", requireAdmin, async (req, res) => {
  try {
    const order = await getAdminOrder(req.params.id);
    if (!order) return res.status(404).send("Pedido no encontrado.");
    const orderUrl = `/admin?order=${encodeURIComponent(order.id)}`;
    if (order.payment_confirmed || order.payment_status !== "comprobante_recibido") {
      return res.redirect(303, orderUrl);
    }
    const chatUrl = createWhatsAppChatUrl(order.whatsapp_phone || order.telefono);
    return res.redirect(303, chatUrl || orderUrl);
  } catch (error) {
    console.error("❌ Error preparando el chat de WhatsApp del pedido:", error.message);
    return res.status(500).send("No se pudo abrir el chat de WhatsApp.");
  }
});

app.get("/api/admin/orders/:id", requireAdmin, async (req, res) => {
  try {
    const order = await getAdminOrder(req.params.id);
    if (!order) return res.status(404).json({ ok: false, error: "Pedido no encontrado." });
    return res.json({ ok: true, order: safeOrder(order) });
  } catch (error) {
    console.error("❌ Error leyendo el pedido administrativo:", error.message);
    return res.status(500).json({ ok: false, error: "No se pudo leer el pedido." });
  }
});

app.get("/api/admin/orders/:id/proof", requireAdmin, async (req, res) => {
  try {
    const proof = await readOrderProof(req.params.id);
    if (!proof) return res.status(404).json({ ok: false, error: "Comprobante no encontrado." });
    res.setHeader("Content-Type", proof.order.comprobante.mime_type);
    res.setHeader("Content-Length", proof.content.length);
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.send(proof.content);
  } catch (error) {
    console.error("❌ Error leyendo comprobante:", error.message);
    return res.status(500).json({ ok: false, error: "No se pudo leer el comprobante." });
  }
});

app.post("/api/admin/orders/:id/confirm-payment", requireAdmin, requireAdminCsrf, async (req, res) => {
  try {
    const result = await confirmTransferPayment(req.params.id, req.adminSession.username);
    if (!result) return res.status(404).json({ ok: false, error: "Pedido no encontrado." });
    if (result.error) {
      return res.status(result.statusCode).json({ ok: false, error: result.error });
    }

    if (!result.alreadyConfirmed) {
      publishAdminEvent("payment_confirmed", result.order.id);
    }
    const noticeClaim = await claimWhatsAppNotice(result.order.id, "whatsapp_confirmation");
    if (noticeClaim?.claimed) {
      const message = [
        "✅ Pago confirmado.",
        "Hemos verificado correctamente tu transferencia.",
        "Tu pedido ha sido confirmado y ya se encuentra en proceso de preparación.",
        "Te estaremos informando cuando esté listo para entrega."
      ].join("\n\n");
      const response = await sendWhatsAppMessage(
        result.order.whatsapp_phone || result.order.telefono,
        message
      );
      const sent = Boolean(response?.messages?.length);
      await markWhatsAppNotice(
        result.order.id,
        "whatsapp_confirmation",
        sent ? "enviado" : "fallido"
      );
      if (!sent) console.error(`❌ No se pudo enviar la confirmación al cliente del pedido ${result.order.numero}.`);
    }
    const currentOrder = await getAdminOrder(result.order.id);
    return res.json({
      ok: true,
      alreadyConfirmed: result.alreadyConfirmed,
      whatsappSent: currentOrder.whatsapp_confirmation_status === "enviado",
      order: safeOrder(currentOrder)
    });
  } catch (error) {
    console.error("❌ Error confirmando pago:", error.message);
    return res.status(500).json({ ok: false, error: "No se pudo confirmar el pago." });
  }
});

app.post("/api/admin/orders/:id/reject-payment", requireAdmin, requireAdminCsrf, async (req, res) => {
  try {
    const reason = String(req.body?.reason || "").trim();
    const result = await rejectTransferPayment(req.params.id, req.adminSession.username, reason);
    if (!result) return res.status(404).json({ ok: false, error: "Pedido no encontrado." });
    if (result.error) {
      return res.status(result.statusCode).json({ ok: false, error: result.error });
    }
    if (!result.alreadyRejected) {
      publishAdminEvent("payment_rejected", result.order.id);
    }

    const noticeClaim = await claimWhatsAppNotice(result.order.id, "whatsapp_rejection");
    if (noticeClaim?.claimed) {
      const reasonLine = reason ? `\nMotivo: ${reason}` : "";
      const response = await sendWhatsAppMessage(
        result.order.whatsapp_phone || result.order.telefono,
        `No logramos validar el comprobante del pedido #${result.order.numero}.${reasonLine}\n\nPor favor, realiza el envío nuevamente con una imagen clara donde se vean el valor y la fecha.`
      );
      const sent = Boolean(response?.messages?.length);
      await markWhatsAppNotice(
        result.order.id,
        "whatsapp_rejection",
        sent ? "enviado" : "fallido"
      );
      if (!sent) console.error(`❌ No se pudo avisar al cliente del rechazo del pedido ${result.order.numero}.`);
    }
    return res.json({
      ok: true,
      alreadyRejected: result.alreadyRejected,
      order: safeOrder(await getAdminOrder(result.order.id))
    });
  } catch (error) {
    console.error("❌ Error rechazando pago:", error.message);
    return res.status(500).json({ ok: false, error: "No se pudo rechazar el pago." });
  }
});

app.post("/api/admin/orders/:id/ready", requireAdmin, requireAdminCsrf, async (req, res) => {
  try {
    const result = await markOrderReady(req.params.id, req.adminSession.username);
    if (!result) return res.status(404).json({ ok: false, error: "Pedido no encontrado." });
    if (result.error) {
      return res.status(result.statusCode).json({ ok: false, error: result.error });
    }
    if (!result.alreadyReady) publishAdminEvent("order_ready", result.id);
    const noticeClaim = await claimWhatsAppNotice(result.id, "whatsapp_ready");
    if (noticeClaim?.claimed) {
      const response = await sendWhatsAppMessage(
        result.whatsapp_phone || result.telefono,
        `🎉 Tu pedido #${result.numero} está listo para la entrega. Gracias por preferir a Panadería Molinos.`
      );
      const sent = Boolean(response?.messages?.length);
      await markWhatsAppNotice(result.id, "whatsapp_ready", sent ? "enviado" : "fallido");
      if (!sent) console.error(`❌ No se pudo avisar al cliente que el pedido ${result.numero} está listo.`);
    }
    const currentOrder = await getAdminOrder(result.id);
    return res.json({
      ok: true,
      alreadyReady: Boolean(result.alreadyReady),
      whatsappSent: currentOrder.whatsapp_ready_status === "enviado",
      order: safeOrder(currentOrder)
    });
  } catch (error) {
    console.error("❌ Error marcando pedido listo:", error.message);
    return res.status(500).json({ ok: false, error: "No se pudo actualizar el pedido." });
  }
});

app.get("/api/admin/events", requireAdmin, (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no"
  });
  res.flushHeaders();
  res.write("event: connected\ndata: {}\n\n");
  const unsubscribe = subscribeAdminEvents((event) => {
    res.write(`event: update\ndata: ${JSON.stringify(event)}\n\n`);
  });
  const heartbeat = setInterval(() => res.write(": heartbeat\n\n"), 25000);
  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

app.post("/api/admin/push-subscriptions", requireAdmin, requireAdminCsrf, async (req, res) => {
  const subscription = req.body;
  let endpoint;
  try {
    endpoint = new URL(subscription?.endpoint);
  } catch {
    return res.status(400).json({ ok: false, error: "Endpoint de suscripción inválido." });
  }
  const allowedPushHost = endpoint.hostname === "fcm.googleapis.com" ||
    endpoint.hostname === "updates.push.services.mozilla.com" ||
    endpoint.hostname.endsWith(".push.apple.com");
  if (
    !subscription ||
    typeof subscription.endpoint !== "string" ||
    subscription.endpoint.length > 2048 ||
    endpoint.protocol !== "https:" ||
    !allowedPushHost ||
    typeof subscription.keys?.p256dh !== "string" ||
    subscription.keys.p256dh.length > 256 ||
    typeof subscription.keys?.auth !== "string" ||
    subscription.keys.auth.length > 256
  ) {
    return res.status(400).json({ ok: false, error: "Suscripción push inválida." });
  }
  try {
    await registerAdminPushSubscription(subscription);
    return res.status(201).json({ ok: true });
  } catch (error) {
    console.error("❌ Error guardando suscripción push:", error.message);
    return res.status(500).json({ ok: false, error: "No se pudo guardar la suscripción." });
  }
});

app.post("/api/admin/push-test", requireAdmin, requireAdminCsrf, async (_req, res) => {
  if (!getAdminNotificationConfig().pushConfigured) {
    return res.status(503).json({
      ok: false,
      error: "Web Push no está configurado en el servidor."
    });
  }
  try {
    const result = await sendAdminPushTest();
    if (result.subscriptions === 0) {
      return res.status(409).json({
        ok: false,
        error: "No hay dispositivos registrados. Activa los avisos en el dispositivo y vuelve a probar.",
        result
      });
    }
    if (result.sent === 0) {
      const expiredMessage = result.removed
        ? ` Se eliminaron ${result.removed} suscripciones vencidas; activa de nuevo los avisos en el dispositivo.`
        : "";
      return res.status(502).json({
        ok: false,
        error: `No se pudo enviar el aviso a ningún dispositivo (${result.failed} fallidos).${expiredMessage}`,
        result
      });
    }
    return res.json({ ok: true, result });
  } catch (error) {
    console.error("❌ Error enviando la notificación push de prueba:", error.message);
    return res.status(500).json({
      ok: false,
      error: "No se pudo completar la prueba de notificación."
    });
  }
});

app.post("/make", async (req, res) => {
  if (!hasValidMakeSecret(req)) {
    console.warn("⚠️ Solicitud /make rechazada: secreto inválido.");
    return res.sendStatus(403);
  }

  const payload = req.body || {};

  try {
    const {
      phone,
      text: messageSource,
      type: messageType,
      image,
      messageId
    } = extractInboundMessage(payload);
    console.log("📥 Mensaje recibido. Tipo:", messageType || "desconocido");

    if (hasProcessedMessage(messageId)) {
      console.log("📥 Mensaje duplicado ignorado.");
      return res.status(200).json({ ok: true, duplicate: true });
    }

    markMessageAsProcessed(messageId);

    if (messageType === "text" && (!messageSource || !String(messageSource).trim())) {
      return res.status(200).json({
        ok: false,
        error: "No hay mensaje",
        respuesta: "No recibí ningún mensaje para procesar."
      });
    }

    if (!phone) {
      return res.status(200).json({
        ok: false,
        error: "No hay número de remitente",
        respuesta: "No pude identificar el número del remitente."
      });
    }

    if (messageType === "image") {
      const result = await handleInboundImage(phone, image);
      return res.status(200).json({ ok: result.ok, respuesta: "Imagen procesada." });
    }

    const botResult = await handleIncomingMessage(phone, String(messageSource || ""), messageType);

    const respuesta = typeof botResult === "string"
      ? botResult
      : (botResult && typeof botResult === "object")
        ? "Mensaje recibido y procesado correctamente."
        : "Lo siento, no encontré información sobre eso.";

    return res.status(200).json({ ok: true, respuesta });
  } catch (error) {
    console.error("❌ Error procesando el mensaje:", error.message);
    return res.status(200).json({
      ok: false,
      error: "Error interno",
      respuesta: "Hubo un error procesando tu mensaje. Intenta de nuevo."
    });
  }
});

app.post("/make/finalizado", async (req, res) => {
  if (!hasValidMakeSecret(req)) {
    console.warn("⚠️ Solicitud /make/finalizado rechazada: secreto inválido.");
    return res.sendStatus(403);
  }

  const { phone, text } = extractMakeFinalization(req.body || {});

  if (!phone || String(text || "").trim().toLowerCase() !== "finalizado") {
    return res.status(400).json({
      ok: false,
      error: "Se requiere phone y el texto FINALIZADO."
    });
  }

  try {
    const finalized = await finalizeHumanAttention(String(phone).trim());

    return res.status(200).json({
      ok: true,
      finalized
    });
  } catch (error) {
    console.error("❌ Error finalizando atención manual:", error.message);
    return res.status(500).json({
      ok: false,
      error: "No se pudo finalizar la atención."
    });
  }
});

app.post("/render", (req, res) => {
  console.log("📥 Evento de Render recibido.");

  return res.status(200).json({
    ok: true,
    message: "Evento de Render recibido correctamente",
    receivedAt: new Date().toISOString()
  });
});

app.get("/privacidad", (req, res) => {
  res.type("html").send(`
    <!doctype html>
    <html lang="es">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Política de Tratamiento de Datos Personales | Panadería Molinos</title>
        <style>
          :root {
            color-scheme: light;
            font-family: Arial, sans-serif;
            line-height: 1.6;
            color: #2b2118;
            background: #fffaf3;
          }
          body { margin: 0; }
          main { max-width: 860px; margin: 0 auto; padding: 32px 20px 48px; }
          h1, h2 { color: #6b3f1d; }
          h1 { line-height: 1.2; }
          .notice {
            padding: 14px 16px;
            border-left: 4px solid #c8862f;
            background: #fff0d5;
          }
          .updated { color: #695f56; font-size: .95rem; }
        </style>
      </head>
      <body>
        <main>
          <h1>Política de Tratamiento de Datos Personales</h1>
          <p><strong>Panadería Molinos</strong></p>
          <p class="updated">Versión provisional: 1.0 · Fecha de vigencia: 8 de octubre de 2026</p>

          <p class="notice">
            Esta política es una versión provisional para informar el tratamiento
            de datos personales asociado al chatbot de WhatsApp de Panadería Molinos.
            Debe completarse con los datos legales del responsable y revisarse antes
            de su publicación definitiva.
          </p>

          <h2>1. Responsable del tratamiento</h2>
          <p>
            El responsable del tratamiento es
            <strong>[RAZÓN SOCIAL O NOMBRE COMPLETO DEL RESPONSABLE]</strong>,
            que opera comercialmente bajo el nombre Panadería Molinos.
          </p>
          <p>
            NIT o documento, si aplica:
            <strong>[NIT O DOCUMENTO]</strong><br>
            Correo para solicitudes de datos personales:
            <strong>[CORREO OFICIAL DE PROTECCIÓN DE DATOS]</strong><br>
            Teléfono o canal adicional:
            <strong>[TELÉFONO O CANAL OFICIAL, SI APLICA]</strong><br>
            Ciudad: Tuluá, Valle del Cauca, Colombia.
          </p>

          <h2>2. Marco aplicable</h2>
          <p>
            El tratamiento se realizará conforme a la Ley 1581 de 2012,
            el Decreto 1074 de 2015 y las demás normas colombianas aplicables
            sobre protección de datos personales, habeas data y privacidad.
          </p>

          <h2>3. Datos que podemos tratar</h2>
          <p>
            Cuando una persona interactúa con el chatbot o realiza un pedido,
            podemos tratar los datos que entregue voluntariamente y los necesarios
            para atender la solicitud, entre ellos:
          </p>
          <ul>
            <li>Nombre.</li>
            <li>Número de teléfono o identificador de WhatsApp.</li>
            <li>Dirección, barrio y referencias necesarias para la entrega.</li>
            <li>Productos, cantidades, valor y estado del pedido.</li>
            <li>Método de pago y datos necesarios para confirmar la operación.</li>
            <li>Contenido de las solicitudes, preguntas, reclamos o novedades.</li>
          </ul>
          <p>
            No solicitamos datos sensibles para gestionar pedidos. Por favor,
            evita enviar por el chat información sensible que no sea necesaria
            para la solicitud.
          </p>

          <h2>4. Finalidades</h2>
          <ul>
            <li>Recibir, confirmar y gestionar pedidos.</li>
            <li>Coordinar domicilios o la recogida de productos.</li>
            <li>Contactar al cliente sobre el pedido o una novedad relacionada.</li>
            <li>Responder preguntas y solicitudes de atención personalizada.</li>
            <li>Gestionar reclamos, consultas y solicitudes de los titulares.</li>
            <li>Cumplir obligaciones legales y atender requerimientos de autoridad competente.</li>
          </ul>
          <p>
            No utilizaremos los datos para publicidad o promociones no relacionadas
            con el pedido sin la autorización que corresponda.
          </p>

          <h2>5. Autorización</h2>
          <p>
            Antes de solicitar datos necesarios para continuar con un pedido,
            podremos pedir una autorización previa, expresa e informada mediante
            WhatsApp. La persona puede negarse; sin embargo, si no proporciona
            los datos estrictamente necesarios, es posible que no podamos gestionar
            el pedido o coordinar su entrega.
          </p>

          <h2>6. Proveedores y encargados</h2>
          <p>
            Para operar el servicio podemos utilizar proveedores tecnológicos
            necesarios para recibir mensajes, procesar solicitudes, alojar el
            servidor y enviar notificaciones. Actualmente el flujo puede involucrar
            WhatsApp Cloud API de Meta, Make y Render. Estos proveedores tratarán
            información según sus propias condiciones y según las funciones
            técnicas contratadas o configuradas.
          </p>
          <p>
            No compartiremos datos personales con terceros para fines propios de
            publicidad. Solo se comunicarán los datos necesarios para las
            finalidades informadas o para cumplir una obligación legal.
          </p>

          <h2>7. Derechos del titular</h2>
          <p>El titular puede:</p>
          <ul>
            <li>Conocer los datos personales tratados.</li>
            <li>Solicitar la actualización o rectificación de información inexacta.</li>
            <li>Solicitar prueba de la autorización, cuando corresponda.</li>
            <li>Solicitar información sobre el uso de sus datos.</li>
            <li>Presentar quejas ante la Superintendencia de Industria y Comercio.</li>
            <li>Solicitar la supresión o revocar la autorización cuando sea procedente.</li>
          </ul>

          <h2>8. Consultas, reclamos y solicitudes</h2>
          <p>
            Las solicitudes deben enviarse al canal oficial:
            <strong>[CORREO OFICIAL DE PROTECCIÓN DE DATOS]</strong>.
            Deben indicar el nombre del titular, un medio de contacto, la
            descripción de la solicitud y los datos necesarios para identificarla.
          </p>
          <p>
            Las consultas y reclamos se atenderán dentro de los términos previstos
            por la normativa colombiana aplicable. Si el canal o los datos del
            responsable cambian, esta política será actualizada.
          </p>

          <h2>9. Conservación y seguridad</h2>
          <p>
            Conservaremos la información durante el tiempo necesario para cumplir
            las finalidades informadas, gestionar obligaciones legales y resolver
            posibles reclamaciones. Después se eliminará, anonimizará o conservará
            únicamente cuando exista una obligación o razón legal para hacerlo.
          </p>
          <p>
            Aplicamos medidas razonables de control de acceso, protección de
            credenciales, validación de solicitudes y reducción de datos en logs.
            Ninguna medida tecnológica garantiza seguridad absoluta.
          </p>

          <h2>10. Cambios a esta política</h2>
          <p>
            Cualquier cambio relevante será publicado en esta página indicando la
            nueva versión y la fecha de actualización.
          </p>

          <h2>11. Contacto</h2>
          <p>
            Para asuntos relacionados con esta política, utiliza:
            <strong>[CORREO OFICIAL DE PROTECCIÓN DE DATOS]</strong>.
          </p>

          <p class="updated">
            Fecha de actualización: [FECHA DE ACTUALIZACIÓN DEFINITIVA]
          </p>
        </main>
      </body>
    </html>
  `);
});

app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("✅ Webhook verificado por Meta.");
    return res.status(200).send(challenge);
  }

  return res.sendStatus(403);
});

app.post("/webhook", async (req, res) => {
  if (!isValidMetaSignature(req)) {
    console.warn("⚠️ Solicitud /webhook rechazada: firma inválida.");
    return res.sendStatus(403);
  }

  res.sendStatus(200);

  try {
    const entry = req.body.entry?.[0];
    const change = entry?.changes?.[0];
    const value = change?.value;
    const message = value?.messages?.[0];

    if (!message) return;

    console.log("📨 Mensaje recibido. Tipo:", message.type || "desconocido");

    if (hasProcessedMessage(message.id)) {
      console.log("📨 Mensaje duplicado ignorado.");
      return;
    }

    markMessageAsProcessed(message.id);

    const phone = message.from;
    const text = extractIncomingText(message);

    if (message.type === "text" && (!text || !String(text).trim())) return;

    if (message.type === "image") {
      await handleInboundImage(phone, message.image);
      return;
    }

    await handleIncomingMessage(phone, text || "", message.type || "text");
  } catch (error) {
    console.error("❌ Error procesando el mensaje entrante:", error.message);
  }
});

app.get(["/admin", "/admin/"], (_req, res) => {
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  );
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.sendFile(path.resolve("public/admin/index.html"));
});

app.use(express.static(path.resolve("public"), { index: false }));

app.use((error, _req, res, next) => {
  if (error.type === "entity.too.large") {
    return res.status(413).json({
      ok: false,
      error: "Payload demasiado grande"
    });
  }

  if (error instanceof SyntaxError && error.status === 400) {
    return res.status(400).json({
      ok: false,
      error: "Payload JSON inválido"
    });
  }

  return next(error);
});

app.listen(PORT, () => {
  console.log(`🥐 Bot de la panadería escuchando en el puerto ${PORT}`);
});
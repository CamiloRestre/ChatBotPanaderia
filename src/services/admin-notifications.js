import nodemailer from "nodemailer";
import { sendNotification, setVapidDetails } from "web-push";
import {
  listPushSubscriptions,
  removePushSubscription,
  savePushSubscription
} from "../repositories/admin-notifications-repository.js";
import {
  createWhatsAppChatRedirectPath,
  createWhatsAppChatUrl
} from "../utils/whatsapp-chat.js";

function vapidConfigured() {
  return Boolean(
    process.env.VAPID_PUBLIC_KEY &&
    process.env.VAPID_PRIVATE_KEY &&
    process.env.VAPID_SUBJECT
  );
}

function smtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASSWORD &&
    process.env.ADMIN_ALERT_EMAIL
  );
}

export function getAdminNotificationConfig() {
  return {
    pushConfigured: vapidConfigured(),
    emailConfigured: smtpConfigured(),
    pushPublicKey: vapidConfigured() ? process.env.VAPID_PUBLIC_KEY : null
  };
}

export async function registerAdminPushSubscription(subscription) {
  await savePushSubscription(subscription);
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

function publicAppUrl() {
  return String(process.env.PUBLIC_APP_URL || process.env.RENDER_URL || "").replace(/\/+$/, "");
}

async function sendPushNotifications(payload) {
  if (!vapidConfigured()) {
    console.warn("⚠️ Push administrativo no configurado; define las variables VAPID.");
    return { configured: false, subscriptions: 0, sent: 0, failed: 0, removed: 0 };
  }

  setVapidDetails(
    process.env.VAPID_SUBJECT,
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
  const subscriptions = await listPushSubscriptions();
  const serializedPayload = JSON.stringify(payload);
  const results = await Promise.allSettled(subscriptions.map(async (subscription) => {
    try {
      await sendNotification(subscription, serializedPayload);
      return "sent";
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        await removePushSubscription(subscription.endpoint);
        return "removed";
      }
      throw error;
    }
  }));
  const sent = results.filter((result) => result.status === "fulfilled" && result.value === "sent").length;
  const removed = results.filter((result) => result.status === "fulfilled" && result.value === "removed").length;
  const failures = results.filter((result) => result.status === "rejected");
  if (failures.length) {
    console.error(`❌ Fallaron ${failures.length} notificaciones push administrativas.`);
    for (const failure of failures) console.error(failure.reason?.message || failure.reason);
  }
  return {
    configured: true,
    subscriptions: subscriptions.length,
    sent,
    failed: failures.length,
    removed
  };
}

async function sendAdminEmail(order, message) {
  if (!smtpConfigured()) {
    console.warn("⚠️ Correo administrativo no configurado; define SMTP y ADMIN_ALERT_EMAIL.");
    return;
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD
    }
  });
  const subject = `Transferencia por revisar - Pedido ${order.numero}`;
  const orderUrl = `${publicAppUrl()}/admin?order=${encodeURIComponent(order.id)}`;
  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: process.env.ADMIN_ALERT_EMAIL,
    subject,
    text: `${message}\nTotal: ${order.total}\n${orderUrl}`,
    html: `<p>${escapeHtml(message)}</p><p><strong>Total:</strong> ${escapeHtml(order.total)}</p><p><a href="${escapeHtml(orderUrl)}">Abrir pedido</a></p>`
  });
}

export async function notifyAdminTransfer(order, hasProof) {
  const message = hasProof
    ? `Comprobante recibido para el pedido #${order.numero}. Total: ${order.total}.`
    : `Nuevo pedido por transferencia #${order.numero}. Total: ${order.total}.`;
  const orderUrl = `/admin?order=${encodeURIComponent(order.id)}`;
  const phone = order.whatsapp_phone || order.telefono;
  const chatPath = hasProof
    ? createWhatsAppChatRedirectPath(phone)
    : null;
  const whatsappUrl = hasProof ? createWhatsAppChatUrl(phone) : null;
  const pushPayload = {
    title: hasProof ? "Comprobante recibido" : "Transferencia pendiente de revisión",
    body: whatsappUrl ? `${message} Toca para abrir WhatsApp.` : message,
    url: chatPath || orderUrl,
    whatsappUrl,
    orderUrl,
    openInNewWindow: Boolean(whatsappUrl),
    tag: `transfer-${order.id}`
  };
  const results = await Promise.allSettled([
    sendPushNotifications(pushPayload),
    sendAdminEmail(order, message)
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("❌ No se pudo enviar una notificación administrativa:", result.reason?.message || result.reason);
    }
  }
}

export async function sendAdminPushTest() {
  const sentAt = new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(new Date());
  return sendPushNotifications({
    title: "Prueba de notificación",
    body: `Aviso enviado desde el panel a las ${sentAt}.`,
    url: "/admin",
    tag: `admin-push-test-${Date.now()}`
  });
}

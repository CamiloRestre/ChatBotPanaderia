import nodemailer from "nodemailer";
import { sendNotification, setVapidDetails } from "web-push";
import {
  listPushSubscriptions,
  removePushSubscription,
  savePushSubscription
} from "../repositories/admin-notifications-repository.js";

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

async function sendPushNotifications(order, message) {
  if (!vapidConfigured()) {
    console.warn("⚠️ Push administrativo no configurado; define las variables VAPID.");
    return;
  }

  setVapidDetails(
    process.env.VAPID_SUBJECT,
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
  const subscriptions = await listPushSubscriptions();
  const payload = JSON.stringify({
    title: "Transferencia pendiente de revisión",
    body: message,
    url: `/admin?order=${encodeURIComponent(order.id)}`,
    tag: `transfer-${order.id}`
  });

  const results = await Promise.allSettled(subscriptions.map(async (subscription) => {
    try {
      await sendNotification(subscription, payload);
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        await removePushSubscription(subscription.endpoint);
        return;
      }
      throw error;
    }
  }));
  const failures = results.filter((result) => result.status === "rejected");
  if (failures.length) {
    console.error(`❌ Fallaron ${failures.length} notificaciones push administrativas.`);
    for (const failure of failures) console.error(failure.reason?.message || failure.reason);
  }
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
  const results = await Promise.allSettled([
    sendPushNotifications(order, message),
    sendAdminEmail(order, message)
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("❌ No se pudo enviar una notificación administrativa:", result.reason?.message || result.reason);
    }
  }
}

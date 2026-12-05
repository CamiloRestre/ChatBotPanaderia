const state = {
  csrf: "",
  username: "",
  orders: [],
  historyOrders: [],
  selectedId: null,
  selectedHistoryId: null,
  currentView: "operation",
  historyPaymentMethod: "todos",
  historyQuery: "",
  notificationConfig: null
};

const byId = (id) => document.getElementById(id);
const loginView = byId("login-view");
const appView = byId("app-view");
const notice = byId("notice");

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

function whatsAppChatRedirectPath(phone) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits ? `/whatsapp-chat/${digits}` : null;
}

function money(value) {
  const amount = Number(value);
  if (Number.isFinite(amount)) {
    return new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0
    }).format(amount);
  }
  return String(value || "—");
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
}

function normalizedPaymentMethod(order) {
  return String(order.metodo_pago || "").trim().toLowerCase();
}

function paymentMethodLabel(order) {
  const method = normalizedPaymentMethod(order);
  if (method === "transferencia") return "Transferencia";
  if (method === "efectivo") return "Efectivo";
  return method ? method[0].toUpperCase() + method.slice(1) : "Sin registrar";
}

function statusFor(order) {
  const orderState = String(order.estado_pedido || order.estado || "").trim().toLowerCase();
  if (orderState === "cancelado") {
    return { label: "Cancelado", className: "cancelled" };
  }
  if (orderState === "listo") {
    return { label: "Listo", className: "ready" };
  }
  if (order.payment_status === "comprobante_recibido") {
    return { label: "Comprobante recibido", className: "received" };
  }
  if (order.payment_status === "rechazado") {
    return { label: "Requiere nuevo comprobante", className: "rejected" };
  }
  if (normalizedPaymentMethod(order) === "transferencia") {
    if (order.payment_confirmed) {
      return { label: "En preparación", className: "preparing" };
    }
    if (order.payment_status === "pendiente" || orderState === "pendiente_pago") {
      return { label: "Pendiente de pago", className: "" };
    }
  }
  if (orderState === "impreso") {
    return { label: "Impreso", className: "printed" };
  }
  if (orderState === "pendiente") {
    return { label: "Pendiente", className: "" };
  }
  if (order.payment_confirmed) {
    return { label: "En preparación", className: "preparing" };
  }
  const knownStates = {
    pendiente_pago: "Pendiente de pago",
    pendiente: "Pendiente",
    impreso: "Impreso",
    en_preparacion: "En preparación",
    listo: "Listo",
    cancelado: "Cancelado"
  };
  return { label: knownStates[orderState] || "Sin estado", className: "" };
}

async function request(url, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && state.csrf) {
    headers.set("X-CSRF-Token", state.csrf);
  }
  const response = await fetch(url, {
    ...options,
    method,
    headers,
    credentials: "same-origin"
  });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : {};
  if (!response.ok) {
    if (response.status === 401 && !url.endsWith("/login")) showLogin();
    throw new Error(data.error || "No se pudo completar la solicitud.");
  }
  return data;
}

function showNotice(message, isError = false) {
  notice.textContent = message;
  notice.classList.toggle("error", isError);
  notice.hidden = false;
  window.clearTimeout(showNotice.timer);
  showNotice.timer = window.setTimeout(() => { notice.hidden = true; }, 6000);
}

function showLogin() {
  state.eventSource?.close();
  state.eventSource = null;
  if (state.refreshTimer) {
    window.clearInterval(state.refreshTimer);
    state.refreshTimer = null;
  }
  state.csrf = "";
  loginView.hidden = false;
  appView.hidden = true;
}

function showApp(session) {
  state.csrf = session.csrf;
  state.username = session.username;
  state.notificationConfig = session.notifications;
  loginView.hidden = true;
  appView.hidden = false;
  updateNotificationSetup();
  startEvents();
  if (!state.refreshTimer) {
    state.refreshTimer = window.setInterval(() => {
      refreshOrders();
      if (state.currentView === "history") refreshHistory();
    }, 30000);
  }
}

function updateNotificationSetup() {
  const setup = byId("notification-setup");
  const missing = [];
  if (!state.notificationConfig?.pushConfigured) missing.push("Web Push (VAPID)");
  if (!state.notificationConfig?.emailConfigured) missing.push("correo SMTP");
  if (missing.length) {
    setup.textContent = `Avisos pendientes de configurar en el servidor: ${missing.join(" y ")}. El panel seguirá recibiendo actualizaciones mientras esté abierto.`;
    setup.hidden = false;
  } else {
    setup.hidden = true;
  }
  byId("push-button").disabled = !state.notificationConfig?.pushConfigured;
  byId("push-test-button").disabled = !state.notificationConfig?.pushConfigured;
}

function renderOrders() {
  const list = byId("orders-list");
  if (!state.orders.length) {
    list.innerHTML = '<div class="empty-list"><p>No hay pedidos por transferencia todavía.</p></div>';
    return;
  }
  list.innerHTML = state.orders.map((order) => {
    const status = statusFor(order);
    const active = order.id === state.selectedId;
    return `
      <button class="order-card" type="button" data-order-id="${escapeHtml(order.id)}" aria-current="${active}">
        <div class="order-title-row">
          <span class="order-number">Pedido #${escapeHtml(order.numero)}</span>
          <span class="status-pill ${status.className}">${escapeHtml(status.label)}</span>
        </div>
        <p>${escapeHtml(order.cliente)} · ${escapeHtml(order.whatsapp_phone || order.telefono)}</p>
        <p class="order-total">${escapeHtml(money(order.total))}</p>
        <p>${escapeHtml(formatDate(order.creado_en || order.fecha))}</p>
      </button>`;
  }).join("");
  list.querySelectorAll("[data-order-id]").forEach((button) => {
    button.addEventListener("click", () => selectOrder(button.dataset.orderId, { focusDetail: true }));
  });
}

function filteredHistoryOrders() {
  const query = state.historyQuery.trim().toLocaleLowerCase("es-CO");
  return state.historyOrders.filter((order) => {
    if (
      state.historyPaymentMethod !== "todos" &&
      normalizedPaymentMethod(order) !== state.historyPaymentMethod
    ) {
      return false;
    }
    if (!query) return true;
    return [
      order.numero,
      order.cliente,
      order.telefono,
      order.whatsapp_phone
    ].some((value) => String(value || "").toLocaleLowerCase("es-CO").includes(query));
  });
}

function renderHistoryDetailPlaceholder(message = "Selecciona un pedido") {
  byId("history-detail-panel").innerHTML = `
    <div class="empty-detail">
      <h2>${escapeHtml(message)}</h2>
      <p class="muted">Verás el método de pago, el estado, los productos y los cambios registrados.</p>
    </div>`;
}

function renderHistoryOrders() {
  const list = byId("history-orders-list");
  const filtered = filteredHistoryOrders();
  const count = filtered.length;
  byId("history-count").textContent = `${count} ${count === 1 ? "pedido" : "pedidos"}`;

  if (!state.historyOrders.length) {
    list.innerHTML = '<div class="empty-list"><p>Todavía no hay pedidos registrados.</p></div>';
    state.selectedHistoryId = null;
    renderHistoryDetailPlaceholder();
    return;
  }
  if (!filtered.length) {
    list.innerHTML = '<div class="empty-list"><p>No encontramos pedidos con esos filtros.</p></div>';
    state.selectedHistoryId = null;
    renderHistoryDetailPlaceholder("Sin resultados");
    return;
  }
  if (state.selectedHistoryId && !filtered.some((order) => order.id === state.selectedHistoryId)) {
    state.selectedHistoryId = null;
    renderHistoryDetailPlaceholder();
  }

  list.innerHTML = filtered.map((order) => {
    const status = statusFor(order);
    const method = normalizedPaymentMethod(order);
    const methodClass = method === "efectivo" || method === "transferencia" ? method : "";
    const active = order.id === state.selectedHistoryId;
    return `
      <button class="order-card history-order-card" type="button" data-history-order-id="${escapeHtml(order.id)}" aria-current="${active}">
        <div class="order-title-row">
          <span class="order-number">Pedido #${escapeHtml(order.numero)}</span>
          <span class="status-pill ${status.className}">${escapeHtml(status.label)}</span>
        </div>
        <p><span class="payment-method ${methodClass}">${escapeHtml(paymentMethodLabel(order))}</span></p>
        <p>${escapeHtml(order.cliente)} · ${escapeHtml(order.whatsapp_phone || order.telefono)}</p>
        <p class="order-total">${escapeHtml(money(order.total))}</p>
        <p>${escapeHtml(formatDate(order.creado_en || order.fecha))}</p>
      </button>`;
  }).join("");

  list.querySelectorAll("[data-history-order-id]").forEach((button) => {
    button.addEventListener("click", () => selectHistoryOrder(button.dataset.historyOrderId));
  });
}

function renderProducts(products = []) {
  if (!products.length) return '<p class="muted">Sin productos registrados.</p>';
  return products.map((product) => `
    <div class="product-row">
      <div>
        <div class="product-name">${escapeHtml(product.nombre)}</div>
        ${product.nota ? `<p class="product-note">${escapeHtml(product.nota)}</p>` : ""}
      </div>
      <span class="product-quantity">
        × ${escapeHtml(product.cantidad)} · ${escapeHtml(product.precio_unitario === null ? "precio sin registrar" : money(product.precio_unitario))}
        ${product.subtotal !== null ? `<br><strong>${escapeHtml(money(product.subtotal))}</strong>` : ""}
      </span>
    </div>`).join("");
}

const historyLabels = {
  pedido_recibido: "Pedido recibido",
  metodo_pago_transferencia: "Método de pago: transferencia",
  pendiente_pago: "Estado: pendiente de pago",
  comprobante_recibido: "Comprobante recibido",
  pago_confirmado: "Pago confirmado",
  comprobante_rechazado: "Comprobante rechazado",
  comanda_enviada_a_impresion: "Comanda enviada a impresión",
  pedido_listo: "Pedido marcado como listo"
};

function renderHistory(history = []) {
  if (!history.length) return '<p class="muted">Sin historial disponible.</p>';
  return [...history].reverse().map((entry) => `
    <div class="history-item">
      <span class="history-dot" aria-hidden="true"></span>
      <div>
        <strong>${escapeHtml(historyLabels[entry.accion] || entry.accion)}</strong>
        ${entry.detalles ? `<div>${escapeHtml(entry.detalles)}</div>` : ""}
        <time>${escapeHtml(formatDate(entry.fecha))} · ${escapeHtml(entry.actor || "sistema")}</time>
      </div>
    </div>`).join("");
}

function renderDetail(order, { readOnly = false, targetId = "detail-panel" } = {}) {
  const detail = byId(targetId);
  const isTransfer = normalizedPaymentMethod(order) === "transferencia";
  const chatPath = whatsAppChatRedirectPath(order.whatsapp_phone || order.telefono);
  const status = statusFor(order);
  const received = order.proof_status === "recibido";
  const actions = [];
  if (!readOnly && isTransfer && !order.payment_confirmed && received) {
    actions.push('<button id="confirm-button" class="button button-success" type="button">✓ Confirmar pago</button>');
    actions.push('<button id="reject-button" class="button button-danger" type="button">Rechazar comprobante</button>');
  }
  if (
    !readOnly &&
    isTransfer &&
    order.payment_confirmed &&
    order.estado === "impreso" &&
    order.estado_pedido === "en_preparacion"
  ) {
    actions.push('<button id="ready-button" class="button button-success" type="button">Marcar pedido listo</button>');
  }
  const printStatus = order.order_printed || order.estado === "impreso"
    ? "Impresa"
    : isTransfer
      ? order.payment_confirmed ? "En cola de impresión" : "Bloqueada hasta aprobar pago"
      : "Pendiente de impresión";

  detail.innerHTML = `
    <div class="detail-header">
      <div>
        <p class="eyebrow">Detalle del pedido</p>
        <h2>Pedido #${escapeHtml(order.numero)}</h2>
        <p class="detail-subtitle">${escapeHtml(formatDate(order.creado_en || order.fecha))}</p>
      </div>
      <span class="status-pill ${status.className}">${escapeHtml(status.label)}</span>
    </div>
    <div class="detail-total"><span>Total del pedido</span><strong>${escapeHtml(money(order.total))}</strong></div>
    <section class="detail-section">
      <h3>Cliente y entrega</h3>
      <div class="data-grid">
        <div class="data-item"><span>Cliente</span><strong>${escapeHtml(order.cliente)}</strong></div>
        <div class="data-item"><span>WhatsApp</span><strong>${escapeHtml(order.whatsapp_phone || order.telefono)}</strong></div>
        <div class="data-item"><span>Teléfono de contacto</span><strong>${escapeHtml(order.telefono)}</strong></div>
        <div class="data-item"><span>Dirección</span><strong>${escapeHtml(order.direccion)}</strong></div>
        <div class="data-item"><span>Barrio / referencia</span><strong>${escapeHtml(order.neighborhood || order.referencia || "—")}</strong></div>
        <div class="data-item"><span>Método de pago</span><strong>${escapeHtml(paymentMethodLabel(order))}</strong></div>
        <div class="data-item"><span>${isTransfer ? "Estado de pago" : "Estado del pedido"}</span><strong>${escapeHtml(status.label)}</strong></div>
        <div class="data-item"><span>Subtotal</span><strong>${escapeHtml(order.subtotal === null ? "—" : money(order.subtotal))}</strong></div>
        <div class="data-item"><span>Domicilio</span><strong>${escapeHtml(order.domicilio === null ? "—" : money(order.domicilio))}</strong></div>
        <div class="data-item"><span>Comanda</span><strong>${printStatus}</strong></div>
      </div>
    </section>
    <section class="detail-section"><h3>Productos</h3>${renderProducts(order.productos)}</section>
    ${isTransfer ? `<section class="detail-section">
      <h3>Comprobante</h3>
      ${order.comprobante
        ? `<img class="proof-image" src="${escapeHtml(order.comprobante.url)}" alt="Comprobante del pedido ${escapeHtml(order.numero)}">
           <p class="proof-caption">Recibido: ${escapeHtml(formatDate(order.comprobante.recibido_en))}${order.comprobante.caption ? ` · ${escapeHtml(order.comprobante.caption)}` : ""}</p>`
        : order.proof_status === "recibido"
          ? `<p class="muted">Recibido en WhatsApp. La imagen no se guarda en el sistema.</p>
             ${chatPath
               ? `<a class="button button-secondary" href="${escapeHtml(chatPath)}" target="_blank" rel="noopener noreferrer">Abrir chat de WhatsApp</a>`
               : '<p class="muted">No hay un número de WhatsApp válido para este pedido.</p>'}`
          : '<p class="muted">Aún no se ha recibido un comprobante.</p>'}
    </section>` : ""}
    ${order.payment_rejection_reason ? `<section class="detail-section"><h3>Motivo del rechazo</h3><p>${escapeHtml(order.payment_rejection_reason)}</p></section>` : ""}
    ${actions.length ? `<section class="detail-section">
      ${order.payment_confirmed ? "" : '<label for="rejection-reason">Motivo (opcional)</label><textarea id="rejection-reason" class="reason-field" maxlength="500" placeholder="Indica qué debe corregir el cliente"></textarea>'}
      <div class="detail-actions">${actions.join("")}</div>
    </section>` : ""}
    <section class="detail-section"><h3>Historial de cambios</h3><div class="history-list">${renderHistory(order.historial)}</div></section>`;

  byId("confirm-button")?.addEventListener("click", () => confirmPayment(order.id));
  byId("reject-button")?.addEventListener("click", () => rejectPayment(order.id));
  byId("ready-button")?.addEventListener("click", () => markReady(order.id));
}

async function selectOrder(id, { focusDetail = false } = {}) {
  state.selectedId = id;
  renderOrders();
  try {
    const data = await request(`/api/admin/orders/${encodeURIComponent(id)}`);
    renderDetail(data.order);
    if (focusDetail) {
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth";
      byId("detail-panel").scrollIntoView({ behavior, block: "start" });
    }
  } catch (error) {
    showNotice(error.message, true);
  }
}

function selectHistoryOrder(id) {
  const order = state.historyOrders.find((item) => item.id === id);
  if (!order) return;
  state.selectedHistoryId = id;
  renderHistoryOrders();
  renderDetail(order, { readOnly: true, targetId: "history-detail-panel" });
}

async function refreshHistory() {
  const list = byId("history-orders-list");
  list.innerHTML = '<div class="empty-list"><p>Cargando historial…</p></div>';
  try {
    const data = await request("/api/admin/orders/history");
    state.historyOrders = data.orders;
    renderHistoryOrders();
    if (state.selectedHistoryId) {
      const selected = state.historyOrders.find((order) => order.id === state.selectedHistoryId);
      if (selected && filteredHistoryOrders().some((order) => order.id === selected.id)) {
        renderDetail(selected, { readOnly: true, targetId: "history-detail-panel" });
      }
    }
  } catch (error) {
    list.innerHTML = '<div class="empty-list"><p>No se pudo cargar el historial. Intenta actualizarlo.</p></div>';
    byId("history-count").textContent = "Error al cargar";
    showNotice(error.message, true);
  }
}

function setCurrentView(view) {
  state.currentView = view;
  const isHistory = view === "history";
  byId("operation-view").hidden = isHistory;
  byId("history-view").hidden = !isHistory;
  byId("operation-view-button").setAttribute("aria-pressed", String(!isHistory));
  byId("history-view-button").setAttribute("aria-pressed", String(isHistory));
  if (isHistory) refreshHistory();
}

async function refreshOrders() {
  try {
    const data = await request("/api/admin/orders");
    state.orders = data.orders;
    byId("count-pending").textContent = data.counts.pendingPayment;
    byId("count-preparing").textContent = data.counts.preparing;
    byId("count-ready").textContent = data.counts.ready;
    renderOrders();
    if (state.selectedId) {
      const current = state.orders.find((order) => order.id === state.selectedId);
      if (current) await selectOrder(state.selectedId);
      else state.selectedId = null;
    }
  } catch (error) {
    showNotice(error.message, true);
  }
}

async function confirmPayment(id) {
  if (!window.confirm("¿Confirmas que verificaste el pago? Se habilitará la impresión de la comanda.")) return;
  try {
    const data = await request(`/api/admin/orders/${encodeURIComponent(id)}/confirm-payment`, {
      method: "POST",
      body: "{}"
    });
    showNotice(data.whatsappSent
      ? "Pago confirmado. La comanda quedó en la cola de impresión."
      : "Pago confirmado y comanda habilitada; no se pudo enviar el WhatsApp al cliente.");
    await refreshOrders();
  } catch (error) {
    showNotice(error.message, true);
  }
}

async function rejectPayment(id) {
  if (!window.confirm("¿Rechazas el comprobante y solicitas uno nuevo al cliente?")) return;
  try {
    const reason = byId("rejection-reason")?.value || "";
    await request(`/api/admin/orders/${encodeURIComponent(id)}/reject-payment`, {
      method: "POST",
      body: JSON.stringify({ reason })
    });
    showNotice("Comprobante rechazado. Se solicitó al cliente que envíe uno nuevo.");
    await refreshOrders();
  } catch (error) {
    showNotice(error.message, true);
  }
}

async function markReady(id) {
  try {
    const data = await request(`/api/admin/orders/${encodeURIComponent(id)}/ready`, {
      method: "POST",
      body: "{}"
    });
    showNotice(data.whatsappSent
      ? "Pedido marcado como listo y cliente notificado."
      : "Pedido marcado como listo; no se pudo enviar el WhatsApp al cliente.");
    await refreshOrders();
  } catch (error) {
    showNotice(error.message, true);
  }
}

function startEvents() {
  if (state.eventSource) state.eventSource.close();
  state.eventSource = new EventSource("/api/admin/events");
  state.eventSource.addEventListener("update", () => {
    refreshOrders();
    if (state.currentView === "history") refreshHistory();
  });
  state.eventSource.onerror = () => {
    if (state.eventSource.readyState === EventSource.CLOSED) {
      showNotice("Se perdió la conexión en tiempo real; los pedidos se actualizarán periódicamente.", true);
    }
  };
}

function base64UrlToBytes(base64Url) {
  const padding = "=".repeat((4 - base64Url.length % 4) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

async function activatePush() {
  try {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      throw new Error("Este navegador no admite notificaciones push.");
    }
    if (!state.notificationConfig?.pushPublicKey) {
      throw new Error("El servidor aún no tiene las claves Web Push configuradas.");
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") throw new Error("Debes permitir las notificaciones para activarlas.");
    await navigator.serviceWorker.register("/service-worker.js");
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription = existing || await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToBytes(state.notificationConfig.pushPublicKey)
    });
    await request("/api/admin/push-subscriptions", {
      method: "POST",
      body: JSON.stringify(subscription)
    });
    showNotice("Avisos push activados en este dispositivo.");
  } catch (error) {
    showNotice(error.message, true);
  }
}

async function testPush() {
  const button = byId("push-test-button");
  button.disabled = true;
  button.textContent = "Enviando…";
  try {
    const data = await request("/api/admin/push-test", {
      method: "POST",
      body: "{}"
    });
    const { sent, failed } = data.result;
    if (failed > 0) {
      showNotice(`El aviso se aceptó para ${sent} dispositivo(s); fallaron ${failed}.`, true);
    } else {
      showNotice(`El servicio push aceptó el aviso para ${sent} dispositivo(s). Revisa las notificaciones; Android puede mostrarlas con retraso.`);
    }
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    button.textContent = "Probar aviso";
    button.disabled = !state.notificationConfig?.pushConfigured;
  }
}

byId("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  byId("login-error").textContent = "";
  const form = new FormData(event.currentTarget);
  try {
    await request("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({
        username: form.get("username"),
        password: form.get("password")
      })
    });
    const session = await request("/api/admin/session");
    showApp(session);
    await refreshOrders();
    event.currentTarget.reset();
  } catch (error) {
    byId("login-error").textContent = error.message;
  }
});

byId("logout-button").addEventListener("click", async () => {
  try {
    await request("/api/admin/logout", { method: "POST", body: "{}" });
    state.eventSource?.close();
    showLogin();
  } catch (error) {
    showNotice(error.message, true);
  }
});

byId("refresh-button").addEventListener("click", refreshOrders);
byId("operation-view-button").addEventListener("click", () => setCurrentView("operation"));
byId("history-view-button").addEventListener("click", () => setCurrentView("history"));
byId("refresh-history-button").addEventListener("click", refreshHistory);
byId("history-payment-filter").addEventListener("change", (event) => {
  state.historyPaymentMethod = event.currentTarget.value;
  renderHistoryOrders();
});
byId("history-search").addEventListener("input", (event) => {
  state.historyQuery = event.currentTarget.value;
  renderHistoryOrders();
});
byId("push-button").addEventListener("click", activatePush);
byId("push-test-button").addEventListener("click", testPush);

async function initialize() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/service-worker.js").catch((error) => {
      console.error("No se pudo registrar el service worker:", error);
    });
  }
  try {
    const session = await request("/api/admin/session");
    showApp(session);
    await refreshOrders();
    const orderId = new URLSearchParams(window.location.search).get("order");
    if (orderId) await selectOrder(orderId, { focusDetail: true });
  } catch {
    showLogin();
  }
}

initialize();

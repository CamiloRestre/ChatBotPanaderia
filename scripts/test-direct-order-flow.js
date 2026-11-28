import test from "node:test";
import assert from "node:assert/strict";

const sentMessages = [];
globalThis.fetch = async (url, options) => {
  sentMessages.push({
    url: String(url),
    payload: JSON.parse(options.body)
  });
  return new Response(JSON.stringify({ messages: [{ id: "mock-message" }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
};

const { handleIncomingMessage } = await import("../src/services/conversation.js");

test("pide consentimiento primero y resume el pedido directo antes de registrarlo", async () => {
  const phone = "573000000099";
  const originalMessage =
    "Hola, quiero pedir cinco donas de chocolate. Soy Camilo Restrepo. " +
    "Dirección: Cra 28 E 11-10, barrio Bosques de Maracaibo. " +
    "Teléfono 3175325038, pago en efectivo.";

  await handleIncomingMessage(phone, originalMessage);

  const consent = sentMessages.at(-1).payload;
  assert.match(consent.interactive.body.text, /¿nos autorizas a usar tus datos/);

  await handleIncomingMessage(phone, "auth_si", "interactive");

  const review = sentMessages.at(-1).payload;
  assert.match(review.interactive.body.text, /Dona de chocolate x5/);
  assert.match(review.interactive.body.text, /Bosques de Maracaibo/);
  assert.match(review.interactive.body.text, /Cra 28 E 11-10/);
  assert.deepEqual(
    review.interactive.action.buttons.map((button) => button.reply.id),
    ["confirm_direct_order", "edit_direct_order"]
  );
  assert.equal(sentMessages.some(({ url }) => url.endsWith("/pedidos")), false);

  await handleIncomingMessage(phone, "edit_direct_order", "interactive");
  await handleIncomingMessage(phone, "La dirección es Calle 10 # 20-30");

  const correctedReview = sentMessages.at(-1).payload;
  assert.match(correctedReview.interactive.body.text, /Calle 10 # 20-30/);
  assert.equal(sentMessages.some(({ url }) => url.endsWith("/pedidos")), false);

  await handleIncomingMessage(phone, "confirm_direct_order", "interactive");
  assert.equal(sentMessages.some(({ url }) => url.endsWith("/pedidos")), true);
});

test("un saludo natural mantiene el consentimiento y menú configurados", async () => {
  sentMessages.length = 0;
  const phone = "573000000098";

  await handleIncomingMessage(phone, "Hola, buen día, ¿cómo estás?");
  assert.match(
    sentMessages.at(-1).payload.interactive.body.text,
    /Política de Privacidad aquí/
  );

  await handleIncomingMessage(phone, "auth_si", "interactive");
  assert.equal(sentMessages.at(-1).payload.interactive.type, "list");
  assert.match(sentMessages.at(-1).payload.interactive.body.text, /Elige una opción principal/);

  await handleIncomingMessage(phone, "Hola, buen día, ¿cómo estás?");
  assert.equal(sentMessages.at(-1).payload.interactive.type, "list");
});

test("pregunta únicamente los datos faltantes y exige confirmación", async () => {
  sentMessages.length = 0;
  const phone = "573000000097";

  await handleIncomingMessage(phone, "Hola, quiero pedir cinco donas de chocolate");
  await handleIncomingMessage(phone, "auth_si", "interactive");
  assert.match(sentMessages.at(-1).payload.text.body, /nombre completo/);

  await handleIncomingMessage(phone, "Camilo Restrepo");
  assert.match(sentMessages.at(-1).payload.text.body, /dirección de entrega/);

  await handleIncomingMessage(phone, "Cra 28 E 11-10");
  assert.match(sentMessages.at(-1).payload.text.body, /barrio/);

  await handleIncomingMessage(phone, "Bosques de Maracaibo");
  assert.match(sentMessages.at(-1).payload.interactive.body.text, /¿Cómo prefieres pagar/);

  await handleIncomingMessage(phone, "pay_cash", "interactive");
  assert.match(sentMessages.at(-1).payload.interactive.body.text, /Dona de chocolate x5/);
  assert.equal(sentMessages.some(({ url }) => url.endsWith("/pedidos")), false);
});

test("conserva la tarifa de barrio detectado mientras solicita los datos faltantes", async () => {
  sentMessages.length = 0;
  const phone = "573000000095";

  await handleIncomingMessage(
    phone,
    "Quiero pedir cinco donas de chocolate en el barrio El Bosque"
  );
  await handleIncomingMessage(phone, "auth_si", "interactive");
  assert.match(sentMessages.at(-1).payload.text.body, /nombre completo/);

  await handleIncomingMessage(phone, "Cristian Camilo");
  assert.match(sentMessages.at(-1).payload.text.body, /dirección de entrega/);

  await handleIncomingMessage(phone, "Cra 28 E 11-10");
  assert.match(sentMessages.at(-1).payload.interactive.body.text, /¿Cómo prefieres pagar/);

  await handleIncomingMessage(phone, "pay_cash", "interactive");
  const review = sentMessages.at(-1).payload.interactive.body.text;
  assert.match(review, /Barrio: El Bosque/);
  assert.match(review, /Domicilio: \$\s?1\.500/);
  assert.match(review, /Total: \$\s?14\.000/);
});

test("pide elegir presentación si el nombre coloquial puede referirse a varias tortas", async () => {
  sentMessages.length = 0;
  const phone = "573000000096";

  await handleIncomingMessage(
    phone,
    "Hola, quiero pedir cinco pasteles de chocolate para la dirección Cra 28 E 11-10, barrio Bosques de Maracaibo"
  );
  await handleIncomingMessage(phone, "auth_si", "interactive");

  const choices = sentMessages.at(-1).payload;
  assert.equal(choices.interactive.type, "list");
  assert.match(choices.interactive.body.text, /Encontré estas opciones/);

  await handleIncomingMessage(phone, "prod_porcion_torta_chocolate_10000", "interactive");
  assert.match(sentMessages.at(-1).payload.text.body, /nombre completo/);
  assert.equal(sentMessages.some(({ url }) => url.endsWith("/pedidos")), false);
});

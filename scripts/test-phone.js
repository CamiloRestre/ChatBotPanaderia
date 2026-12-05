import test from "node:test";
import assert from "node:assert/strict";
import { formatPhoneForDisplay } from "../src/utils/phone.js";
import {
  createWhatsAppChatRedirectPath,
  createWhatsAppChatUrl
} from "../src/utils/whatsapp-chat.js";

test("oculta el indicativo colombiano en el teléfono del cliente", () => {
  assert.equal(formatPhoneForDisplay("573175325038"), "3175325038");
});

test("oculta el indicativo colombiano en un teléfono con formato internacional", () => {
  assert.equal(formatPhoneForDisplay("+57 317 532 5038"), "3175325038");
});

test("conserva números locales y otros indicativos", () => {
  assert.equal(formatPhoneForDisplay("3175325038"), "3175325038");
  assert.equal(formatPhoneForDisplay("+1 415 555 2671"), "+1 415 555 2671");
});

test("crea enlaces de WhatsApp con el indicativo colombiano cuando falta", () => {
  assert.equal(createWhatsAppChatUrl("317 532 5038"), "https://wa.me/573175325038");
});

test("conserva indicativos internacionales y rechaza números inválidos", () => {
  assert.equal(createWhatsAppChatUrl("+1 415 555 2671"), "https://wa.me/14155552671");
  assert.equal(createWhatsAppChatUrl(""), null);
});

test("crea una ruta local validada para abrir el chat desde una notificación", () => {
  assert.equal(createWhatsAppChatRedirectPath("317 532 5038"), "/whatsapp-chat/573175325038");
  assert.equal(createWhatsAppChatRedirectPath(""), null);
});

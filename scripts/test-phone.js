import test from "node:test";
import assert from "node:assert/strict";
import { formatPhoneForDisplay } from "../src/utils/phone.js";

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

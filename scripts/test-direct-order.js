import test from "node:test";
import assert from "node:assert/strict";
import {
  parseDirectOrderMessage,
  searchDirectOrderCandidates
} from "../src/services/direct-order.js";

test("extrae producto, cantidad escrita en letras y datos explícitos de entrega", () => {
  const result = parseDirectOrderMessage(
    "Hola, quiero pedir cinco donas de chocolate. Soy Camilo Restrepo. " +
    "Dirección: Cra 28 E 11-10, barrio Bosques de Maracaibo. " +
    "Teléfono 3175325038, pago en efectivo."
  );

  assert.equal(result.hasOrderIntent, true);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].product.id, "dona_de_chocolate_2500");
  assert.equal(result.items[0].quantity, 5);
  assert.equal(result.customerName, "Camilo Restrepo");
  assert.match(result.address, /Cra 28 E 11-10/i);
  assert.equal(result.neighborhood, "Bosques de Maracaibo");
  assert.equal(result.deliveryCost, 3500);
  assert.equal(result.contactPhone, "3175325038");
  assert.equal(result.paymentMethod, "efectivo");
});

test("no asigna producto ni cantidad cuando el mensaje no identifica ninguno", () => {
  const result = parseDirectOrderMessage("Hola, quiero pedir algo para mi casa.");

  assert.equal(result.hasOrderIntent, true);
  assert.deepEqual(result.items, []);
});

test("reconoce más de un producto con cantidades separadas", () => {
  const result = parseDirectOrderMessage("Quiero 2 donas de chocolate y 3 donas de azúcar");

  assert.deepEqual(
    result.items.map(({ product, quantity }) => [product.id, quantity]),
    [
      ["dona_de_chocolate_2500", 2],
      ["donas_de_azucar_1700", 3]
    ]
  );
});

test("ofrece variantes de torta cuando la forma coloquial no coincide con el nombre del catálogo", () => {
  const candidates = searchDirectOrderCandidates(
    "Quiero pedir cinco pasteles de chocolate para la dirección Cra 28 E 11-10, barrio Bosques de Maracaibo"
  );

  assert.ok(candidates.length > 1);
  assert.ok(candidates.every((product) => /torta|chocolate/i.test(product.name)));
});

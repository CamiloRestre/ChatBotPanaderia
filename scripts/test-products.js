import test from "node:test";
import assert from "node:assert/strict";
import { searchProducts } from "../src/services/conversation.js";

test("busqueda exacta de Dona de chocolate identifica un solo producto y su precio", () => {
  const results = searchProducts("Dona de chocolate");

  assert.equal(results.length, 1);
  assert.equal(results[0].id, "dona_de_chocolate_2500");
  assert.equal(results[0].name, "Dona de chocolate");
  assert.equal(results[0].price, 2500);
});

test("busqueda amplia conserva la seleccion cuando hay varias opciones", () => {
  const results = searchProducts("dona");

  assert.ok(results.length > 1);
  assert.ok(results.some((product) => product.id === "dona_de_chocolate_2500"));
});

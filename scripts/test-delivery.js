import test from "node:test";
import assert from "node:assert/strict";
import {
  barriosDomicilio,
  getZonaByBarrio,
  getZonaByDistancia,
  resolveBarrio
} from "../src/data/domicilio.js";

test("catálogo de barrios contiene 211 registros con precios válidos", () => {
  assert.equal(barriosDomicilio.length, 211);
  assert.equal(new Set(barriosDomicilio.map(({ nombre }) => nombre)).size, 211);

  for (const barrio of barriosDomicilio) {
    assert.ok(Number.isInteger(barrio.precio) && barrio.precio > 0);
    assert.deepEqual(getZonaByBarrio(barrio.nombre), {
      zona: `zona${Math.ceil(barrio.precio / 1000)}`,
      precio: barrio.precio,
      barrio: barrio.nombre
    });
  }
});

test("reconoce nombres completos dentro de mensajes naturales y sin tildes", () => {
  const examples = [
    ["El domicilio es para el Fátima", "Fátima", 4000],
    ["Fatima", "Fátima", 4000],
    ["Voy para el manal", "El Manal", 2500],
    ["Es en asogrin", "Asogrin", 4000],
    ["Me encuentro en nueva holanda", "Nueva Holanda", 2000],
    ["el domicilio es para nueva fatima", "Nueva Fátima", 4000],
    ["voy al aeropuerto farfan", "Aeropuerto Farfán", 5000],
    ["quiero enviar un pedido al Fátima", "Fátima", 4000],
    ["12 octubres", "12 de Octubre", 4500],
    ["nuevo farfans", "Nuevo Farfán", 4000]
  ];

  for (const [message, name, price] of examples) {
    const result = resolveBarrio(message);
    assert.equal(result.status, "matched", message);
    assert.equal(result.barrio.nombre, name, message);
    assert.equal(getZonaByBarrio(message).precio, price, message);
  }
});

test("resuelve coincidencias compartidas por nombre exacto y pregunta si solo hay alias ambiguo", () => {
  assert.equal(resolveBarrio("Alvernia").barrio.nombre, "Alvernia");
  assert.equal(resolveBarrio("Nuevo Alvernia").barrio.nombre, "Nuevo Alvernia");
  assert.equal(resolveBarrio("San Carlos").barrio.nombre, "San Carlos");
  assert.equal(resolveBarrio("Sintra San Carlos").barrio.nombre, "Sintra San Carlos");
  assert.equal(resolveBarrio("La Colina").barrio.nombre, "La Colina");
  assert.equal(resolveBarrio("Altos de la Colina").barrio.nombre, "Altos de la Colina");

  const ambiguous = [
    ["rivera", ["Confenalco La Rivera", "La Rivera"]],
    ["san felipe", ["Portales de San Felipe", "Quinta de San Felipe"]],
    ["agua clara iglesia", ["Agua Clara después de la Iglesia", "Agua Clara hasta la Iglesia"]],
    ["agua clara iglesias", ["Agua Clara después de la Iglesia", "Agua Clara hasta la Iglesia"]]
  ];

  for (const [phrase, names] of ambiguous) {
    const result = resolveBarrio(phrase);
    assert.equal(result.status, "ambiguous", phrase);
    assert.deepEqual(result.candidates.map(({ nombre }) => nombre).sort(), names.sort());
    assert.equal(getZonaByBarrio(phrase), null);
  }
});

test("no usa alias genéricos solos y consulta precios de varios valores", () => {
  for (const generic of ["barrio", "zona", "sector", "iglesia", "iglesias", "norte", "sur", "rio", "lago", "nuevo", "nueva", "1", "2", "12"]) {
    assert.equal(resolveBarrio(generic).status, "not_found", generic);
    assert.equal(getZonaByBarrio(generic), null, generic);
  }

  const prices = [
    ["Brisas de San Antonio", 1500],
    ["Nueva Holanda", 2000],
    ["Fátima", 4000],
    ["12 de Octubre", 4500],
    ["Colombina", 5000]
  ];
  for (const [name, price] of prices) {
    assert.equal(getZonaByBarrio(name).precio, price);
  }
});

test("tolera errores pequeños y usa contexto de la dirección para resolver alias", () => {
  assert.equal(resolveBarrio("fatiima").barrio.nombre, "Fátima");
  assert.equal(
    resolveBarrio("rivera", "Calle 10, Confenalco La Rivera").barrio.nombre,
    "Confenalco La Rivera"
  );
  assert.equal(
    resolveBarrio("norte", "Calle 10, Prados del Norte").barrio.nombre,
    "Prados del Norte"
  );
  assert.equal(resolveBarrio("barrio que no existe").status, "not_found");
});

test("conserva los tramos de costo por distancia existentes", () => {
  assert.deepEqual(getZonaByDistancia(800), { zona: "zona1", precio: 1500 });
  assert.deepEqual(getZonaByDistancia(1500), { zona: "zona2", precio: 2000 });
  assert.deepEqual(getZonaByDistancia(2000), { zona: "zona3", precio: 3000 });
  assert.deepEqual(getZonaByDistancia(3000), { zona: "zona4", precio: 4000 });
  assert.deepEqual(getZonaByDistancia(4000), { zona: "zona5", precio: 5000 });
  assert.equal(getZonaByDistancia(4001), null);
});

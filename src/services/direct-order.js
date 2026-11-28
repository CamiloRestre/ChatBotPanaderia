import { products } from "../data/products.js";
import { resolveBarrio, getZonaByBarrio } from "../data/domicilio.js";

const QUANTITY_WORDS = new Map([
  ["un", 1], ["una", 1], ["uno", 1], ["dos", 2], ["tres", 3], ["cuatro", 4],
  ["cinco", 5], ["seis", 6], ["siete", 7], ["ocho", 8], ["nueve", 9],
  ["diez", 10], ["once", 11], ["doce", 12], ["trece", 13], ["catorce", 14],
  ["quince", 15], ["dieciseis", 16], ["diecisiete", 17], ["dieciocho", 18],
  ["diecinueve", 19], ["veinte", 20]
]);

const ORDER_INTENT = /\b(pedir|pedido|ordenar|orden|comprar|domicilio|encargar)\b/;
const ORDER_QUANTITIES =
  "(?:\\d{1,3}|uno|una|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte)";
const PRODUCT_QUERY_STOPWORDS = new Set([
  "hola", "buenas", "buenos", "dias", "tardes", "noches", "como", "estas",
  "quiero", "quisiera", "deseo", "pedir", "pedido", "ordenar", "orden",
  "comprar", "encargar", "domicilio", "para", "por", "favor", "porfa",
  "mi", "tu", "casa", "tal", "esa", "esta",
  "de", "del", "la", "el", "las", "los", "un", "una", "unos", "unas",
  "direccion", "entrega", "barrio", "telefono", "celular", "pago",
  ...["un", "una", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete",
    "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince",
    "dieciseis", "diecisiete", "dieciocho", "diecinueve", "veinte"]
]);

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function pluralize(word) {
  if (word.endsWith("s")) return word;
  return `${word}${/[aeiou]$/.test(word) ? "s" : "es"}`;
}

export function parseOrderQuantity(value) {
  const token = normalize(value);
  return Number(token) || QUANTITY_WORDS.get(token) || null;
}

function getProductForms(product) {
  const name = normalize(product.name);
  const words = name.split(" ");
  const forms = new Set([name]);
  const pluralizable = words
    .map((word, index) => ({ word, index }))
    .filter(({ word }) => !["de", "del", "la", "el", "y", "o"].includes(word));

  for (const { word, index } of pluralizable) {
    const pluralWords = [...words];
    pluralWords[index] = pluralize(word);
    forms.add(pluralWords.join(" "));
  }
  return [...forms];
}

function findProductMentions(text) {
  const normalized = normalize(text);
  const mentions = [];

  for (const product of products) {
    for (const form of getProductForms(product)) {
      const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const expression = new RegExp(`(^| )(${escaped})(?= |$)`, "g");
      for (const match of normalized.matchAll(expression)) {
        const start = match.index + match[1].length;
        mentions.push({
          product,
          start,
          end: start + match[2].length,
          length: match[2].length
        });
      }
    }
  }

  mentions.sort((a, b) => a.start - b.start || b.length - a.length);
  const selected = [];
  for (const mention of mentions) {
    const overlaps = selected.some(
      (item) => mention.start < item.end && mention.end > item.start
    );
    if (!overlaps) selected.push(mention);
  }
  return selected;
}

function quantityBefore(text, start) {
  const before = text.slice(0, start).trim();
  const match = before.match(/(?:^|\s)(\d{1,3}|[a-z]+|x)\s*$/);
  if (!match) return null;

  const token = match[1];
  if (token === "x") {
    const preceding = before.slice(0, match.index + match[0].length - 1).trim();
    const number = preceding.match(/(?:^|\s)(\d{1,3}|[a-z]+)\s*$/)?.[1];
    return number ? parseOrderQuantity(number) : null;
  }

  return parseOrderQuantity(token);
}

function firstOrderQuantity(text) {
  const match = text.match(
    new RegExp(`\\b(?:pedir|ordenar|comprar|encargar|quiero|quisiera|deseo)\\s+(?:un|una|unos|unas|de)?\\s*(${ORDER_QUANTITIES})\\b`)
  );
  return match ? parseOrderQuantity(match[1]) : null;
}

function isOrderRequest(text, items) {
  return ORDER_INTENT.test(text) ||
    items.length > 0 ||
    new RegExp(`\\b(?:quiero|quisiera|deseo)\\s+(?:un|una|unos|unas|${ORDER_QUANTITIES})\\b`).test(text);
}

export function searchDirectOrderCandidates(rawText) {
  const normalizedText = normalize(rawText).replace(
    /\bpara\s+(?:la\s+)?(?:direccion|calle|cll|carrera|cra|avenida|av|diagonal|transversal)\b.*$/,
    ""
  );
  const productText = normalizedText.split(
    /\b(?:direccion|barrio|telefono|celular|pago|mi nombre es|me llamo|soy)\b/
  )[0];
  const queryWords = new Set(
    productText
      .split(" ")
      .filter((word) =>
        word.length > 2 &&
        !/^\d+$/.test(word) &&
        !PRODUCT_QUERY_STOPWORDS.has(word)
      )
      .map((word) => {
        if (word === "pastel" || word === "pasteles" || word === "tortas") return "torta";
        if (word === "donas") return "dona";
        return word.endsWith("s") && word.length > 4 ? word.slice(0, -1) : word;
      })
  );
  if (!queryWords.size) return [];

  const candidates = products
    .map((product) => {
      const productWords = new Set(normalize(product.name).split(" "));
      if (productWords.has("pastel")) productWords.add("torta");
      const matchedWords = [...queryWords].filter((word) => productWords.has(word));
      return { product, matchedWords };
    })
    .filter(({ matchedWords }) => matchedWords.length === queryWords.size)
    .map(({ product }) => product);

  return candidates.slice(0, 10);
}

function extractCustomerName(text) {
  const match = text.match(
    /\b(?:me llamo|mi nombre es|soy)\s+([a-záéíóúñ]+(?:\s+[a-záéíóúñ]+){0,3})/i
  );
  return match?.[1]?.trim() || null;
}

function extractAddress(text) {
  const match = text.match(
    /\b(?:direccion(?:\s+de\s+entrega)?|dirección(?:\s+de\s+entrega)?)\s*(?:es|:|=)?\s*(.+?)(?=\s+\b(?:barrio|telefono|teléfono|celular|pago|nombre)\b|$)/i
  );
  const explicitAddress = match?.[1]?.trim().replace(/[,.]+$/, "");
  if (explicitAddress && explicitAddress.length >= 5) return explicitAddress;

  const streetMatch = text.match(
    /\b((?:calle|cll|carrera|cra|carrera|avenida|av|diagonal|diag|transversal|trans)\s*[\w#°.\- ]{3,50}?)(?=\s+\b(?:barrio|telefono|teléfono|celular|pago|nombre)\b|[,;]|$)/i
  );
  return streetMatch?.[1]?.trim().replace(/[,.]+$/, "") || null;
}

function extractContactPhone(text) {
  const match = text.match(/(?:\+?57\s*)?(?:3\d{2}[\s.-]?\d{3}[\s.-]?\d{4})/);
  return match?.[0]?.replace(/\D/g, "").replace(/^57(?=3\d{9}$)/, "") || null;
}

export function parseDirectOrderMessage(rawText) {
  const text = normalize(rawText);
  const mentions = findProductMentions(text);
  const items = mentions.map((mention) => ({
    product: mention.product,
    quantity: quantityBefore(text, mention.start)
  }));
  const barrio = resolveBarrio(rawText);
  const barrioInfo = barrio.status === "matched"
    ? getZonaByBarrio(barrio.barrio.nombre)
    : null;
  const paymentMatch = text.match(/\b(efectivo|transferencia|transfiere|nequi)\b/);

  return {
    hasOrderIntent: isOrderRequest(text, items),
    items,
    quantity: items.find((item) => item.quantity)?.quantity ?? firstOrderQuantity(text),
    customerName: extractCustomerName(String(rawText || "")),
    address: extractAddress(String(rawText || "")),
    neighborhood: barrioInfo?.barrio || null,
    deliveryCost: barrioInfo?.precio ?? null,
    contactPhone: extractContactPhone(String(rawText || "")),
    paymentMethod: paymentMatch
      ? paymentMatch[1] === "efectivo" ? "efectivo" : "transferencia"
      : null
  };
}

import crypto from "node:crypto";
import { getSupabaseClient } from "./supabase-client.js";

const PROOF_BUCKET = "transfer-proofs";

function throwOnError(error, context) {
  if (error) {
    throw new Error(`${context}: ${error.message || "error de Supabase"}`);
  }
}

export async function listOrders() {
  const orders = [];
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await getSupabaseClient()
      .from("orders")
      .select("order_data")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    throwOnError(error, "No se pudieron leer los pedidos");
    const page = data || [];
    orders.push(...page.map((row) => row.order_data));
    if (page.length < pageSize) return orders;
  }
}

export async function insertOrder(order) {
  const { error } = await getSupabaseClient()
    .from("orders")
    .insert({
      id: order.id,
      numero: order.numero,
      created_at: order.creado_en,
      updated_at: order.creado_en,
      version: 1,
      order_data: order
    });
  throwOnError(error, "No se pudo guardar el pedido en Supabase");
  return order;
}

export async function getOrder(id) {
  const { data, error } = await getSupabaseClient()
    .from("orders")
    .select("order_data")
    .eq("id", id)
    .maybeSingle();
  throwOnError(error, "No se pudo consultar el pedido en Supabase");
  return data?.order_data || null;
}

export async function updateOrder(id, update) {
  const client = getSupabaseClient();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const { data: current, error: readError } = await client
      .from("orders")
      .select("order_data,version")
      .eq("id", id)
      .maybeSingle();
    throwOnError(readError, "No se pudo leer el pedido para actualizarlo");
    if (!current) return null;

    const order = current.order_data;
    const result = await update(order);
    if (result?.write === false) return result.value;

    const { data: updated, error: updateError } = await client
      .from("orders")
      .update({
        order_data: order,
        version: current.version + 1,
        updated_at: new Date().toISOString()
      })
      .eq("id", id)
      .eq("version", current.version)
      .select("id")
      .maybeSingle();
    throwOnError(updateError, "No se pudo actualizar el pedido en Supabase");
    if (updated) return result?.value ?? order;
  }
  throw new Error("No se pudo actualizar el pedido por cambios concurrentes; inténtalo de nuevo.");
}

export async function saveProofFile(orderId, extension, content, mimeType) {
  const safeExtension = [".jpg", ".jpeg", ".png", ".webp"].includes(extension)
    ? extension
    : ".bin";
  const filename = `${orderId}/${crypto.randomUUID()}${safeExtension}`;
  if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
    throw new Error("Tipo MIME de comprobante no admitido para Supabase Storage.");
  }
  const { error } = await getSupabaseClient()
    .storage
    .from(PROOF_BUCKET)
    .upload(filename, content, {
      contentType: mimeType,
      cacheControl: "0",
      upsert: false
    });
  throwOnError(error, "No se pudo guardar el comprobante en Supabase Storage");
  return filename;
}

export async function deleteProofFile(filename) {
  if (!filename || filename.includes("..") || filename.startsWith("/")) return;
  const { error } = await getSupabaseClient().storage.from(PROOF_BUCKET).remove([filename]);
  throwOnError(error, "No se pudo retirar el comprobante de Supabase Storage");
}

export async function readProofFile(filename) {
  if (!filename || filename.includes("..") || filename.startsWith("/")) {
    throw new Error("Nombre de comprobante inválido.");
  }
  const { data, error } = await getSupabaseClient().storage.from(PROOF_BUCKET).download(filename);
  throwOnError(error, "No se pudo leer el comprobante de Supabase Storage");
  if (!data) throw new Error("Supabase no devolvió el archivo de comprobante.");
  return Buffer.from(await data.arrayBuffer());
}

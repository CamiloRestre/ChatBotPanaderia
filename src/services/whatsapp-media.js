const GRAPH_API_VERSION = process.env.WHATSAPP_GRAPH_API_VERSION || "v20.0";
const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
const MIME_EXTENSIONS = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"]
]);

export async function downloadWhatsAppImage(mediaId, caption = "") {
  const token = process.env.WHATSAPP_TOKEN;
  if (!token || !mediaId) {
    throw new Error("Falta WHATSAPP_TOKEN o el identificador de la imagen.");
  }

  const mediaResponse = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(mediaId)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(20000)
    }
  );
  if (!mediaResponse.ok) {
    throw new Error(`Meta no entregó la información del comprobante (${mediaResponse.status}).`);
  }

  const media = await mediaResponse.json();
  const mimeType = String(media.mime_type || "").toLowerCase();
  const extension = MIME_EXTENSIONS.get(mimeType);
  if (!extension) {
    throw new Error(`Tipo de comprobante no admitido: ${mimeType || "desconocido"}.`);
  }
  const expectedSize = Number(media.file_size);
  if (!Number.isSafeInteger(expectedSize) || expectedSize <= 0) {
    throw new Error("Meta devolvió un tamaño de comprobante no válido.");
  }
  if (expectedSize > MAX_MEDIA_BYTES) {
    throw new Error("El comprobante supera el límite de 5 MB.");
  }
  const mediaUrl = new URL(media.url);
  const trustedHost = mediaUrl.hostname === "graph.facebook.com" ||
    mediaUrl.hostname.endsWith(".fbcdn.net") ||
    mediaUrl.hostname.endsWith(".fbsbx.com");
  if (mediaUrl.protocol !== "https:" || !trustedHost) {
    throw new Error("Meta devolvió una URL de descarga no válida.");
  }

  const fileResponse = await fetch(mediaUrl, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: "error",
    signal: AbortSignal.timeout(30000)
  });
  if (!fileResponse.ok) {
    throw new Error(`No se pudo descargar el comprobante (${fileResponse.status}).`);
  }
  const content = Buffer.from(await fileResponse.arrayBuffer());
  if (!content.length || content.length > MAX_MEDIA_BYTES || content.length !== expectedSize) {
    throw new Error("El tamaño del comprobante descargado no es válido.");
  }

  return { content, extension, mimeType, mediaId, caption };
}

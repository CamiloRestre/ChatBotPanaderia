function firstValue(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== "");
}

function normalizeImageMessage(payload, message) {
  const rawImage = firstValue(
    message?.image,
    message?.media,
    payload.image,
    payload.data?.image,
    payload.media,
    payload.data?.media
  );
  const image = Array.isArray(rawImage) ? rawImage[0] : rawImage;
  const isImageObject = image !== null && typeof image === "object";
  const mediaId = firstValue(
    isImageObject ? image.id : null,
    isImageObject ? image.media_id : null,
    isImageObject ? image.mediaId : null,
    isImageObject ? image.media?.id : null,
    payload.media_id,
    payload.mediaId,
    payload.data?.media_id,
    payload.data?.mediaId,
    typeof image === "string" ? image : null
  );

  if (!image && !mediaId) return null;
  return {
    ...(isImageObject ? image : {}),
    ...(mediaId ? { id: String(mediaId) } : {}),
    caption: firstValue(
      isImageObject ? image.caption : null,
      message?.caption,
      payload.caption,
      payload.data?.caption,
      ""
    )
  };
}

export function extractIncomingText(message) {
  if (!message) return null;

  if (message.interactive) {
    const interactive = message.interactive;
    if (interactive.list_reply) {
      return interactive.list_reply.id ?? interactive.list_reply.title ?? null;
    }
    if (interactive.button_reply) {
      return interactive.button_reply.id ?? interactive.button_reply.title ?? null;
    }
  }
  return message.text?.body ?? null;
}

export function extractInboundMessage(payload = {}) {
  const metaMessage = payload.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  const nestedMessage =
    (payload.message && typeof payload.message === "object" ? payload.message : null) ??
    (payload.data?.message && typeof payload.data.message === "object" ? payload.data.message : null);
  const message = metaMessage ??
    payload.messages?.[0] ??
    payload.data?.messages?.[0] ??
    nestedMessage;
  const image = normalizeImageMessage(payload, message);
  const type = firstValue(
    message?.type,
    payload.type,
    payload.data?.type,
    image ? "image" : "text"
  );
  const textFallback = [
    typeof payload.message === "string" ? payload.message : null,
    payload.text,
    payload.body,
    typeof payload.data?.message === "string" ? payload.data.message : null,
    payload.data?.text
  ].find((value) => typeof value === "string");

  return {
    phone: firstValue(
      message?.from,
      payload.phone,
      payload.from,
      payload.data?.from,
      null
    ),
    text: extractIncomingText(message) ?? textFallback ?? null,
    type,
    image,
    messageId: message?.id ?? null
  };
}

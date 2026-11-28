import assert from "node:assert/strict";
import { test } from "node:test";
import { extractInboundMessage } from "../src/services/inbound-message.js";

test("extracts WhatsApp Cloud API image id and caption from the webhook envelope", () => {
  const message = extractInboundMessage({
    entry: [{
      changes: [{
        value: {
          messages: [{
            id: "wamid.message-1",
            from: "573001112233",
            type: "image",
            image: { id: "media-1", mime_type: "image/jpeg", caption: "Pedido 123" }
          }]
        }
      }]
    }]
  });

  assert.equal(message.type, "image");
  assert.equal(message.phone, "573001112233");
  assert.equal(message.messageId, "wamid.message-1");
  assert.equal(message.image.id, "media-1");
  assert.equal(message.image.caption, "Pedido 123");
});

test("recognizes Make image fields without a type and normalizes media id aliases", () => {
  const cases = [
    { payload: { from: "3001112233", image: { media_id: "media-2" } }, id: "media-2" },
    { payload: { phone: "3001112233", mediaId: "media-3" }, id: "media-3" },
    { payload: { data: { image: { id: "media-4" } } }, id: "media-4" }
  ];

  for (const { payload, id } of cases) {
    const message = extractInboundMessage(payload);
    assert.equal(message.type, "image");
    assert.equal(message.image.id, id);
  }
});

test("preserves text and interactive message handling", () => {
  assert.deepEqual(extractInboundMessage({
    from: "3001112233",
    text: "Hola"
  }), {
    phone: "3001112233",
    text: "Hola",
    type: "text",
    image: null,
    messageId: null
  });

  const interactive = extractInboundMessage({
    message: {
      from: "3001112233",
      type: "interactive",
      interactive: { button_reply: { id: "accept" } }
    }
  });
  assert.equal(interactive.text, "accept");
});

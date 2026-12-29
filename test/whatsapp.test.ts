import { test } from "node:test";
import assert from "node:assert/strict";
import { parseInboundMessages } from "../src/whatsapp.js";

const payload = {
  object: "whatsapp_business_account",
  entry: [
    {
      id: "123",
      changes: [
        {
          field: "messages",
          value: {
            messaging_product: "whatsapp",
            contacts: [{ profile: { name: "Ana" }, wa_id: "5215550001111" }],
            messages: [
              { from: "5215550001111", id: "wamid.1", timestamp: "1700000000", type: "text", text: { body: " Hola, ¿cuánto cuesta? " } },
              { from: "5215550001111", id: "wamid.2", timestamp: "1700000001", type: "image", image: { id: "x" } },
              { from: "5215550001111", id: "wamid.3", type: "interactive", interactive: { button_reply: { id: "b1", title: "Quiero agendar" } } },
            ],
          },
        },
        {
          field: "messages",
          value: { statuses: [{ id: "wamid.1", status: "delivered" }] },
        },
      ],
    },
  ],
};

test("parses text and button replies, ignores media and statuses", () => {
  const msgs = parseInboundMessages(payload);
  assert.equal(msgs.length, 2);
  assert.deepEqual(msgs[0], {
    messageId: "wamid.1",
    from: "5215550001111",
    name: "Ana",
    text: "Hola, ¿cuánto cuesta?",
    timestamp: "1700000000",
  });
  assert.equal(msgs[1]?.text, "Quiero agendar");
});

test("returns empty array for unexpected payloads", () => {
  assert.deepEqual(parseInboundMessages(null), []);
  assert.deepEqual(parseInboundMessages({}), []);
  assert.deepEqual(parseInboundMessages({ entry: "nope" }), []);
});

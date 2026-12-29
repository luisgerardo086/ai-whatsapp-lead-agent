import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createWebhookHandler, processMessages, type HandlerDeps } from "../src/handler.js";
import type { LeadRecord } from "../src/store.js";

const appSecret = "app-secret";
const verifyToken = "verify-me";

function makeDeps(overrides: Partial<HandlerDeps> = {}) {
  const claimed = new Set<string>();
  const leads: LeadRecord[] = [];
  const sent: Array<{ to: string; body: string }> = [];
  const deps: HandlerDeps = {
    verifyToken,
    appSecret,
    store: {
      async claimMessage(id) {
        if (claimed.has(id)) return false;
        claimed.add(id);
        return true;
      },
      async upsertLead(lead) {
        leads.push(lead);
      },
    },
    qualifier: {
      async qualify() {
        return { status: "hot", score: 88, intent: "booking", summary: "Wants to book", reply: "¡Con gusto te agendo!" };
      },
    },
    sender: {
      async sendText(to, body) {
        sent.push({ to, body });
      },
    },
    ...overrides,
  };
  return { deps, leads, sent };
}

function webhookPayload(id = "wamid.A") {
  return {
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [{ profile: { name: "Luis Test" }, wa_id: "5215550002222" }],
              messages: [{ from: "5215550002222", id, type: "text", text: { body: "Quiero agendar una cita" } }],
            },
          },
        ],
      },
    ],
  };
}

let server: Server;
let baseUrl: string;
let state: ReturnType<typeof makeDeps>;

before(async () => {
  state = makeDeps();
  const handler = createWebhookHandler(state.deps);
  server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((r) => server.listen(0, r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => server.close());

test("GET /webhook echoes the challenge when the verify token matches", async () => {
  const res = await fetch(`${baseUrl}/webhook?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=12345`);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "12345");
});

test("GET /webhook rejects a wrong verify token", async () => {
  const res = await fetch(`${baseUrl}/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1`);
  assert.equal(res.status, 403);
});

test("POST /webhook rejects an invalid signature", async () => {
  const res = await fetch(`${baseUrl}/webhook`, {
    method: "POST",
    headers: { "X-Hub-Signature-256": "sha256=" + "0".repeat(64) },
    body: JSON.stringify(webhookPayload()),
  });
  assert.equal(res.status, 401);
});

test("POST /webhook accepts a signed payload, stores the lead and replies", async () => {
  const body = JSON.stringify(webhookPayload("wamid.B"));
  const sig = "sha256=" + createHmac("sha256", appSecret).update(body).digest("hex");
  const res = await fetch(`${baseUrl}/webhook`, { method: "POST", headers: { "X-Hub-Signature-256": sig }, body });
  assert.equal(res.status, 200);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(state.leads.length, 1);
  assert.equal(state.leads[0]?.status, "hot");
  assert.deepEqual(state.sent, [{ to: "5215550002222", body: "¡Con gusto te agendo!" }]);
});

test("duplicate deliveries are ignored", async () => {
  const { deps, leads, sent } = makeDeps();
  const msgs = [{ messageId: "dup", from: "1", name: null, text: "hola", timestamp: null }];
  const first = await processMessages(msgs, deps);
  const second = await processMessages(msgs, deps);
  assert.equal(first.processed, 1);
  assert.equal(second.duplicates, 1);
  assert.equal(leads.length, 1);
  assert.equal(sent.length, 1);
});

test("falls back to a safe reply when the LLM fails", async () => {
  const { deps, leads, sent } = makeDeps({
    qualifier: { async qualify() { throw new Error("timeout"); } },
  });
  const r = await processMessages([{ messageId: "m1", from: "2", name: null, text: "hola", timestamp: null }], deps);
  assert.equal(r.processed, 1);
  assert.equal(leads[0]?.intent, "unclassified");
  assert.equal(sent.length, 1);
});

test("does not reply to spam", async () => {
  const { deps, sent } = makeDeps({
    qualifier: { async qualify() { return { status: "spam", score: 0, intent: "spam", summary: "", reply: "x" }; } },
  });
  await processMessages([{ messageId: "m2", from: "3", name: null, text: "buy followers", timestamp: null }], deps);
  assert.equal(sent.length, 0);
});

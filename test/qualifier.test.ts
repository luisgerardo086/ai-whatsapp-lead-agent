import { test } from "node:test";
import assert from "node:assert/strict";
import { createLlmQualifier, extractJsonObject, normalizeQualification, FALLBACK_REPLY } from "../src/qualifier.js";

test("extracts JSON from fenced model output", () => {
  const out = extractJsonObject('Sure!\n```json\n{"status":"hot","score":90}\n```');
  assert.deepEqual(out, { status: "hot", score: 90 });
});

test("normalizes invalid values safely", () => {
  const q = normalizeQualification({ status: "VIP", score: "250", reply: "" });
  assert.equal(q.status, "cold");
  assert.equal(q.score, 100);
  assert.equal(q.reply, FALLBACK_REPLY);
  assert.equal(q.intent, "unknown");
});

test("calls an OpenAI-compatible endpoint and parses the answer", async () => {
  let capturedUrl = "";
  let capturedAuth = "";
  const fakeFetch: typeof fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedAuth = String((init?.headers as Record<string, string>).Authorization);
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: '{"status":"warm","score":61,"intent":"price_question","summary":"Asks price","reply":"¡Claro! ¿Qué servicio te interesa?"}' } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
  const q = createLlmQualifier({
    baseUrl: "https://api.x.ai/v1",
    apiKey: "k",
    model: "grok-4",
    business: { name: "Demo", description: "" },
    fetchImpl: fakeFetch,
  });
  const result = await q.qualify({ text: "precio?", name: "Ana" });
  assert.equal(capturedUrl, "https://api.x.ai/v1/chat/completions");
  assert.equal(capturedAuth, "Bearer k");
  assert.equal(result.status, "warm");
  assert.equal(result.score, 61);
});

test("throws on LLM HTTP errors", async () => {
  const fakeFetch: typeof fetch = async () => new Response("nope", { status: 500 });
  const q = createLlmQualifier({
    baseUrl: "https://api.x.ai/v1",
    apiKey: "k",
    model: "m",
    business: { name: "Demo", description: "" },
    fetchImpl: fakeFetch,
  });
  await assert.rejects(() => q.qualify({ text: "hi", name: null }));
});

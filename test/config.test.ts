import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.js";

const full = {
  WHATSAPP_VERIFY_TOKEN: "v",
  WHATSAPP_APP_SECRET: "s",
  WHATSAPP_ACCESS_TOKEN: "a",
  WHATSAPP_PHONE_NUMBER_ID: "p",
  LLM_API_KEY: "k",
  SUPABASE_URL: "https://example.supabase.co/",
  SUPABASE_SERVICE_ROLE_KEY: "srv",
};

test("loads config with defaults", () => {
  const c = loadConfig(full);
  assert.equal(c.port, 3000);
  assert.equal(c.llm.baseUrl, "https://api.x.ai/v1");
  assert.equal(c.supabase.url, "https://example.supabase.co");
});

test("fails fast when a required variable is missing", () => {
  const { LLM_API_KEY: _omit, ...rest } = full;
  assert.throws(() => loadConfig(rest), /LLM_API_KEY/);
});

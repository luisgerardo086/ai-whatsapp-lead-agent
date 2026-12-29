import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { safeEqual, verifyMetaSignature } from "../src/signature.js";

const secret = "test-app-secret";
const body = JSON.stringify({ hello: "world" });
const sign = (b: string, s = secret) => "sha256=" + createHmac("sha256", s).update(b).digest("hex");

test("accepts a valid signature", () => {
  assert.equal(verifyMetaSignature(body, sign(body), secret), true);
});

test("rejects a tampered body", () => {
  assert.equal(verifyMetaSignature(body + " ", sign(body), secret), false);
});

test("rejects a signature made with another secret", () => {
  assert.equal(verifyMetaSignature(body, sign(body, "other"), secret), false);
});

test("rejects missing or malformed headers", () => {
  assert.equal(verifyMetaSignature(body, undefined, secret), false);
  assert.equal(verifyMetaSignature(body, "sha1=abc", secret), false);
  assert.equal(verifyMetaSignature(body, "sha256=zz", secret), false);
});

test("safeEqual compares strings", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
});

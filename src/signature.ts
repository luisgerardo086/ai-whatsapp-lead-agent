import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Validates Meta's X-Hub-Signature-256 header (HMAC-SHA256 of the raw request body
 * keyed with the app secret). Rejects missing or malformed headers.
 */
export function verifyMetaSignature(
  rawBody: Buffer | string,
  header: string | undefined,
  appSecret: string,
): boolean {
  if (!header || !header.startsWith("sha256=")) return false;
  const received = header.slice("sha256=".length);
  if (!/^[0-9a-f]{64}$/i.test(received)) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  const receivedBuf = Buffer.from(received, "hex");
  return receivedBuf.length === expected.length && timingSafeEqual(receivedBuf, expected);
}

/** Constant-time comparison for the webhook verification token. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

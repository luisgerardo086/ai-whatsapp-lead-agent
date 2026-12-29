import type { IncomingMessage, ServerResponse } from "node:http";
import { safeEqual, verifyMetaSignature } from "./signature.js";
import { parseInboundMessages, type InboundMessage, type WhatsAppSender } from "./whatsapp.js";
import { FALLBACK_REPLY, type LeadQualifier } from "./qualifier.js";
import type { LeadStore } from "./store.js";

export interface HandlerDeps {
  verifyToken: string;
  appSecret: string;
  qualifier: LeadQualifier;
  store: LeadStore;
  sender: WhatsAppSender;
  log?: (msg: string, extra?: Record<string, unknown>) => void;
  maxBodyBytes?: number;
}

export interface ProcessResult {
  processed: number;
  duplicates: number;
  failed: number;
}

export async function processMessages(messages: InboundMessage[], deps: HandlerDeps): Promise<ProcessResult> {
  const log = deps.log ?? (() => {});
  const result: ProcessResult = { processed: 0, duplicates: 0, failed: 0 };

  for (const msg of messages) {
    try {
      const claimed = await deps.store.claimMessage(msg.messageId, msg.from);
      if (!claimed) {
        result.duplicates++;
        continue;
      }

      let qualification;
      try {
        qualification = await deps.qualifier.qualify({ text: msg.text, name: msg.name });
      } catch (err) {
        log("llm_failed", { error: String(err) });
        qualification = {
          status: "cold" as const,
          score: 0,
          intent: "unclassified",
          summary: "LLM unavailable; stored for manual review.",
          reply: FALLBACK_REPLY,
        };
      }

      await deps.store.upsertLead({
        wa_id: msg.from,
        name: msg.name,
        status: qualification.status,
        score: qualification.score,
        intent: qualification.intent,
        summary: qualification.summary,
        last_message: msg.text,
      });

      if (qualification.status !== "spam") {
        await deps.sender.sendText(msg.from, qualification.reply);
      }
      result.processed++;
      log("lead_processed", { status: qualification.status, score: qualification.score });
    } catch (err) {
      result.failed++;
      log("message_failed", { error: String(err) });
    }
  }
  return result;
}

function readBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("payload_too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, body = ""): void {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
  res.end(body);
}

export function createWebhookHandler(deps: HandlerDeps) {
  const log = deps.log ?? (() => {});
  const maxBytes = deps.maxBodyBytes ?? 1_000_000;

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", "http://localhost");

    if (req.method === "GET" && url.pathname === "/health") {
      return send(res, 200, "ok");
    }

    if (url.pathname !== "/webhook") return send(res, 404, "not found");

    // Meta webhook verification handshake
    if (req.method === "GET") {
      const mode = url.searchParams.get("hub.mode") ?? "";
      const token = url.searchParams.get("hub.verify_token") ?? "";
      const challenge = url.searchParams.get("hub.challenge") ?? "";
      if (mode === "subscribe" && safeEqual(token, deps.verifyToken)) {
        return send(res, 200, challenge);
      }
      return send(res, 403, "forbidden");
    }

    if (req.method !== "POST") return send(res, 405, "method not allowed");

    let raw: Buffer;
    try {
      raw = await readBody(req, maxBytes);
    } catch {
      return send(res, 413, "payload too large");
    }

    const sig = req.headers["x-hub-signature-256"];
    if (!verifyMetaSignature(raw, Array.isArray(sig) ? sig[0] : sig, deps.appSecret)) {
      log("invalid_signature");
      return send(res, 401, "invalid signature");
    }

    let payload: unknown;
    try {
      payload = JSON.parse(raw.toString("utf8"));
    } catch {
      return send(res, 400, "invalid json");
    }

    // Acknowledge fast; Meta retries if it does not get a 200 quickly.
    send(res, 200, "received");

    const messages = parseInboundMessages(payload);
    if (messages.length > 0) {
      await processMessages(messages, deps);
    }
  };
}

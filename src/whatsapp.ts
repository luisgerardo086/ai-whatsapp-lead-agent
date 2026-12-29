export interface InboundMessage {
  messageId: string;
  from: string;
  name: string | null;
  text: string;
  timestamp: string | null;
}

interface RawMessage {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: {
    button_reply?: { title?: string };
    list_reply?: { title?: string };
  };
}

function extractText(m: RawMessage): string | null {
  if (m.type === "text") return m.text?.body ?? null;
  if (m.type === "button") return m.button?.text ?? null;
  if (m.type === "interactive") {
    return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? null;
  }
  return null;
}

/**
 * Extracts inbound user messages from a WhatsApp Cloud API webhook payload.
 * Status updates (delivered/read) and unsupported media types are ignored.
 */
export function parseInboundMessages(payload: unknown): InboundMessage[] {
  const out: InboundMessage[] = [];
  if (!payload || typeof payload !== "object") return out;
  const entries = (payload as { entry?: unknown }).entry;
  if (!Array.isArray(entries)) return out;

  for (const entry of entries) {
    const changes = (entry as { changes?: unknown })?.changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: Record<string, unknown> })?.value;
      if (!value || !Array.isArray(value.messages)) continue;

      const names = new Map<string, string>();
      if (Array.isArray(value.contacts)) {
        for (const c of value.contacts as Array<{ wa_id?: string; profile?: { name?: string } }>) {
          if (c?.wa_id && c.profile?.name) names.set(c.wa_id, c.profile.name);
        }
      }

      for (const raw of value.messages as RawMessage[]) {
        const text = extractText(raw);
        if (!raw?.id || !raw.from || !text || !text.trim()) continue;
        out.push({
          messageId: raw.id,
          from: raw.from,
          name: names.get(raw.from) ?? null,
          text: text.trim().slice(0, 4000),
          timestamp: raw.timestamp ?? null,
        });
      }
    }
  }
  return out;
}

export interface WhatsAppSender {
  sendText(to: string, body: string): Promise<void>;
}

export function createWhatsAppSender(opts: {
  accessToken: string;
  phoneNumberId: string;
  graphVersion: string;
  fetchImpl?: typeof fetch;
}): WhatsAppSender {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    async sendText(to, body) {
      const url = `https://graph.facebook.com/${opts.graphVersion}/${opts.phoneNumberId}/messages`;
      const res = await doFetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opts.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: { preview_url: false, body: body.slice(0, 4096) },
        }),
      });
      if (!res.ok) {
        throw new Error(`WhatsApp send failed with status ${res.status}`);
      }
    },
  };
}

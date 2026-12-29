import type { LeadStatus } from "./qualifier.js";

export interface LeadRecord {
  wa_id: string;
  name: string | null;
  status: LeadStatus;
  score: number;
  intent: string;
  summary: string;
  last_message: string;
}

export interface LeadStore {
  /** Returns false if this WhatsApp message id was already processed (idempotency). */
  claimMessage(messageId: string, waId: string): Promise<boolean>;
  upsertLead(lead: LeadRecord): Promise<void>;
}

/**
 * Minimal Supabase/PostgREST client using fetch, so the example has no runtime dependencies.
 * Uses the service role key, which must only ever live on the server.
 */
export function createSupabaseStore(opts: {
  url: string;
  serviceRoleKey: string;
  fetchImpl?: typeof fetch;
}): LeadStore {
  const doFetch = opts.fetchImpl ?? fetch;
  const headers = {
    apikey: opts.serviceRoleKey,
    Authorization: `Bearer ${opts.serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  return {
    async claimMessage(messageId, waId) {
      const res = await doFetch(
        `${opts.url}/rest/v1/processed_messages?on_conflict=message_id`,
        {
          method: "POST",
          headers: { ...headers, Prefer: "resolution=ignore-duplicates,return=representation" },
          body: JSON.stringify({ message_id: messageId, wa_id: waId }),
        },
      );
      if (!res.ok) throw new Error(`Supabase insert failed with status ${res.status}`);
      const rows = (await res.json()) as unknown[];
      return Array.isArray(rows) && rows.length > 0;
    },

    async upsertLead(lead) {
      const res = await doFetch(`${opts.url}/rest/v1/leads?on_conflict=wa_id`, {
        method: "POST",
        headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ ...lead, updated_at: new Date().toISOString() }),
      });
      if (!res.ok) throw new Error(`Supabase upsert failed with status ${res.status}`);
    },
  };
}

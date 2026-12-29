# AI WhatsApp Lead Agent

A small, dependency-free TypeScript service that turns inbound WhatsApp messages into qualified leads.

When a customer writes to a WhatsApp Business number, the service:

1. Verifies that the webhook really comes from Meta (HMAC-SHA256 signature).
2. Skips messages it has already processed (Meta can deliver the same event twice).
3. Asks an LLM (any OpenAI-compatible chat API, e.g. xAI) to classify the lead as **hot / warm / cold / spam** and to draft a reply in the customer's language.
4. Stores the lead in **Supabase / Postgres**, protected with Row Level Security.
5. Replies to the customer on WhatsApp (spam is stored but not answered).

> This is a generic sample project written from scratch for demonstration purposes. It contains no production code, credentials or business data.

## Architecture

```mermaid
flowchart LR
    C[Customer on WhatsApp] -->|message| M[Meta WhatsApp Cloud API]
    M -->|POST /webhook<br/>X-Hub-Signature-256| W[Webhook service<br/>Node.js + TypeScript]
    M -.->|GET /webhook<br/>verification handshake| W
    W -->|verify signature<br/>parse messages| W
    W -->|claim message id<br/>idempotency| DB[(Supabase / Postgres<br/>RLS enabled)]
    W -->|chat/completions| L[LLM API<br/>OpenAI-compatible]
    L -->|status, score, intent,<br/>summary, reply JSON| W
    W -->|upsert lead| DB
    W -->|send reply| M
    M --> C
    D[Staff dashboard<br/>authenticated users] -->|read only, staff only| DB
```

## Project structure

```
src/
  server.ts       HTTP server entry point
  handler.ts      Webhook routes, signature check, processing pipeline
  signature.ts    HMAC-SHA256 verification (timing-safe)
  whatsapp.ts     Payload parsing and Cloud API sender
  qualifier.ts    LLM client, prompt and output validation
  store.ts        Supabase/PostgREST client (fetch)
  config.ts       Environment variable loading
supabase/
  schema.sql      Tables, indexes and Row Level Security policies
test/             Unit and HTTP integration tests (node:test)
```

## Requirements

- Node.js 20 or newer
- A Meta developer app with the WhatsApp Cloud API enabled
- A Supabase project
- An API key for an OpenAI-compatible LLM provider

## Setup

```bash
git clone https://github.com/luisgerardo086/ai-whatsapp-lead-agent.git
cd ai-whatsapp-lead-agent
npm install
cp .env.example .env   # then fill in your own values
```

1. **Database.** Open the Supabase SQL editor and run [`supabase/schema.sql`](supabase/schema.sql). To let a signed-in staff member read leads from a dashboard, insert their user id:
   ```sql
   insert into public.staff_users (user_id) values ('<auth user uuid>');
   ```
2. **Build and run.**
   ```bash
   npm run build
   npm start
   ```
   The server listens on `PORT` (default `3000`) and exposes `GET /health` and `GET|POST /webhook`.
3. **Expose it over HTTPS** (for local testing you can use a tunnel such as Cloudflare Tunnel or ngrok).
4. **Configure the webhook in Meta.** In your app dashboard go to *WhatsApp > Configuration*, set the callback URL to `https://<your-host>/webhook`, set the verify token to the same value as `WHATSAPP_VERIFY_TOKEN`, and subscribe to the `messages` field.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port (default `3000`) |
| `WHATSAPP_VERIFY_TOKEN` | Random string you also enter in the Meta dashboard |
| `WHATSAPP_APP_SECRET` | Meta app secret, used to verify webhook signatures |
| `WHATSAPP_ACCESS_TOKEN` | Cloud API access token used to send replies |
| `WHATSAPP_PHONE_NUMBER_ID` | Sending phone number id |
| `WHATSAPP_GRAPH_VERSION` | Graph API version (default `v21.0`) |
| `LLM_BASE_URL` | OpenAI-compatible base URL (default `https://api.x.ai/v1`) |
| `LLM_API_KEY` | LLM provider API key |
| `LLM_MODEL` | Model name (default `grok-4`; use any model your provider offers) |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key, **server-side only** |
| `BUSINESS_NAME`, `BUSINESS_DESCRIPTION` | Context for the qualification prompt |

## Security notes

- **Signature verification.** Every `POST /webhook` must carry a valid `X-Hub-Signature-256` header; otherwise it is rejected with `401`. Comparisons are timing-safe.
- **Service role key stays on the server.** It bypasses RLS, so it must never be shipped to a browser or mobile app.
- **Row Level Security.** `leads`, `processed_messages` and `staff_users` have RLS enabled and forced. `anon` and `authenticated` have their default privileges revoked. The only client-facing policy lets authenticated *staff* read leads; there are no client write policies.
- **Untrusted model output.** The LLM response is parsed and normalized: unknown statuses fall back to `cold`, scores are clamped to 0–100, and strings are length-limited. The customer message is passed as JSON data and the prompt tells the model to ignore instructions inside it.
- **Graceful degradation.** If the LLM fails or times out, the lead is still stored for manual review and the customer gets a neutral fallback reply.
- **Private logs.** Logs record statuses and scores, never message contents or phone numbers.

## Tests

```bash
npm test
```

The suite covers signature verification, payload parsing, LLM output normalization, configuration loading, and the full webhook flow over HTTP (handshake, invalid signature, signed delivery, duplicates, LLM failure fallback, spam handling). Tests use in-memory fakes, so no network or credentials are needed.

## Ideas to extend it

- Keep a short conversation history per contact for multi-turn qualification.
- Notify a salesperson (email, Slack) when a lead is classified as `hot`.
- Add a small dashboard that reads `leads` as a staff user.

## License

[MIT](LICENSE) © 2026 Luis Gerardo Ramírez Romo
```

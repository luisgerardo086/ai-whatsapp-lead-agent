import { createServer } from "node:http";
import { loadConfig } from "./config.js";
import { createWebhookHandler } from "./handler.js";
import { createLlmQualifier } from "./qualifier.js";
import { createSupabaseStore } from "./store.js";
import { createWhatsAppSender } from "./whatsapp.js";

const config = loadConfig();

const handler = createWebhookHandler({
  verifyToken: config.whatsapp.verifyToken,
  appSecret: config.whatsapp.appSecret,
  qualifier: createLlmQualifier({
    baseUrl: config.llm.baseUrl,
    apiKey: config.llm.apiKey,
    model: config.llm.model,
    business: config.business,
  }),
  store: createSupabaseStore(config.supabase),
  sender: createWhatsAppSender(config.whatsapp),
  // Never log message contents or phone numbers.
  log: (msg, extra) => console.log(JSON.stringify({ msg, ...extra })),
});

const server = createServer((req, res) => {
  handler(req, res).catch((err) => {
    console.error(JSON.stringify({ msg: "unhandled_error", error: String(err) }));
    if (!res.headersSent) {
      res.writeHead(500);
      res.end();
    }
  });
});

server.listen(config.port, () => {
  console.log(JSON.stringify({ msg: "listening", port: config.port }));
});

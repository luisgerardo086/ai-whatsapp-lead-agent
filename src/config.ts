export interface Config {
  port: number;
  whatsapp: {
    verifyToken: string;
    appSecret: string;
    accessToken: string;
    phoneNumberId: string;
    graphVersion: string;
  };
  llm: {
    baseUrl: string;
    apiKey: string;
    model: string;
  };
  supabase: {
    url: string;
    serviceRoleKey: string;
  };
  business: {
    name: string;
    description: string;
  };
}

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${key}`);
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? "3000");
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }
  return {
    port,
    whatsapp: {
      verifyToken: required(env, "WHATSAPP_VERIFY_TOKEN"),
      appSecret: required(env, "WHATSAPP_APP_SECRET"),
      accessToken: required(env, "WHATSAPP_ACCESS_TOKEN"),
      phoneNumberId: required(env, "WHATSAPP_PHONE_NUMBER_ID"),
      graphVersion: env.WHATSAPP_GRAPH_VERSION?.trim() || "v21.0",
    },
    llm: {
      baseUrl: (env.LLM_BASE_URL?.trim() || "https://api.x.ai/v1").replace(/\/+$/, ""),
      apiKey: required(env, "LLM_API_KEY"),
      model: env.LLM_MODEL?.trim() || "grok-4",
    },
    supabase: {
      url: required(env, "SUPABASE_URL").replace(/\/+$/, ""),
      serviceRoleKey: required(env, "SUPABASE_SERVICE_ROLE_KEY"),
    },
    business: {
      name: env.BUSINESS_NAME?.trim() || "our business",
      description: env.BUSINESS_DESCRIPTION?.trim() || "",
    },
  };
}

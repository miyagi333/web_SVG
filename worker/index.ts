import { handleAssistantRequest, type AssistantEnv } from "../src/lib/assistant/server";

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface Env extends AssistantEnv {
  ASSETS: AssetsBinding;
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/assistant" || url.pathname === "/api/assistant/") {
      return handleAssistantRequest(request, env);
    }
    if (url.pathname === "/api/health" || url.pathname === "/api/health/") {
      return Response.json(
        { ok: true, aiConfigured: Boolean(env.DEEPSEEK_API_KEY?.trim()) },
        { headers: { "cache-control": "no-store" } },
      );
    }
    return env.ASSETS.fetch(request);
  },
};

export default worker;

import { z } from "zod";

import { applyAssistantPatch } from "./patch";
import { buildDeepSeekMessages, type DeepSeekMessage } from "./prompt";
import {
  assistantErrorSchema,
  assistantRequestSchema,
  chatModelResponseSchema,
  generateModelResponseSchema,
  validateGeneratedConfig,
  type AssistantResponse,
} from "./schema";

export interface AssistantEnv {
  DEEPSEEK_API_KEY?: string;
  DEEPSEEK_MODEL?: string;
  DEEPSEEK_BASE_URL?: string;
}

export type AssistantFetch = (input: string, init?: RequestInit) => Promise<Response>;

const DEFAULT_BASE_URL = "https://api.deepseek.com";
const DEFAULT_MODEL = "deepseek-chat";
const MAX_BODY_BYTES = 128 * 1024;
const REQUEST_TIMEOUT_MS = 25_000;
const MAX_ATTEMPTS = 2;

const deepSeekResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string(),
        }),
      }),
    )
    .min(1),
});

class AssistantTimeoutError extends Error {}
class AssistantUpstreamError extends Error {}
class AssistantFormatError extends Error {}

function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

function errorResponse(status: number, error: string, extraHeaders: Record<string, string> = {}) {
  return jsonResponse(assistantErrorSchema.parse({ error }), status, extraHeaders);
}

function parseModelJson(content: string): unknown {
  const trimmed = content.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf("{");
    const end = unfenced.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1));
    }
    throw new Error("Model response was not valid JSON.");
  }
}

function summarizeError(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
      .join("; ");
  }
  return error instanceof Error ? error.message : "Unknown validation error";
}

async function callDeepSeek(input: {
  mode: "chat" | "generate";
  messages: readonly DeepSeekMessage[];
  env: AssistantEnv;
  fetchImpl: AssistantFetch;
  apiKey: string;
}): Promise<string> {
  const { mode, messages, env, fetchImpl, apiKey } = input;
  const baseUrl = (env.DEEPSEEK_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const model = env.DEEPSEEK_MODEL?.trim() || DEFAULT_MODEL;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        response_format: { type: "json_object" },
        temperature: mode === "generate" ? 0.8 : 0.5,
        max_tokens: mode === "generate" ? 1400 : 900,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new AssistantUpstreamError(`DeepSeek returned HTTP ${response.status}.`);
    }

    const payload: unknown = await response.json().catch(() => null);
    const parsed = deepSeekResponseSchema.safeParse(payload);
    const content = parsed.success ? parsed.data.choices[0]?.message.content : undefined;
    if (!content || !content.trim()) {
      throw new AssistantUpstreamError("DeepSeek returned an empty response.");
    }
    return content;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new AssistantTimeoutError("DeepSeek request timed out.");
    }
    if (error instanceof AssistantUpstreamError) {
      throw error;
    }
    throw new AssistantUpstreamError(
      error instanceof Error
        ? `DeepSeek request failed: ${error.message}`
        : "DeepSeek request failed.",
    );
  } finally {
    clearTimeout(timer);
  }
}

async function resolveAssistantResponse(input: {
  mode: "chat" | "generate";
  requestMessages: { role: "user" | "assistant"; content: string }[];
  config: z.infer<typeof assistantRequestSchema>["config"];
  env: AssistantEnv;
  fetchImpl: AssistantFetch;
  apiKey: string;
}): Promise<AssistantResponse> {
  const { mode, requestMessages, config, env, fetchImpl, apiKey } = input;
  let conversation = buildDeepSeekMessages({ mode, messages: requestMessages, config });
  let lastValidationError = "";

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const rawContent = await callDeepSeek({ mode, messages: conversation, env, fetchImpl, apiKey });

    try {
      const parsedJson = parseModelJson(rawContent);

      if (mode === "chat") {
        const result = chatModelResponseSchema.parse(parsedJson);
        const patch = result.patch && Object.keys(result.patch).length > 0 ? result.patch : null;
        if (patch && !applyAssistantPatch(config, patch)) {
          throw new Error("The suggested patch cannot be applied to the current configuration.");
        }
        return {
          mode: "chat",
          reply: result.reply.trim(),
          patch,
        };
      }

      const result = generateModelResponseSchema.parse(parsedJson);
      const configError = validateGeneratedConfig(result.config);
      if (configError) {
        throw new Error(configError);
      }
      return {
        mode: "generate",
        config: result.config,
      };
    } catch (error) {
      lastValidationError = summarizeError(error).slice(0, 400);
      if (attempt === MAX_ATTEMPTS - 1) {
        throw new AssistantFormatError("The model did not return a valid response.");
      }
      conversation = [
        ...conversation,
        { role: "assistant", content: rawContent.slice(0, 4000) },
        {
          role: "user",
          content: `Your previous JSON response was invalid: ${lastValidationError}. Reply again with one corrected JSON object that follows the required schema exactly, and nothing else.`,
        },
      ];
    }
  }

  throw new AssistantFormatError("The model did not return a valid response.");
}

/**
 * Handles `POST /api/assistant` for the Pattern Studio AI panel.
 *
 * The function is transport-agnostic (it only uses standard Request/Response)
 * so it runs inside the Cloudflare Worker and can be unit-tested with a mocked
 * DeepSeek fetch. No IP/account quota is enforced in this first version by
 * product decision; payload size, message length, timeout and validation
 * limits still apply.
 */
export async function handleAssistantRequest(
  request: Request,
  env: AssistantEnv,
  fetchImpl: AssistantFetch = fetch,
): Promise<Response> {
  if (request.method !== "POST") {
    return errorResponse(405, "Method not allowed.", { Allow: "POST" });
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return errorResponse(413, "Request is too large.");
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return errorResponse(400, "Request body could not be read.");
  }

  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return errorResponse(413, "Request is too large.");
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return errorResponse(400, "Request body must be valid JSON.");
  }

  const parsedRequest = assistantRequestSchema.safeParse(body);
  if (!parsedRequest.success) {
    return errorResponse(400, "Invalid assistant request.");
  }

  const assistantRequest = parsedRequest.data;
  const lastMessage = assistantRequest.messages[assistantRequest.messages.length - 1];
  if (!lastMessage || lastMessage.role !== "user") {
    return errorResponse(400, "The last message must come from the user.");
  }

  const apiKey = env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) {
    return errorResponse(503, "AI assistant is not configured yet.");
  }

  try {
    const response = await resolveAssistantResponse({
      mode: assistantRequest.mode,
      requestMessages: assistantRequest.messages,
      config: assistantRequest.config,
      env,
      fetchImpl,
      apiKey,
    });
    return jsonResponse(response);
  } catch (error) {
    if (error instanceof AssistantTimeoutError) {
      return errorResponse(504, "The AI service timed out. Please try again.");
    }
    if (error instanceof AssistantFormatError) {
      return errorResponse(502, "The AI returned an unusable response. Please try again.");
    }
    if (error instanceof AssistantUpstreamError) {
      return errorResponse(502, "The AI service is temporarily unavailable. Please try again.");
    }
    return errorResponse(500, "Unexpected assistant error. Please try again.");
  }
}

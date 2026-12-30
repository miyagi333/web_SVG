import {
  assistantChatResponseSchema,
  assistantErrorSchema,
  assistantGenerateResponseSchema,
  type AssistantRequest,
  type AssistantResponse,
} from "./schema";

/** Error surfaced by the AI panel when `/api/assistant` cannot be used. */
export class AssistantRequestError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = "AssistantRequestError";
    this.status = status;
  }
}

/** Posts one assistant turn to the same-origin Worker endpoint. */
export async function requestAssistant(input: AssistantRequest): Promise<AssistantResponse> {
  let response: Response;
  try {
    response = await fetch("/api/assistant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    throw new AssistantRequestError(
      "Could not reach the AI assistant. Check your connection and try again.",
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const parsedError = assistantErrorSchema.safeParse(payload);
    if (response.status === 404 && !parsedError.success) {
      throw new AssistantRequestError("AI assistant is not available in this build.", 404);
    }
    throw new AssistantRequestError(
      parsedError.success
        ? parsedError.data.error
        : "The AI assistant request failed. Please try again.",
      response.status,
    );
  }

  if (input.mode === "chat") {
    const parsed = assistantChatResponseSchema.safeParse(payload);
    if (!parsed.success) {
      throw new AssistantRequestError("The AI assistant returned an unexpected response.");
    }
    return parsed.data;
  }

  const parsed = assistantGenerateResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AssistantRequestError("The AI assistant returned an unexpected response.");
  }
  return parsed.data;
}

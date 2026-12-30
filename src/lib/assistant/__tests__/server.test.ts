import { afterEach, describe, expect, it, vi } from "vitest";

import { getPatternPreset, patternPresetToConfig, type PatternConfig } from "@/engine";
import {
  handleAssistantRequest,
  type AssistantEnv,
  type AssistantFetch,
} from "@/lib/assistant/server";
import type { AssistantRequest } from "@/lib/assistant/schema";

const env: AssistantEnv = { DEEPSEEK_API_KEY: "test-deepseek-key" };

function currentConfig(): PatternConfig {
  const preset = getPatternPreset("prism-grid");
  if (!preset) {
    throw new Error("Missing prism-grid preset");
  }
  return patternPresetToConfig(preset);
}

function makeRequest(body: unknown, method = "POST"): Request {
  return new Request("https://studio.test/api/assistant", {
    method,
    headers: { "content-type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
}

function chatBody(
  text = "Make it sparse and transparent",
  overrides: Partial<AssistantRequest> = {},
) {
  const body: AssistantRequest = {
    mode: "chat",
    messages: [{ role: "user", content: text }],
    config: currentConfig(),
    ...overrides,
  };
  return body;
}

function deepSeekReply(content: string, status = 200): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function mockFetch(
  handler: (input: string, init?: RequestInit) => Promise<Response>,
): AssistantFetch {
  return vi.fn((input: string, init?: RequestInit) => handler(input, init));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("handleAssistantRequest", () => {
  it("rejects unsupported methods, invalid JSON and invalid payloads", async () => {
    const fetchMock = mockFetch(async () => deepSeekReply("{}"));

    const getResponse = await handleAssistantRequest(
      new Request("https://studio.test/api/assistant"),
      env,
      fetchMock,
    );
    expect(getResponse.status).toBe(405);
    expect(getResponse.headers.get("allow")).toBe("POST");
    expect(fetchMock).not.toHaveBeenCalled();

    const badJson = await handleAssistantRequest(
      new Request("https://studio.test/api/assistant", { method: "POST", body: "{oops" }),
      env,
      fetchMock,
    );
    expect(badJson.status).toBe(400);

    const invalidBody = await handleAssistantRequest(
      makeRequest({ mode: "chat", messages: [] }),
      env,
      fetchMock,
    );
    expect(invalidBody.status).toBe(400);

    const wrongLastRole = await handleAssistantRequest(
      makeRequest(
        chatBody("look", {
          messages: [{ role: "assistant", content: "hello" }],
        }),
      ),
      env,
      fetchMock,
    );
    expect(wrongLastRole.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();

    const tooLarge = await handleAssistantRequest(
      makeRequest({ padding: "x".repeat(140_000) }),
      env,
      fetchMock,
    );
    expect(tooLarge.status).toBe(413);
  });

  it("returns 503 when the DeepSeek key is not configured", async () => {
    const fetchMock = mockFetch(async () => deepSeekReply("{}"));
    const response = await handleAssistantRequest(makeRequest(chatBody()), {}, fetchMock);
    expect(response.status).toBe(503);
    const payload = (await response.json()) as { error: string };
    expect(payload.error).toMatch(/not configured/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("calls DeepSeek with the catalog prompt and returns a validated chat patch", async () => {
    let capturedInput: string | undefined;
    let capturedInit: RequestInit | undefined;
    const fetchMock = mockFetch(async (input, init) => {
      capturedInput = input;
      capturedInit = init;
      return deepSeekReply(
        JSON.stringify({
          reply: "Switched to Squiggle Pop with a transparent background.",
          patch: { preset: "squiggle-pop", density: 0.4, background: null },
        }),
      );
    });

    const response = await handleAssistantRequest(
      makeRequest(chatBody("Purple sparse Memphis, transparent background")),
      env,
      fetchMock,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(capturedInput).toBe("https://api.deepseek.com/chat/completions");
    const headers = new Headers(capturedInit?.headers);
    expect(headers.get("authorization")).toBe("Bearer test-deepseek-key");
    const requestBody = JSON.parse(String(capturedInit?.body)) as {
      model: string;
      response_format: { type: string };
      messages: { role: string; content: string }[];
      stream: boolean;
    };
    expect(requestBody.model).toBe("deepseek-chat");
    expect(requestBody.response_format).toEqual({ type: "json_object" });
    expect(requestBody.stream).toBe(false);
    expect(requestBody.messages[0]?.role).toBe("system");
    expect(requestBody.messages[0]?.content).toContain("squiggle-pop");
    expect(requestBody.messages[0]?.content).toContain("Current Pattern Studio configuration");
    expect(requestBody.messages[0]?.content).toContain('"family":"geometric"');
    expect(requestBody.messages[1]).toEqual({
      role: "user",
      content: "Purple sparse Memphis, transparent background",
    });

    const payload = (await response.json()) as {
      mode: string;
      reply: string;
      patch: Record<string, unknown>;
    };
    expect(payload.mode).toBe("chat");
    expect(payload.reply).toContain("Squiggle Pop");
    expect(payload.patch).toEqual({ preset: "squiggle-pop", density: 0.4, background: null });
  });

  it("respects model/base-url overrides and accepts fenced JSON with a null patch", async () => {
    let capturedInput = "";
    let capturedInit: RequestInit | undefined;
    const fetchMock = mockFetch(async (input, init) => {
      capturedInput = input;
      capturedInit = init;
      return deepSeekReply('```json\n{"reply":"Try fewer colours.","patch":null}\n```');
    });

    const response = await handleAssistantRequest(
      makeRequest(chatBody()),
      {
        ...env,
        DEEPSEEK_MODEL: "deepseek-reasoner",
        DEEPSEEK_BASE_URL: "https://gateway.example.test/v1/",
      },
      fetchMock,
    );
    expect(response.status).toBe(200);
    expect(capturedInput).toBe("https://gateway.example.test/v1/chat/completions");
    expect(JSON.parse(String(capturedInit?.body)).model).toBe("deepseek-reasoner");
    const payload = (await response.json()) as { patch: unknown; reply: string };
    expect(payload).toEqual({ mode: "chat", reply: "Try fewer colours.", patch: null });
  });

  it("retries once with correction feedback when the model returns an invalid patch", async () => {
    const fetchMock = vi
      .fn<AssistantFetch>()
      .mockResolvedValueOnce(deepSeekReply('{"reply":"bad","patch":{"foo":"bar"}}'))
      .mockResolvedValueOnce(
        deepSeekReply('{"reply":"Fixed.","patch":{"family":"memphis","preset":"confetti-club"}}'),
      );

    const response = await handleAssistantRequest(makeRequest(chatBody()), env, fetchMock);
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const secondMessages = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)).messages as {
      role: string;
      content: string;
    }[];
    expect(secondMessages.at(-1)?.role).toBe("user");
    expect(secondMessages.at(-1)?.content).toContain("previous JSON response was invalid");

    const payload = (await response.json()) as { patch: Record<string, unknown> };
    expect(payload.patch).toEqual({ family: "memphis", preset: "confetti-club" });
  });

  it("fails with 502 after two invalid responses", async () => {
    const fetchMock = vi
      .fn<AssistantFetch>()
      .mockImplementation(async () =>
        deepSeekReply('{"reply":"bad","patch":{"preset":"unknown"}}'),
      );

    const response = await handleAssistantRequest(makeRequest(chatBody()), env, fetchMock);
    expect(response.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const payload = (await response.json()) as { error: string };
    expect(payload.error).toMatch(/unusable response/i);
  });

  it("retries when a patch is schema-valid but cannot apply to the current config", async () => {
    const fetchMock = vi
      .fn<AssistantFetch>()
      .mockResolvedValueOnce(
        deepSeekReply('{"reply":"bad","patch":{"family":"memphis","preset":"groovy-sun"}}'),
      )
      .mockResolvedValueOnce(
        deepSeekReply('{"reply":"Fixed.","patch":{"family":"retro","preset":"groovy-sun"}}'),
      );

    const response = await handleAssistantRequest(makeRequest(chatBody()), env, fetchMock);
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const payload = (await response.json()) as { patch: Record<string, unknown> };
    expect(payload.patch).toEqual({ family: "retro", preset: "groovy-sun" });
  });

  it("returns a complete validated configuration in Generate mode", async () => {
    const preset = getPatternPreset("confetti-club");
    if (!preset) {
      throw new Error("Missing confetti-club preset");
    }
    const generated = patternPresetToConfig(preset);
    let capturedInit: RequestInit | undefined;
    const fetchMock = mockFetch(async (_input, init) => {
      capturedInit = init;
      return deepSeekReply(JSON.stringify({ config: generated }));
    });

    const response = await handleAssistantRequest(
      makeRequest(chatBody("Generate a playful Memphis tile", { mode: "generate" })),
      env,
      fetchMock,
    );
    expect(response.status).toBe(200);
    const requestBody = JSON.parse(String(capturedInit?.body)) as {
      messages: { content: string }[];
      temperature: number;
    };
    expect(requestBody.messages[0]?.content).toContain("MODE: GENERATE");
    expect(requestBody.temperature).toBe(0.8);

    const payload = (await response.json()) as { mode: string; config: PatternConfig };
    expect(payload.mode).toBe("generate");
    expect(payload.config).toEqual(generated);
  });

  it("rejects generated configs whose preset belongs to another family", async () => {
    const preset = getPatternPreset("confetti-club");
    if (!preset) {
      throw new Error("Missing confetti-club preset");
    }
    const mismatched = { ...patternPresetToConfig(preset), family: "minimal" as const };
    const fetchMock = vi
      .fn<AssistantFetch>()
      .mockImplementation(async () => deepSeekReply(JSON.stringify({ config: mismatched })));

    const response = await handleAssistantRequest(
      makeRequest(chatBody("Minimal", { mode: "generate" })),
      env,
      fetchMock,
    );
    expect(response.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retryMessages = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)).messages as {
      content: string;
    }[];
    expect(retryMessages.at(-1)?.content).toContain("belongs to family");
  });

  it("maps upstream failures to 502 without leaking details", async () => {
    const upstreamError = mockFetch(async () => new Response("nope", { status: 500 }));
    const first = await handleAssistantRequest(makeRequest(chatBody()), env, upstreamError);
    expect(first.status).toBe(502);
    expect(await first.json()).toEqual({
      error: "The AI service is temporarily unavailable. Please try again.",
    });

    const emptyPayload = mockFetch(async () => deepSeekReply("{}"));
    const second = await handleAssistantRequest(makeRequest(chatBody()), env, emptyPayload);
    expect(second.status).toBe(502);
  });

  it("fails fast with 502 when DeepSeek cannot be reached", async () => {
    const networkFailure = mockFetch(async () => {
      throw new TypeError("network down");
    });
    const response = await handleAssistantRequest(makeRequest(chatBody()), env, networkFailure);
    expect(response.status).toBe(502);
    expect(networkFailure).toHaveBeenCalledTimes(1);
  });
});

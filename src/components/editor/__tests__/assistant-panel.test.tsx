// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as ClientModule from "@/lib/assistant/client";
import type * as ClipboardModule from "@/lib/editor/clipboard";

vi.mock("@/lib/assistant/client", async (importOriginal) => {
  const actual = await importOriginal<typeof ClientModule>();
  return {
    ...actual,
    requestAssistant: vi.fn(),
  };
});

vi.mock("@/lib/editor/clipboard", async (importOriginal) => {
  const actual = await importOriginal<typeof ClipboardModule>();
  return {
    ...actual,
    copyToClipboard: vi.fn(async () => true),
  };
});

import { GeneratorEditor } from "@/components/editor/generator-editor";
import { generateSvg, getPatternPreset, patternPresetToConfig } from "@/engine";
import { AssistantRequestError, requestAssistant } from "@/lib/assistant/client";
import { copyToClipboard } from "@/lib/editor/clipboard";
import { useAssistantStore } from "@/store/assistant-store";
import { useEditorStore } from "@/store/editor-store";

beforeEach(() => {
  useEditorStore.getState().resetAll();
  useAssistantStore.getState().reset();
  vi.mocked(requestAssistant).mockReset();
  vi.mocked(copyToClipboard).mockClear();
});

afterEach(() => {
  cleanup();
});

function storedConfig() {
  return useEditorStore.getState().configs.pattern;
}

function outputCode(): string {
  return screen.getByTestId("svg-output").textContent ?? "";
}

function presetConfig(id: string) {
  const preset = getPatternPreset(id);
  if (!preset) {
    throw new Error(`Missing preset ${id}`);
  }
  return patternPresetToConfig(preset);
}

async function openAssistant(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("tab", { name: "AI assistant" }));
  await screen.findByRole("heading", { name: "AI assistant" });
}

describe("Pattern Studio AI assistant panel", () => {
  it("is only available on Pattern Studio and switches between Controls and AI tabs", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<GeneratorEditor id="blob" />);
    expect(screen.queryByRole("tab", { name: "AI assistant" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Controls" })).toBeInTheDocument();
    unmount();

    render(<GeneratorEditor id="pattern" />);
    expect(screen.getByRole("heading", { name: "Controls" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Controls" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "AI assistant" })).toHaveAttribute(
      "aria-selected",
      "false",
    );

    await openAssistant(user);
    expect(screen.getByRole("tab", { name: "AI assistant" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.queryByRole("heading", { name: "Controls" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Message AI assistant" })).toBeInTheDocument();
    const modeSwitch = screen.getByRole("switch", { name: "Generate mode" });
    expect(modeSwitch).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("textbox", { name: "Message AI assistant" })).toHaveAttribute(
      "placeholder",
      "Ask how to adjust the pattern…",
    );

    await user.click(screen.getByRole("tab", { name: "Controls" }));
    expect(screen.getByRole("heading", { name: "Controls" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "AI assistant" })).not.toBeInTheDocument();
  });

  it("applies a chat patch to the live preview and supports undo", async () => {
    const user = userEvent.setup();
    const beforeConfig = structuredClone(storedConfig());
    const beforeOutput = generateSvg("pattern", storedConfig()).svg;
    vi.mocked(requestAssistant).mockResolvedValueOnce({
      mode: "chat",
      reply: "Switched to Squiggle Pop with a transparent background.",
      patch: { preset: "squiggle-pop", density: 0.4, background: null },
    });

    render(<GeneratorEditor id="pattern" />);
    await openAssistant(user);

    const input = screen.getByRole("textbox", { name: "Message AI assistant" });
    await user.type(input, "Make it sparse and transparent");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await screen.findByText("Switched to Squiggle Pop with a transparent background.");
    expect(requestAssistant).toHaveBeenCalledTimes(1);
    const request = vi.mocked(requestAssistant).mock.calls[0]?.[0];
    expect(request?.mode).toBe("chat");
    expect(request?.messages).toEqual([
      { role: "user", content: "Make it sparse and transparent" },
    ]);
    expect(request?.config).toEqual(beforeConfig);

    expect(storedConfig().family).toBe("memphis");
    expect(storedConfig().preset).toBe("squiggle-pop");
    expect(storedConfig().seed).toBe("squiggle-pop");
    expect(storedConfig().density).toBe(0.4);
    expect(storedConfig().background).toBeUndefined();
    expect(storedConfig().width).toBe(beforeConfig.width);
    expect(outputCode()).not.toBe(beforeOutput);
    expect(outputCode()).toBe(generateSvg("pattern", storedConfig()).svg);
    expect(screen.getByText(/Preset → Squiggle Pop/)).toBeInTheDocument();
    expect(input).toHaveValue("");

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(storedConfig()).toEqual(beforeConfig);
    expect(outputCode()).toBe(beforeOutput);
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("leaves the generator untouched for a chat reply without a patch", async () => {
    const user = userEvent.setup();
    const beforeConfig = structuredClone(storedConfig());
    const beforeOutput = generateSvg("pattern", storedConfig()).svg;
    vi.mocked(requestAssistant).mockResolvedValueOnce({
      mode: "chat",
      reply: "Try lowering the density and using warmer colours.",
      patch: null,
    });

    render(<GeneratorEditor id="pattern" />);
    await openAssistant(user);

    const input = screen.getByRole("textbox", { name: "Message AI assistant" });
    await user.type(input, "How could I make this calmer?{Enter}");

    await screen.findByText("Try lowering the density and using warmer colours.");
    expect(storedConfig()).toEqual(beforeConfig);
    expect(outputCode()).toBe(beforeOutput);
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("Generate mode returns copyable JSON without auto-applying, then Apply and Undo work", async () => {
    const user = userEvent.setup();
    const beforeConfig = structuredClone(storedConfig());
    const beforeOutput = generateSvg("pattern", storedConfig()).svg;
    const generated = presetConfig("quiet-arcs");
    const expectedCode = JSON.stringify(generated, null, 2);
    vi.mocked(requestAssistant).mockResolvedValueOnce({
      mode: "generate",
      config: generated,
    });

    render(<GeneratorEditor id="pattern" />);
    await openAssistant(user);

    const modeSwitch = screen.getByRole("switch", { name: "Generate mode" });
    await user.click(modeSwitch);
    expect(modeSwitch).toHaveAttribute("aria-checked", "true");
    const input = screen.getByRole("textbox", { name: "Message AI assistant" });
    expect(input).toHaveAttribute("placeholder", "Describe the pattern to generate…");

    await user.type(input, "Quiet minimal rings on warm paper");
    await user.click(screen.getByRole("button", { name: "Send" }));

    const codeBlock = await screen.findByLabelText("Generated pattern configuration");
    expect(codeBlock.textContent).toBe(expectedCode);
    expect(requestAssistant).toHaveBeenCalledTimes(1);
    const request = vi.mocked(requestAssistant).mock.calls[0]?.[0];
    expect(request?.mode).toBe("generate");
    expect(request?.config).toEqual(beforeConfig);

    // Generate mode must not touch the live preview.
    expect(storedConfig()).toEqual(beforeConfig);
    expect(outputCode()).toBe(beforeOutput);
    expect(screen.getByRole("button", { name: "Apply to generator" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(copyToClipboard).toHaveBeenCalledWith(expectedCode);
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Apply to generator" }));
    expect(storedConfig()).toEqual(generated);
    expect(outputCode()).toBe(generateSvg("pattern", generated).svg);
    expect(screen.getByRole("button", { name: "Applied" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(storedConfig()).toEqual(beforeConfig);
    expect(outputCode()).toBe(beforeOutput);
    expect(screen.getByRole("button", { name: "Apply to generator" })).toBeEnabled();
  });

  it("turning Generate mode off restores chat adjustments and keeps the conversation history", async () => {
    const user = userEvent.setup();
    const generated = presetConfig("quiet-arcs");
    vi.mocked(requestAssistant)
      .mockResolvedValueOnce({ mode: "generate", config: generated })
      .mockResolvedValueOnce({
        mode: "chat",
        reply: "Background removed.",
        patch: { background: null },
      });

    render(<GeneratorEditor id="pattern" />);
    await openAssistant(user);

    const modeSwitch = screen.getByRole("switch", { name: "Generate mode" });
    await user.click(modeSwitch);
    const input = screen.getByRole("textbox", { name: "Message AI assistant" });
    await user.type(input, "Quiet minimal rings");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByLabelText("Generated pattern configuration");

    await user.click(modeSwitch);
    expect(modeSwitch).toHaveAttribute("aria-checked", "false");
    expect(input).toHaveAttribute("placeholder", "Ask how to adjust the pattern…");
    expect(screen.getByLabelText("Generated pattern configuration")).toBeInTheDocument();

    await user.type(input, "Make the background transparent");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Background removed.");

    const secondRequest = vi.mocked(requestAssistant).mock.calls[1]?.[0];
    expect(secondRequest?.mode).toBe("chat");
    expect(secondRequest?.messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
    ]);
    expect(secondRequest?.messages.at(-1)).toEqual({
      role: "user",
      content: "Make the background transparent",
    });
    expect(storedConfig().background).toBeUndefined();
  });

  it("shows an error with a Retry action that resends the same turn once", async () => {
    const user = userEvent.setup();
    vi.mocked(requestAssistant)
      .mockRejectedValueOnce(
        new AssistantRequestError(
          "The AI service is temporarily unavailable. Please try again.",
          502,
        ),
      )
      .mockResolvedValueOnce({
        mode: "chat",
        reply: "Back online — happy to help.",
        patch: null,
      });

    render(<GeneratorEditor id="pattern" />);
    await openAssistant(user);

    const input = screen.getByRole("textbox", { name: "Message AI assistant" });
    await user.type(input, "Make it minimal");
    await user.click(screen.getByRole("button", { name: "Send" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The AI service is temporarily unavailable. Please try again.");
    expect(screen.getAllByText("Make it minimal")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Back online — happy to help.");
    expect(requestAssistant).toHaveBeenCalledTimes(2);
    const firstRequest = vi.mocked(requestAssistant).mock.calls[0]?.[0];
    const secondRequest = vi.mocked(requestAssistant).mock.calls[1]?.[0];
    expect(secondRequest?.messages).toEqual(firstRequest?.messages);
    expect(screen.getAllByText("Make it minimal")).toHaveLength(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("fills the draft from an example chip and keeps history when switching tabs", async () => {
    const user = userEvent.setup();
    vi.mocked(requestAssistant).mockResolvedValueOnce({
      mode: "chat",
      reply: "Sure — try a softer palette.",
      patch: null,
    });

    render(<GeneratorEditor id="pattern" />);
    await openAssistant(user);

    await user.click(screen.getByRole("button", { name: "Bold Bauhaus with warm primaries" }));
    const input = screen.getByRole("textbox", { name: "Message AI assistant" });
    expect(input).toHaveValue("Bold Bauhaus with warm primaries");

    // Switching tabs keeps the draft in the store.
    await user.click(screen.getByRole("tab", { name: "Controls" }));
    await openAssistant(user);
    expect(screen.getByRole("textbox", { name: "Message AI assistant" })).toHaveValue(
      "Bold Bauhaus with warm primaries",
    );

    await user.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Sure — try a softer palette.");
    expect(screen.getByText("Bold Bauhaus with warm primaries")).toBeInTheDocument();

    await waitFor(() => expect(useAssistantStore.getState().pending).toBe(false));
  });
});

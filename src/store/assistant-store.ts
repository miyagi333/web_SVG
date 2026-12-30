"use client";

import { create } from "zustand";

import type { PatternConfig } from "@/engine";
import { AssistantRequestError, requestAssistant } from "@/lib/assistant/client";
import { applyAssistantPatch, describePatternChanges } from "@/lib/assistant/patch";
import type { AssistantHistoryMessage, AssistantMode, PatternPatch } from "@/lib/assistant/schema";
import { useEditorStore } from "@/store/editor-store";

const MAX_HISTORY_MESSAGES = 12;

export interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  mode: AssistantMode;
  /** Chat text, or formatted JSON configuration for Generate mode. */
  content: string;
  /** Complete configuration for Generate mode answers (used by "Apply"). */
  config?: PatternConfig;
  patch?: PatternPatch;
  changes?: string[];
  applied?: boolean;
}

export interface FailedAssistantRequest {
  text: string;
  mode: AssistantMode;
}

export interface AppliedAssistantSnapshot {
  messageId: string;
  before: PatternConfig;
}

export interface AssistantState {
  messages: AssistantMessage[];
  draft: string;
  generateMode: boolean;
  pending: boolean;
  error: string | null;
  lastFailedRequest: FailedAssistantRequest | null;
  lastApplied: AppliedAssistantSnapshot | null;
  setDraft: (draft: string) => void;
  setGenerateMode: (enabled: boolean) => void;
  send: (text?: string) => Promise<void>;
  retry: () => Promise<void>;
  applyGenerated: (messageId: string) => void;
  undoLastApply: () => void;
  reset: () => void;
}

let requestToken = 0;
let messageSequence = 0;

function nextMessageId(prefix: "user" | "assistant"): string {
  messageSequence += 1;
  return `${prefix}-${messageSequence}`;
}

function toHistory(messages: readonly AssistantMessage[]): AssistantHistoryMessage[] {
  return messages
    .slice(-MAX_HISTORY_MESSAGES)
    .filter((message) => message.content.trim().length > 0)
    .map((message) => ({
      role: message.role,
      content: message.content,
    }));
}

/**
 * Pattern Studio AI conversation state. Kept separate from the editor store so
 * the generator configs remain the single source of truth for the preview;
 * AI patches are validated and then committed through `setPatternConfig()`.
 */
export const useAssistantStore = create<AssistantState>()((set, get) => {
  const submit = async (text: string, mode: AssistantMode) => {
    const trimmed = text.trim();
    if (!trimmed || get().pending) {
      return;
    }

    const token = ++requestToken;
    const userMessage: AssistantMessage = {
      id: nextMessageId("user"),
      role: "user",
      mode,
      content: trimmed,
    };
    const historyMessages = [...get().messages, userMessage];
    const history = toHistory(historyMessages);

    set({
      messages: historyMessages,
      draft: "",
      pending: true,
      error: null,
      lastFailedRequest: null,
    });

    try {
      const config = useEditorStore.getState().configs.pattern;
      const response = await requestAssistant({ mode, messages: history, config });
      if (token !== requestToken) {
        return;
      }

      if (response.mode === "chat") {
        const current = useEditorStore.getState().configs.pattern;
        let applied = false;
        let changes: string[] = [];
        let applyError: string | null = null;

        if (response.patch) {
          const result = applyAssistantPatch(current, response.patch);
          if (result) {
            changes = result.changes;
            if (changes.length > 0) {
              useEditorStore.getState().setPatternConfig(result.config);
              applied = true;
            }
          } else {
            applyError = "The suggested changes could not be applied. Please try again.";
          }
        }

        const assistantMessage: AssistantMessage = {
          id: nextMessageId("assistant"),
          role: "assistant",
          mode: "chat",
          content: response.reply,
          patch: response.patch ?? undefined,
          changes: changes.length > 0 ? changes : undefined,
          applied,
        };

        set((state) => ({
          messages: [...state.messages, assistantMessage],
          pending: false,
          error: applyError,
          lastApplied: applied
            ? {
                messageId: assistantMessage.id,
                before: current,
              }
            : state.lastApplied,
        }));
        return;
      }

      const assistantMessage: AssistantMessage = {
        id: nextMessageId("assistant"),
        role: "assistant",
        mode: "generate",
        content: JSON.stringify(response.config, null, 2),
        config: response.config,
      };

      set((state) => ({
        messages: [...state.messages, assistantMessage],
        pending: false,
        lastFailedRequest: null,
      }));
    } catch (error) {
      if (token !== requestToken) {
        return;
      }
      set({
        pending: false,
        error:
          error instanceof AssistantRequestError
            ? error.message
            : "Something went wrong. Please try again.",
        lastFailedRequest: { text: trimmed, mode },
      });
    }
  };

  return {
    messages: [],
    draft: "",
    generateMode: false,
    pending: false,
    error: null,
    lastFailedRequest: null,
    lastApplied: null,
    setDraft: (draft) => set({ draft }),
    setGenerateMode: (enabled) => set({ generateMode: enabled }),
    send: async (text) => {
      const value = (text ?? get().draft).trim();
      if (!value || get().pending) {
        return;
      }
      await submit(value, get().generateMode ? "generate" : "chat");
    },
    retry: async () => {
      const failed = get().lastFailedRequest;
      if (!failed || get().pending) {
        return;
      }
      const messages = get().messages;
      const last = messages[messages.length - 1];
      const withoutFailedUser =
        last && last.role === "user" && last.mode === failed.mode && last.content === failed.text
          ? messages.slice(0, -1)
          : messages;
      set({
        messages: withoutFailedUser,
        error: null,
        lastFailedRequest: null,
      });
      await submit(failed.text, failed.mode);
    },
    applyGenerated: (messageId) => {
      const message = get().messages.find((entry) => entry.id === messageId);
      if (
        !message ||
        message.role !== "assistant" ||
        message.mode !== "generate" ||
        !message.config ||
        message.applied
      ) {
        return;
      }
      const current = useEditorStore.getState().configs.pattern;
      const changes = describePatternChanges(current, message.config);
      useEditorStore.getState().setPatternConfig(message.config);
      set((state) => ({
        messages: state.messages.map((entry) =>
          entry.id === messageId
            ? { ...entry, applied: true, changes: changes.length > 0 ? changes : undefined }
            : entry,
        ),
        lastApplied: { messageId, before: current },
      }));
    },
    undoLastApply: () => {
      const last = get().lastApplied;
      if (!last) {
        return;
      }
      useEditorStore.getState().setPatternConfig(last.before);
      set((state) => ({
        lastApplied: null,
        messages: state.messages.map((entry) =>
          entry.id === last.messageId ? { ...entry, applied: false } : entry,
        ),
      }));
    },
    reset: () => {
      requestToken += 1;
      set({
        messages: [],
        draft: "",
        generateMode: false,
        pending: false,
        error: null,
        lastFailedRequest: null,
        lastApplied: null,
      });
    },
  };
});

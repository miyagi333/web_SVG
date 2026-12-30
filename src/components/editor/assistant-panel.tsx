"use client";

import * as React from "react";
import { Check, Copy, RotateCcw, Send, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { copyToClipboard } from "@/lib/editor/clipboard";
import { cn } from "@/lib/utils";
import { useAssistantStore, type AssistantMessage } from "@/store/assistant-store";

import { Switch } from "./controls";

const EXAMPLES = [
  "Sparse purple Memphis on a transparent background",
  "Minimal ink rings on warm paper",
  "Bold Bauhaus with warm primaries",
] as const;

const INPUT_ID = "pattern-assistant-input";
const MODE_LABEL_ID = "pattern-generate-mode-label";

function formatChanges(changes: readonly string[]): string {
  const visible = changes.slice(0, 4);
  const hidden = changes.length - visible.length;
  return hidden > 0 ? `${visible.join(" · ")} · +${hidden} more` : visible.join(" · ");
}

/**
 * Pattern Studio AI sidebar: a normal chat mode that can apply validated
 * patches to the live preview, plus a Generate mode that returns copyable
 * configuration JSON without touching the preview.
 */
export function AssistantPanel() {
  const messages = useAssistantStore((state) => state.messages);
  const draft = useAssistantStore((state) => state.draft);
  const generateMode = useAssistantStore((state) => state.generateMode);
  const pending = useAssistantStore((state) => state.pending);
  const error = useAssistantStore((state) => state.error);
  const lastFailedRequest = useAssistantStore((state) => state.lastFailedRequest);
  const lastApplied = useAssistantStore((state) => state.lastApplied);
  const setDraft = useAssistantStore((state) => state.setDraft);
  const setGenerateMode = useAssistantStore((state) => state.setGenerateMode);
  const send = useAssistantStore((state) => state.send);
  const retry = useAssistantStore((state) => state.retry);
  const applyGenerated = useAssistantStore((state) => state.applyGenerated);
  const undoLastApply = useAssistantStore((state) => state.undoLastApply);

  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const copyTimer = React.useRef<number | null>(null);
  const listRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(
    () => () => {
      if (copyTimer.current !== null) {
        window.clearTimeout(copyTimer.current);
      }
    },
    [],
  );

  React.useEffect(() => {
    const node = listRef.current;
    if (node) {
      node.scrollTop = node.scrollHeight;
    }
  }, [messages, pending, error]);

  const submitDraft = () => {
    const value = draft.trim();
    if (!value || pending) {
      return;
    }
    void send(value);
  };

  const handleCopy = async (id: string, text: string) => {
    const copied = await copyToClipboard(text);
    if (!copied) {
      return;
    }
    setCopiedId(id);
    if (copyTimer.current !== null) {
      window.clearTimeout(copyTimer.current);
    }
    copyTimer.current = window.setTimeout(() => setCopiedId(null), 1600);
  };

  const renderAssistantMessage = (message: AssistantMessage) => {
    const undoable = Boolean(message.applied && lastApplied?.messageId === message.id);

    if (message.mode === "generate") {
      return (
        <div className="max-w-full space-y-2 rounded-2xl rounded-bl-md border border-border bg-surface px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-subtle-foreground">
              pattern-config.json
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-[11px] [&_svg]:size-3.5"
              onClick={() => void handleCopy(message.id, message.content)}
            >
              {copiedId === message.id ? <Check /> : <Copy />}
              <span aria-live="polite">{copiedId === message.id ? "Copied" : "Copy"}</span>
            </Button>
          </div>
          <pre
            aria-label="Generated pattern configuration"
            className="max-h-60 overflow-auto rounded-xl border border-border bg-background p-2.5 font-mono text-[10.5px] leading-relaxed text-foreground"
          >
            <code>{message.content}</code>
          </pre>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-[11px] [&_svg]:size-3.5"
              disabled={Boolean(message.applied)}
              onClick={() => applyGenerated(message.id)}
            >
              {message.applied ? <Check /> : null}
              {message.applied ? "Applied" : "Apply to generator"}
            </Button>
            {undoable ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-[11px] [&_svg]:size-3.5"
                onClick={undoLastApply}
              >
                <RotateCcw />
                Undo
              </Button>
            ) : null}
          </div>
        </div>
      );
    }

    return (
      <div className="max-w-[95%] rounded-2xl rounded-bl-md border border-border bg-surface px-3 py-2.5">
        <p className="text-xs leading-relaxed break-words whitespace-pre-wrap text-foreground">
          {message.content}
        </p>
        {message.changes && message.changes.length > 0 ? (
          <div className="mt-2 border-t border-border/70 pt-2">
            <p className="text-[10.5px] leading-relaxed break-words text-subtle-foreground">
              {formatChanges(message.changes)}
            </p>
            {undoable ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="mt-1 h-6 px-2 text-[10.5px] [&_svg]:size-3"
                onClick={undoLastApply}
              >
                <RotateCcw />
                Undo
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-col">
      <CardHeader className="border-b border-border pb-4">
        <div className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
          >
            <Sparkles className="size-4" />
          </span>
          <div className="min-w-0">
            <CardTitle className="text-base">AI assistant</CardTitle>
            <CardDescription className="text-xs">
              Ask how to tune the pattern, or switch on Generate mode for copyable configuration
              JSON.
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3 pt-4">
        <div
          ref={listRef}
          role="log"
          aria-label="AI conversation"
          aria-live="polite"
          className="flex max-h-[380px] min-h-[180px] flex-col gap-3 overflow-y-auto pr-1"
        >
          {messages.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-surface/50 p-3">
              <p className="text-xs text-muted-foreground">
                Describe a pattern or ask how to tune the current one. Try:
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setDraft(example)}
                    className="rounded-full border border-border bg-background px-2.5 py-1 text-left text-[11px] text-foreground transition-colors hover:bg-surface"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((message) =>
            message.role === "user" ? (
              <div
                key={message.id}
                data-role="user"
                className="ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-primary px-3 py-2 text-xs leading-relaxed break-words whitespace-pre-wrap text-primary-foreground"
              >
                {message.content}
              </div>
            ) : (
              <div
                key={message.id}
                data-role="assistant"
                data-mode={message.mode}
                className="flex w-full flex-col items-start"
              >
                {renderAssistantMessage(message)}
              </div>
            ),
          )}

          {pending ? (
            <div
              role="status"
              className="w-fit rounded-2xl rounded-bl-md border border-border bg-surface px-3 py-2 text-xs text-muted-foreground"
            >
              <span className="animate-pulse">Thinking…</span>
            </div>
          ) : null}
        </div>

        {error ? (
          <div
            role="alert"
            className="flex items-start justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-[11px] leading-relaxed text-destructive"
          >
            <span className="min-w-0 break-words">{error}</span>
            {lastFailedRequest ? (
              <button
                type="button"
                onClick={() => void retry()}
                className="shrink-0 font-medium underline underline-offset-2"
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : null}

        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            submitDraft();
          }}
        >
          <label htmlFor={INPUT_ID} className="sr-only">
            Message AI assistant
          </label>
          <textarea
            id={INPUT_ID}
            rows={2}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submitDraft();
              }
            }}
            placeholder={
              generateMode ? "Describe the pattern to generate…" : "Ask how to adjust the pattern…"
            }
            maxLength={2000}
            disabled={pending}
            className={cn(
              "w-full resize-none rounded-2xl border border-border bg-background px-3 py-2.5 text-xs leading-relaxed text-foreground shadow-xs transition-[border-color,box-shadow] outline-none",
              "placeholder:text-subtle-foreground focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-60",
            )}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Switch
                checked={generateMode}
                onCheckedChange={setGenerateMode}
                labelledBy={MODE_LABEL_ID}
              />
              <span id={MODE_LABEL_ID} className="text-xs font-medium text-foreground">
                Generate mode
              </span>
              <span className="truncate text-[11px] text-subtle-foreground">
                {generateMode ? "Config code only" : "Chat & adjust"}
              </span>
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-8 px-3 text-xs"
              disabled={pending || draft.trim().length === 0}
            >
              <Send />
              Send
            </Button>
          </div>
          {generateMode ? (
            <p className="text-[11px] leading-relaxed text-subtle-foreground">
              Returns pattern configuration JSON only. Copy it or apply it to the generator when you
              are ready.
            </p>
          ) : null}
        </form>
      </CardContent>
    </div>
  );
}

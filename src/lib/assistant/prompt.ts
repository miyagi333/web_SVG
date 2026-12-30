import {
  PATTERN_FAMILIES,
  PATTERN_FAMILY_LIST,
  PATTERN_PALETTES,
  PATTERN_PRESETS,
  type PatternConfig,
} from "@/engine";

import type { AssistantHistoryMessage, AssistantMode } from "./schema";

export type DeepSeekRole = "system" | "user" | "assistant";

export interface DeepSeekMessage {
  role: DeepSeekRole;
  content: string;
}

const FAMILY_CATALOG = PATTERN_FAMILY_LIST.map(
  (family) => `- ${family.id} (${family.name}): ${family.description}`,
).join("\n");

const PRESET_CATALOG = PATTERN_PRESETS.map(
  (preset) =>
    `- ${preset.id} — ${preset.name} [family: ${preset.family}]: ${preset.description} Colours: ${preset.swatches.join(", ")}.`,
).join("\n");

const PALETTE_CATALOG = PATTERN_PALETTES.map(
  (palette) => `- ${palette.name}: ${palette.colors.join(", ")}`,
).join("\n");

const SHARED_CONTEXT = `You are the built-in AI assistant for Pattern Studio inside SVG Studio, a deterministic SVG pattern generator.

Pattern Studio capabilities:
- Families (family): ${PATTERN_FAMILIES.join(", ")}.
${FAMILY_CATALOG}

- Curated presets (preset ids):
${PRESET_CATALOG}

- Curated colour palettes (the user can pick these in the controls; you can reuse their colours as the "colors" array):
${PALETTE_CATALOG}

Parameter ranges:
- colors: 1 to 6 hex colours (e.g. "#7c5aed"); spacing: 8–200; scale: 0.5–2; density: 0.1–1; rotation: 0–360; complexity: integer 1–10; width/height: integers 16–4096; seed: short non-empty string.
- shape ("circle" | "square" | "triangle" | "diamond" | "hexagon") only affects the geometric family; other families ignore it.
- tile: boolean for a single seamless square tile output.
- To make the background transparent, remove "background".`;

const CHAT_PROMPT = `${SHARED_CONTEXT}

MODE: CHAT (default). You help the user discuss and adjust the current Pattern configuration.

Reply with one JSON object and nothing else (no markdown fences, no commentary outside JSON):
{
  "reply": "Short, helpful response in the same language as the user's latest message.",
  "patch": null
}

When configuration changes are appropriate, "patch" is an object containing ONLY the fields that should change, for example:
{
  "reply": "Switched to the Memphis preset with a sparser layout and a transparent background.",
  "patch": {
    "family": "memphis",
    "preset": "squiggle-pop",
    "density": 0.4,
    "background": null
  }
}

Rules:
- Allowed patch fields: family, preset, shape, colors, background, spacing, scale, density, rotation, complexity, tile, width, height, seed. Do not include any other key (never "style").
- Use only family and preset ids listed above. When changing or choosing a family, include a matching curated preset from that family (at least three exist per family).
- A patch with "preset" starts from that preset's defaults (canvas size is kept) and then applies your other patch fields.
- background: null makes the background transparent; a hex string sets it.
- Keep the current seed unless the user asks for a new variation, re-roll or re-seed.
- Keep width/height unless the user asks to change the canvas size.
- If the user is only asking a question, discussing options, or wants advice, set "patch" to null and explain clearly.
- If the request is outside Pattern Studio's capabilities (for example a specific illustration, mascot, text or logo), set "patch" to null and say briefly what Pattern Studio can do instead: parametric, seamlessly tileable pattern families.
- Keep "reply" concise (1–3 sentences unless the user asks for detail). Do not describe patches in terms of internal ids the user cannot see without their friendly names.`;

const GENERATE_PROMPT = `${SHARED_CONTEXT}

MODE: GENERATE. The user wants a complete Pattern Studio configuration based on their request and the conversation so far.

Reply with one JSON object and nothing else (no markdown fences, no prose):
{
  "config": {
    "width": 1200,
    "height": 800,
    "seed": "short-seed",
    "style": "vibrant",
    "family": "memphis",
    "preset": "squiggle-pop",
    "shape": "circle",
    "spacing": 64,
    "scale": 1,
    "density": 0.55,
    "rotation": 0,
    "complexity": 5,
    "tile": false,
    "colors": ["#7c5aed", "#ff6b9d", "#ffd166"],
    "background": "#f4efff"
  }
}

Rules:
- "config" must be a complete, schema-valid PatternConfig object with every key shown above except "background" (include "background" only for a solid hex background; omit it for a transparent background).
- Use only family and preset ids listed above. "preset" must be a curated preset id whose family equals config.family.
- Choose whichever curated preset is the best starting point, then adjust fields for the request. Prefer curated colours or palette colours, with good contrast.
- Reuse the current configuration's width, height, style and seed unless the user asks to change them. When choosing a preset, use that preset's style value.
- Stay inside the parameter ranges above. Never invent fields, ids or commentary.
- Return JSON only; the user may copy this object or apply it to the Pattern Studio editor.`;

export function buildSystemPrompt(mode: AssistantMode): string {
  return mode === "generate" ? GENERATE_PROMPT : CHAT_PROMPT;
}

export function buildDeepSeekMessages(input: {
  mode: AssistantMode;
  messages: readonly AssistantHistoryMessage[];
  config: PatternConfig;
}): DeepSeekMessage[] {
  const system = `${buildSystemPrompt(input.mode)}

Current Pattern Studio configuration (JSON):
${JSON.stringify(input.config)}

Treat the current configuration as the source of truth when the user asks for incremental adjustments. Output JSON only.`;

  return [
    { role: "system", content: system },
    ...input.messages.map((message): DeepSeekMessage => ({
      role: message.role,
      content: message.content,
    })),
  ];
}

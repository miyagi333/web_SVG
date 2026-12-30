import { z } from "zod";

import {
  PATTERN_FAMILIES,
  getPatternPreset,
  hexColorSchema,
  patternConfigSchema,
  patternFamilySchema,
  patternShapeSchema,
  seedSchema,
  type PatternConfig,
} from "@/engine";

/**
 * Wire contracts shared by the AI assistant panel, the Cloudflare Worker and
 * the DeepSeek adapter. Everything the model suggests is validated here before
 * it can reach the editor store.
 */

export const assistantModeSchema = z.enum(["chat", "generate"]);
export type AssistantMode = z.infer<typeof assistantModeSchema>;

export const assistantRoleSchema = z.enum(["user", "assistant"]);
export type AssistantRole = z.infer<typeof assistantRoleSchema>;

export const assistantMessageSchema = z
  .object({
    role: assistantRoleSchema,
    content: z.string().min(1).max(8000),
  })
  .strict();

export type AssistantHistoryMessage = z.infer<typeof assistantMessageSchema>;

export const assistantRequestSchema = z
  .object({
    mode: assistantModeSchema,
    messages: z.array(assistantMessageSchema).min(1).max(20),
    config: patternConfigSchema,
  })
  .strict();

export type AssistantRequest = z.infer<typeof assistantRequestSchema>;

export const presetIdSchema = z
  .string()
  .min(1)
  .max(64)
  .refine((id) => Boolean(getPatternPreset(id)), "Unknown Pattern Studio preset id");

/**
 * Partial update to the current Pattern configuration. `background: null`
 * removes the background (transparent). Canvas/seed changes are optional but
 * supported; `style` is intentionally not patchable — switching to a curated
 * preset carries its own style.
 */
export const patternPatchSchema = z
  .object({
    family: patternFamilySchema.optional(),
    preset: presetIdSchema.optional(),
    shape: patternShapeSchema.optional(),
    colors: z.array(hexColorSchema).min(1).max(6).optional(),
    background: hexColorSchema.nullable().optional(),
    spacing: z.number().min(8).max(200).optional(),
    scale: z.number().min(0.5).max(2).optional(),
    density: z.number().min(0.1).max(1).optional(),
    rotation: z.number().min(0).max(360).optional(),
    complexity: z.number().int().min(1).max(10).optional(),
    tile: z.boolean().optional(),
    width: z.number().int().min(16).max(4096).optional(),
    height: z.number().int().min(16).max(4096).optional(),
    seed: seedSchema.optional(),
  })
  .strict();

export type PatternPatch = z.infer<typeof patternPatchSchema>;

/** A complete Pattern configuration produced by Generate mode. */
export const assistantFullConfigSchema = patternConfigSchema.strict();

export const chatModelResponseSchema = z
  .object({
    reply: z.string().min(1).max(4000),
    patch: patternPatchSchema.nullable(),
  })
  .strict();

export type ChatModelResponse = z.infer<typeof chatModelResponseSchema>;

export const generateModelResponseSchema = z
  .object({
    config: assistantFullConfigSchema,
  })
  .strict();

export type GenerateModelResponse = z.infer<typeof generateModelResponseSchema>;

export type AssistantChatResponse = {
  mode: "chat";
  reply: string;
  patch: PatternPatch | null;
};

export type AssistantGenerateResponse = {
  mode: "generate";
  config: PatternConfig;
};

export type AssistantResponse = AssistantChatResponse | AssistantGenerateResponse;

export const assistantChatResponseSchema = z
  .object({
    mode: z.literal("chat"),
    reply: z.string(),
    patch: patternPatchSchema.nullable(),
  })
  .strict();

export const assistantGenerateResponseSchema = z
  .object({
    mode: z.literal("generate"),
    config: patternConfigSchema,
  })
  .strict();

export const assistantErrorSchema = z
  .object({
    error: z.string(),
  })
  .strict();

/** Ensures a full generated config references a real preset from its family. */
export function validateGeneratedConfig(config: PatternConfig): string | null {
  if (config.preset !== undefined) {
    const preset = getPatternPreset(config.preset);
    if (!preset) {
      return `Unknown preset "${config.preset}". Use one of the curated preset ids.`;
    }
    if (preset.family !== config.family) {
      return `Preset "${config.preset}" belongs to family "${preset.family}", not "${config.family}".`;
    }
  }
  if (!PATTERN_FAMILIES.includes(config.family)) {
    return `Unknown family "${config.family}".`;
  }
  return null;
}

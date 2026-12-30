import {
  PATTERN_FAMILY_INFO,
  getPatternPreset,
  getPatternPresetsByFamily,
  getStyleInfo,
  patternConfigSchema,
  patternPresetToConfig,
  type PatternConfig,
} from "@/engine";

import type { PatternPatch } from "./schema";

/**
 * Pure helpers for turning an AI-suggested patch (or a generated full config)
 * into a validated Pattern configuration, plus human-readable change lines.
 */

export interface PatternPatchResult {
  config: PatternConfig;
  changes: string[];
}

function normalizeColor(color: string | undefined): string | undefined {
  return color?.toLowerCase();
}

export function describePatternChanges(before: PatternConfig, after: PatternConfig): string[] {
  const changes: string[] = [];

  if (before.style !== after.style) {
    changes.push(`Style → ${getStyleInfo(after.style).name}`);
  }
  if (before.family !== after.family) {
    changes.push(`Family → ${PATTERN_FAMILY_INFO[after.family].name}`);
  }
  if (before.preset !== after.preset) {
    if (after.preset) {
      changes.push(`Preset → ${getPatternPreset(after.preset)?.name ?? after.preset}`);
    } else {
      changes.push("Preset cleared");
    }
  }

  const colorsChanged =
    before.colors.length !== after.colors.length ||
    before.colors.some(
      (color, index) => normalizeColor(color) !== normalizeColor(after.colors[index]),
    );
  if (colorsChanged) {
    changes.push(
      `Colours → ${after.colors.length} ${after.colors.length === 1 ? "colour" : "colours"}`,
    );
  }

  if (normalizeColor(before.background) !== normalizeColor(after.background)) {
    changes.push(
      after.background ? `Background → ${after.background}` : "Background → transparent",
    );
  }

  if (before.shape !== after.shape) changes.push(`Shape → ${after.shape}`);
  if (before.spacing !== after.spacing) changes.push(`Spacing → ${after.spacing}px`);
  if (before.scale !== after.scale) changes.push(`Scale → ${after.scale}×`);
  if (before.density !== after.density) changes.push(`Density → ${after.density}`);
  if (before.rotation !== after.rotation) changes.push(`Rotation → ${after.rotation}°`);
  if (before.complexity !== after.complexity) changes.push(`Complexity → ${after.complexity}`);
  if (before.tile !== after.tile) changes.push(`Seamless tile → ${after.tile ? "On" : "Off"}`);
  if (before.width !== after.width || before.height !== after.height) {
    changes.push(`Canvas → ${after.width} × ${after.height}`);
  }
  if (before.seed !== after.seed) changes.push(`Seed → ${after.seed}`);

  return changes;
}

/**
 * Merges a partial AI patch onto the current configuration.
 *
 * - A patch with `preset` starts from that curated preset (canvas size kept)
 *   and then applies any explicit overrides.
 * - Switching `family` without naming a preset starts from the family's first
 *   curated preset, mirroring the family picker in the editor.
 * - `background: null` removes the background so the pattern becomes
 *   transparent.
 *
 * Returns `null` when the merged result fails the engine's Zod schema (or
 * references an unknown/mismatched preset) so the caller can reject it.
 */
export function applyAssistantPatch(
  current: PatternConfig,
  patch: PatternPatch,
): PatternPatchResult | null {
  let base: PatternConfig = current;

  if (patch.preset !== undefined) {
    const preset = getPatternPreset(patch.preset);
    if (!preset) {
      return null;
    }
    if (patch.family !== undefined && patch.family !== preset.family) {
      return null;
    }
    base = patternPresetToConfig(preset, { width: current.width, height: current.height });
  } else if (patch.family !== undefined && patch.family !== current.family) {
    const firstPreset = getPatternPresetsByFamily(patch.family)[0];
    if (!firstPreset) {
      return null;
    }
    base = patternPresetToConfig(firstPreset, { width: current.width, height: current.height });
  }

  const candidate: Record<string, unknown> = { ...base };

  if (patch.family !== undefined) candidate.family = patch.family;
  if (patch.preset !== undefined) candidate.preset = patch.preset;
  if (patch.shape !== undefined) candidate.shape = patch.shape;
  if (patch.colors !== undefined) candidate.colors = patch.colors;
  if (patch.background !== undefined) {
    if (patch.background === null) {
      delete candidate.background;
    } else {
      candidate.background = patch.background;
    }
  }
  if (patch.spacing !== undefined) candidate.spacing = patch.spacing;
  if (patch.scale !== undefined) candidate.scale = patch.scale;
  if (patch.density !== undefined) candidate.density = patch.density;
  if (patch.rotation !== undefined) candidate.rotation = patch.rotation;
  if (patch.complexity !== undefined) candidate.complexity = patch.complexity;
  if (patch.tile !== undefined) candidate.tile = patch.tile;
  if (patch.width !== undefined) candidate.width = patch.width;
  if (patch.height !== undefined) candidate.height = patch.height;
  if (patch.seed !== undefined) candidate.seed = patch.seed;

  const parsed = patternConfigSchema.safeParse(candidate);
  if (!parsed.success) {
    return null;
  }

  const config = parsed.data;
  return { config, changes: describePatternChanges(current, config) };
}

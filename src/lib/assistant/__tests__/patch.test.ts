import { describe, expect, it } from "vitest";

import {
  getPatternPreset,
  getPatternPresetsByFamily,
  patternPresetToConfig,
  type PatternConfig,
} from "@/engine";
import { applyAssistantPatch, describePatternChanges } from "@/lib/assistant/patch";
import { patternPatchSchema } from "@/lib/assistant/schema";

function baseConfig(): PatternConfig {
  const preset = getPatternPreset("prism-grid");
  if (!preset) {
    throw new Error("Missing prism-grid preset");
  }
  return patternPresetToConfig(preset);
}

describe("patternPatchSchema", () => {
  it("accepts the supported patch fields and normalises seeds", () => {
    const parsed = patternPatchSchema.parse({
      family: "memphis",
      preset: "squiggle-pop",
      colors: ["#111111", "#ffffff"],
      background: null,
      density: 0.4,
      rotation: 30,
      complexity: 7,
      tile: true,
      width: 1600,
      height: 1000,
      seed: 42,
    });
    expect(parsed.seed).toBe("42");
    expect(parsed.background).toBeNull();
  });

  it("rejects unknown fields, unknown presets and out-of-range values", () => {
    expect(patternPatchSchema.safeParse({ style: "vintage" }).success).toBe(false);
    expect(patternPatchSchema.safeParse({ preset: "not-a-preset" }).success).toBe(false);
    expect(patternPatchSchema.safeParse({ density: 2 }).success).toBe(false);
    expect(patternPatchSchema.safeParse({ colors: [] }).success).toBe(false);
    expect(patternPatchSchema.safeParse({ colors: ["red"] }).success).toBe(false);
    expect(patternPatchSchema.safeParse({ family: "art-deco" }).success).toBe(false);
  });
});

describe("applyAssistantPatch", () => {
  it("starts from a curated preset while keeping the canvas size", () => {
    const current = { ...baseConfig(), width: 640, height: 480 };
    const result = applyAssistantPatch(current, { preset: "squiggle-pop", density: 0.4 });
    expect(result).not.toBeNull();
    expect(result?.config.family).toBe("memphis");
    expect(result?.config.preset).toBe("squiggle-pop");
    expect(result?.config.seed).toBe("squiggle-pop");
    expect(result?.config.density).toBe(0.4);
    expect(result?.config.width).toBe(640);
    expect(result?.config.height).toBe(480);
    expect(result?.changes).toContain("Family → Memphis");
    expect(result?.changes).toContain("Preset → Squiggle Pop");
    expect(result?.changes).toContain("Density → 0.4");
    // The source config is never mutated.
    expect(current.family).toBe("geometric");
  });

  it("removes the background when the patch sets it to null", () => {
    const current = baseConfig();
    expect(current.background).toBeDefined();
    const result = applyAssistantPatch(current, {
      background: null,
      colors: ["#101010", "#fafafa"],
    });
    expect(result?.config.background).toBeUndefined();
    expect(result?.config.colors).toEqual(["#101010", "#fafafa"]);
    expect(result?.changes).toContain("Background → transparent");
    expect(result?.changes).toContain("Colours → 2 colours");
  });

  it("switches to the family's first curated preset when only the family changes", () => {
    const current = baseConfig();
    const firstRetro = getPatternPresetsByFamily("retro")[0];
    const result = applyAssistantPatch(current, { family: "retro" });
    expect(result?.config.family).toBe("retro");
    expect(result?.config.preset).toBe(firstRetro?.id);
    expect(result?.config.width).toBe(current.width);
  });

  it("applies individual parameters without touching the rest", () => {
    const current = baseConfig();
    const result = applyAssistantPatch(current, {
      rotation: 45,
      complexity: 8,
      tile: true,
      width: 1600,
      height: 1000,
      seed: "fresh-seed",
    });
    expect(result?.config.rotation).toBe(45);
    expect(result?.config.complexity).toBe(8);
    expect(result?.config.tile).toBe(true);
    expect(result?.config.width).toBe(1600);
    expect(result?.config.height).toBe(1000);
    expect(result?.config.seed).toBe("fresh-seed");
    expect(result?.config.preset).toBe(current.preset);
    expect(result?.changes).toEqual(
      expect.arrayContaining([
        "Rotation → 45°",
        "Complexity → 8",
        "Seamless tile → On",
        "Canvas → 1600 × 1000",
        "Seed → fresh-seed",
      ]),
    );
  });

  it("returns an empty change list for a no-op patch", () => {
    const current = baseConfig();
    const result = applyAssistantPatch(current, {});
    expect(result?.config).toEqual(current);
    expect(result?.changes).toEqual([]);
  });

  it("rejects mismatched family/preset pairs and unknown presets", () => {
    const current = baseConfig();
    expect(applyAssistantPatch(current, { family: "memphis", preset: "groovy-sun" })).toBeNull();
    expect(applyAssistantPatch(current, { preset: "missing-preset" })).toBeNull();
  });

  it("keeps describePatternChanges deterministic for full configs", () => {
    const before = baseConfig();
    const after = patternPresetToConfig(getPatternPresetsByFamily("minimal")[0]!);
    const changes = describePatternChanges(before, after);
    expect(changes[0]).toMatch(/^Style → /);
    expect(changes).toContain("Family → Minimal");
    expect(changes).toContain(`Preset → ${getPatternPresetsByFamily("minimal")[0]!.name}`);
  });
});

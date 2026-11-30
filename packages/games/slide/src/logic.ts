import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { SLIDE_MANIFEST } from "./manifest.js";

export type SlideRisk = "classic" | "standard" | "high";

export type SlideRarity =
  | "bust"
  | "common"
  | "uncommon"
  | "rare"
  | "epic"
  | "mythic"
  | "rosegold"
  | "gold"
  | "vault"
  | "obsidian";

export interface SlideTier {
  readonly id: string;
  readonly label: string;
  readonly multiplier: number;
  readonly weight: number; // out of 10,000
  readonly rarity: SlideRarity;
  readonly color: number;
  readonly accent: number;
}

export const SLIDE_TOTAL_WEIGHT = 10_000;

export const SLIDE_TABLES: Record<SlideRisk, readonly SlideTier[]> = {
  classic: [
    {
      id: "c02",
      label: "0.2x",
      multiplier: 0.2,
      weight: 3100,
      rarity: "common",
      color: 0x334155,
      accent: 0x94a3b8,
    },
    {
      id: "c05",
      label: "0.5x",
      multiplier: 0.5,
      weight: 2060,
      rarity: "uncommon",
      color: 0x1e3a5f,
      accent: 0x60a5fa,
    },
    {
      id: "c1",
      label: "1.0x",
      multiplier: 1.0,
      weight: 3000,
      rarity: "rare",
      color: 0x164e63,
      accent: 0x22d3ee,
    },
    {
      id: "c2",
      label: "2.0x",
      multiplier: 2.0,
      weight: 1500,
      rarity: "epic",
      color: 0x4c1d95,
      accent: 0xa78bfa,
    },
    {
      id: "c5",
      label: "5.0x",
      multiplier: 5.0,
      weight: 260,
      rarity: "mythic",
      color: 0x701a75,
      accent: 0xe879f9,
    },
    {
      id: "c10",
      label: "10x",
      multiplier: 10.0,
      weight: 70,
      rarity: "rosegold",
      color: 0x881337,
      accent: 0xfb7185,
    },
    {
      id: "c25",
      label: "25x",
      multiplier: 25.0,
      weight: 10,
      rarity: "gold",
      color: 0x78350f,
      accent: 0xfbbf24,
    },
  ],
  standard: [
    {
      id: "s02",
      label: "0.2x",
      multiplier: 0.2,
      weight: 3210,
      rarity: "common",
      color: 0x334155,
      accent: 0x94a3b8,
    },
    {
      id: "s05",
      label: "0.5x",
      multiplier: 0.5,
      weight: 3390,
      rarity: "uncommon",
      color: 0x1e3a5f,
      accent: 0x60a5fa,
    },
    {
      id: "s1",
      label: "1.0x",
      multiplier: 1.0,
      weight: 1763,
      rarity: "rare",
      color: 0x164e63,
      accent: 0x22d3ee,
    },
    {
      id: "s2",
      label: "2.0x",
      multiplier: 2.0,
      weight: 1100,
      rarity: "epic",
      color: 0x4c1d95,
      accent: 0xa78bfa,
    },
    {
      id: "s5",
      label: "5.0x",
      multiplier: 5.0,
      weight: 420,
      rarity: "mythic",
      color: 0x701a75,
      accent: 0xe879f9,
    },
    {
      id: "s10",
      label: "10x",
      multiplier: 10.0,
      weight: 100,
      rarity: "rosegold",
      color: 0x881337,
      accent: 0xfb7185,
    },
    {
      id: "s25",
      label: "25x",
      multiplier: 25.0,
      weight: 16,
      rarity: "gold",
      color: 0x78350f,
      accent: 0xfbbf24,
    },
    {
      id: "s100",
      label: "100x",
      multiplier: 100.0,
      weight: 1,
      rarity: "vault",
      color: 0x713f12,
      accent: 0xfde047,
    },
  ],
  high: [
    {
      id: "h0",
      label: "0x",
      multiplier: 0,
      weight: 5370,
      rarity: "bust",
      color: 0x1e293b,
      accent: 0x64748b,
    },
    {
      id: "h05",
      label: "0.5x",
      multiplier: 0.5,
      weight: 2800,
      rarity: "uncommon",
      color: 0x1e3a5f,
      accent: 0x60a5fa,
    },
    {
      id: "h2",
      label: "2.0x",
      multiplier: 2.0,
      weight: 1200,
      rarity: "epic",
      color: 0x4c1d95,
      accent: 0xa78bfa,
    },
    {
      id: "h5",
      label: "5.0x",
      multiplier: 5.0,
      weight: 400,
      rarity: "mythic",
      color: 0x701a75,
      accent: 0xe879f9,
    },
    {
      id: "h10",
      label: "10x",
      multiplier: 10.0,
      weight: 180,
      rarity: "rosegold",
      color: 0x881337,
      accent: 0xfb7185,
    },
    {
      id: "h25",
      label: "25x",
      multiplier: 25.0,
      weight: 40,
      rarity: "gold",
      color: 0x78350f,
      accent: 0xfbbf24,
    },
    {
      id: "h100",
      label: "100x",
      multiplier: 100.0,
      weight: 8,
      rarity: "vault",
      color: 0x713f12,
      accent: 0xfde047,
    },
    {
      id: "h250",
      label: "250x",
      multiplier: 250.0,
      weight: 2,
      rarity: "obsidian",
      color: 0x064e3b,
      accent: 0x34d399,
    },
  ],
};

export interface SlideConfig {
  readonly risk: SlideRisk;
}

export interface SlideOutcome {
  readonly risk: SlideRisk;
  readonly roll: number; // 0..9999
  readonly tierIndex: number;
  readonly tier: SlideTier;
  readonly stopOffsetRatio: number; // -0.38..+0.38
  readonly visualSeed: number;
}

export function getSlideTiers(risk: SlideRisk): readonly SlideTier[] {
  return SLIDE_TABLES[risk];
}

export function calculateSlideRtp(risk: SlideRisk): number {
  const tiers = SLIDE_TABLES[risk];
  let ev = 0;
  let total = 0;
  for (const tier of tiers) {
    total += tier.weight;
    ev += tier.weight * tier.multiplier;
  }
  return ev / total;
}

export function validateSlideConfig(raw: unknown): SlideConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Slide config must be an object");
  }
  const risk = (raw as Record<string, unknown>).risk;
  if (risk !== "classic" && risk !== "standard" && risk !== "high") {
    throw new Error("risk must be 'classic', 'standard', or 'high'");
  }
  return { risk };
}

export function pickSlideTier(
  risk: SlideRisk,
  roll: number,
): { tierIndex: number; tier: SlideTier } {
  const tiers = SLIDE_TABLES[risk];
  let acc = 0;
  for (let i = 0; i < tiers.length; i++) {
    acc += tiers[i]!.weight;
    if (roll < acc) {
      return { tierIndex: i, tier: tiers[i]! };
    }
  }
  const lastIndex = tiers.length - 1;
  return { tierIndex: lastIndex, tier: tiers[lastIndex]! };
}

export function resolveSlideRound(params: {
  wager: MinorUnits;
  config: SlideConfig;
  rng: RngSource;
}): SingleStepResult<SlideOutcome> {
  assertValidWager(params.wager, SLIDE_MANIFEST.minBet, SLIDE_MANIFEST.maxBet);
  const config = validateSlideConfig(params.config);

  const roll = params.rng.nextInt(SLIDE_TOTAL_WEIGHT);
  const offsetFloat = params.rng.nextFloat();
  const visualSeed = params.rng.nextInt(1_000_000);
  const stopOffsetRatio = Math.round((offsetFloat * 0.76 - 0.38) * 1000) / 1000;

  const { tierIndex, tier } = pickSlideTier(config.risk, roll);
  const payout = calculatePayout(params.wager, tier.multiplier);

  return {
    status: payout > 0 ? "won" : "lost",
    payout,
    multiplier: tier.multiplier,
    outcome: {
      risk: config.risk,
      roll,
      tierIndex,
      tier,
      stopOffsetRatio,
      visualSeed,
    },
  };
}

export const slideGameLogic: SingleStepGameLogic<SlideConfig, SlideOutcome> = {
  kind: "single-step",
  manifest: SLIDE_MANIFEST,
  validateConfig: validateSlideConfig,
  resolve: resolveSlideRound,
};

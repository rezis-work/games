import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { GEM_CASCADE_MANIFEST } from "./manifest.js";

export const GEM_COLS = 6;
export const GEM_ROWS = 5;
export const GEM_MIN_MATCH = 8;
export const GEM_MAX_CASCADES = 12;
export const GEM_MAX_MULTIPLIER = 2_500;

export type GemId =
  | "amber"
  | "teal"
  | "emerald"
  | "sapphire"
  | "amethyst"
  | "ruby"
  | "diamond"
  | "crown";

export interface GemDef {
  readonly id: GemId;
  readonly name: string;
  readonly weight: number; // sums to 100
  readonly color: number;
  readonly highlight: number;
  readonly shape: "hex" | "drop" | "oct" | "kite" | "prism" | "heart" | "diamond" | "crown";
  /** Bet multipliers for 8-9, 10-11, and 12+ matching gems anywhere */
  readonly pays: readonly [number, number, number];
}

export const GEM_DEFS: readonly GemDef[] = [
  {
    id: "amber",
    name: "Topaz",
    weight: 18,
    color: 0xd97706,
    highlight: 0xfde68a,
    shape: "hex",
    pays: [0.17, 0.4, 1.0],
  },
  {
    id: "teal",
    name: "Aqua",
    weight: 17,
    color: 0x0891b2,
    highlight: 0xa5f3fc,
    shape: "drop",
    pays: [0.23, 0.5, 1.25],
  },
  {
    id: "emerald",
    name: "Emerald",
    weight: 16,
    color: 0x059669,
    highlight: 0x6ee7b7,
    shape: "oct",
    pays: [0.31, 0.7, 1.75],
  },
  {
    id: "sapphire",
    name: "Sapphire",
    weight: 14,
    color: 0x2563eb,
    highlight: 0x93c5fd,
    shape: "kite",
    pays: [0.48, 1.15, 2.8],
  },
  {
    id: "amethyst",
    name: "Amethyst",
    weight: 12,
    color: 0x9333ea,
    highlight: 0xe9d5ff,
    shape: "prism",
    pays: [0.72, 1.8, 4.6],
  },
  {
    id: "ruby",
    name: "Ruby",
    weight: 10,
    color: 0xe11d48,
    highlight: 0xfda4af,
    shape: "heart",
    pays: [1.3, 3.4, 9.2],
  },
  {
    id: "diamond",
    name: "Diamond",
    weight: 8,
    color: 0x38bdf8,
    highlight: 0xf0f9ff,
    shape: "diamond",
    pays: [2.6, 7.2, 20.0],
  },
  {
    id: "crown",
    name: "Crown",
    weight: 5,
    color: 0xf59e0b,
    highlight: 0xfef08a,
    shape: "crown",
    pays: [6.2, 18.0, 52.0],
  },
];

export const GEM_MAP: Record<GemId, GemDef> = {
  amber: GEM_DEFS[0]!,
  teal: GEM_DEFS[1]!,
  emerald: GEM_DEFS[2]!,
  sapphire: GEM_DEFS[3]!,
  amethyst: GEM_DEFS[4]!,
  ruby: GEM_DEFS[5]!,
  diamond: GEM_DEFS[6]!,
  crown: GEM_DEFS[7]!,
};

export const CASCADE_COMBO_LADDER: readonly number[] = [1, 2, 3, 5, 8, 12];

export function getComboMultiplier(cascadeIndex: number): number {
  return CASCADE_COMBO_LADDER[Math.min(cascadeIndex, CASCADE_COMBO_LADDER.length - 1)]!;
}

export interface GemCascadeConfig {
  readonly turbo?: boolean;
}

export interface CascadeWinCluster {
  readonly gem: GemId;
  readonly count: number;
  readonly baseMultiplier: number;
}

export interface CascadeStep {
  /** 6x5 grid indexed as row * 6 + col BEFORE explosion */
  readonly gridBefore: readonly GemId[];
  /** Cell indices (0..29) that exploded in this step */
  readonly winningIndices: readonly number[];
  readonly clusters: readonly CascadeWinCluster[];
  readonly comboMultiplier: number;
  readonly stepMultiplier: number;
  /** 6x5 grid AFTER gravity drop & top refill */
  readonly gridAfter: readonly GemId[];
}

export interface GemCascadeOutcome {
  readonly initialGrid: readonly GemId[];
  readonly finalGrid: readonly GemId[];
  readonly cascades: readonly CascadeStep[];
  readonly totalMultiplier: number;
  readonly maxComboReached: number;
}

const TOTAL_WEIGHT = GEM_DEFS.reduce((sum, g) => sum + g.weight, 0);

function drawGem(rng: RngSource): GemId {
  const r = rng.nextInt(TOTAL_WEIGHT);
  let acc = 0;
  for (const def of GEM_DEFS) {
    acc += def.weight;
    if (r < acc) return def.id;
  }
  return GEM_DEFS[0]!.id;
}

function payForCount(gem: GemId, count: number): number {
  const def = GEM_MAP[gem];
  if (count >= 12) return def.pays[2];
  if (count >= 10) return def.pays[1];
  if (count >= 8) return def.pays[0];
  return 0;
}

export function validateGemCascadeConfig(raw: unknown): GemCascadeConfig {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object") {
    throw new Error("Gem Cascade config must be an object");
  }
  const turbo = (raw as Record<string, unknown>).turbo;
  if (turbo !== undefined && typeof turbo !== "boolean") {
    throw new Error("turbo must be a boolean");
  }
  return turbo !== undefined ? { turbo } : {};
}

export function resolveGemCascadeRound(params: {
  wager: MinorUnits;
  config: GemCascadeConfig;
  rng: RngSource;
}): SingleStepResult<GemCascadeOutcome> {
  assertValidWager(params.wager, GEM_CASCADE_MANIFEST.minBet, GEM_CASCADE_MANIFEST.maxBet);
  validateGemCascadeConfig(params.config);

  let grid: GemId[] = Array.from({ length: GEM_COLS * GEM_ROWS }, () => drawGem(params.rng));
  const initialGrid = [...grid];
  const cascades: CascadeStep[] = [];
  let totalMultiplier = 0;
  let maxComboReached = 1;

  for (let stepIdx = 0; stepIdx < GEM_MAX_CASCADES; stepIdx++) {
    const positionsByGem = new Map<GemId, number[]>();
    for (let i = 0; i < grid.length; i++) {
      const gem = grid[i]!;
      const list = positionsByGem.get(gem);
      if (list) list.push(i);
      else positionsByGem.set(gem, [i]);
    }

    const clusters: CascadeWinCluster[] = [];
    const winningIndices: number[] = [];
    let baseSum = 0;

    for (const [gem, indices] of positionsByGem) {
      if (indices.length >= GEM_MIN_MATCH) {
        const base = payForCount(gem, indices.length);
        clusters.push({ gem, count: indices.length, baseMultiplier: base });
        baseSum += base;
        for (const idx of indices) {
          winningIndices.push(idx);
        }
      }
    }

    if (clusters.length === 0) {
      break;
    }

    winningIndices.sort((a, b) => a - b);
    const winningSet = new Set(winningIndices);
    const comboMultiplier = getComboMultiplier(stepIdx);
    maxComboReached = comboMultiplier;
    const stepMultiplier = Math.round(baseSum * comboMultiplier * 100) / 100;
    totalMultiplier = Math.min(
      GEM_MAX_MULTIPLIER,
      Math.round((totalMultiplier + stepMultiplier) * 100) / 100,
    );

    const gridBefore = [...grid];
    // Gravity collapse per column, then drop fresh gems from top
    const nextGrid: GemId[] = new Array<GemId>(GEM_COLS * GEM_ROWS);
    for (let col = 0; col < GEM_COLS; col++) {
      const survivors: GemId[] = [];
      for (let row = GEM_ROWS - 1; row >= 0; row--) {
        const idx = row * GEM_COLS + col;
        if (!winningSet.has(idx)) {
          survivors.push(grid[idx]!);
        }
      }
      let writeRow = GEM_ROWS - 1;
      for (const gem of survivors) {
        nextGrid[writeRow * GEM_COLS + col] = gem;
        writeRow--;
      }
      while (writeRow >= 0) {
        nextGrid[writeRow * GEM_COLS + col] = drawGem(params.rng);
        writeRow--;
      }
    }

    cascades.push({
      gridBefore,
      winningIndices,
      clusters,
      comboMultiplier,
      stepMultiplier,
      gridAfter: [...nextGrid],
    });
    grid = nextGrid;
  }

  const payout = totalMultiplier > 0 ? calculatePayout(params.wager, totalMultiplier) : 0;

  return {
    status: payout > 0 ? "won" : "lost",
    payout,
    multiplier: totalMultiplier,
    outcome: {
      initialGrid,
      finalGrid: grid,
      cascades,
      totalMultiplier,
      maxComboReached,
    },
  };
}

export const gemCascadeGameLogic: SingleStepGameLogic<GemCascadeConfig, GemCascadeOutcome> = {
  kind: "single-step",
  manifest: GEM_CASCADE_MANIFEST,
  validateConfig: validateGemCascadeConfig,
  resolve: resolveGemCascadeRound,
};

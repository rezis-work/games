import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { SLOTS_MANIFEST } from "./manifest.js";

export const SLOTS_REELS = 5;
export const SLOTS_ROWS = 3;

export type SlotSymbol =
  | "WILD"
  | "SCATTER"
  | "SEVEN"
  | "DIAMOND"
  | "BAR"
  | "BELL"
  | "CHERRY"
  | "LEMON";

export const ALL_SLOT_SYMBOLS: readonly SlotSymbol[] = [
  "WILD",
  "SCATTER",
  "SEVEN",
  "DIAMOND",
  "BAR",
  "BELL",
  "CHERRY",
  "LEMON",
];

/** 20 fixed paylines expressed as row index (0=top, 1=mid, 2=bot) for each of the 5 reels */
export const SLOT_PAYLINES: readonly (readonly [number, number, number, number, number])[] = [
  [1, 1, 1, 1, 1], // 1: Middle
  [0, 0, 0, 0, 0], // 2: Top
  [2, 2, 2, 2, 2], // 3: Bottom
  [0, 1, 2, 1, 0], // 4: V
  [2, 1, 0, 1, 2], // 5: Inverted V
  [0, 0, 1, 0, 0], // 6: Top dip
  [2, 2, 1, 2, 2], // 7: Bottom bump
  [1, 0, 0, 0, 1], // 8: Arch
  [1, 2, 2, 2, 1], // 9: Bowl
  [0, 1, 1, 1, 0], // 10: Shallow V
  [2, 1, 1, 1, 2], // 11: Shallow Peak
  [1, 0, 1, 0, 1], // 12: Zigzag up
  [1, 2, 1, 2, 1], // 13: Zigzag down
  [0, 1, 0, 1, 0], // 14: Top wave
  [2, 1, 2, 1, 2], // 15: Bottom wave
  [0, 0, 1, 2, 2], // 16: Descending step
  [2, 2, 1, 0, 0], // 17: Ascending step
  [1, 1, 0, 1, 1], // 18: Center peak
  [1, 1, 2, 1, 1], // 19: Center dip
  [0, 2, 0, 2, 0], // 20: Lightning
];

/**
 * 5 balanced 40-stop virtual reel strips.
 * Distribution per reel: 2 WILD, 2 SCATTER, 3 SEVEN, 4 DIAMOND, 5 BAR, 6 BELL, 9 CHERRY, 9 LEMON.
 * Scatters are spaced >= 18 stops apart so a single 3-row reel window never shows duplicate scatters.
 */
const BASE_STRIP: readonly SlotSymbol[] = [
  "CHERRY",
  "LEMON",
  "BELL",
  "SEVEN",
  "LEMON",
  "BAR",
  "CHERRY",
  "DIAMOND",
  "LEMON",
  "SCATTER",
  "CHERRY",
  "BELL",
  "LEMON",
  "WILD",
  "BAR",
  "CHERRY",
  "DIAMOND",
  "LEMON",
  "BELL",
  "SEVEN",
  "CHERRY",
  "LEMON",
  "BAR",
  "CHERRY",
  "BELL",
  "DIAMOND",
  "LEMON",
  "CHERRY",
  "BAR",
  "SCATTER",
  "LEMON",
  "BELL",
  "CHERRY",
  "WILD",
  "SEVEN",
  "LEMON",
  "DIAMOND",
  "CHERRY",
  "BAR",
  "BELL",
];

function rotateStrip(strip: readonly SlotSymbol[], offset: number): readonly SlotSymbol[] {
  const n = strip.length;
  return strip.map((_, i) => strip[(i + offset) % n]!);
}

export const SLOT_REEL_STRIPS: readonly (readonly SlotSymbol[])[] = [
  rotateStrip(BASE_STRIP, 0),
  rotateStrip(BASE_STRIP, 7),
  rotateStrip(BASE_STRIP, 15),
  rotateStrip(BASE_STRIP, 23),
  rotateStrip(BASE_STRIP, 31),
];

/**
 * Line payouts as multiples of LINE BET (totalBet / 20) for 3, 4, or 5 matching symbols left-to-right.
 */
export const SLOT_LINE_PAYTABLE: Record<
  Exclude<SlotSymbol, "SCATTER">,
  readonly [number, number, number]
> = {
  WILD: [50, 190, 1000],
  SEVEN: [32, 115, 500],
  DIAMOND: [20, 70, 280],
  BAR: [13, 44, 165],
  BELL: [9, 28, 108],
  CHERRY: [5, 16, 54],
  LEMON: [4, 13, 45],
};

/** Scatter payouts as multiples of TOTAL BET for 3, 4, or 5 scatters anywhere on the 5×3 grid */
export const SLOT_SCATTER_PAYTABLE: Record<3 | 4 | 5, number> = {
  3: 3,
  4: 15,
  5: 80,
};

export interface SlotsConfig {
  /** Number of active paylines (fixed 20) */
  readonly lines: 20;
}

export interface WinningLine {
  readonly lineIndex: number;
  readonly symbol: Exclude<SlotSymbol, "SCATTER">;
  readonly count: 3 | 4 | 5;
  readonly lineMultiplier: number;
  readonly totalBetMultiplier: number;
  readonly cells: readonly (readonly [number, number])[];
}

export interface SlotsOutcome {
  /** 5 reels × 3 rows grid: grid[reel][row] */
  readonly grid: readonly (readonly SlotSymbol[])[];
  readonly stopIndices: readonly number[];
  readonly winningLines: readonly WinningLine[];
  readonly scatterCount: number;
  readonly scatterCells: readonly (readonly [number, number])[];
  readonly scatterMultiplier: number;
  readonly totalMultiplier: number;
  readonly won: boolean;
}

export function validateSlotsConfig(raw: unknown): SlotsConfig {
  if (raw === undefined || raw === null) {
    return { lines: 20 };
  }
  if (typeof raw !== "object") {
    throw new Error("Slots config must be an object");
  }
  const lines = (raw as Record<string, unknown>).lines ?? 20;
  if (lines !== 20) {
    throw new Error("Neon Vault Slots uses 20 fixed paylines");
  }
  return { lines: 20 };
}

function evaluatePayline(
  grid: readonly (readonly SlotSymbol[])[],
  lineIndex: number,
  pattern: readonly [number, number, number, number, number],
): WinningLine | null {
  const symbols: SlotSymbol[] = [
    grid[0]![pattern[0]]!,
    grid[1]![pattern[1]]!,
    grid[2]![pattern[2]]!,
    grid[3]![pattern[3]]!,
    grid[4]![pattern[4]]!,
  ];

  // Option A: pure leading WILDs
  let wildCount = 0;
  while (wildCount < 5 && symbols[wildCount] === "WILD") {
    wildCount += 1;
  }

  let bestSymbol: Exclude<SlotSymbol, "SCATTER"> | null = null;
  let bestCount = 0;
  let bestLineMult = 0;

  if (wildCount >= 3) {
    bestSymbol = "WILD";
    bestCount = wildCount;
    bestLineMult = SLOT_LINE_PAYTABLE.WILD[wildCount - 3]!;
  }

  // Option B: first non-WILD symbol substituted by leading/subsequent WILDs
  const firstNonWild = symbols.find((s) => s !== "WILD");
  if (firstNonWild && firstNonWild !== "SCATTER") {
    let matchCount = 0;
    for (let r = 0; r < 5; r++) {
      const sym = symbols[r]!;
      if (sym === firstNonWild || sym === "WILD") {
        matchCount += 1;
      } else {
        break;
      }
    }
    if (matchCount >= 3) {
      const candidateMult = SLOT_LINE_PAYTABLE[firstNonWild][matchCount - 3]!;
      if (candidateMult > bestLineMult) {
        bestSymbol = firstNonWild;
        bestCount = matchCount;
        bestLineMult = candidateMult;
      }
    }
  }

  if (!bestSymbol || bestCount < 3 || bestLineMult <= 0) {
    return null;
  }

  const cells: Array<readonly [number, number]> = [];
  for (let r = 0; r < bestCount; r++) {
    cells.push([r, pattern[r]!]);
  }

  return {
    lineIndex,
    symbol: bestSymbol,
    count: bestCount as 3 | 4 | 5,
    lineMultiplier: bestLineMult,
    totalBetMultiplier: bestLineMult / SLOT_PAYLINES.length,
    cells,
  };
}

export function evaluateSlotGrid(
  grid: readonly (readonly SlotSymbol[])[],
  stopIndices: readonly number[],
): SlotsOutcome {
  const winningLines: WinningLine[] = [];
  let lineTotalMult = 0;

  for (let i = 0; i < SLOT_PAYLINES.length; i++) {
    const win = evaluatePayline(grid, i, SLOT_PAYLINES[i]!);
    if (win) {
      winningLines.push(win);
      lineTotalMult += win.totalBetMultiplier;
    }
  }

  const scatterCells: Array<readonly [number, number]> = [];
  for (let r = 0; r < SLOTS_REELS; r++) {
    for (let row = 0; row < SLOTS_ROWS; row++) {
      if (grid[r]![row] === "SCATTER") {
        scatterCells.push([r, row]);
      }
    }
  }

  const scatterCount = scatterCells.length;
  const scatterMultiplier =
    scatterCount >= 5
      ? SLOT_SCATTER_PAYTABLE[5]
      : scatterCount === 4
        ? SLOT_SCATTER_PAYTABLE[4]
        : scatterCount === 3
          ? SLOT_SCATTER_PAYTABLE[3]
          : 0;

  const totalMultiplier = Math.round((lineTotalMult + scatterMultiplier) * 10000) / 10000;

  return {
    grid,
    stopIndices,
    winningLines,
    scatterCount,
    scatterCells,
    scatterMultiplier,
    totalMultiplier,
    won: totalMultiplier > 0,
  };
}

export function resolveSlotsRound(params: {
  wager: MinorUnits;
  config: SlotsConfig;
  rng: RngSource;
}): SingleStepResult<SlotsOutcome> {
  assertValidWager(params.wager, SLOTS_MANIFEST.minBet, SLOTS_MANIFEST.maxBet);
  validateSlotsConfig(params.config);

  const stopIndices: number[] = [];
  const grid: SlotSymbol[][] = [];

  for (let r = 0; r < SLOTS_REELS; r++) {
    const strip = SLOT_REEL_STRIPS[r]!;
    const stop = params.rng.nextInt(strip.length);
    stopIndices.push(stop);
    grid.push([
      strip[stop % strip.length]!,
      strip[(stop + 1) % strip.length]!,
      strip[(stop + 2) % strip.length]!,
    ]);
  }

  const outcome = evaluateSlotGrid(grid, stopIndices);
  const payout = calculatePayout(params.wager, outcome.totalMultiplier);

  return {
    status: payout > 0 ? "won" : "lost",
    payout,
    multiplier: outcome.totalMultiplier,
    outcome,
  };
}

export const slotsGameLogic: SingleStepGameLogic<SlotsConfig, SlotsOutcome> = {
  kind: "single-step",
  manifest: SLOTS_MANIFEST,
  validateConfig: validateSlotsConfig,
  resolve: resolveSlotsRound,
};

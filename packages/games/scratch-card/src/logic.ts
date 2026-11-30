import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { SCRATCH_CARD_MANIFEST } from "./manifest.js";

export type ScratchSymbolId = "coin" | "clover" | "bell" | "diamond" | "crown" | "jackpot";

export interface ScratchSymbolDef {
  readonly id: ScratchSymbolId;
  readonly label: string;
  readonly glyph: string;
  readonly multiplier: number;
  readonly weight: number; // out of 100,000
  readonly bg: number;
  readonly accent: number;
}

export const SCRATCH_TOTAL_WEIGHT = 100_000;

export const SCRATCH_SYMBOLS: readonly ScratchSymbolDef[] = [
  {
    id: "coin",
    label: "1x",
    glyph: "🪙",
    multiplier: 1,
    weight: 34_000,
    bg: 0x1e293b,
    accent: 0x94a3b8,
  },
  {
    id: "clover",
    label: "2x",
    glyph: "🍀",
    multiplier: 2,
    weight: 15_000,
    bg: 0x064e3b,
    accent: 0x34d399,
  },
  {
    id: "bell",
    label: "5x",
    glyph: "🔔",
    multiplier: 5,
    weight: 2_600,
    bg: 0x1e3a8a,
    accent: 0x60a5fa,
  },
  {
    id: "diamond",
    label: "15x",
    glyph: "💎",
    multiplier: 15,
    weight: 600,
    bg: 0x4c1d95,
    accent: 0xc084fc,
  },
  {
    id: "crown",
    label: "50x",
    glyph: "👑",
    multiplier: 50,
    weight: 120,
    bg: 0x7c2d12,
    accent: 0xfb923c,
  },
  {
    id: "jackpot",
    label: "500x",
    glyph: "777",
    multiplier: 500,
    weight: 10,
    bg: 0x713f12,
    accent: 0xfde047,
  },
];

export const SCRATCH_SYMBOL_MAP: Record<ScratchSymbolId, ScratchSymbolDef> = {
  coin: SCRATCH_SYMBOLS[0]!,
  clover: SCRATCH_SYMBOLS[1]!,
  bell: SCRATCH_SYMBOLS[2]!,
  diamond: SCRATCH_SYMBOLS[3]!,
  crown: SCRATCH_SYMBOLS[4]!,
  jackpot: SCRATCH_SYMBOLS[5]!,
};

export interface ScratchCardConfig {
  readonly ticket?: "gold";
}

export interface ScratchCardOutcome {
  readonly cells: readonly ScratchSymbolId[]; // length 9 (3x3)
  readonly winningSymbol: ScratchSymbolId | null;
  readonly winningIndices: readonly number[];
  readonly multiplier: number;
  readonly won: boolean;
}

export function calculateScratchCardRtp(): number {
  let ev = 0;
  for (const sym of SCRATCH_SYMBOLS) {
    ev += sym.weight * sym.multiplier;
  }
  return ev / SCRATCH_TOTAL_WEIGHT;
}

export function validateScratchCardConfig(raw: unknown): ScratchCardConfig {
  if (raw === undefined || raw === null) {
    return { ticket: "gold" };
  }
  if (typeof raw !== "object") {
    throw new Error("Scratch Card config must be an object");
  }
  const ticket = (raw as Record<string, unknown>).ticket;
  if (ticket !== undefined && ticket !== "gold") {
    throw new Error("ticket must be 'gold'");
  }
  return { ticket: "gold" };
}

function shuffleWithRng<T>(items: T[], rng: RngSource): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

export function resolveScratchCardRound(params: {
  wager: MinorUnits;
  config: ScratchCardConfig;
  rng: RngSource;
}): SingleStepResult<ScratchCardOutcome> {
  assertValidWager(params.wager, SCRATCH_CARD_MANIFEST.minBet, SCRATCH_CARD_MANIFEST.maxBet);
  validateScratchCardConfig(params.config);

  const roll = params.rng.nextInt(SCRATCH_TOTAL_WEIGHT);
  let acc = 0;
  let winner: ScratchSymbolDef | null = null;
  for (const sym of SCRATCH_SYMBOLS) {
    acc += sym.weight;
    if (roll < acc) {
      winner = sym;
      break;
    }
  }

  let cells: ScratchSymbolId[];
  if (winner) {
    // Place 3 copies of winner + 6 non-winning fillers (max 2 of any other symbol)
    const otherPool: ScratchSymbolId[] = [];
    for (const sym of SCRATCH_SYMBOLS) {
      if (sym.id !== winner.id) {
        otherPool.push(sym.id, sym.id);
      }
    }
    const fillers = shuffleWithRng(otherPool, params.rng).slice(0, 6);
    cells = shuffleWithRng([winner.id, winner.id, winner.id, ...fillers], params.rng);
  } else {
    // Loss: pool has 2 copies of each of the 6 symbols (12 total), pick 9 => guaranteed no 3-of-a-kind
    const lossPool: ScratchSymbolId[] = [];
    for (const sym of SCRATCH_SYMBOLS) {
      lossPool.push(sym.id, sym.id);
    }
    cells = shuffleWithRng(lossPool, params.rng).slice(0, 9);
  }

  const winningIndices: number[] = [];
  if (winner) {
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] === winner.id) {
        winningIndices.push(i);
      }
    }
  }

  const multiplier = winner ? winner.multiplier : 0;
  const payout = winner ? calculatePayout(params.wager, multiplier) : 0;

  return {
    status: winner ? "won" : "lost",
    payout,
    multiplier,
    outcome: {
      cells,
      winningSymbol: winner ? winner.id : null,
      winningIndices,
      multiplier,
      won: winner !== null,
    },
  };
}

export const scratchCardGameLogic: SingleStepGameLogic<ScratchCardConfig, ScratchCardOutcome> = {
  kind: "single-step",
  manifest: SCRATCH_CARD_MANIFEST,
  validateConfig: validateScratchCardConfig,
  resolve: resolveScratchCardRound,
};

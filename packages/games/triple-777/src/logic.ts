import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { TRIPLE_777_MANIFEST } from "./manifest.js";

export type RetroSymbolId =
  | "cherry"
  | "bar1"
  | "bar2"
  | "bar3"
  | "seven_blue"
  | "seven_red"
  | "seven_gold"
  | "wild_2x"
  | "wild_3x"
  | "wild_5x";

export interface RetroSymbolDef {
  readonly id: RetroSymbolId;
  readonly label: string;
  readonly color: number;
  readonly bg: number;
  readonly wildMultiplier: number; // 0 if non-wild, else 2 | 3 | 5
}

export const RETRO_SYMBOLS: Record<RetroSymbolId, RetroSymbolDef> = {
  cherry: { id: "cherry", label: "🍒", color: 0xfb7185, bg: 0x3b0a1a, wildMultiplier: 0 },
  bar1: { id: "bar1", label: "BAR", color: 0xcbd5e1, bg: 0x1e293b, wildMultiplier: 0 },
  bar2: { id: "bar2", label: "2BAR", color: 0x38bdf8, bg: 0x0c2d48, wildMultiplier: 0 },
  bar3: { id: "bar3", label: "3BAR", color: 0x34d399, bg: 0x06382b, wildMultiplier: 0 },
  seven_blue: { id: "seven_blue", label: "7", color: 0x60a5fa, bg: 0x172554, wildMultiplier: 0 },
  seven_red: { id: "seven_red", label: "77", color: 0xf43f5e, bg: 0x450a1a, wildMultiplier: 0 },
  seven_gold: { id: "seven_gold", label: "777", color: 0xfde047, bg: 0x451a03, wildMultiplier: 0 },
  wild_2x: { id: "wild_2x", label: "2× WILD", color: 0x22d3ee, bg: 0x083344, wildMultiplier: 2 },
  wild_3x: { id: "wild_3x", label: "3× WILD", color: 0xe879f9, bg: 0x3b0764, wildMultiplier: 3 },
  wild_5x: { id: "wild_5x", label: "5× WILD", color: 0xfacc15, bg: 0x422006, wildMultiplier: 5 },
};

/** 5 classic 3x3 paylines: each entry is [rowOnReel0, rowOnReel1, rowOnReel2] */
export const RETRO_PAYLINES: readonly (readonly [number, number, number])[] = [
  [1, 1, 1], // Line 1: Middle
  [0, 0, 0], // Line 2: Top
  [2, 2, 2], // Line 3: Bottom
  [0, 1, 2], // Line 4: Diagonal down
  [2, 1, 0], // Line 5: Diagonal up
];

/** 48-stop virtual circular reel strips for exact 48^3 = 110,592 state math */
export const RETRO_REEL_STRIPS: readonly (readonly RetroSymbolId[])[] = [
  [
    "cherry",
    "bar1",
    "bar2",
    "cherry",
    "seven_blue",
    "bar1",
    "cherry",
    "bar3",
    "wild_2x",
    "bar1",
    "cherry",
    "bar2",
    "seven_red",
    "cherry",
    "bar1",
    "seven_blue",
    "bar2",
    "cherry",
    "bar3",
    "bar1",
    "seven_gold",
    "cherry",
    "bar2",
    "wild_3x",
    "bar1",
    "cherry",
    "seven_blue",
    "bar3",
    "bar2",
    "seven_red",
    "cherry",
    "bar1",
    "cherry",
    "seven_blue",
    "bar2",
    "cherry",
    "bar3",
    "seven_gold",
    "bar1",
    "seven_red",
    "cherry",
    "bar2",
    "seven_blue",
    "bar3",
    "bar1",
    "seven_red",
    "seven_gold",
    "wild_5x",
  ],
  [
    "bar1",
    "cherry",
    "bar2",
    "seven_blue",
    "cherry",
    "bar1",
    "bar3",
    "cherry",
    "bar2",
    "wild_2x",
    "bar1",
    "cherry",
    "seven_red",
    "bar2",
    "cherry",
    "bar1",
    "seven_blue",
    "bar3",
    "cherry",
    "bar1",
    "seven_gold",
    "bar2",
    "cherry",
    "bar1",
    "wild_3x",
    "seven_blue",
    "cherry",
    "bar3",
    "bar2",
    "seven_red",
    "bar1",
    "cherry",
    "seven_blue",
    "cherry",
    "bar2",
    "cherry",
    "bar3",
    "bar1",
    "seven_gold",
    "seven_red",
    "cherry",
    "bar2",
    "bar1",
    "seven_blue",
    "bar3",
    "seven_red",
    "seven_gold",
    "wild_5x",
  ],
  [
    "bar2",
    "cherry",
    "bar1",
    "cherry",
    "seven_blue",
    "bar2",
    "bar1",
    "cherry",
    "bar3",
    "bar1",
    "wild_2x",
    "cherry",
    "bar2",
    "seven_red",
    "bar1",
    "cherry",
    "seven_blue",
    "bar2",
    "bar3",
    "cherry",
    "bar1",
    "seven_gold",
    "cherry",
    "bar2",
    "bar1",
    "wild_3x",
    "cherry",
    "seven_blue",
    "bar3",
    "seven_red",
    "bar2",
    "cherry",
    "bar1",
    "seven_blue",
    "bar1",
    "cherry",
    "bar2",
    "bar3",
    "seven_gold",
    "bar1",
    "seven_red",
    "cherry",
    "seven_blue",
    "bar3",
    "bar1",
    "seven_red",
    "seven_gold",
    "wild_5x",
  ],
];

export const RETRO_MAX_MULTIPLIER = 2_500;

export interface Triple777Config {
  readonly turbo?: boolean;
}

export interface RetroLineWin {
  readonly lineIndex: number;
  readonly symbols: readonly [RetroSymbolId, RetroSymbolId, RetroSymbolId];
  readonly label: string;
  readonly wildMultiplier: number;
  readonly multiplier: number;
}

export interface Triple777Outcome {
  readonly stops: readonly [number, number, number];
  /** 3 columns x 3 rows: reels[col][row] */
  readonly reels: readonly (readonly [RetroSymbolId, RetroSymbolId, RetroSymbolId])[];
  readonly lineWins: readonly RetroLineWin[];
  readonly totalMultiplier: number;
}

const BASE_PAYS: Record<Exclude<RetroSymbolId, "wild_2x" | "wild_3x" | "wild_5x">, number> = {
  cherry: 0.15,
  bar1: 0.22,
  bar2: 0.32,
  bar3: 0.54,
  seven_blue: 0.98,
  seven_red: 1.95,
  seven_gold: 4.8,
};

function isWild(s: RetroSymbolId): boolean {
  return RETRO_SYMBOLS[s].wildMultiplier > 0;
}

function isSeven(s: RetroSymbolId): boolean {
  return s === "seven_blue" || s === "seven_red" || s === "seven_gold";
}

export function evaluateRetroLine(
  lineIndex: number,
  line: readonly [RetroSymbolId, RetroSymbolId, RetroSymbolId],
): RetroLineWin | null {
  const wilds = line.filter(isWild);
  const nonWilds = line.filter((s) => !isWild(s)) as Exclude<
    RetroSymbolId,
    "wild_2x" | "wild_3x" | "wild_5x"
  >[];

  // All 3 Wilds
  if (wilds.length === 3) {
    if (line[0] === "wild_5x" && line[1] === "wild_5x" && line[2] === "wild_5x") {
      return {
        lineIndex,
        symbols: line,
        label: "TRIPLE 5× WILD JACKPOT",
        wildMultiplier: 125,
        multiplier: 2500,
      };
    }
    if (line[0] === "wild_3x" && line[1] === "wild_3x" && line[2] === "wild_3x") {
      return {
        lineIndex,
        symbols: line,
        label: "TRIPLE 3× WILD",
        wildMultiplier: 27,
        multiplier: 120,
      };
    }
    if (line[0] === "wild_2x" && line[1] === "wild_2x" && line[2] === "wild_2x") {
      return {
        lineIndex,
        symbols: line,
        label: "TRIPLE 2× WILD",
        wildMultiplier: 8,
        multiplier: 40,
      };
    }
    return {
      lineIndex,
      symbols: line,
      label: "ANY 3 WILDS",
      wildMultiplier:
        RETRO_SYMBOLS[line[0]].wildMultiplier *
        RETRO_SYMBOLS[line[1]].wildMultiplier *
        RETRO_SYMBOLS[line[2]].wildMultiplier,
      multiplier: 25,
    };
  }

  let wildMult = 1;
  for (const w of wilds) {
    wildMult *= RETRO_SYMBOLS[w].wildMultiplier;
  }

  // Exact 3-of-a-kind (with wild substitution)
  const first = nonWilds[0]!;
  if (nonWilds.every((s) => s === first)) {
    const mult = Math.round(BASE_PAYS[first] * wildMult * 100) / 100;
    return {
      lineIndex,
      symbols: line,
      label: `${RETRO_SYMBOLS[first].label} ×3${wildMult > 1 ? ` (${wildMult}× WILD)` : ""}`,
      wildMultiplier: wildMult,
      multiplier: mult,
    };
  }

  // Any 3 Sevens (mixed 7 / 77 / 777 + wilds)
  if (nonWilds.every(isSeven)) {
    const mult = Math.round(0.33 * wildMult * 100) / 100;
    return {
      lineIndex,
      symbols: line,
      label: `ANY 7s${wildMult > 1 ? ` (${wildMult}× WILD)` : ""}`,
      wildMultiplier: wildMult,
      multiplier: mult,
    };
  }

  return null;
}

export function getWindowForStops(
  stops: readonly [number, number, number],
): [
  [RetroSymbolId, RetroSymbolId, RetroSymbolId],
  [RetroSymbolId, RetroSymbolId, RetroSymbolId],
  [RetroSymbolId, RetroSymbolId, RetroSymbolId],
] {
  const reels: [
    [RetroSymbolId, RetroSymbolId, RetroSymbolId],
    [RetroSymbolId, RetroSymbolId, RetroSymbolId],
    [RetroSymbolId, RetroSymbolId, RetroSymbolId],
  ] = [
    ["cherry", "cherry", "cherry"],
    ["cherry", "cherry", "cherry"],
    ["cherry", "cherry", "cherry"],
  ];

  for (let col = 0; col < 3; col++) {
    const strip = RETRO_REEL_STRIPS[col]!;
    const len = strip.length;
    const mid = stops[col]!;
    const top = (mid - 1 + len) % len;
    const bot = (mid + 1) % len;
    reels[col] = [strip[top]!, strip[mid]!, strip[bot]!];
  }
  return reels;
}

export function evaluateStops(stops: readonly [number, number, number]): Triple777Outcome {
  const reels = getWindowForStops(stops);
  const lineWins: RetroLineWin[] = [];
  let totalMultiplier = 0;

  for (let i = 0; i < RETRO_PAYLINES.length; i++) {
    const [r0, r1, r2] = RETRO_PAYLINES[i]!;
    const line: [RetroSymbolId, RetroSymbolId, RetroSymbolId] = [
      reels[0][r0]!,
      reels[1][r1]!,
      reels[2][r2]!,
    ];
    const win = evaluateRetroLine(i, line);
    if (win) {
      lineWins.push(win);
      totalMultiplier += win.multiplier;
    }
  }

  totalMultiplier = Math.min(RETRO_MAX_MULTIPLIER, Math.round(totalMultiplier * 100) / 100);
  return { stops, reels, lineWins, totalMultiplier };
}

export function calculateExactTriple777Rtp(): number {
  const n0 = RETRO_REEL_STRIPS[0]!.length;
  const n1 = RETRO_REEL_STRIPS[1]!.length;
  const n2 = RETRO_REEL_STRIPS[2]!.length;
  let sum = 0;
  for (let s0 = 0; s0 < n0; s0++) {
    for (let s1 = 0; s1 < n1; s1++) {
      for (let s2 = 0; s2 < n2; s2++) {
        sum += evaluateStops([s0, s1, s2]).totalMultiplier;
      }
    }
  }
  return sum / (n0 * n1 * n2);
}

export function validateTriple777Config(raw: unknown): Triple777Config {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object") {
    throw new Error("Triple 777 config must be an object");
  }
  const turbo = (raw as Record<string, unknown>).turbo;
  if (turbo !== undefined && typeof turbo !== "boolean") {
    throw new Error("turbo must be a boolean");
  }
  return turbo !== undefined ? { turbo } : {};
}

export function resolveTriple777Round(params: {
  wager: MinorUnits;
  config: Triple777Config;
  rng: RngSource;
}): SingleStepResult<Triple777Outcome> {
  assertValidWager(params.wager, TRIPLE_777_MANIFEST.minBet, TRIPLE_777_MANIFEST.maxBet);
  validateTriple777Config(params.config);

  const stops: [number, number, number] = [
    params.rng.nextInt(RETRO_REEL_STRIPS[0]!.length),
    params.rng.nextInt(RETRO_REEL_STRIPS[1]!.length),
    params.rng.nextInt(RETRO_REEL_STRIPS[2]!.length),
  ];
  const outcome = evaluateStops(stops);
  const payout =
    outcome.totalMultiplier > 0 ? calculatePayout(params.wager, outcome.totalMultiplier) : 0;

  return {
    status: payout > 0 ? "won" : "lost",
    payout,
    multiplier: outcome.totalMultiplier,
    outcome,
  };
}

export const triple777GameLogic: SingleStepGameLogic<Triple777Config, Triple777Outcome> = {
  kind: "single-step",
  manifest: TRIPLE_777_MANIFEST,
  validateConfig: validateTriple777Config,
  resolve: resolveTriple777Round,
};

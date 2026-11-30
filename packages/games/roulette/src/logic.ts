import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertMinorUnits,
  assertValidWager,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { ROULETTE_MANIFEST } from "./manifest.js";

/** Authentic clockwise European single-zero wheel order (37 pockets) */
export const EUROPEAN_WHEEL_ORDER: readonly number[] = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14,
  31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];

export const ROULETTE_RED_NUMBERS = new Set<number>([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

export type RouletteColor = "green" | "red" | "black";

export function getRouletteColor(pocket: number): RouletteColor {
  if (pocket === 0) return "green";
  return ROULETTE_RED_NUMBERS.has(pocket) ? "red" : "black";
}

export type RouletteBetType =
  | "straight"
  | "split"
  | "street"
  | "corner"
  | "dozen1"
  | "dozen2"
  | "dozen3"
  | "col1"
  | "col2"
  | "col3"
  | "red"
  | "black"
  | "even"
  | "odd"
  | "low"
  | "high";

export interface RouletteBet {
  readonly type: RouletteBetType;
  /** Required for straight (1), split (2), street (3), corner (4) */
  readonly numbers?: readonly number[];
  readonly amount: MinorUnits;
}

export interface RouletteConfig {
  readonly bets: readonly RouletteBet[];
}

export interface RouletteSettledBet {
  readonly type: RouletteBetType;
  readonly numbers: readonly number[];
  readonly amount: MinorUnits;
  readonly won: boolean;
  readonly multiplier: number;
  readonly payout: MinorUnits;
}

export interface RouletteOutcome {
  readonly pocket: number;
  readonly wheelIndex: number;
  readonly color: RouletteColor;
  readonly totalWager: MinorUnits;
  readonly totalPayout: MinorUnits;
  readonly settledBets: readonly RouletteSettledBet[];
  readonly won: boolean;
}

const INSIDE_EXPECTED_COUNT: Partial<Record<RouletteBetType, number>> = {
  straight: 1,
  split: 2,
  street: 3,
  corner: 4,
};

export function getCoveredNumbers(bet: RouletteBet): readonly number[] {
  switch (bet.type) {
    case "straight":
    case "split":
    case "street":
    case "corner":
      return bet.numbers ?? [];
    case "dozen1":
      return Array.from({ length: 12 }, (_, i) => i + 1);
    case "dozen2":
      return Array.from({ length: 12 }, (_, i) => i + 13);
    case "dozen3":
      return Array.from({ length: 12 }, (_, i) => i + 25);
    case "col1":
      return Array.from({ length: 12 }, (_, i) => i * 3 + 1);
    case "col2":
      return Array.from({ length: 12 }, (_, i) => i * 3 + 2);
    case "col3":
      return Array.from({ length: 12 }, (_, i) => i * 3 + 3);
    case "red":
      return Array.from(ROULETTE_RED_NUMBERS);
    case "black":
      return Array.from({ length: 36 }, (_, i) => i + 1).filter(
        (n) => !ROULETTE_RED_NUMBERS.has(n),
      );
    case "even":
      return Array.from({ length: 18 }, (_, i) => (i + 1) * 2);
    case "odd":
      return Array.from({ length: 18 }, (_, i) => i * 2 + 1);
    case "low":
      return Array.from({ length: 18 }, (_, i) => i + 1);
    case "high":
      return Array.from({ length: 18 }, (_, i) => i + 19);
  }
}

export function getBetMultiplier(type: RouletteBetType): number {
  switch (type) {
    case "straight":
      return 36;
    case "split":
      return 18;
    case "street":
      return 12;
    case "corner":
      return 9;
    case "dozen1":
    case "dozen2":
    case "dozen3":
    case "col1":
    case "col2":
    case "col3":
      return 3;
    case "red":
    case "black":
    case "even":
    case "odd":
    case "low":
    case "high":
      return 2;
  }
}

const VALID_TYPES = new Set<string>([
  "straight",
  "split",
  "street",
  "corner",
  "dozen1",
  "dozen2",
  "dozen3",
  "col1",
  "col2",
  "col3",
  "red",
  "black",
  "even",
  "odd",
  "low",
  "high",
]);

export function validateRouletteConfig(raw: unknown): RouletteConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Roulette config must be an object");
  }
  const betsRaw = (raw as Record<string, unknown>).bets;
  if (!Array.isArray(betsRaw) || betsRaw.length === 0 || betsRaw.length > 50) {
    throw new Error("Roulette requires between 1 and 50 placed bets");
  }

  const bets: RouletteBet[] = [];
  for (const item of betsRaw) {
    if (typeof item !== "object" || item === null) {
      throw new Error("Each roulette bet must be an object");
    }
    const obj = item as Record<string, unknown>;
    const type = obj.type;
    if (typeof type !== "string" || !VALID_TYPES.has(type)) {
      throw new Error(`Invalid roulette bet type: ${String(type)}`);
    }
    const amount = assertMinorUnits(obj.amount as number, "bet amount");
    if (amount <= 0) {
      throw new Error("Each roulette bet amount must be > 0");
    }

    const expectedLen = INSIDE_EXPECTED_COUNT[type as RouletteBetType];
    if (expectedLen !== undefined) {
      const nums = obj.numbers;
      if (!Array.isArray(nums) || nums.length !== expectedLen) {
        throw new Error(`Roulette "${type}" bet requires exactly ${expectedLen} numbers`);
      }
      const seen = new Set<number>();
      for (const n of nums) {
        if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 36 || seen.has(n)) {
          throw new Error(`Invalid number in roulette "${type}" bet`);
        }
        seen.add(n);
      }
      bets.push({
        type: type as RouletteBetType,
        numbers: [...nums].sort((a, b) => a - b),
        amount,
      });
    } else {
      bets.push({ type: type as RouletteBetType, amount });
    }
  }

  return { bets };
}

export function resolveRouletteRound(params: {
  wager: MinorUnits;
  config: RouletteConfig;
  rng: RngSource;
}): SingleStepResult<RouletteOutcome> {
  assertValidWager(params.wager, ROULETTE_MANIFEST.minBet, ROULETTE_MANIFEST.maxBet);
  const config = validateRouletteConfig(params.config);

  const totalWager = config.bets.reduce((sum, b) => sum + b.amount, 0);
  if (totalWager !== params.wager) {
    throw new Error(
      `Sum of roulette bets (${totalWager}) must equal total wager (${params.wager})`,
    );
  }

  const wheelIndex = params.rng.nextInt(EUROPEAN_WHEEL_ORDER.length);
  const pocket = EUROPEAN_WHEEL_ORDER[wheelIndex]!;
  const color = getRouletteColor(pocket);

  let totalPayout = 0;
  const settledBets: RouletteSettledBet[] = config.bets.map((bet) => {
    const covered = getCoveredNumbers(bet);
    const won = covered.includes(pocket);
    const mult = getBetMultiplier(bet.type);
    const payout = won ? bet.amount * mult : 0;
    totalPayout += payout;
    return {
      type: bet.type,
      numbers: covered,
      amount: bet.amount,
      won,
      multiplier: won ? mult : 0,
      payout,
    };
  });

  const effectiveMultiplier = Math.round((totalPayout / totalWager) * 10000) / 10000;

  return {
    status: totalPayout > 0 ? "won" : "lost",
    payout: totalPayout,
    multiplier: effectiveMultiplier,
    outcome: {
      pocket,
      wheelIndex,
      color,
      totalWager,
      totalPayout,
      settledBets,
      won: totalPayout > 0,
    },
  };
}

export const rouletteGameLogic: SingleStepGameLogic<RouletteConfig, RouletteOutcome> = {
  kind: "single-step",
  manifest: ROULETTE_MANIFEST,
  validateConfig: validateRouletteConfig,
  resolve: resolveRouletteRound,
};

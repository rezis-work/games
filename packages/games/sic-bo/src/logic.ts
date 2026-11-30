import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { SIC_BO_MANIFEST } from "./manifest.js";

export type SicBoBetType =
  | "small"
  | "big"
  | "any_triple"
  | "specific_triple"
  | "specific_double"
  | "total";

export interface SicBoBet {
  readonly type: SicBoBetType;
  readonly value?: number; // 1..6 for specific_triple/specific_double, 4..17 for total
  readonly amount: MinorUnits;
}

export interface SicBoConfig {
  readonly bets: readonly SicBoBet[];
}

export interface SicBoBetSettlement {
  readonly bet: SicBoBet;
  readonly won: boolean;
  readonly multiplier: number;
  readonly payout: MinorUnits;
}

export interface SicBoOutcome {
  readonly dice: readonly [number, number, number];
  readonly total: number;
  readonly isTriple: boolean;
  readonly category: "small" | "big" | "triple";
  readonly settlements: readonly SicBoBetSettlement[];
}

export const SIC_BO_TOTAL_MULTIPLIERS: Record<number, number> = {
  4: 61,
  5: 31,
  6: 19,
  7: 13,
  8: 9,
  9: 7,
  10: 7,
  11: 7,
  12: 7,
  13: 9,
  14: 13,
  15: 19,
  16: 31,
  17: 61,
};

export function getSicBoBetMultiplier(bet: Pick<SicBoBet, "type" | "value">): number {
  switch (bet.type) {
    case "small":
    case "big":
      return 2;
    case "any_triple":
      return 31;
    case "specific_triple":
      return 181;
    case "specific_double":
      return 11;
    case "total":
      return SIC_BO_TOTAL_MULTIPLIERS[bet.value ?? 0] ?? 0;
  }
}

export function validateSicBoConfig(raw: unknown): SicBoConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Sic Bo config must be an object");
  }
  const betsRaw = (raw as Record<string, unknown>).bets;
  if (!Array.isArray(betsRaw) || betsRaw.length === 0 || betsRaw.length > 30) {
    throw new Error("Sic Bo config.bets must be a non-empty array of up to 30 bets");
  }

  const bets: SicBoBet[] = [];
  for (const item of betsRaw) {
    if (typeof item !== "object" || item === null) {
      throw new Error("Each Sic Bo bet must be an object");
    }
    const obj = item as Record<string, unknown>;
    const type = obj.type as SicBoBetType;
    const amount = obj.amount;
    if (typeof amount !== "number" || !Number.isInteger(amount) || amount <= 0) {
      throw new Error("Each Sic Bo bet amount must be a positive integer");
    }

    if (type === "small" || type === "big" || type === "any_triple") {
      bets.push({ type, amount });
    } else if (type === "specific_triple" || type === "specific_double") {
      const val = obj.value;
      if (typeof val !== "number" || !Number.isInteger(val) || val < 1 || val > 6) {
        throw new Error(`${type} requires an integer value between 1 and 6`);
      }
      bets.push({ type, value: val, amount });
    } else if (type === "total") {
      const val = obj.value;
      if (typeof val !== "number" || !Number.isInteger(val) || val < 4 || val > 17) {
        throw new Error("total bet requires an integer value between 4 and 17");
      }
      bets.push({ type, value: val, amount });
    } else {
      throw new Error(`Unknown Sic Bo bet type: ${String(type)}`);
    }
  }

  return { bets };
}

export function evaluateSicBoBet(
  bet: SicBoBet,
  dice: readonly [number, number, number],
): SicBoBetSettlement {
  const total = dice[0] + dice[1] + dice[2];
  const isTriple = dice[0] === dice[1] && dice[1] === dice[2];
  let won = false;

  switch (bet.type) {
    case "small":
      won = !isTriple && total >= 4 && total <= 10;
      break;
    case "big":
      won = !isTriple && total >= 11 && total <= 17;
      break;
    case "any_triple":
      won = isTriple;
      break;
    case "specific_triple":
      won = isTriple && dice[0] === bet.value;
      break;
    case "specific_double": {
      const count = dice.filter((d) => d === bet.value).length;
      won = count >= 2;
      break;
    }
    case "total":
      won = total === bet.value;
      break;
  }

  const mult = won ? getSicBoBetMultiplier(bet) : 0;
  const payout = won ? calculatePayout(bet.amount, mult) : 0;
  return { bet, won, multiplier: mult, payout };
}

export function resolveSicBoRound(params: {
  wager: MinorUnits;
  config: SicBoConfig;
  rng: RngSource;
}): SingleStepResult<SicBoOutcome> {
  assertValidWager(params.wager, SIC_BO_MANIFEST.minBet, SIC_BO_MANIFEST.maxBet);
  const config = validateSicBoConfig(params.config);

  const sumBets = config.bets.reduce((sum, b) => sum + b.amount, 0);
  if (sumBets !== params.wager) {
    throw new Error(`Sum of Sic Bo bets (${sumBets}) must equal wager (${params.wager})`);
  }

  const dice: [number, number, number] = [
    params.rng.nextInt(6) + 1,
    params.rng.nextInt(6) + 1,
    params.rng.nextInt(6) + 1,
  ];
  const total = dice[0] + dice[1] + dice[2];
  const isTriple = dice[0] === dice[1] && dice[1] === dice[2];
  const category = isTriple ? "triple" : total <= 10 ? "small" : "big";

  const settlements = config.bets.map((bet) => evaluateSicBoBet(bet, dice));
  const totalPayout = settlements.reduce((sum, s) => sum + s.payout, 0);
  const multiplier = Math.round((totalPayout / params.wager) * 10_000) / 10_000;

  return {
    status: totalPayout > 0 ? "won" : "lost",
    payout: totalPayout,
    multiplier,
    outcome: {
      dice,
      total,
      isTriple,
      category,
      settlements,
    },
  };
}

export const sicBoGameLogic: SingleStepGameLogic<SicBoConfig, SicBoOutcome> = {
  kind: "single-step",
  manifest: SIC_BO_MANIFEST,
  validateConfig: validateSicBoConfig,
  resolve: resolveSicBoRound,
};

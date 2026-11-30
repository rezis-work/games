import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { DICE_MANIFEST } from "./manifest.js";

export type DiceDirection = "over" | "under";

export interface DiceConfig {
  /** Target threshold in [2, 98] (up to 2 decimal places) */
  readonly target: number;
  readonly direction: DiceDirection;
}

export interface DiceOutcome {
  /** Uniform roll in [0.00, 99.99] */
  readonly roll: number;
  readonly target: number;
  readonly direction: DiceDirection;
  readonly winChance: number;
  readonly multiplier: number;
  readonly won: boolean;
}

export const DICE_MIN_TARGET = 2;
export const DICE_MAX_TARGET = 98;
export const DICE_HOUSE_EDGE = 0.01;

export function calculateDiceWinChance(target: number, direction: DiceDirection): number {
  const clamped = Math.round(target * 100) / 100;
  const pct = direction === "under" ? clamped : 100 - clamped;
  return Math.round(pct * 100) / 10000;
}

export function calculateDiceMultiplier(target: number, direction: DiceDirection): number {
  const winChance = calculateDiceWinChance(target, direction);
  return Math.floor(((1 - DICE_HOUSE_EDGE) / winChance) * 10000) / 10000;
}

export function validateDiceConfig(raw: unknown): DiceConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Dice config must be an object");
  }
  const obj = raw as Record<string, unknown>;
  const direction = obj.direction;
  if (direction !== "over" && direction !== "under") {
    throw new Error('Dice direction must be "over" or "under"');
  }
  const target = obj.target;
  if (typeof target !== "number" || !Number.isFinite(target)) {
    throw new Error("Dice target must be a finite number");
  }
  const normalizedTarget = Math.round(target * 100) / 100;
  if (normalizedTarget < DICE_MIN_TARGET || normalizedTarget > DICE_MAX_TARGET) {
    throw new Error(`Dice target must be between ${DICE_MIN_TARGET} and ${DICE_MAX_TARGET}`);
  }
  return { target: normalizedTarget, direction };
}

export function resolveDiceRound(params: {
  wager: MinorUnits;
  config: DiceConfig;
  rng: RngSource;
}): SingleStepResult<DiceOutcome> {
  assertValidWager(params.wager, DICE_MANIFEST.minBet, DICE_MANIFEST.maxBet);
  const config = validateDiceConfig(params.config);

  // Unbiased discrete roll from 0 to 9999 -> 0.00 to 99.99
  const rollInt = params.rng.nextInt(10_000);
  const roll = rollInt / 100;
  const targetInt = Math.round(config.target * 100);

  const won = config.direction === "under" ? rollInt < targetInt : rollInt >= targetInt;
  const winChance = calculateDiceWinChance(config.target, config.direction);
  const multiplier = calculateDiceMultiplier(config.target, config.direction);
  const payout = won ? calculatePayout(params.wager, multiplier) : 0;

  return {
    status: won ? "won" : "lost",
    payout,
    multiplier: won ? multiplier : 0,
    outcome: {
      roll,
      target: config.target,
      direction: config.direction,
      winChance,
      multiplier,
      won,
    },
  };
}

export const diceGameLogic: SingleStepGameLogic<DiceConfig, DiceOutcome> = {
  kind: "single-step",
  manifest: DICE_MANIFEST,
  validateConfig: validateDiceConfig,
  resolve: resolveDiceRound,
};

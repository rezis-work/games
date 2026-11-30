import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { LIMBO_MANIFEST } from "./manifest.js";

export const LIMBO_HOUSE_EDGE = 0.01;
export const LIMBO_MIN_TARGET = 1.01;
export const LIMBO_MAX_TARGET = 1_000_000;

export interface LimboConfig {
  readonly targetMultiplier: number;
}

export interface LimboOutcome {
  readonly targetMultiplier: number;
  readonly rolledMultiplier: number;
  readonly winChance: number;
  readonly won: boolean;
}

export function calculateLimboWinChance(targetMultiplier: number): number {
  return Math.min(1, (1 - LIMBO_HOUSE_EDGE) / targetMultiplier);
}

export function validateLimboConfig(raw: unknown): LimboConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Limbo config must be an object");
  }
  const target = (raw as Record<string, unknown>).targetMultiplier;
  if (typeof target !== "number" || !Number.isFinite(target)) {
    throw new Error("targetMultiplier must be a finite number");
  }
  const normalized = Math.round(target * 100) / 100;
  if (normalized < LIMBO_MIN_TARGET || normalized > LIMBO_MAX_TARGET) {
    throw new Error(`targetMultiplier must be between ${LIMBO_MIN_TARGET} and ${LIMBO_MAX_TARGET}`);
  }
  return { targetMultiplier: normalized };
}

export function resolveLimboRound(params: {
  wager: MinorUnits;
  config: LimboConfig;
  rng: RngSource;
}): SingleStepResult<LimboOutcome> {
  assertValidWager(params.wager, LIMBO_MANIFEST.minBet, LIMBO_MANIFEST.maxBet);
  const config = validateLimboConfig(params.config);

  const u = params.rng.nextFloat();
  const raw = (1 - LIMBO_HOUSE_EDGE) / (1 - u);
  const rolledMultiplier = raw < 1 ? 1.0 : Math.min(LIMBO_MAX_TARGET, Math.floor(raw * 100) / 100);

  const won = rolledMultiplier >= config.targetMultiplier;
  const payout = won ? calculatePayout(params.wager, config.targetMultiplier) : 0;

  return {
    status: won ? "won" : "lost",
    payout,
    multiplier: won ? config.targetMultiplier : 0,
    outcome: {
      targetMultiplier: config.targetMultiplier,
      rolledMultiplier,
      winChance: calculateLimboWinChance(config.targetMultiplier),
      won,
    },
  };
}

export const limboGameLogic: SingleStepGameLogic<LimboConfig, LimboOutcome> = {
  kind: "single-step",
  manifest: LIMBO_MANIFEST,
  validateConfig: validateLimboConfig,
  resolve: resolveLimboRound,
};

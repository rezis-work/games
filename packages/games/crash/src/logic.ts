import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { CRASH_MANIFEST } from "./manifest.js";

export const CRASH_HOUSE_EDGE = 0.01;
export const CRASH_MIN_TARGET = 1.01;
export const CRASH_MAX_TARGET = 1000;
export const CRASH_MAX_POINT = 10_000;
/** Exponential multiplier growth constant per millisecond (e^(k*t)) */
export const CRASH_GROWTH_RATE = 0.00022;

export interface CrashConfig {
  /** Auto-cashout target multiplier in [1.01, 1000] (2 decimal places) */
  readonly targetMultiplier: number;
}

export interface CrashOutcome {
  readonly crashPoint: number;
  readonly targetMultiplier: number;
  readonly won: boolean;
  readonly payoutMultiplier: number;
}

/**
 * Compute provably fair crash point with exact 1% house edge (99% RTP).
 * For any 2-decimal target T >= 1.01, P(crashPoint >= T) = 0.99 / T,
 * yielding E[return] = T * (0.99 / T) = 0.99.
 */
export function computeCrashPoint(rng: RngSource): number {
  const u = rng.nextFloat();
  const raw = (1 - CRASH_HOUSE_EDGE) / (1 - u);
  if (raw < 1) {
    return 1.0;
  }
  return Math.min(CRASH_MAX_POINT, Math.floor(raw * 100) / 100);
}

/** Shared curve formula used by both the PixiJS renderer and live WebSocket Crash server */
export function multiplierAtElapsedMs(elapsedMs: number): number {
  if (elapsedMs <= 0) return 1.0;
  return Math.exp(CRASH_GROWTH_RATE * elapsedMs);
}

export function elapsedMsForMultiplier(multiplier: number): number {
  if (multiplier <= 1) return 0;
  return Math.log(multiplier) / CRASH_GROWTH_RATE;
}

export function validateCrashConfig(raw: unknown): CrashConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Crash config must be an object");
  }
  const target = (raw as Record<string, unknown>).targetMultiplier;
  if (typeof target !== "number" || !Number.isFinite(target)) {
    throw new Error("targetMultiplier must be a finite number");
  }
  const normalized = Math.round(target * 100) / 100;
  if (normalized < CRASH_MIN_TARGET || normalized > CRASH_MAX_TARGET) {
    throw new Error(`targetMultiplier must be between ${CRASH_MIN_TARGET} and ${CRASH_MAX_TARGET}`);
  }
  return { targetMultiplier: normalized };
}

export function resolveCrashRound(params: {
  wager: MinorUnits;
  config: CrashConfig;
  rng: RngSource;
}): SingleStepResult<CrashOutcome> {
  assertValidWager(params.wager, CRASH_MANIFEST.minBet, CRASH_MANIFEST.maxBet);
  const config = validateCrashConfig(params.config);

  const crashPoint = computeCrashPoint(params.rng);
  const won = crashPoint >= config.targetMultiplier;
  const payoutMultiplier = won ? config.targetMultiplier : 0;
  const payout = won ? calculatePayout(params.wager, payoutMultiplier) : 0;

  return {
    status: won ? "won" : "lost",
    payout,
    multiplier: payoutMultiplier,
    outcome: {
      crashPoint,
      targetMultiplier: config.targetMultiplier,
      won,
      payoutMultiplier,
    },
  };
}

export const crashGameLogic: SingleStepGameLogic<CrashConfig, CrashOutcome> = {
  kind: "single-step",
  manifest: CRASH_MANIFEST,
  validateConfig: validateCrashConfig,
  resolve: resolveCrashRound,
};

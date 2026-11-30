import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { PLINKO_MANIFEST } from "./manifest.js";

export const PLINKO_ROW_OPTIONS = [8, 10, 12, 14, 16] as const;
export type PlinkoRows = (typeof PLINKO_ROW_OPTIONS)[number];

export const PLINKO_RISK_OPTIONS = ["low", "medium", "high"] as const;
export type PlinkoRisk = (typeof PLINKO_RISK_OPTIONS)[number];

export const PLINKO_TARGET_RTP = 0.99;

export interface PlinkoConfig {
  readonly rows: PlinkoRows;
  readonly risk: PlinkoRisk;
}

export interface PlinkoOutcome {
  readonly rows: PlinkoRows;
  readonly risk: PlinkoRisk;
  /** Sequence of 0 (left) or 1 (right) bounces, length === rows */
  readonly path: readonly (0 | 1)[];
  /** Landing bucket index in [0, rows] */
  readonly bucketIndex: number;
  readonly multiplier: number;
  readonly multipliers: readonly number[];
}

function binomialProbability(n: number, k: number): number {
  let coeff = 1;
  const r = Math.min(k, n - k);
  for (let i = 1; i <= r; i++) {
    coeff = (coeff * (n - r + i)) / i;
  }
  return coeff / 2 ** n;
}

const RISK_PROFILES: Record<PlinkoRisk, { floor: number; power: number }> = {
  low: { floor: 0.5, power: 3.0 },
  medium: { floor: 0.3, power: 5.0 },
  high: { floor: 0.2, power: 7.8 },
};

const MULTIPLIER_CACHE = new Map<string, readonly number[]>();

/**
 * Generates a symmetric multiplier table for (rows, risk) whose exact binomial
 * expected value is calibrated to 99.0% RTP.
 */
export function getPlinkoMultipliers(rows: PlinkoRows, risk: PlinkoRisk): readonly number[] {
  const key = `${rows}:${risk}`;
  const cached = MULTIPLIER_CACHE.get(key);
  if (cached) {
    return cached;
  }

  const { floor, power } = RISK_PROFILES[risk];
  const half = rows / 2;
  const bucketCount = rows + 1;

  const probs: number[] = [];
  const rawShapes: number[] = [];
  let expectedShape = 0;

  for (let k = 0; k < bucketCount; k++) {
    const p = binomialProbability(rows, k);
    const d = Math.abs(k - half) / half;
    const shape = d ** power;
    probs.push(p);
    rawShapes.push(shape);
    expectedShape += p * shape;
  }

  const scale = (PLINKO_TARGET_RTP - floor) / expectedShape;
  const values = rawShapes.map((shape) => {
    const raw = floor + scale * shape;
    if (raw >= 100) return Math.round(raw);
    if (raw >= 10) return Math.round(raw * 10) / 10;
    return Math.round(raw * 100) / 100;
  });

  // Fine-tune center bucket(s) by at most 0.01–0.02 so exact analytical RTP stays within 99.00% ± 0.15%
  const currentRtp = values.reduce((sum, m, k) => sum + m * probs[k]!, 0);
  const diff = PLINKO_TARGET_RTP - currentRtp;
  const centerIdx = Math.floor(rows / 2);
  const centerProb = probs[centerIdx]!;
  if (Math.abs(diff) > 0.0005 && centerProb > 0) {
    const adjusted = Math.max(
      0.1,
      Math.round((values[centerIdx]! + diff / centerProb) * 100) / 100,
    );
    values[centerIdx] = adjusted;
  }

  MULTIPLIER_CACHE.set(key, values);
  return values;
}

export function computePlinkoTheoreticalRtp(rows: PlinkoRows, risk: PlinkoRisk): number {
  const multipliers = getPlinkoMultipliers(rows, risk);
  let rtp = 0;
  for (let k = 0; k <= rows; k++) {
    rtp += binomialProbability(rows, k) * multipliers[k]!;
  }
  return rtp;
}

export function validatePlinkoConfig(raw: unknown): PlinkoConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Plinko config must be an object");
  }
  const obj = raw as Record<string, unknown>;
  const rows = obj.rows;
  if (typeof rows !== "number" || !PLINKO_ROW_OPTIONS.includes(rows as PlinkoRows)) {
    throw new Error(`Plinko rows must be one of: ${PLINKO_ROW_OPTIONS.join(", ")}`);
  }
  const risk = obj.risk;
  if (typeof risk !== "string" || !PLINKO_RISK_OPTIONS.includes(risk as PlinkoRisk)) {
    throw new Error(`Plinko risk must be one of: ${PLINKO_RISK_OPTIONS.join(", ")}`);
  }
  return { rows: rows as PlinkoRows, risk: risk as PlinkoRisk };
}

export function resolvePlinkoRound(params: {
  wager: MinorUnits;
  config: PlinkoConfig;
  rng: RngSource;
}): SingleStepResult<PlinkoOutcome> {
  assertValidWager(params.wager, PLINKO_MANIFEST.minBet, PLINKO_MANIFEST.maxBet);
  const config = validatePlinkoConfig(params.config);

  const path: (0 | 1)[] = [];
  let bucketIndex = 0;
  for (let i = 0; i < config.rows; i++) {
    const step = params.rng.nextInt(2) as 0 | 1;
    path.push(step);
    bucketIndex += step;
  }

  const multipliers = getPlinkoMultipliers(config.rows, config.risk);
  const multiplier = multipliers[bucketIndex]!;
  const payout = calculatePayout(params.wager, multiplier);
  const status = payout >= params.wager ? "won" : "lost";

  return {
    status,
    payout,
    multiplier,
    outcome: {
      rows: config.rows,
      risk: config.risk,
      path,
      bucketIndex,
      multiplier,
      multipliers,
    },
  };
}

export const plinkoGameLogic: SingleStepGameLogic<PlinkoConfig, PlinkoOutcome> = {
  kind: "single-step",
  manifest: PLINKO_MANIFEST,
  validateConfig: validatePlinkoConfig,
  resolve: resolvePlinkoRound,
};

import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { KENO_MANIFEST } from "./manifest.js";

export const KENO_BOARD_SIZE = 40;
export const KENO_DRAW_COUNT = 10;
export const KENO_MIN_PICKS = 1;
export const KENO_MAX_PICKS = 10;
export const KENO_TARGET_RTP = 0.98;

export const KENO_RISK_OPTIONS = ["low", "medium", "high"] as const;
export type KenoRisk = (typeof KENO_RISK_OPTIONS)[number];

export interface KenoConfig {
  /** 1 to 10 distinct integers in [1, 40] */
  readonly picks: readonly number[];
  readonly risk: KenoRisk;
}

export interface KenoOutcome {
  readonly picks: readonly number[];
  readonly risk: KenoRisk;
  /** 10 distinct drawn numbers in draw order */
  readonly drawn: readonly number[];
  readonly hits: readonly number[];
  readonly hitCount: number;
  readonly multiplier: number;
  readonly paytable: readonly number[];
  readonly won: boolean;
}

function choose(n: number, r: number): number {
  if (r < 0 || r > n) return 0;
  let result = 1;
  const k = Math.min(r, n - r);
  for (let i = 1; i <= k; i++) {
    result = (result * (n - k + i)) / i;
  }
  return result;
}

export function hypergeometricProb(pickCount: number, hits: number): number {
  const totalCombos = choose(KENO_BOARD_SIZE, KENO_DRAW_COUNT);
  return (
    (choose(pickCount, hits) * choose(KENO_BOARD_SIZE - pickCount, KENO_DRAW_COUNT - hits)) /
    totalCombos
  );
}

const PAYTABLE_CACHE = new Map<string, readonly number[]>();

/**
 * Generates an exact 98.0% RTP payout ladder `paytable[hits]` for `pickCount` (1..10) and `risk`.
 */
export function getKenoPaytable(pickCount: number, risk: KenoRisk): readonly number[] {
  if (!Number.isInteger(pickCount) || pickCount < KENO_MIN_PICKS || pickCount > KENO_MAX_PICKS) {
    throw new Error(`pickCount must be an integer in [${KENO_MIN_PICKS}, ${KENO_MAX_PICKS}]`);
  }
  const key = `${pickCount}:${risk}`;
  const cached = PAYTABLE_CACHE.get(key);
  if (cached) return cached;

  const probs: number[] = [];
  for (let h = 0; h <= pickCount; h++) {
    probs.push(hypergeometricProb(pickCount, h));
  }

  if (pickCount === 1) {
    const table = [0, Math.round((KENO_TARGET_RTP / probs[1]!) * 100) / 100];
    PAYTABLE_CACHE.set(key, table);
    return table;
  }

  const minHit =
    risk === "low"
      ? Math.max(1, Math.floor(pickCount * 0.25))
      : risk === "medium"
        ? Math.max(1, Math.ceil(pickCount * 0.35))
        : Math.max(Math.min(pickCount, 2), Math.ceil(pickCount * 0.5));

  const power = risk === "low" ? 1.5 : risk === "medium" ? 2.3 : 3.4;
  const rarityBoost = risk === "low" ? 0.22 : risk === "medium" ? 0.34 : 0.44;

  const rawShapes = new Array<number>(pickCount + 1).fill(0);
  let expectedShape = 0;
  for (let h = minHit; h <= pickCount; h++) {
    const p = probs[h]!;
    if (p <= 0) continue;
    const shape = (h - minHit + 1) ** power / p ** rarityBoost;
    rawShapes[h] = shape;
    expectedShape += p * shape;
  }

  const scale = KENO_TARGET_RTP / expectedShape;
  const table = rawShapes.map((shape) => {
    if (shape <= 0) return 0;
    const raw = shape * scale;
    if (raw >= 100) return Math.round(raw);
    if (raw >= 10) return Math.round(raw * 10) / 10;
    return Math.round(raw * 100) / 100;
  });

  // Fine-tune lowest paying hit slightly so exact analytical RTP stays strictly around 98.0%
  const currentRtp = table.reduce((sum, m, h) => sum + m * probs[h]!, 0);
  const diff = KENO_TARGET_RTP - currentRtp;
  const pMin = probs[minHit]!;
  if (Math.abs(diff) > 0.0005 && pMin > 0) {
    table[minHit] = Math.max(0.1, Math.round((table[minHit]! + diff / pMin) * 100) / 100);
  }

  PAYTABLE_CACHE.set(key, table);
  return table;
}

export function computeKenoTheoreticalRtp(pickCount: number, risk: KenoRisk): number {
  const paytable = getKenoPaytable(pickCount, risk);
  let rtp = 0;
  for (let h = 0; h <= pickCount; h++) {
    rtp += hypergeometricProb(pickCount, h) * paytable[h]!;
  }
  return rtp;
}

export function validateKenoConfig(raw: unknown): KenoConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Keno config must be an object");
  }
  const obj = raw as Record<string, unknown>;
  const risk = obj.risk;
  if (typeof risk !== "string" || !KENO_RISK_OPTIONS.includes(risk as KenoRisk)) {
    throw new Error(`Keno risk must be one of: ${KENO_RISK_OPTIONS.join(", ")}`);
  }
  const picks = obj.picks;
  if (!Array.isArray(picks) || picks.length < KENO_MIN_PICKS || picks.length > KENO_MAX_PICKS) {
    throw new Error(`Keno requires between ${KENO_MIN_PICKS} and ${KENO_MAX_PICKS} picked numbers`);
  }
  const seen = new Set<number>();
  const normalized: number[] = [];
  for (const n of picks) {
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > KENO_BOARD_SIZE) {
      throw new Error(`Each Keno pick must be an integer in [1, ${KENO_BOARD_SIZE}]`);
    }
    if (seen.has(n)) {
      throw new Error(`Duplicate Keno pick: ${n}`);
    }
    seen.add(n);
    normalized.push(n);
  }
  normalized.sort((a, b) => a - b);
  return { picks: normalized, risk: risk as KenoRisk };
}

export function resolveKenoRound(params: {
  wager: MinorUnits;
  config: KenoConfig;
  rng: RngSource;
}): SingleStepResult<KenoOutcome> {
  assertValidWager(params.wager, KENO_MANIFEST.minBet, KENO_MANIFEST.maxBet);
  const config = validateKenoConfig(params.config);

  const pool = Array.from({ length: KENO_BOARD_SIZE }, (_, i) => i + 1);
  const drawn = params.rng.shuffle(pool).slice(0, KENO_DRAW_COUNT);
  const pickSet = new Set(config.picks);
  const hits = drawn.filter((n) => pickSet.has(n));

  const paytable = getKenoPaytable(config.picks.length, config.risk);
  const multiplier = paytable[hits.length] ?? 0;
  const payout = calculatePayout(params.wager, multiplier);
  const won = payout > 0;

  return {
    status: won ? "won" : "lost",
    payout,
    multiplier,
    outcome: {
      picks: config.picks,
      risk: config.risk,
      drawn,
      hits,
      hitCount: hits.length,
      multiplier,
      paytable,
      won,
    },
  };
}

export const kenoGameLogic: SingleStepGameLogic<KenoConfig, KenoOutcome> = {
  kind: "single-step",
  manifest: KENO_MANIFEST,
  validateConfig: validateKenoConfig,
  resolve: resolveKenoRound,
};

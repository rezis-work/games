import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { WHEEL_MANIFEST } from "./manifest.js";

export const WHEEL_SEGMENT_OPTIONS = [10, 20, 30, 40, 50] as const;
export type WheelSegments = (typeof WHEEL_SEGMENT_OPTIONS)[number];

export const WHEEL_RISK_OPTIONS = ["low", "medium", "high"] as const;
export type WheelRisk = (typeof WHEEL_RISK_OPTIONS)[number];

export interface WheelConfig {
  readonly segments: WheelSegments;
  readonly risk: WheelRisk;
}

export interface WheelOutcome {
  readonly segments: WheelSegments;
  readonly risk: WheelRisk;
  readonly segmentIndex: number;
  readonly multiplier: number;
  readonly layout: readonly number[];
  readonly won: boolean;
}

// 10-segment exact 99.0% RTP base patterns (sum === 9.9 -> 9.9 / 10 = 0.9900)
const LOW_PATTERN_10: readonly number[] = [1.5, 1.2, 1.2, 1.2, 0, 1.2, 1.2, 1.2, 1.2, 0];
const MEDIUM_PATTERN_10: readonly number[] = [3.0, 0, 1.5, 0, 2.0, 0, 1.5, 0, 1.9, 0];

/**
 * Returns the exact multiplier for every segment around the wheel.
 * Every (segments, risk) combination has an exact analytical RTP of 99.00%.
 */
export function getWheelLayout(segments: WheelSegments, risk: WheelRisk): readonly number[] {
  if (risk === "high") {
    const out = new Array<number>(segments).fill(0);
    // Single golden jackpot wedge = 0.99 * segments -> exact 99.0% RTP
    out[0] = Math.round(segments * 0.99 * 100) / 100;
    return out;
  }

  const base = risk === "low" ? LOW_PATTERN_10 : MEDIUM_PATTERN_10;
  const repeats = segments / 10;
  const out: number[] = [];
  for (let r = 0; r < repeats; r++) {
    for (const val of base) {
      out.push(val);
    }
  }
  return out;
}

export function computeWheelTheoreticalRtp(segments: WheelSegments, risk: WheelRisk): number {
  const layout = getWheelLayout(segments, risk);
  const sum = layout.reduce((acc, m) => acc + m, 0);
  return sum / layout.length;
}

export function validateWheelConfig(raw: unknown): WheelConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Wheel config must be an object");
  }
  const obj = raw as Record<string, unknown>;
  const segments = obj.segments;
  if (typeof segments !== "number" || !WHEEL_SEGMENT_OPTIONS.includes(segments as WheelSegments)) {
    throw new Error(`Wheel segments must be one of: ${WHEEL_SEGMENT_OPTIONS.join(", ")}`);
  }
  const risk = obj.risk;
  if (typeof risk !== "string" || !WHEEL_RISK_OPTIONS.includes(risk as WheelRisk)) {
    throw new Error(`Wheel risk must be one of: ${WHEEL_RISK_OPTIONS.join(", ")}`);
  }
  return { segments: segments as WheelSegments, risk: risk as WheelRisk };
}

export function resolveWheelRound(params: {
  wager: MinorUnits;
  config: WheelConfig;
  rng: RngSource;
}): SingleStepResult<WheelOutcome> {
  assertValidWager(params.wager, WHEEL_MANIFEST.minBet, WHEEL_MANIFEST.maxBet);
  const config = validateWheelConfig(params.config);

  const layout = getWheelLayout(config.segments, config.risk);
  const segmentIndex = params.rng.nextInt(config.segments);
  const multiplier = layout[segmentIndex]!;
  const payout = calculatePayout(params.wager, multiplier);
  const won = payout > 0;

  return {
    status: won ? "won" : "lost",
    payout,
    multiplier,
    outcome: {
      segments: config.segments,
      risk: config.risk,
      segmentIndex,
      multiplier,
      layout,
      won,
    },
  };
}

export const wheelGameLogic: SingleStepGameLogic<WheelConfig, WheelOutcome> = {
  kind: "single-step",
  manifest: WHEEL_MANIFEST,
  validateConfig: validateWheelConfig,
  resolve: resolveWheelRound,
};

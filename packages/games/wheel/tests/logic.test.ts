import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  WHEEL_RISK_OPTIONS,
  WHEEL_SEGMENT_OPTIONS,
  computeWheelTheoreticalRtp,
  getWheelLayout,
  validateWheelConfig,
  wheelGameLogic,
} from "../src/logic.js";

describe("@casino/game-wheel logic", () => {
  it("achieves exact 99.00% analytical RTP across all 15 (segments × risk) combinations", () => {
    for (const segments of WHEEL_SEGMENT_OPTIONS) {
      for (const risk of WHEEL_RISK_OPTIONS) {
        const layout = getWheelLayout(segments, risk);
        expect(layout).toHaveLength(segments);

        const rtp = computeWheelTheoreticalRtp(segments, risk);
        expect(rtp, `${segments} segments / ${risk}`).toBeCloseTo(0.99, 6);
      }
    }
  });

  it("validates segment counts and risk modes", () => {
    expect(validateWheelConfig({ segments: 30, risk: "high" })).toEqual({
      segments: 30,
      risk: "high",
    });
    expect(() => validateWheelConfig({ segments: 15, risk: "low" })).toThrow();
    expect(() => validateWheelConfig({ segments: 20, risk: "ultra" })).toThrow();
  });

  it("is 100% deterministic for a ProvablyFairRng seed", () => {
    const a = wheelGameLogic.resolve({
      wager: 1000,
      config: { segments: 20, risk: "medium" },
      rng: new ProvablyFairRng({ serverSeed: "srv-wheel", clientSeed: "cli", nonce: 33 }),
    });
    const b = wheelGameLogic.resolve({
      wager: 1000,
      config: { segments: 20, risk: "medium" },
      rng: new ProvablyFairRng({ serverSeed: "srv-wheel", clientSeed: "cli", nonce: 33 }),
    });
    expect(a).toEqual(b);
    expect(a.outcome.segmentIndex).toBeGreaterThanOrEqual(0);
    expect(a.outcome.segmentIndex).toBeLessThan(20);
  });

  it("converges to 99.0% empirical RTP across 200,000 simulated spins", () => {
    const rng = new SimulationRng(88001);
    const wager = 1000;
    const configs = [
      { segments: 10 as const, risk: "low" as const },
      { segments: 20 as const, risk: "medium" as const },
      { segments: 10 as const, risk: "high" as const },
    ];

    for (const config of configs) {
      let totalWagered = 0;
      let totalPayout = 0;
      for (let i = 0; i < 200_000; i++) {
        const res = wheelGameLogic.resolve({ wager, config, rng });
        totalWagered += wager;
        totalPayout += res.payout;
      }
      const empiricalRtp = totalPayout / totalWagered;
      expect(empiricalRtp).toBeGreaterThan(0.97);
      expect(empiricalRtp).toBeLessThan(1.01);
    }
  });
});

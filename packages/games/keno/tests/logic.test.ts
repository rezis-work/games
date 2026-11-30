import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  KENO_MAX_PICKS,
  KENO_MIN_PICKS,
  KENO_RISK_OPTIONS,
  computeKenoTheoreticalRtp,
  getKenoPaytable,
  kenoGameLogic,
  validateKenoConfig,
} from "../src/logic.js";

describe("@casino/game-keno logic", () => {
  it("calibrates all 30 (pickCount × risk) paytables to ~98.0% analytical RTP", () => {
    for (let k = KENO_MIN_PICKS; k <= KENO_MAX_PICKS; k++) {
      for (const risk of KENO_RISK_OPTIONS) {
        const paytable = getKenoPaytable(k, risk);
        expect(paytable).toHaveLength(k + 1);

        // Non-zero multipliers should be monotonically non-decreasing
        for (let h = 1; h < paytable.length; h++) {
          expect(paytable[h]!).toBeGreaterThanOrEqual(paytable[h - 1]!);
        }

        const rtp = computeKenoTheoreticalRtp(k, risk);
        expect(rtp, `${k} picks / ${risk}`).toBeGreaterThan(0.974);
        expect(rtp, `${k} picks / ${risk}`).toBeLessThan(0.986);
      }
    }
  });

  it("validates picks range, count, and duplicates", () => {
    expect(validateKenoConfig({ picks: [10, 2, 7], risk: "medium" })).toEqual({
      picks: [2, 7, 10],
      risk: "medium",
    });
    expect(() => validateKenoConfig({ picks: [], risk: "low" })).toThrow();
    expect(() => validateKenoConfig({ picks: [1, 1, 2], risk: "low" })).toThrow(/Duplicate/);
    expect(() => validateKenoConfig({ picks: [41], risk: "low" })).toThrow();
  });

  it("is 100% deterministic for a ProvablyFairRng seed", () => {
    const a = kenoGameLogic.resolve({
      wager: 1000,
      config: { picks: [3, 8, 15, 22, 37], risk: "medium" },
      rng: new ProvablyFairRng({ serverSeed: "srv-keno", clientSeed: "cli", nonce: 14 }),
    });
    const b = kenoGameLogic.resolve({
      wager: 1000,
      config: { picks: [3, 8, 15, 22, 37], risk: "medium" },
      rng: new ProvablyFairRng({ serverSeed: "srv-keno", clientSeed: "cli", nonce: 14 }),
    });
    expect(a).toEqual(b);
    expect(a.outcome.drawn).toHaveLength(10);
    expect(new Set(a.outcome.drawn).size).toBe(10);
  });

  it("converges to ~98.0% empirical RTP across 200,000 simulated draws", () => {
    const rng = new SimulationRng(33001);
    const wager = 1000;
    const configs = [
      { picks: [1, 2, 3, 4], risk: "low" as const },
      { picks: [5, 10, 15, 20, 25, 30], risk: "medium" as const },
    ];

    for (const config of configs) {
      let totalWagered = 0;
      let totalPayout = 0;
      for (let i = 0; i < 200_000; i++) {
        const res = kenoGameLogic.resolve({ wager, config, rng });
        totalWagered += wager;
        totalPayout += res.payout;
      }
      const empiricalRtp = totalPayout / totalWagered;
      expect(empiricalRtp).toBeGreaterThan(0.96);
      expect(empiricalRtp).toBeLessThan(1.0);
    }
  });
});

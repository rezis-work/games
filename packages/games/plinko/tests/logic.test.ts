import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  PLINKO_RISK_OPTIONS,
  PLINKO_ROW_OPTIONS,
  computePlinkoTheoreticalRtp,
  getPlinkoMultipliers,
  plinkoGameLogic,
  validatePlinkoConfig,
} from "../src/logic.js";

describe("@casino/game-plinko logic", () => {
  it("calibrates all 15 (rows × risk) tables symmetrically to ~99.0% analytical RTP", () => {
    for (const rows of PLINKO_ROW_OPTIONS) {
      for (const risk of PLINKO_RISK_OPTIONS) {
        const mults = getPlinkoMultipliers(rows, risk);
        expect(mults).toHaveLength(rows + 1);

        // Verify symmetry: mults[i] === mults[rows - i]
        for (let i = 0; i <= rows; i++) {
          expect(mults[i]).toBe(mults[rows - i]);
        }

        const rtp = computePlinkoTheoreticalRtp(rows, risk);
        expect(rtp, `${rows} rows / ${risk}`).toBeGreaterThan(0.985);
        expect(rtp, `${rows} rows / ${risk}`).toBeLessThan(0.995);
      }
    }
  });

  it("validates row counts and risk tiers strictly", () => {
    expect(validatePlinkoConfig({ rows: 12, risk: "medium" })).toEqual({
      rows: 12,
      risk: "medium",
    });
    expect(() => validatePlinkoConfig({ rows: 9, risk: "low" })).toThrow();
    expect(() => validatePlinkoConfig({ rows: 16, risk: "extreme" })).toThrow();
  });

  it("produces deterministic paths matching bucketIndex === sum(path)", () => {
    const a = plinkoGameLogic.resolve({
      wager: 1000,
      config: { rows: 16, risk: "high" },
      rng: new ProvablyFairRng({ serverSeed: "srv-plinko", clientSeed: "cli", nonce: 9 }),
    });
    const b = plinkoGameLogic.resolve({
      wager: 1000,
      config: { rows: 16, risk: "high" },
      rng: new ProvablyFairRng({ serverSeed: "srv-plinko", clientSeed: "cli", nonce: 9 }),
    });

    expect(a).toEqual(b);
    expect(a.outcome.path).toHaveLength(16);
    const sum = a.outcome.path.reduce<number>((acc, step) => acc + step, 0);
    expect(a.outcome.bucketIndex).toBe(sum);
  });

  it("converges to ~99.0% empirical RTP across 200,000 simulated drops", () => {
    const rng = new SimulationRng(55001);
    const wager = 1000;
    const configs = [
      { rows: 8 as const, risk: "low" as const },
      { rows: 12 as const, risk: "medium" as const },
      { rows: 16 as const, risk: "low" as const },
    ];

    for (const config of configs) {
      let totalWagered = 0;
      let totalPayout = 0;
      for (let i = 0; i < 200_000; i++) {
        const res = plinkoGameLogic.resolve({ wager, config, rng });
        totalWagered += wager;
        totalPayout += res.payout;
      }
      const empiricalRtp = totalPayout / totalWagered;
      expect(empiricalRtp).toBeGreaterThan(0.975);
      expect(empiricalRtp).toBeLessThan(1.005);
    }
  });
});

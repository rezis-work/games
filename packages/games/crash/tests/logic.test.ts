import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  computeCrashPoint,
  crashGameLogic,
  elapsedMsForMultiplier,
  multiplierAtElapsedMs,
  validateCrashConfig,
} from "../src/logic.js";

describe("@casino/game-crash logic", () => {
  it("inverts elapsedMs <-> multiplier curve accurately", () => {
    for (const mult of [1, 1.5, 2, 5, 10, 100]) {
      const ms = elapsedMsForMultiplier(mult);
      expect(multiplierAtElapsedMs(ms)).toBeCloseTo(mult, 6);
    }
  });

  it("validates targetMultiplier bounds", () => {
    expect(validateCrashConfig({ targetMultiplier: 2.5 })).toEqual({ targetMultiplier: 2.5 });
    expect(() => validateCrashConfig({ targetMultiplier: 1.0 })).toThrow();
    expect(() => validateCrashConfig({ targetMultiplier: 1001 })).toThrow();
  });

  it("is 100% deterministic for a ProvablyFairRng seed", () => {
    const p1 = computeCrashPoint(
      new ProvablyFairRng({ serverSeed: "srv-crash", clientSeed: "cli", nonce: 77 }),
    );
    const p2 = computeCrashPoint(
      new ProvablyFairRng({ serverSeed: "srv-crash", clientSeed: "cli", nonce: 77 }),
    );
    expect(p1).toBe(p2);
    expect(p1).toBeGreaterThanOrEqual(1);
  });

  it("matches exact 1.00x bust rate (1 - 0.99/1.01) and converges to 99.0% RTP across targets", () => {
    const rng = new SimulationRng(77001);
    const wager = 1000;
    const targets = [1.5, 2.0, 5.0];

    for (const targetMultiplier of targets) {
      let totalWagered = 0;
      let totalPayout = 0;
      let instantCrashes = 0;
      const rounds = 200_000;

      for (let i = 0; i < rounds; i++) {
        const res = crashGameLogic.resolve({
          wager,
          config: { targetMultiplier },
          rng,
        });
        totalWagered += wager;
        totalPayout += res.payout;
        if (res.outcome.crashPoint === 1.0) {
          instantCrashes += 1;
        }
      }

      const empiricalRtp = totalPayout / totalWagered;
      expect(empiricalRtp).toBeGreaterThan(0.97);
      expect(empiricalRtp).toBeLessThan(1.01);
      // Since min winning cashout is 1.01x, exact P(crash === 1.00x) = 1 - 0.99/1.01 ≈ 0.019802
      expect(instantCrashes / rounds).toBeCloseTo(1 - 0.99 / 1.01, 2);
    }
  });
});

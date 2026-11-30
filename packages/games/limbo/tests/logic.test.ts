import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import { limboGameLogic, validateLimboConfig } from "../src/logic.js";

describe("@casino/game-limbo logic", () => {
  it("validates targetMultiplier from 1.01x up to 1,000,000x", () => {
    expect(validateLimboConfig({ targetMultiplier: 2.5 })).toEqual({ targetMultiplier: 2.5 });
    expect(validateLimboConfig({ targetMultiplier: 1_000_000 })).toEqual({
      targetMultiplier: 1_000_000,
    });
    expect(() => validateLimboConfig({ targetMultiplier: 1.0 })).toThrow();
    expect(() => validateLimboConfig({ targetMultiplier: 1_000_001 })).toThrow();
  });

  it("is 100% deterministic for a ProvablyFairRng seed", () => {
    const a = limboGameLogic.resolve({
      wager: 1000,
      config: { targetMultiplier: 3 },
      rng: new ProvablyFairRng({ serverSeed: "srv-limbo", clientSeed: "cli", nonce: 11 }),
    });
    const b = limboGameLogic.resolve({
      wager: 1000,
      config: { targetMultiplier: 3 },
      rng: new ProvablyFairRng({ serverSeed: "srv-limbo", clientSeed: "cli", nonce: 11 }),
    });
    expect(a).toEqual(b);
  });

  it("converges to 99.0% empirical RTP across 200,000 simulated rounds", () => {
    const rng = new SimulationRng(13001);
    const wager = 1000;
    for (const targetMultiplier of [1.5, 2.0, 10.0]) {
      let totalWagered = 0;
      let totalPayout = 0;
      for (let i = 0; i < 200_000; i++) {
        const res = limboGameLogic.resolve({ wager, config: { targetMultiplier }, rng });
        totalWagered += wager;
        totalPayout += res.payout;
      }
      const rtp = totalPayout / totalWagered;
      expect(rtp, `${targetMultiplier}x`).toBeGreaterThan(0.965);
      expect(rtp, `${targetMultiplier}x`).toBeLessThan(1.015);
    }
  });
});

import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  SLIDE_TABLES,
  SLIDE_TOTAL_WEIGHT,
  type SlideRisk,
  calculateSlideRtp,
  resolveSlideRound,
  validateSlideConfig,
} from "../src/logic.js";

describe("Prize Slide logic & exact RTP", () => {
  const risks: SlideRisk[] = ["classic", "standard", "high"];

  it("has exact 10,000 weight and exact 99.00% mathematical RTP for every risk mode", () => {
    for (const risk of risks) {
      const totalWeight = SLIDE_TABLES[risk].reduce((sum, t) => sum + t.weight, 0);
      expect(totalWeight).toBe(SLIDE_TOTAL_WEIGHT);
      expect(calculateSlideRtp(risk)).toBeCloseTo(0.99, 6);
    }
  });

  it("validates risk config strictly", () => {
    expect(validateSlideConfig({ risk: "standard" })).toEqual({ risk: "standard" });
    expect(() => validateSlideConfig({ risk: "ultra" })).toThrow();
    expect(() => validateSlideConfig(null)).toThrow();
  });

  it("produces deterministic provably fair outcomes", () => {
    const rngA = new ProvablyFairRng({ serverSeed: "slide-seed", clientSeed: "player", nonce: 7 });
    const rngB = new ProvablyFairRng({ serverSeed: "slide-seed", clientSeed: "player", nonce: 7 });

    const a = resolveSlideRound({ wager: 1000, config: { risk: "standard" }, rng: rngA });
    const b = resolveSlideRound({ wager: 1000, config: { risk: "standard" }, rng: rngB });
    expect(a).toEqual(b);
    expect(a.outcome.stopOffsetRatio).toBeGreaterThanOrEqual(-0.38);
    expect(a.outcome.stopOffsetRatio).toBeLessThanOrEqual(0.38);
  });

  it("converges near 99.0% RTP over 200,000 simulated spins", () => {
    const rng = new SimulationRng(99142);
    const rounds = 200_000;
    const wager = 1000;
    let totalWager = 0;
    let totalPayout = 0;

    for (let i = 0; i < rounds; i++) {
      const res = resolveSlideRound({ wager, config: { risk: "standard" }, rng });
      totalWager += wager;
      totalPayout += res.payout;
    }

    const empiricalRtp = totalPayout / totalWager;
    expect(empiricalRtp).toBeGreaterThan(0.97);
    expect(empiricalRtp).toBeLessThan(1.01);
  });
});

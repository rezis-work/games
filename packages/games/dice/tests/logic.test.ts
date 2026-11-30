import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  calculateDiceMultiplier,
  calculateDiceWinChance,
  diceGameLogic,
  resolveDiceRound,
  validateDiceConfig,
} from "../src/logic.js";

describe("@casino/game-dice logic", () => {
  it("computes exact win chance and 99% RTP multipliers", () => {
    expect(calculateDiceWinChance(50, "under")).toBe(0.5);
    expect(calculateDiceWinChance(50, "over")).toBe(0.5);
    expect(calculateDiceMultiplier(50, "under")).toBe(1.98);
    expect(calculateDiceMultiplier(50, "over")).toBe(1.98);
    expect(calculateDiceMultiplier(2, "under")).toBe(49.5);
    expect(calculateDiceMultiplier(98, "over")).toBe(49.5);
  });

  it("rejects out-of-range targets and invalid directions", () => {
    expect(() => validateDiceConfig({ target: 1.5, direction: "under" })).toThrow();
    expect(() => validateDiceConfig({ target: 99, direction: "over" })).toThrow();
    expect(() => validateDiceConfig({ target: 50, direction: "sideways" })).toThrow();
  });

  it("is 100% deterministic for a given ProvablyFairRng seed", () => {
    const a = resolveDiceRound({
      wager: 1000,
      config: { target: 50, direction: "over" },
      rng: new ProvablyFairRng({ serverSeed: "srv-dice", clientSeed: "cli-dice", nonce: 12 }),
    });
    const b = resolveDiceRound({
      wager: 1000,
      config: { target: 50, direction: "over" },
      rng: new ProvablyFairRng({ serverSeed: "srv-dice", clientSeed: "cli-dice", nonce: 12 }),
    });

    expect(a).toEqual(b);
    expect(a.outcome.roll).toBeGreaterThanOrEqual(0);
    expect(a.outcome.roll).toBeLessThan(100);
  });

  it("converges to 99.0% empirical RTP across 200,000 simulated rounds", () => {
    const rng = new SimulationRng(42001);
    const configs = [
      { target: 50, direction: "over" as const },
      { target: 25, direction: "under" as const },
      { target: 90, direction: "over" as const },
    ];

    const wager = 1000;
    const roundsPerConfig = 200_000;

    for (const config of configs) {
      let totalWagered = 0;
      let totalPayout = 0;

      for (let i = 0; i < roundsPerConfig; i++) {
        const res = diceGameLogic.resolve({ wager, config, rng });
        totalWagered += wager;
        totalPayout += res.payout;
      }

      const empiricalRtp = totalPayout / totalWagered;
      expect(empiricalRtp).toBeGreaterThan(0.975);
      expect(empiricalRtp).toBeLessThan(1.005);
    }
  });
});

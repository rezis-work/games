import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  SCRATCH_SYMBOLS,
  SCRATCH_TOTAL_WEIGHT,
  calculateScratchCardRtp,
  resolveScratchCardRound,
  validateScratchCardConfig,
} from "../src/logic.js";

describe("Gold Scratch Card logic & exact RTP", () => {
  it("has exact 97.00% mathematical RTP and valid probability sum", () => {
    const winWeight = SCRATCH_SYMBOLS.reduce((s, sym) => s + sym.weight, 0);
    expect(winWeight).toBeLessThan(SCRATCH_TOTAL_WEIGHT);
    expect(calculateScratchCardRtp()).toBeCloseTo(0.97, 6);
  });

  it("produces unique 3-of-a-kind on wins and zero 3-of-a-kind on losses", () => {
    const rng = new SimulationRng(424242);
    let wins = 0;
    let losses = 0;

    for (let i = 0; i < 2000; i++) {
      const res = resolveScratchCardRound({ wager: 1000, config: { ticket: "gold" }, rng });
      expect(res.outcome.cells).toHaveLength(9);

      const counts = new Map<string, number>();
      for (const cell of res.outcome.cells) {
        counts.set(cell, (counts.get(cell) ?? 0) + 1);
      }

      const triples = [...counts.entries()].filter(([, c]) => c >= 3);
      if (res.outcome.won) {
        wins++;
        expect(triples).toHaveLength(1);
        expect(triples[0]![0]).toBe(res.outcome.winningSymbol);
        expect(triples[0]![1]).toBe(3);
        expect(res.outcome.winningIndices).toHaveLength(3);
      } else {
        losses++;
        expect(triples).toHaveLength(0);
        expect(res.payout).toBe(0);
      }
    }

    expect(wins).toBeGreaterThan(800);
    expect(losses).toBeGreaterThan(700);
  });

  it("produces deterministic provably fair tickets and validates config", () => {
    expect(validateScratchCardConfig({})).toEqual({ ticket: "gold" });
    expect(() => validateScratchCardConfig({ ticket: "silver" })).toThrow();

    const rngA = new ProvablyFairRng({ serverSeed: "scratch-seed", clientSeed: "c1", nonce: 11 });
    const rngB = new ProvablyFairRng({ serverSeed: "scratch-seed", clientSeed: "c1", nonce: 11 });
    expect(resolveScratchCardRound({ wager: 500, config: {}, rng: rngA })).toEqual(
      resolveScratchCardRound({ wager: 500, config: {}, rng: rngB }),
    );
  });

  it("converges near 97.0% RTP over 200,000 simulated tickets", () => {
    const rng = new SimulationRng(777333);
    const rounds = 200_000;
    const wager = 1000;
    let totalWager = 0;
    let totalPayout = 0;

    for (let i = 0; i < rounds; i++) {
      const res = resolveScratchCardRound({ wager, config: {}, rng });
      totalWager += wager;
      totalPayout += res.payout;
    }

    const rtp = totalPayout / totalWager;
    expect(rtp).toBeGreaterThan(0.95);
    expect(rtp).toBeLessThan(0.99);
  });
});

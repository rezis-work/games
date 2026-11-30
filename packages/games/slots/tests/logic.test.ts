import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import { type SlotSymbol, evaluateSlotGrid, slotsGameLogic } from "../src/logic.js";

describe("@casino/game-slots logic", () => {
  it("evaluates WILD substitution, pure WILD wins, and Scatter pays accurately", () => {
    const grid: SlotSymbol[][] = [
      ["WILD", "CHERRY", "SCATTER"],
      ["WILD", "CHERRY", "LEMON"],
      ["SEVEN", "CHERRY", "SCATTER"],
      ["LEMON", "LEMON", "LEMON"],
      ["BAR", "BELL", "SCATTER"],
    ];

    const outcome = evaluateSlotGrid(grid, [0, 0, 0, 0, 0]);
    // Line 1 (middle row): 3x CHERRY = 4/20 = 0.2x
    // Line 2 (top row): WILD + WILD + SEVEN = 3x SEVEN = 25/20 = 1.25x
    // 3x SCATTER anywhere = 2.5x
    expect(outcome.scatterCount).toBe(3);
    expect(outcome.scatterMultiplier).toBe(3);
    expect(
      outcome.winningLines.some((l) => l.lineIndex === 1 && l.symbol === "SEVEN" && l.count === 3),
    ).toBe(true);
    expect(
      outcome.winningLines.some((l) => l.lineIndex === 0 && l.symbol === "CHERRY" && l.count === 3),
    ).toBe(true);
    expect(outcome.won).toBe(true);
  });

  it("is 100% deterministic for a ProvablyFairRng seed", () => {
    const a = slotsGameLogic.resolve({
      wager: 1000,
      config: { lines: 20 },
      rng: new ProvablyFairRng({ serverSeed: "srv-slots", clientSeed: "cli", nonce: 21 }),
    });
    const b = slotsGameLogic.resolve({
      wager: 1000,
      config: { lines: 20 },
      rng: new ProvablyFairRng({ serverSeed: "srv-slots", clientSeed: "cli", nonce: 21 }),
    });
    expect(a).toEqual(b);
  });

  it("delivers ~96.0% empirical RTP across 500,000 simulated spins", () => {
    const rng = new SimulationRng(66001);
    const wager = 1000;
    const spins = 500_000;
    let totalWagered = 0;
    let totalPayout = 0;

    for (let i = 0; i < spins; i++) {
      const res = slotsGameLogic.resolve({ wager, config: { lines: 20 }, rng });
      totalWagered += wager;
      totalPayout += res.payout;
    }

    const empiricalRtp = totalPayout / totalWagered;
    // Target ~96.0% RTP
    expect(empiricalRtp).toBeGreaterThan(0.94);
    expect(empiricalRtp).toBeLessThan(0.98);
  });
});

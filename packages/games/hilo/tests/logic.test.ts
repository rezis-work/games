import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  computeDisplayMultiplier,
  getStepProbability,
  hiloGameLogic,
  isGuessWinning,
} from "../src/logic.js";

describe("Hi-Lo Cards stateful logic & 99% RTP", () => {
  it("calculates exact step probabilities for Ace, middle ranks, and King", () => {
    expect(getStepProbability(1, "higher")).toBeCloseTo(12 / 13, 8);
    expect(getStepProbability(1, "lower")).toBeCloseTo(1 / 13, 8);
    expect(getStepProbability(7, "higher")).toBeCloseTo(7 / 13, 8);
    expect(getStepProbability(7, "lower")).toBeCloseTo(7 / 13, 8);
    expect(getStepProbability(13, "higher")).toBeCloseTo(1 / 13, 8);
    expect(getStepProbability(13, "lower")).toBeCloseTo(12 / 13, 8);

    // Ace-higher wins on 2..K, Ace-lower wins only on A
    expect(isGuessWinning(1, 2, "higher")).toBe(true);
    expect(isGuessWinning(1, 1, "higher")).toBe(false);
    expect(isGuessWinning(1, 1, "lower")).toBe(true);
    // King-lower wins on A..Q, King-higher wins only on K
    expect(isGuessWinning(13, 12, "lower")).toBe(true);
    expect(isGuessWinning(13, 13, "lower")).toBe(false);
    expect(isGuessWinning(13, 13, "higher")).toBe(true);
    // Middle ranks include ties
    expect(isGuessWinning(7, 7, "higher")).toBe(true);
    expect(isGuessWinning(7, 7, "lower")).toBe(true);
  });

  it("supports start, skip, guess, and cashout deterministically", () => {
    const rngA = new ProvablyFairRng({ serverSeed: "hilo-seed", clientSeed: "p1", nonce: 5 });
    const rngB = new ProvablyFairRng({ serverSeed: "hilo-seed", clientSeed: "p1", nonce: 5 });

    const startA = hiloGameLogic.start({ wager: 1000, config: {}, rng: rngA });
    const startB = hiloGameLogic.start({ wager: 1000, config: {}, rng: rngB });
    expect(startA).toEqual(startB);
    expect(startA.status).toBe("active");
    expect(startA.publicState.skipsRemaining).toBe(10);

    // Cashout before any winning guess must reject
    expect(() =>
      hiloGameLogic.applyAction({
        wager: 1000,
        serverState: startA.serverState,
        action: { type: "cashout" },
      }),
    ).toThrow();

    // Skip advances cursor without changing streak
    const skipped = hiloGameLogic.applyAction({
      wager: 1000,
      serverState: startA.serverState,
      action: { type: "skip" },
    });
    expect(skipped.status).toBe("active");
    expect(skipped.publicState.skipsRemaining).toBe(9);
    expect(skipped.publicState.trail).toHaveLength(2);
    expect(computeDisplayMultiplier(13 / 7, 1)).toBeCloseTo(1.83, 2);
  });

  it("converges near 99.0% RTP across 100,000 simulated 2-step Hi-Lo streaks", () => {
    const rng = new SimulationRng(515151);
    const rounds = 100_000;
    const wager = 1000;
    let totalWager = 0;
    let totalPayout = 0;

    for (let i = 0; i < rounds; i++) {
      let step = hiloGameLogic.start({ wager, config: {}, rng });
      totalWager += wager;

      // Always choose the higher-probability side for 2 steps, then cash out
      for (let s = 0; s < 2 && step.status === "active"; s++) {
        const cur = step.publicState.currentCard.value;
        const choice = cur <= 7 ? "higher" : "lower";
        step = hiloGameLogic.applyAction({
          wager,
          serverState: step.serverState,
          action: { type: "guess", choice },
        });
      }

      if (step.status === "active") {
        step = hiloGameLogic.applyAction({
          wager,
          serverState: step.serverState,
          action: { type: "cashout" },
        });
      }
      totalPayout += step.payout;
    }

    const rtp = totalPayout / totalWager;
    expect(rtp).toBeGreaterThan(0.97);
    expect(rtp).toBeLessThan(1.01);
  });
});

import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import { calculateMinesMultiplier, minesGameLogic } from "../src/logic.js";

describe("@casino/game-mines logic", () => {
  it("computes exact combinatorics multipliers with 1% house edge", () => {
    // 3 mines, 22 safe out of 25 -> P(1) = 22/25 = 0.88 -> 0.99 / 0.88 = 1.125
    expect(calculateMinesMultiplier(3, 1)).toBe(1.125);
    // 24 mines, 1 safe out of 25 -> P(1) = 1/25 = 0.04 -> 0.99 / 0.04 = 24.75
    expect(calculateMinesMultiplier(24, 1)).toBe(24.75);
  });

  it("hides mine locations while active and reveals them upon cashout or loss", () => {
    const rng = new ProvablyFairRng({ serverSeed: "srv-mines", clientSeed: "cli", nonce: 5 });
    const start = minesGameLogic.start({ wager: 1000, config: { mineCount: 5 }, rng });

    expect(start.status).toBe("active");
    expect(start.publicState.mines).toBeNull();
    expect(start.serverState.mines).toHaveLength(5);

    // Cashout before revealing should fail
    expect(() =>
      minesGameLogic.applyAction({
        wager: 1000,
        serverState: start.serverState,
        action: { type: "cashout" },
        rng,
      }),
    ).toThrow(/Reveal at least one/);

    // Pick a guaranteed safe tile
    const safeTile = Array.from({ length: 25 }, (_, i) => i).find(
      (t) => !start.serverState.mines.includes(t),
    )!;
    const step1 = minesGameLogic.applyAction({
      wager: 1000,
      serverState: start.serverState,
      action: { type: "reveal", tile: safeTile },
      rng,
    });
    expect(step1.status).toBe("active");
    expect(step1.publicState.mines).toBeNull();
    expect(step1.publicState.revealedSafe).toEqual([safeTile]);

    // Duplicate reveal rejected
    expect(() =>
      minesGameLogic.applyAction({
        wager: 1000,
        serverState: step1.serverState,
        action: { type: "reveal", tile: safeTile },
        rng,
      }),
    ).toThrow(/already revealed/);

    // Cashout succeeds and reveals mines
    const cashout = minesGameLogic.applyAction({
      wager: 1000,
      serverState: step1.serverState,
      action: { type: "cashout" },
      rng,
    });
    expect(cashout.status).toBe("cashed_out");
    expect(cashout.payout).toBeGreaterThan(1000);
    expect(cashout.publicState.mines).toEqual(start.serverState.mines);
  });

  it("auto-wins when all safe tiles are cleared", () => {
    const rng = new ProvablyFairRng({ serverSeed: "srv-clear", clientSeed: "cli", nonce: 1 });
    let step = minesGameLogic.start({ wager: 100, config: { mineCount: 24 }, rng });
    const onlySafe = Array.from({ length: 25 }, (_, i) => i).find(
      (t) => !step.serverState.mines.includes(t),
    )!;

    step = minesGameLogic.applyAction({
      wager: 100,
      serverState: step.serverState,
      action: { type: "reveal", tile: onlySafe },
      rng,
    });

    expect(step.status).toBe("won");
    expect(step.multiplier).toBe(24.75);
    expect(step.payout).toBe(2475);
  });

  it("converges to 99.0% empirical RTP across 100,000 simulated rounds", () => {
    const rng = new SimulationRng(99001);
    const wager = 1000;
    const strategies = [
      { mineCount: 3, targetReveals: 3 },
      { mineCount: 5, targetReveals: 2 },
    ];

    for (const strat of strategies) {
      let totalWagered = 0;
      let totalPayout = 0;

      for (let i = 0; i < 100_000; i++) {
        totalWagered += wager;
        let step = minesGameLogic.start({ wager, config: { mineCount: strat.mineCount }, rng });

        for (let pick = 0; pick < strat.targetReveals && step.status === "active"; pick++) {
          step = minesGameLogic.applyAction({
            wager,
            serverState: step.serverState,
            action: { type: "reveal", tile: pick },
            rng,
          });
        }
        if (step.status === "active") {
          step = minesGameLogic.applyAction({
            wager,
            serverState: step.serverState,
            action: { type: "cashout" },
            rng,
          });
        }
        totalPayout += step.payout;
      }

      const empiricalRtp = totalPayout / totalWagered;
      expect(empiricalRtp).toBeGreaterThan(0.975);
      expect(empiricalRtp).toBeLessThan(1.005);
    }
  });
});

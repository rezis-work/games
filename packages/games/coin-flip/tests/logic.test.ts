import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import { calculateCoinFlipMultiplier, coinFlipGameLogic } from "../src/logic.js";

describe("@casino/game-coin-flip logic", () => {
  it("computes exact 99.0% RTP doubling multipliers", () => {
    expect(calculateCoinFlipMultiplier(1)).toBe(1.98);
    expect(calculateCoinFlipMultiplier(2)).toBe(3.96);
    expect(calculateCoinFlipMultiplier(3)).toBe(7.92);
    expect(calculateCoinFlipMultiplier(10)).toBe(1013.76);
  });

  it("chains consecutive wins and settles cleanly on cashout", () => {
    const rng = new ProvablyFairRng({ serverSeed: "srv-cf", clientSeed: "cli", nonce: 2 });
    // First find a winning start side deterministically
    const probe = coinFlipGameLogic.start({ wager: 1000, config: { side: "heads" }, rng });
    const winSide = probe.serverState.outcomes[0]!;
    const rng2 = new ProvablyFairRng({ serverSeed: "srv-cf", clientSeed: "cli", nonce: 2 });

    let step = coinFlipGameLogic.start({ wager: 1000, config: { side: winSide }, rng: rng2 });
    expect(step.status).toBe("active");
    expect(step.publicState.streak).toBe(1);
    expect(step.publicState.currentMultiplier).toBe(1.98);

    const secondWinSide = step.serverState.outcomes[1]!;
    step = coinFlipGameLogic.applyAction({
      wager: 1000,
      serverState: step.serverState,
      action: { type: "flip", side: secondWinSide },
      rng: rng2,
    });
    expect(step.status).toBe("active");
    expect(step.publicState.streak).toBe(2);

    const cashed = coinFlipGameLogic.applyAction({
      wager: 1000,
      serverState: step.serverState,
      action: { type: "cashout" },
      rng: rng2,
    });
    expect(cashed.status).toBe("cashed_out");
    expect(cashed.payout).toBe(3960);
  });

  it("converges to 99.0% empirical RTP across 200,000 simulated streaks", () => {
    const rng = new SimulationRng(12001);
    const wager = 1000;

    for (const targetStreak of [1, 3]) {
      let totalWagered = 0;
      let totalPayout = 0;

      for (let i = 0; i < 200_000; i++) {
        totalWagered += wager;
        let step = coinFlipGameLogic.start({ wager, config: { side: "heads" }, rng });
        while (step.status === "active" && step.publicState.streak < targetStreak) {
          step = coinFlipGameLogic.applyAction({
            wager,
            serverState: step.serverState,
            action: { type: "flip", side: "tails" },
            rng,
          });
        }
        if (step.status === "active") {
          step = coinFlipGameLogic.applyAction({
            wager,
            serverState: step.serverState,
            action: { type: "cashout" },
            rng,
          });
        }
        totalPayout += step.payout;
      }

      const rtp = totalPayout / totalWagered;
      expect(rtp, `streak ${targetStreak}`).toBeGreaterThan(0.975);
      expect(rtp, `streak ${targetStreak}`).toBeLessThan(1.005);
    }
  });
});

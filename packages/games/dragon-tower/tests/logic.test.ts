import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  DRAGON_TOWER_DIFFICULTIES,
  calculateDragonTowerMultiplier,
  dragonTowerGameLogic,
} from "../src/logic.js";

describe("@casino/game-dragon-tower logic", () => {
  it("computes exact 99.0% RTP multipliers across all 4 difficulties", () => {
    expect(calculateDragonTowerMultiplier("easy", 1)).toBe(1.32); // 0.99 / (3/4)
    expect(calculateDragonTowerMultiplier("medium", 1)).toBe(1.485); // 0.99 / (2/3)
    expect(calculateDragonTowerMultiplier("hard", 1)).toBe(1.98); // 0.99 / (1/2)
    expect(calculateDragonTowerMultiplier("expert", 1)).toBe(2.97); // 0.99 / (1/3)
  });

  it("hides secret rows while active, supports climbing & cashing out, and auto-wins at floor 9", () => {
    const rng = new ProvablyFairRng({ serverSeed: "srv-dt", clientSeed: "cli", nonce: 3 });
    let step = dragonTowerGameLogic.start({ wager: 1000, config: { difficulty: "hard" }, rng });

    expect(step.status).toBe("active");
    expect(step.publicState.revealedRows).toBeNull();

    // Cashout on floor 0 rejected
    expect(() =>
      dragonTowerGameLogic.applyAction({
        wager: 1000,
        serverState: step.serverState,
        action: { type: "cashout" },
        rng,
      }),
    ).toThrow(/at least one floor/);

    // Climb all 9 floors picking the safe egg each time
    for (let floor = 0; floor < 9; floor++) {
      const safeCol = step.serverState.rows[floor]!.indexOf("egg");
      step = dragonTowerGameLogic.applyAction({
        wager: 1000,
        serverState: step.serverState,
        action: { type: "pick", col: safeCol },
        rng,
      });
    }

    expect(step.status).toBe("won");
    expect(step.multiplier).toBe(calculateDragonTowerMultiplier("hard", 9));
    expect(step.publicState.revealedRows).toHaveLength(9);
  });

  it("converges to 99.0% empirical RTP across 100,000 simulated climbs", () => {
    const rng = new SimulationRng(91001);
    const wager = 1000;

    for (const difficulty of DRAGON_TOWER_DIFFICULTIES) {
      let totalWagered = 0;
      let totalPayout = 0;
      const targetFloors = difficulty === "expert" ? 2 : 3;

      for (let i = 0; i < 100_000; i++) {
        totalWagered += wager;
        let step = dragonTowerGameLogic.start({ wager, config: { difficulty }, rng });
        for (let f = 0; f < targetFloors && step.status === "active"; f++) {
          step = dragonTowerGameLogic.applyAction({
            wager,
            serverState: step.serverState,
            action: { type: "pick", col: 0 },
            rng,
          });
        }
        if (step.status === "active") {
          step = dragonTowerGameLogic.applyAction({
            wager,
            serverState: step.serverState,
            action: { type: "cashout" },
            rng,
          });
        }
        totalPayout += step.payout;
      }

      const rtp = totalPayout / totalWagered;
      expect(rtp, difficulty).toBeGreaterThan(0.97);
      expect(rtp, difficulty).toBeLessThan(1.01);
    }
  });
});

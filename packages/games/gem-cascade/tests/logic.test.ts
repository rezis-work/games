import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  GEM_COLS,
  GEM_DEFS,
  GEM_ROWS,
  resolveGemCascadeRound,
  validateGemCascadeConfig,
} from "../src/logic.js";

describe("Gem Cascade (6×5 Tumble Slot) logic & RTP", () => {
  it("has weights summing to 100 and produces deterministic provably fair tumbles", () => {
    const totalWeight = GEM_DEFS.reduce((s, g) => s + g.weight, 0);
    expect(totalWeight).toBe(100);
    expect(validateGemCascadeConfig({})).toEqual({});

    const rngA = new ProvablyFairRng({ serverSeed: "gem-seed", clientSeed: "p1", nonce: 12 });
    const rngB = new ProvablyFairRng({ serverSeed: "gem-seed", clientSeed: "p1", nonce: 12 });
    const a = resolveGemCascadeRound({ wager: 1000, config: {}, rng: rngA });
    const b = resolveGemCascadeRound({ wager: 1000, config: {}, rng: rngB });
    expect(a).toEqual(b);
    expect(a.outcome.initialGrid).toHaveLength(GEM_COLS * GEM_ROWS);
    expect(a.outcome.finalGrid).toHaveLength(GEM_COLS * GEM_ROWS);
  });

  it("converges near ~96.2% RTP over 200,000 simulated spins", () => {
    const rng = new SimulationRng(654321);
    const rounds = 200_000;
    const wager = 1000;
    let totalWager = 0;
    let totalPayout = 0;
    let multiCascades = 0;

    for (let i = 0; i < rounds; i++) {
      const res = resolveGemCascadeRound({ wager, config: {}, rng });
      totalWager += wager;
      totalPayout += res.payout;
      if (res.outcome.cascades.length >= 2) {
        multiCascades++;
      }
    }

    const rtp = totalPayout / totalWager;
    expect(multiCascades).toBeGreaterThan(5_000);
    expect(rtp).toBeGreaterThan(0.94);
    expect(rtp).toBeLessThan(0.985);
  });
});

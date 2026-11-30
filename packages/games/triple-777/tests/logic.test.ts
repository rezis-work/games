import { ProvablyFairRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  RETRO_REEL_STRIPS,
  calculateExactTriple777Rtp,
  evaluateRetroLine,
  resolveTriple777Round,
} from "../src/logic.js";

describe("Triple 777 Retro Slot (3×3 Stepper) exact 110,592-state math & RTP", () => {
  it("stacks 2x/3x/5x Multiplier Wilds multiplicatively and awards 2,500x triple 5x wild jackpot", () => {
    const jackpot = evaluateRetroLine(0, ["wild_5x", "wild_5x", "wild_5x"]);
    expect(jackpot?.multiplier).toBe(2500);

    const stacked = evaluateRetroLine(0, ["seven_gold", "wild_2x", "wild_5x"]);
    expect(stacked?.wildMultiplier).toBe(10);
    expect(stacked?.multiplier).toBe(48);

    const mixedSevens = evaluateRetroLine(1, ["seven_blue", "seven_red", "wild_3x"]);
    expect(mixedSevens?.wildMultiplier).toBe(3);
    expect(mixedSevens?.multiplier).toBe(0.99);
  });

  it("produces deterministic provably fair spins", () => {
    expect(RETRO_REEL_STRIPS.map((s) => s.length)).toEqual([48, 48, 48]);
    const rngA = new ProvablyFairRng({ serverSeed: "t777-seed", clientSeed: "c1", nonce: 9 });
    const rngB = new ProvablyFairRng({ serverSeed: "t777-seed", clientSeed: "c1", nonce: 9 });
    expect(resolveTriple777Round({ wager: 1000, config: {}, rng: rngA })).toEqual(
      resolveTriple777Round({ wager: 1000, config: {}, rng: rngB }),
    );
  });

  it("achieves exact ~96.5% theoretical RTP across all 110,592 virtual reel combinations", () => {
    const exactRtp = calculateExactTriple777Rtp();
    expect(exactRtp).toBeGreaterThan(0.945);
    expect(exactRtp).toBeLessThan(0.975);
  });
});

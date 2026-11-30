import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import { resolveDragonTigerRound, validateDragonTigerConfig } from "../src/logic.js";

describe("Dragon Tiger logic & authentic 8-deck RTP", () => {
  it("validates bet config and produces deterministic provably fair showdowns", () => {
    expect(() =>
      validateDragonTigerConfig({ bets: { dragon: 0, tiger: 0, tie: 0, suitedTie: 0 } }),
    ).toThrow();

    const rngA = new ProvablyFairRng({ serverSeed: "dt-seed", clientSeed: "c", nonce: 4 });
    const rngB = new ProvablyFairRng({ serverSeed: "dt-seed", clientSeed: "c", nonce: 4 });
    const config = { bets: { dragon: 1000, tiger: 0, tie: 0, suitedTie: 0 } };
    expect(resolveDragonTigerRound({ wager: 1000, config, rng: rngA })).toEqual(
      resolveDragonTigerRound({ wager: 1000, config, rng: rngB }),
    );
  });

  it("matches theoretical 8-deck Dragon/Tiger (~96.27%) and Tie (~89.64%) RTP over 150,000 deals", () => {
    const rng = new SimulationRng(909090);
    const rounds = 150_000;
    const wager = 1000;
    let dragonReturn = 0;
    let tieReturn = 0;

    for (let i = 0; i < rounds; i++) {
      const resD = resolveDragonTigerRound({
        wager,
        config: { bets: { dragon: wager, tiger: 0, tie: 0, suitedTie: 0 } },
        rng,
      });
      dragonReturn += resD.payout;

      const resT = resolveDragonTigerRound({
        wager,
        config: { bets: { dragon: 0, tiger: 0, tie: wager, suitedTie: 0 } },
        rng,
      });
      tieReturn += resT.payout;
    }

    const dragonRtp = dragonReturn / (rounds * wager);
    const tieRtp = tieReturn / (rounds * wager);

    expect(dragonRtp).toBeGreaterThan(0.95);
    expect(dragonRtp).toBeLessThan(0.975);
    expect(tieRtp).toBeGreaterThan(0.86);
    expect(tieRtp).toBeLessThan(0.93);
  });
});

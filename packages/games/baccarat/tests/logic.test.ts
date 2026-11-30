import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  baccaratCardValue,
  resolveBaccaratRound,
  shouldBankerDraw,
  validateBaccaratConfig,
} from "../src/logic.js";

describe("Baccarat (Punto Banco) logic & authentic RTP", () => {
  it("computes authentic card values and Punto Banco banker 3rd-card tableau", () => {
    expect(baccaratCardValue("A")).toBe(1);
    expect(baccaratCardValue("9")).toBe(9);
    expect(baccaratCardValue("10")).toBe(0);
    expect(baccaratCardValue("K")).toBe(0);

    // Player stood: banker draws on 0..5, stands on 6..7
    expect(shouldBankerDraw(5, null)).toBe(true);
    expect(shouldBankerDraw(6, null)).toBe(false);

    // Banker 3 draws unless player 3rd card is 8
    expect(shouldBankerDraw(3, 7)).toBe(true);
    expect(shouldBankerDraw(3, 8)).toBe(false);
    // Banker 4 draws on 2..7
    expect(shouldBankerDraw(4, 1)).toBe(false);
    expect(shouldBankerDraw(4, 2)).toBe(true);
    expect(shouldBankerDraw(4, 7)).toBe(true);
    expect(shouldBankerDraw(4, 8)).toBe(false);
    // Banker 5 draws on 4..7
    expect(shouldBankerDraw(5, 3)).toBe(false);
    expect(shouldBankerDraw(5, 4)).toBe(true);
    expect(shouldBankerDraw(5, 7)).toBe(true);
    // Banker 6 draws on 6..7
    expect(shouldBankerDraw(6, 5)).toBe(false);
    expect(shouldBankerDraw(6, 6)).toBe(true);
    expect(shouldBankerDraw(6, 7)).toBe(true);
    expect(shouldBankerDraw(6, 8)).toBe(false);
    // Banker 7 always stands
    expect(shouldBankerDraw(7, 6)).toBe(false);
  });

  it("validates bet totals and produces deterministic provably fair deals", () => {
    expect(() => validateBaccaratConfig({ bets: { player: 0, banker: 0, tie: 0 } })).toThrow();

    const rngA = new ProvablyFairRng({ serverSeed: "baccarat-s", clientSeed: "p1", nonce: 3 });
    const rngB = new ProvablyFairRng({ serverSeed: "baccarat-s", clientSeed: "p1", nonce: 3 });
    const a = resolveBaccaratRound({
      wager: 1000,
      config: { bets: { player: 0, banker: 1000, tie: 0 } },
      rng: rngA,
    });
    const b = resolveBaccaratRound({
      wager: 1000,
      config: { bets: { player: 0, banker: 1000, tie: 0 } },
      rng: rngB,
    });
    expect(a).toEqual(b);
    expect(a.outcome.playerCards.length).toBeGreaterThanOrEqual(2);
    expect(a.outcome.playerCards.length).toBeLessThanOrEqual(3);
  });

  it("matches theoretical 8-deck Banker (~98.94%) and Player (~98.76%) RTP over 100,000 deals", () => {
    const rng = new SimulationRng(888222);
    const rounds = 100_000;
    const wager = 1000;

    let bankerReturn = 0;
    let playerReturn = 0;
    let tieReturn = 0;

    for (let i = 0; i < rounds; i++) {
      const resB = resolveBaccaratRound({
        wager,
        config: { bets: { player: 0, banker: wager, tie: 0 } },
        rng,
      });
      bankerReturn += resB.payout;

      const resP = resolveBaccaratRound({
        wager,
        config: { bets: { player: wager, banker: 0, tie: 0 } },
        rng,
      });
      playerReturn += resP.payout;

      const resT = resolveBaccaratRound({
        wager,
        config: { bets: { player: 0, banker: 0, tie: wager } },
        rng,
      });
      tieReturn += resT.payout;
    }

    const bankerRtp = bankerReturn / (rounds * wager);
    const playerRtp = playerReturn / (rounds * wager);
    const tieRtp = tieReturn / (rounds * wager);

    expect(bankerRtp).toBeGreaterThan(0.975);
    expect(bankerRtp).toBeLessThan(1.005);
    expect(playerRtp).toBeGreaterThan(0.972);
    expect(playerRtp).toBeLessThan(1.003);
    expect(tieRtp).toBeGreaterThan(0.82);
    expect(tieRtp).toBeLessThan(0.89);
  });
});

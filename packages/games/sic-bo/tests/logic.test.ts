import { ProvablyFairRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import { evaluateSicBoBet, resolveSicBoRound, validateSicBoConfig } from "../src/logic.js";

describe("Sic Bo (3-Dice Table) logic & exact 216-outcome RTP", () => {
  it("computes exact theoretical RTPs over all 216 possible 3-dice rolls", () => {
    const wager = 1000;
    let smallReturn = 0;
    let bigReturn = 0;
    let anyTripleReturn = 0;
    let specificTripleReturn = 0;
    let specificDoubleReturn = 0;
    let total10Return = 0;

    for (let d1 = 1; d1 <= 6; d1++) {
      for (let d2 = 1; d2 <= 6; d2++) {
        for (let d3 = 1; d3 <= 6; d3++) {
          const dice: [number, number, number] = [d1, d2, d3];
          smallReturn += evaluateSicBoBet({ type: "small", amount: wager }, dice).payout;
          bigReturn += evaluateSicBoBet({ type: "big", amount: wager }, dice).payout;
          anyTripleReturn += evaluateSicBoBet({ type: "any_triple", amount: wager }, dice).payout;
          specificTripleReturn += evaluateSicBoBet(
            { type: "specific_triple", value: 6, amount: wager },
            dice,
          ).payout;
          specificDoubleReturn += evaluateSicBoBet(
            { type: "specific_double", value: 4, amount: wager },
            dice,
          ).payout;
          total10Return += evaluateSicBoBet(
            { type: "total", value: 10, amount: wager },
            dice,
          ).payout;
        }
      }
    }

    const totalWager = 216 * wager;
    // Small & Big: 105/216 * 2 = 210/216 = 97.2222%
    expect(smallReturn / totalWager).toBeCloseTo(210 / 216, 6);
    expect(bigReturn / totalWager).toBeCloseTo(210 / 216, 6);
    // Any Triple: 6/216 * 31 = 186/216 = 86.1111%
    expect(anyTripleReturn / totalWager).toBeCloseTo(186 / 216, 6);
    // Specific Triple: 1/216 * 181 = 83.7963%
    expect(specificTripleReturn / totalWager).toBeCloseTo(181 / 216, 6);
    // Specific Double: 16/216 * 11 = 176/216 = 81.4815%
    expect(specificDoubleReturn / totalWager).toBeCloseTo(176 / 216, 6);
    // Total 10: 27/216 * 7 = 189/216 = 87.5000%
    expect(total10Return / totalWager).toBeCloseTo(189 / 216, 6);
  });

  it("ensures triples lose Small and Big bets per authentic casino rules", () => {
    expect(evaluateSicBoBet({ type: "small", amount: 1000 }, [2, 2, 2]).won).toBe(false);
    expect(evaluateSicBoBet({ type: "big", amount: 1000 }, [5, 5, 5]).won).toBe(false);
    expect(evaluateSicBoBet({ type: "any_triple", amount: 1000 }, [5, 5, 5]).payout).toBe(31_000);
    expect(
      evaluateSicBoBet({ type: "specific_triple", value: 5, amount: 1000 }, [5, 5, 5]).payout,
    ).toBe(181_000);
  });

  it("validates config and resolves deterministically with ProvablyFairRng", () => {
    expect(() => validateSicBoConfig({ bets: [] })).toThrow();
    expect(() =>
      validateSicBoConfig({ bets: [{ type: "total", value: 3, amount: 100 }] }),
    ).toThrow();

    const rngA = new ProvablyFairRng({ serverSeed: "sicbo-seed", clientSeed: "p", nonce: 2 });
    const rngB = new ProvablyFairRng({ serverSeed: "sicbo-seed", clientSeed: "p", nonce: 2 });
    const config = {
      bets: [
        { type: "big" as const, amount: 1000 },
        { type: "total" as const, value: 11, amount: 500 },
      ],
    };
    expect(resolveSicBoRound({ wager: 1500, config, rng: rngA })).toEqual(
      resolveSicBoRound({ wager: 1500, config, rng: rngB }),
    );
  });
});

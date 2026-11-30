import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  EUROPEAN_WHEEL_ORDER,
  getBetMultiplier,
  getCoveredNumbers,
  getRouletteColor,
  rouletteGameLogic,
} from "../src/logic.js";

describe("@casino/game-roulette logic", () => {
  it("contains all 37 unique European pockets (0–36) with 18 red, 18 black, 1 green", () => {
    expect(EUROPEAN_WHEEL_ORDER).toHaveLength(37);
    expect(new Set(EUROPEAN_WHEEL_ORDER).size).toBe(37);
    const reds = EUROPEAN_WHEEL_ORDER.filter((n) => getRouletteColor(n) === "red");
    const blacks = EUROPEAN_WHEEL_ORDER.filter((n) => getRouletteColor(n) === "black");
    const greens = EUROPEAN_WHEEL_ORDER.filter((n) => getRouletteColor(n) === "green");
    expect(reds).toHaveLength(18);
    expect(blacks).toHaveLength(18);
    expect(greens).toEqual([0]);
  });

  it("maintains exact 36/37 (97.30%) analytical RTP across all bet types", () => {
    const sampleBets = [
      { type: "straight" as const, numbers: [17], amount: 100 },
      { type: "split" as const, numbers: [17, 20], amount: 100 },
      { type: "street" as const, numbers: [1, 2, 3], amount: 100 },
      { type: "corner" as const, numbers: [1, 2, 4, 5], amount: 100 },
      { type: "dozen2" as const, amount: 100 },
      { type: "col1" as const, amount: 100 },
      { type: "red" as const, amount: 100 },
      { type: "even" as const, amount: 100 },
      { type: "high" as const, amount: 100 },
    ];

    for (const bet of sampleBets) {
      const covered = getCoveredNumbers(bet);
      const mult = getBetMultiplier(bet.type);
      expect((covered.length * mult) / 37, bet.type).toBeCloseTo(36 / 37, 8);
    }
  });

  it("enforces wager equality with sum of bets and determinism", () => {
    expect(() =>
      rouletteGameLogic.resolve({
        wager: 500,
        config: { bets: [{ type: "red", amount: 200 }] },
        rng: new ProvablyFairRng({ serverSeed: "s", clientSeed: "c", nonce: 0 }),
      }),
    ).toThrow(/must equal total wager/);

    const a = rouletteGameLogic.resolve({
      wager: 300,
      config: {
        bets: [
          { type: "red", amount: 200 },
          { type: "straight", numbers: [0], amount: 100 },
        ],
      },
      rng: new ProvablyFairRng({ serverSeed: "srv-roulette", clientSeed: "cli", nonce: 8 }),
    });
    const b = rouletteGameLogic.resolve({
      wager: 300,
      config: {
        bets: [
          { type: "red", amount: 200 },
          { type: "straight", numbers: [0], amount: 100 },
        ],
      },
      rng: new ProvablyFairRng({ serverSeed: "srv-roulette", clientSeed: "cli", nonce: 8 }),
    });
    expect(a).toEqual(b);
  });

  it("converges to 97.30% empirical RTP across 200,000 simulated spins", () => {
    const rng = new SimulationRng(22001);
    const wager = 300;
    let totalWagered = 0;
    let totalPayout = 0;

    for (let i = 0; i < 200_000; i++) {
      const res = rouletteGameLogic.resolve({
        wager,
        config: {
          bets: [
            { type: "red", amount: 100 },
            { type: "dozen1", amount: 100 },
            { type: "straight", numbers: [17], amount: 100 },
          ],
        },
        rng,
      });
      totalWagered += wager;
      totalPayout += res.payout;
    }

    const empiricalRtp = totalPayout / totalWagered;
    expect(empiricalRtp).toBeGreaterThan(0.958);
    expect(empiricalRtp).toBeLessThan(0.988);
  });
});

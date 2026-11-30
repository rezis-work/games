import { describe, expect, it } from "vitest";
import {
  GameRegistry,
  assertValidWager,
  calculatePayout,
  formatMoney,
  toMajorUnits,
  toMinorUnits,
} from "../src/index.js";

describe("@casino/game-sdk money utilities", () => {
  it("converts between major and minor units cleanly", () => {
    expect(toMinorUnits(10.5)).toBe(1050);
    expect(toMinorUnits(0.01)).toBe(1);
    expect(toMajorUnits(1050)).toBe(10.5);
    expect(formatMoney(123456)).toBe("$1,234.56");
    expect(formatMoney(5)).toBe("$0.05");
  });

  it("calculates payouts without float precision loss and without overpaying", () => {
    // Classic IEEE-754 gotcha: 100 * 1.15 === 114.99999999999999
    expect(calculatePayout(100, 1.15)).toBe(115);
    expect(calculatePayout(100, 1.98)).toBe(198);
    expect(calculatePayout(100, 1.159)).toBe(115);
    expect(calculatePayout(250, 2.5)).toBe(625);
    expect(calculatePayout(1000, 0)).toBe(0);
  });

  it("enforces wager bounds", () => {
    expect(assertValidWager(100, 10, 10_000)).toBe(100);
    expect(() => assertValidWager(5, 10, 10_000)).toThrow(/out of allowed range/);
    expect(() => assertValidWager(20_000, 10, 10_000)).toThrow(/out of allowed range/);
    expect(() => assertValidWager(10.5, 10, 10_000)).toThrow(/safe integer/);
  });
});

describe("GameRegistry", () => {
  it("registers and retrieves games by slug", () => {
    const registry = new GameRegistry();
    registry.register({
      kind: "single-step",
      manifest: {
        slug: "test-game",
        name: "Test Game",
        tagline: "Test",
        description: "Test description",
        category: "originals",
        mode: "single-step",
        rtp: 0.99,
        houseEdge: 0.01,
        minBet: 10,
        maxBet: 100_000,
        maxPayoutMultiplier: 100,
        accentColor: "#10b981",
      },
      validateConfig: (x) => x,
      resolve: () => ({ status: "lost", payout: 0, multiplier: 0, outcome: {} }),
    });

    expect(registry.has("test-game")).toBe(true);
    expect(registry.listManifests()).toHaveLength(1);
    expect(() => registry.getOrThrow("missing")).toThrow(/Unknown game slug/);
  });
});

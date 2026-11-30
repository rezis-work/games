import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import { type PokerCard, evaluatePokerHand, videoPokerGameLogic } from "../src/logic.js";

const c = (rank: PokerCard["rank"], suit: PokerCard["suit"]): PokerCard => ({ rank, suit });

describe("@casino/game-video-poker logic", () => {
  it("evaluates all 10 Jacks or Better hand ranks accurately", () => {
    expect(
      evaluatePokerHand([
        c("10", "spades"),
        c("J", "spades"),
        c("Q", "spades"),
        c("K", "spades"),
        c("A", "spades"),
      ]).handRank,
    ).toBe("royal_flush");

    expect(
      evaluatePokerHand([
        c("5", "hearts"),
        c("6", "hearts"),
        c("7", "hearts"),
        c("8", "hearts"),
        c("9", "hearts"),
      ]).handRank,
    ).toBe("straight_flush");

    expect(
      evaluatePokerHand([
        c("A", "spades"),
        c("2", "hearts"),
        c("3", "clubs"),
        c("4", "diamonds"),
        c("5", "spades"),
      ]).handRank,
    ).toBe("straight");

    expect(
      evaluatePokerHand([
        c("9", "spades"),
        c("9", "hearts"),
        c("9", "clubs"),
        c("9", "diamonds"),
        c("K", "spades"),
      ]).handRank,
    ).toBe("four_of_a_kind");

    expect(
      evaluatePokerHand([
        c("K", "spades"),
        c("K", "hearts"),
        c("K", "clubs"),
        c("4", "diamonds"),
        c("4", "spades"),
      ]).handRank,
    ).toBe("full_house");

    expect(
      evaluatePokerHand([
        c("2", "clubs"),
        c("5", "clubs"),
        c("8", "clubs"),
        c("J", "clubs"),
        c("K", "clubs"),
      ]).handRank,
    ).toBe("flush");

    expect(
      evaluatePokerHand([
        c("7", "spades"),
        c("7", "hearts"),
        c("7", "clubs"),
        c("2", "diamonds"),
        c("9", "spades"),
      ]).handRank,
    ).toBe("three_of_a_kind");

    expect(
      evaluatePokerHand([
        c("3", "spades"),
        c("3", "hearts"),
        c("8", "clubs"),
        c("8", "diamonds"),
        c("K", "spades"),
      ]).handRank,
    ).toBe("two_pair");

    // Jacks or Better pays 1x; Pair of 10s pays 0x
    expect(
      evaluatePokerHand([
        c("J", "spades"),
        c("J", "hearts"),
        c("3", "clubs"),
        c("7", "diamonds"),
        c("9", "spades"),
      ]).multiplier,
    ).toBe(1);

    expect(
      evaluatePokerHand([
        c("10", "spades"),
        c("10", "hearts"),
        c("3", "clubs"),
        c("7", "diamonds"),
        c("9", "spades"),
      ]).multiplier,
    ).toBe(0);
  });

  it("preserves held cards and replaces discarded cards deterministically", () => {
    const rng = new ProvablyFairRng({ serverSeed: "srv-vp", clientSeed: "cli", nonce: 4 });
    const dealt = videoPokerGameLogic.start({ wager: 1000, config: {}, rng });
    expect(dealt.status).toBe("active");

    const holds: [boolean, boolean, boolean, boolean, boolean] = [true, false, true, false, true];
    const drawn = videoPokerGameLogic.applyAction({
      wager: 1000,
      serverState: dealt.serverState,
      action: { type: "draw", holds },
      rng,
    });

    expect(drawn.publicState.active).toBe(false);
    expect(drawn.publicState.cards[0]).toEqual(dealt.publicState.cards[0]);
    expect(drawn.publicState.cards[2]).toEqual(dealt.publicState.cards[2]);
    expect(drawn.publicState.cards[4]).toEqual(dealt.publicState.cards[4]);
    expect(drawn.publicState.cards[1]).not.toEqual(dealt.publicState.cards[1]);
    expect(drawn.publicState.cards[3]).not.toEqual(dealt.publicState.cards[3]);
  });

  it("achieves realistic high RTP (~95%+) with a simple heuristic over 50,000 hands", () => {
    const rng = new SimulationRng(11001);
    const wager = 100;
    let totalWagered = 0;
    let totalPayout = 0;

    for (let i = 0; i < 50_000; i++) {
      const start = videoPokerGameLogic.start({ wager, config: {}, rng });
      const cards = start.publicState.cards;
      const ev = start.publicState.evaluation;

      // Simple strategy: hold winning cards; else hold any low pair; else hold high cards (J/Q/K/A)
      const holds: [boolean, boolean, boolean, boolean, boolean] = [
        false,
        false,
        false,
        false,
        false,
      ];
      if (ev.winningIndices.length > 0) {
        for (const idx of ev.winningIndices) holds[idx] = true;
      } else {
        const rankCounts = new Map<string, number[]>();
        cards.forEach((card, idx) => {
          const arr = rankCounts.get(card.rank) ?? [];
          arr.push(idx);
          rankCounts.set(card.rank, arr);
        });
        const pair = Array.from(rankCounts.values()).find((idxs) => idxs.length === 2);
        if (pair) {
          for (const idx of pair) holds[idx] = true;
        } else {
          cards.forEach((card, idx) => {
            if (card.rank === "J" || card.rank === "Q" || card.rank === "K" || card.rank === "A") {
              holds[idx] = true;
            }
          });
        }
      }

      const settled = videoPokerGameLogic.applyAction({
        wager,
        serverState: start.serverState,
        action: { type: "draw", holds },
        rng,
      });

      totalWagered += wager;
      totalPayout += settled.payout;
    }

    const rtp = totalPayout / totalWagered;
    expect(rtp).toBeGreaterThan(0.9);
    expect(rtp).toBeLessThan(1.02);
  });
});

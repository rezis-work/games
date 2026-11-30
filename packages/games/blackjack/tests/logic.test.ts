import { ProvablyFairRng, SimulationRng } from "@casino/rng";
import { describe, expect, it } from "vitest";
import {
  type BlackjackServerState,
  type PlayingCard,
  blackjackGameLogic,
  evaluateBlackjackHand,
} from "../src/logic.js";

const c = (rank: PlayingCard["rank"], suit: PlayingCard["suit"] = "spades"): PlayingCard => ({
  rank,
  suit,
});

describe("@casino/game-blackjack logic", () => {
  it("evaluates soft/hard Aces, natural Blackjack, and busts accurately", () => {
    expect(evaluateBlackjackHand([c("A"), c("K")])).toEqual({
      total: 21,
      soft: true,
      isBlackjack: true,
      isBust: false,
    });
    expect(evaluateBlackjackHand([c("A"), c("6")])).toEqual({
      total: 17,
      soft: true,
      isBlackjack: false,
      isBust: false,
    });
    expect(evaluateBlackjackHand([c("A"), c("6"), c("10")])).toEqual({
      total: 17,
      soft: false,
      isBlackjack: false,
      isBust: false,
    });
    expect(evaluateBlackjackHand([c("10"), c("8"), c("5")]).isBust).toBe(true);
  });

  it("hides dealer hole card while active and supports Double Down & Split additionalWager", () => {
    const rng = new ProvablyFairRng({ serverSeed: "srv-bj", clientSeed: "cli", nonce: 1 });
    const customPairState: BlackjackServerState = {
      shoe: [c("2"), c("3"), c("10"), c("9"), c("5"), c("6"), c("7"), c("8")],
      shoeIndex: 0,
      dealerCards: [c("6", "hearts"), c("10", "clubs")],
      hands: [
        {
          cards: [c("8", "spades"), c("8", "diamonds")],
          wager: 1000,
          doubled: false,
          isSplit: false,
          stood: false,
          outcome: "active",
          payout: 0,
        },
      ],
      activeHandIndex: 0,
      settled: false,
    };

    const pub = blackjackGameLogic.toPublicState(customPairState, false);
    expect(pub.dealerCards[1]).toBeNull();
    expect(pub.canSplit).toBe(true);
    expect(pub.canDouble).toBe(true);

    // Split adds additionalWager = 1000 and produces 2 hands
    const splitStep = blackjackGameLogic.applyAction({
      wager: 1000,
      serverState: customPairState,
      action: { type: "split" },
      rng,
    });
    expect(splitStep.additionalWager).toBe(1000);
    expect(splitStep.publicState.hands).toHaveLength(2);
    expect(splitStep.status).toBe("active");

    // Double on first split hand (8+2 = 10 -> draws 10 = 20)
    const dblStep = blackjackGameLogic.applyAction({
      wager: 2000,
      serverState: splitStep.serverState,
      action: { type: "double" },
      rng,
    });
    expect(dblStep.additionalWager).toBe(1000);
    expect(dblStep.publicState.hands[0]!.wager).toBe(2000);
    expect(dblStep.publicState.hands[0]!.total).toBe(20);
  });

  it("converges near ~99% RTP with simple S17 strategy across 50,000 hands", () => {
    const rng = new SimulationRng(44001);
    const wager = 1000;
    let totalWagered = 0;
    let totalPayout = 0;

    for (let i = 0; i < 50_000; i++) {
      let step = blackjackGameLogic.start({ wager, config: { decks: 6 }, rng });
      let roundWager = wager;

      while (step.status === "active") {
        const hand = step.publicState.hands[step.publicState.activeHandIndex]!;
        const up = step.publicState.dealerTotal;
        const action =
          step.publicState.canDouble &&
          !hand.soft &&
          (hand.total === 11 || (hand.total === 10 && up <= 9))
            ? ({ type: "double" } as const)
            : hand.total < 12 || (hand.total < 17 && up >= 7)
              ? ({ type: "hit" } as const)
              : ({ type: "stand" } as const);

        step = blackjackGameLogic.applyAction({
          wager: roundWager,
          serverState: step.serverState,
          action,
          rng,
        });
        if (step.additionalWager) {
          roundWager += step.additionalWager;
        }
      }

      totalWagered += roundWager;
      totalPayout += step.payout;
    }

    const empiricalRtp = totalPayout / totalWagered;
    expect(empiricalRtp).toBeGreaterThan(0.97);
    expect(empiricalRtp).toBeLessThan(1.01);
  });
});

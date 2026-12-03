import { describe, expect, it } from "vitest";
import {
  type BuraCard,
  type BuraGameState,
  applyBuraAction,
  buildBuraPlayerView,
  canDefenseBeatAttack,
  createBuraDeck,
  createInitialBuraState,
  getBuraLegalActions,
  runPendingBuraBotTurns,
  sumBuraPoints,
} from "../src/logic.js";

function card(rank: BuraCard["rank"], suit: BuraCard["suit"]): BuraCard {
  const deck = createBuraDeck();
  const found = deck.find((c) => c.rank === rank && c.suit === suit);
  if (!found) throw new Error(`Card not found: ${rank} ${suit}`);
  return found;
}

describe("@casino/game-bura official 20-card 3-Card Bura rules & 3-tier NPC engine", () => {
  it("builds a 20-card deck (J, Q, K, 10, A — NO 6/7/8/9) totaling 120 points, deals 3 each, and puts trump at the bottom of stock", () => {
    const deck = createBuraDeck();
    expect(deck).toHaveLength(20);
    expect(sumBuraPoints(deck)).toBe(120);
    expect(deck.some((c) => ["6", "7", "8", "9"].includes(c.rank))).toBe(false);

    const state = createInitialBuraState(11);
    expect(state.hands.p1).toHaveLength(3);
    expect(state.hands.p2).toHaveLength(3);
    expect(state.deck).toHaveLength(14);
    expect(state.deck[state.deck.length - 1]?.id).toBe(state.trumpCard.id);
    expect(state.trumpSuit).toBe(state.trumpCard.suit);

    // 10 beats King, Ace beats 10, King beats Queen, Queen beats Jack
    expect(canDefenseBeatAttack([card("K", "hearts")], [card("10", "hearts")], "spades")).toBe(
      true,
    );
    expect(canDefenseBeatAttack([card("10", "hearts")], [card("K", "hearts")], "spades")).toBe(
      false,
    );
    expect(canDefenseBeatAttack([card("10", "hearts")], [card("A", "hearts")], "spades")).toBe(
      true,
    );
    expect(canDefenseBeatAttack([card("J", "hearts")], [card("Q", "hearts")], "spades")).toBe(true);
  });

  it("enforces exact multi-card bipartite defense matching & sloughing", () => {
    // Attack with 10♥ + Q♥ (trump = ♠)
    const atk = [card("10", "hearts"), card("Q", "hearts")];
    // Defense with J♠ (trump) + A♥ -> J♠ beats 10♥ AND A♥ beats Q♥ (or A♥ beats 10♥ & J♠ beats Q♥)
    expect(canDefenseBeatAttack(atk, [card("J", "spades"), card("A", "hearts")], "spades")).toBe(
      true,
    );
    // Defense with A♥ + J♣ -> A♥ beats 10♥, but J♣ cannot beat Q♥ -> Attacker wins!
    expect(canDefenseBeatAttack(atk, [card("A", "hearts"), card("J", "clubs")], "spades")).toBe(
      false,
    );

    const base = createInitialBuraState(11);
    const custom: BuraGameState = {
      ...base,
      trumpSuit: "spades",
      hands: {
        p1: [card("10", "hearts"), card("Q", "hearts"), card("J", "clubs")],
        p2: [card("J", "diamonds"), card("Q", "diamonds"), card("K", "diamonds")],
      },
      leader: "p1",
      phase: "lead",
    };

    // P1 attacks with 2 hearts (10+3=13 pts); P2 sloughs J♦+Q♦ (2+3=5 pts) -> P1 wins all 4 cards (18 pts) and keeps lead!
    const afterAtk = applyBuraAction(custom, "p1", {
      type: "attack",
      cardIds: ["10_hearts", "Q_hearts"],
    });
    expect(afterAtk.phase).toBe("defend");
    const afterDef = applyBuraAction(afterAtk, "p2", {
      type: "defend",
      cardIds: ["J_diamonds", "Q_diamonds"],
    });
    expect(afterDef.leader).toBe("p1");
    expect(sumBuraPoints(afterDef.wonCards.p1)).toBe(18);
    expect(afterDef.hands.p1).toHaveLength(3);
    expect(afterDef.hands.p2).toHaveLength(3);
  });

  it("enforces memory-based 31 claim: true claim wins, false claim loses automatically", () => {
    const base = createInitialBuraState(11);
    const trueState: BuraGameState = {
      ...base,
      leader: "p1",
      phase: "lead",
      stakeLevel: 2,
      wonCards: {
        p1: [card("A", "hearts"), card("10", "hearts"), card("10", "clubs")], // 31 pts!
        p2: [],
      },
    };
    const won = applyBuraAction(trueState, "p1", { type: "declare_31" });
    expect(won.matchScore.p1).toBe(2);
    expect(won.lastRoundSummary?.kind).toBe("declared_31");

    const falseState: BuraGameState = {
      ...base,
      leader: "p1",
      phase: "lead",
      stakeLevel: 2,
      wonCards: {
        p1: [card("A", "hearts"), card("10", "hearts"), card("K", "clubs")], // 25 pts (< 31!)
        p2: [],
      },
    };
    const lost = applyBuraAction(falseState, "p1", { type: "declare_31" });
    expect(lost.matchScore.p2).toBe(2);
    expect(lost.lastRoundSummary?.kind).toBe("false_31");
  });

  it("enforces Davi -> Se -> Chari ownership rules, no consecutive raises, and Davi + Bura for 2 pts", () => {
    const base = createInitialBuraState(11);
    const state: BuraGameState = {
      ...base,
      trumpSuit: "spades",
      leader: "p1",
      phase: "lead",
      hands: {
        p1: [card("A", "spades"), card("10", "spades"), card("J", "spades")], // BURA!
        p2: [card("K", "hearts"), card("Q", "clubs"), card("J", "diamonds")],
      },
    };

    // P1 says Davi BEFORE revealing Bura!
    const afterDavi = applyBuraAction(state, "p1", { type: "raise" });
    expect(afterDavi.phase).toBe("responding_raise");
    expect(afterDavi.pendingRaise?.nextLevel).toBe(2);

    // P2 accepts Davi -> cube ownership passes to P2; P1 CANNOT say Se!
    const afterAccept = applyBuraAction(afterDavi, "p2", { type: "accept_raise" });
    expect(afterAccept.stakeLevel).toBe(2);
    expect(afterAccept.cubeOwner).toBe("p2");
    expect(getBuraLegalActions(afterAccept, "p1").canRaise).toBe(false);

    // P1 now reveals Bura and wins 2 points!
    const afterBura = applyBuraAction(afterAccept, "p1", { type: "declare_bura" });
    expect(afterBura.matchScore.p1).toBe(2);
    expect(afterBura.lastRoundSummary?.kind).toBe("bura");

    // Test Fold: if P2 folded to Davi, P1 wins 1 point (previous accepted level)
    const afterFold = applyBuraAction(afterDavi, "p2", { type: "fold_raise" });
    expect(afterFold.matchScore.p1).toBe(1);
    expect(afterFold.lastRoundSummary?.kind).toBe("fold");
  });

  it("allows Malutka to steal the lead even when not natural leader, and Counter-Bura beats lower Bura", () => {
    const base = createInitialBuraState(11);
    const malutkaState: BuraGameState = {
      ...base,
      trumpSuit: "spades",
      leader: "p1",
      phase: "lead",
      hands: {
        p1: [card("J", "hearts"), card("Q", "clubs"), card("K", "diamonds")],
        p2: [card("A", "hearts"), card("10", "hearts"), card("K", "hearts")], // Malutka!
      },
    };
    expect(getBuraLegalActions(malutkaState, "p2").canDeclareMalutka).toBe(true);
    const afterSteal = applyBuraAction(malutkaState, "p2", { type: "declare_malutka" });
    expect(afterSteal.leader).toBe("p2");
    expect(afterSteal.phase).toBe("defend");
    expect(afterSteal.tableAttack).toHaveLength(3);

    // Counter-Bura: P1 declares lower Bura (J,Q,K♠), P2 holds higher Bura (A,10♠ + ...) -> test strict 3-trump Counter-Bura
    // Note: in a 20-card deck there are 5 trumps total, so two players cannot both hold 3 trumps simultaneously in a live deal,
    // but counter-bura protection stays valid for custom states.
    const counterState: BuraGameState = {
      ...base,
      trumpSuit: "spades",
      leader: "p1",
      phase: "lead",
      hands: {
        p1: [card("J", "spades"), card("Q", "spades"), card("K", "spades")],
        p2: [card("A", "spades"), card("10", "spades"), card("K", "spades")],
      },
    };
    const afterCounter = applyBuraAction(counterState, "p1", { type: "declare_bura" });
    expect(afterCounter.matchScore.p2).toBe(1);
    expect(afterCounter.lastRoundSummary?.kind).toBe("counter_bura");
  });

  it("runs all 3 NPC bot tiers cleanly without illegal actions", () => {
    for (const profile of ["beginner", "professional", "guru"] as const) {
      let state = createInitialBuraState(11, Math.random, "p2");
      state = runPendingBuraBotTurns(state, profile);
      expect(state.turnNumber).toBeGreaterThanOrEqual(1);
      // Human responds until round advances cleanly
      const legal = getBuraLegalActions(state, "p1");
      if (legal.canRespondRaise) {
        state = applyBuraAction(state, "p1", { type: "accept_raise" });
        state = runPendingBuraBotTurns(state, profile);
      }
      const legal2 = getBuraLegalActions(state, "p1");
      if (legal2.canDefend) {
        const ids = state.hands.p1.slice(0, legal2.requiredDefenseCount).map((c) => c.id);
        state = applyBuraAction(state, "p1", { type: "defend", cardIds: ids });
        state = runPendingBuraBotTurns(state, profile);
      }
      expect(
        state.phase === "lead" ||
          state.phase === "defend" ||
          state.phase === "responding_raise" ||
          state.phase === "finished",
      ).toBe(true);
    }
  });

  it("supports face-down sloughing (გატანება) and hides sloughed cards from the opponent", () => {
    const base = createInitialBuraState(11, () => 0.1, "p1");
    const aceHearts = card("A", "hearts");
    const custom: BuraGameState = {
      ...base,
      trumpSuit: "hearts",
      leader: "p1",
      phase: "defend",
      tableAttack: [card("10", "spades")],
      hands: {
        p1: [card("J", "clubs"), card("Q", "clubs")],
        p2: [aceHearts, card("J", "diamonds"), card("K", "clubs")],
      },
    };
    // Even though p2 has Ace of Trumps (could cut!), choosing faceDown=true concedes the trick secretly
    const after = applyBuraAction(custom, "p2", {
      type: "defend",
      cardIds: [aceHearts.id],
      faceDown: true,
    });
    expect(after.leader).toBe("p1");
    const lastEv = after.recentActions[after.recentActions.length - 1];
    expect(lastEv?.kind).toBe("defend");
    if (lastEv?.kind === "defend") {
      expect(lastEv.faceDown).toBe(true);
      expect(lastEv.defenderWon).toBe(false);
    }
    // Opponent (p1) view must NOT see the face-down sloughed card!
    const p1View = buildBuraPlayerView(after, "p1");
    const p1LastEv = p1View.recentActions[p1View.recentActions.length - 1];
    if (p1LastEv?.kind === "defend") {
      expect(p1LastEv.faceDown).toBe(true);
      expect(p1LastEv.defenseCards).toEqual([]);
      expect(p1LastEv.defenseCount).toBe(1);
    }
  });
});

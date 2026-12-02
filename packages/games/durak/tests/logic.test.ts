import { describe, expect, it } from "vitest";
import {
  DURAK_BOT_PROFILE_IDS,
  type DurakBotProfile,
  type DurakCard,
  type DurakGameState,
  applyDurakAction,
  buildDurakPlayerView,
  calculateDurakEloUpdate,
  canBeat,
  chooseDurakBotAction,
  createDurakDeck,
  createInitialDurakState,
  getLegalActionsForSeat,
  isDurakSeatTurnToAct,
  pickRandomDurakBotProfile,
} from "../src/logic.js";

function card(rank: DurakCard["rank"], suit: DurakCard["suit"]): DurakCard {
  const values: Record<DurakCard["rank"], number> = {
    "6": 6,
    "7": 7,
    "8": 8,
    "9": 9,
    "10": 10,
    J: 11,
    Q: 12,
    K: 13,
    A: 14,
  };
  return { id: `${rank}_${suit}`, rank, suit, value: values[rank] };
}

describe("Durak PvP Engine (36-Card Podkidnoy & Perevodnoy)", () => {
  it("creates a standard 36-card deck and deals 6 each + 24 talon with trump at bottom", () => {
    const deck = createDurakDeck();
    expect(deck).toHaveLength(36);
    expect(new Set(deck.map((c) => c.id)).size).toBe(36);

    const state = createInitialDurakState("podkidnoy", () => 0.42);
    expect(state.hands.p1).toHaveLength(6);
    expect(state.hands.p2).toHaveLength(6);
    expect(state.deck).toHaveLength(24);
    expect(state.trumpCard).toEqual(state.deck[state.deck.length - 1]);
    expect(state.trumpSuit).toBe(state.trumpCard.suit);
  });

  it("enforces suit and trump beating rules accurately", () => {
    expect(canBeat(card("6", "spades"), card("7", "spades"), "hearts")).toBe(true);
    expect(canBeat(card("A", "spades"), card("K", "spades"), "hearts")).toBe(false);
    expect(canBeat(card("A", "spades"), card("6", "hearts"), "hearts")).toBe(true);
    expect(canBeat(card("9", "hearts"), card("8", "hearts"), "hearts")).toBe(false);
    expect(canBeat(card("9", "hearts"), card("A", "spades"), "hearts")).toBe(false);
    expect(canBeat(card("9", "spades"), card("A", "clubs"), "hearts")).toBe(false);
  });

  it("supports Podkidnoy throw-in, Bita discard, attacker-first refill, and role swap", () => {
    const state: DurakGameState = {
      variant: "podkidnoy",
      deck: [card("K", "clubs"), card("Q", "clubs"), card("6", "hearts")],
      trumpSuit: "hearts",
      trumpCard: card("6", "hearts"),
      hands: {
        p1: [card("7", "spades"), card("9", "clubs"), card("A", "diamonds")],
        p2: [card("9", "spades"), card("10", "clubs"), card("J", "diamonds")],
      },
      table: [],
      discardCount: 0,
      attacker: "p1",
      defender: "p2",
      phase: "bout",
      maxAttacksForBout: 3,
      boutNumber: 1,
      turnNumber: 1,
      winnerSeat: null,
      isDraw: false,
      winReason: null,
      lastEvent: "",
    };

    // p1 opens with 7♠
    let s = applyDurakAction(state, "p1", { type: "attack", cardId: "7_spades" });
    expect(s.table).toHaveLength(1);
    // p2 defends with 9♠
    s = applyDurakAction(s, "p2", { type: "defend", cardId: "9_spades", attackIndex: 0 });
    // Now 9♣ is a matching rank (9 is on table!) so p1 can throw it in or pass (Bita)
    const p1Legal = getLegalActionsForSeat(s, "p1");
    expect(p1Legal.canAttackCardIds).toEqual(["9_clubs"]);
    expect(p1Legal.canPass).toBe(true);

    // p1 throws in 9♣
    s = applyDurakAction(s, "p1", { type: "attack", cardId: "9_clubs" });
    expect(s.table).toHaveLength(2);

    // p2 beats 9♣ with 10♣ -> p1 has only A♦ left (no matching rank), so Bita auto-resolves!
    s = applyDurakAction(s, "p2", { type: "defend", cardId: "10_clubs", attackIndex: 1 });
    expect(s.table).toHaveLength(0);
    expect(s.discardCount).toBe(4);
    // Attacker (p1) drew first from 3-card deck up to 6 (p1 had 1 -> draws all 3 cards to reach 4), deck now empty!
    expect(s.deck).toHaveLength(0);
    expect(s.hands.p1).toHaveLength(4);
    expect(s.hands.p2).toHaveLength(1);
    // Roles swapped: p2 is now attacker!
    expect(s.attacker).toBe("p2");
    expect(s.defender).toBe("p1");
  });

  it("supports Take Cards with throw-in window and keeps same attacker", () => {
    const state: DurakGameState = {
      variant: "podkidnoy",
      deck: [card("A", "hearts")],
      trumpSuit: "hearts",
      trumpCard: card("A", "hearts"),
      hands: {
        p1: [card("8", "spades"), card("8", "clubs"), card("K", "diamonds")],
        p2: [card("6", "spades"), card("7", "clubs")],
      },
      table: [],
      discardCount: 0,
      attacker: "p1",
      defender: "p2",
      phase: "bout",
      maxAttacksForBout: 2,
      boutNumber: 1,
      turnNumber: 1,
      winnerSeat: null,
      isDraw: false,
      winReason: null,
      lastEvent: "",
    };

    let s = applyDurakAction(state, "p1", { type: "attack", cardId: "8_spades" });
    // p2 decides to take; p1 has 8♣ matching rank -> enters "taking" phase!
    s = applyDurakAction(s, "p2", { type: "take" });
    expect(s.phase).toBe("taking");
    expect(getLegalActionsForSeat(s, "p1").canAttackCardIds).toEqual(["8_clubs"]);
    expect(getLegalActionsForSeat(s, "p1").canPass).toBe(true);

    // p1 throws in 8♣ -> maxAttacksForBout (2) reached, so take auto-finalizes!
    s = applyDurakAction(s, "p1", { type: "attack", cardId: "8_clubs" });
    expect(s.phase).toBe("bout");
    expect(s.table).toHaveLength(0);
    // p2 now holds original 2 + 2 picked up = 4 cards
    expect(s.hands.p2).toHaveLength(4);
    // p1 drew the last talon card (A♥), now holds K♦ + A♥ = 2 cards
    expect(s.hands.p1).toHaveLength(2);
    expect(s.deck).toHaveLength(0);
    // Same attacker attacks again!
    expect(s.attacker).toBe("p1");
  });

  it("keeps extra throw-in optional when defender takes so attacker can save another Ace for next bout", () => {
    const state: DurakGameState = {
      variant: "podkidnoy",
      deck: [card("7", "hearts"), card("8", "diamonds")],
      trumpSuit: "hearts",
      trumpCard: card("8", "diamonds"),
      hands: {
        p1: [card("A", "spades"), card("A", "clubs"), card("9", "diamonds")],
        p2: [card("6", "spades"), card("7", "clubs"), card("8", "spades")],
      },
      table: [],
      discardCount: 0,
      attacker: "p1",
      defender: "p2",
      phase: "bout",
      maxAttacksForBout: 3,
      boutNumber: 1,
      turnNumber: 1,
      winnerSeat: null,
      isDraw: false,
      winReason: null,
      lastEvent: "",
    };

    // p1 plays A♠ while holding A♣
    let s = applyDurakAction(state, "p1", { type: "attack", cardId: "A_spades" });
    // p2 cannot beat A♠ and chooses to take
    s = applyDurakAction(s, "p2", { type: "take" });
    expect(s.phase).toBe("taking");

    // Throwing in A♣ is strictly OPTIONAL: p1 can pass immediately to keep A♣
    const p1Legal = getLegalActionsForSeat(s, "p1");
    expect(p1Legal.canAttackCardIds).toEqual(["A_clubs"]);
    expect(p1Legal.canPass).toBe(true);

    // p1 chooses NOT to give A♣ (clicks Pass / Let Opponent Take)
    s = applyDurakAction(s, "p1", { type: "pass" });
    expect(s.phase).toBe("bout");
    expect(s.table).toHaveLength(0);
    // p2 picked up ONLY A♠ (not A♣!)
    expect(s.hands.p2.some((c) => c.id === "A_spades")).toBe(true);
    expect(s.hands.p2.some((c) => c.id === "A_clubs")).toBe(false);
    // p1 STILL holds A♣ for the next round!
    expect(s.hands.p1.some((c) => c.id === "A_clubs")).toBe(true);
    // Same attacker keeps attacking!
    expect(s.attacker).toBe("p1");
  });

  it("supports Perevodnoy (Transfer) swapping attacker and defender", () => {
    const state: DurakGameState = {
      variant: "perevodnoy",
      deck: [card("A", "hearts")],
      trumpSuit: "hearts",
      trumpCard: card("A", "hearts"),
      hands: {
        p1: [card("Q", "spades"), card("K", "spades"), card("10", "hearts")],
        p2: [card("Q", "clubs"), card("7", "diamonds")],
      },
      table: [],
      discardCount: 0,
      attacker: "p1",
      defender: "p2",
      phase: "bout",
      maxAttacksForBout: 2,
      boutNumber: 1,
      turnNumber: 1,
      winnerSeat: null,
      isDraw: false,
      winReason: null,
      lastEvent: "",
    };

    let s = applyDurakAction(state, "p1", { type: "attack", cardId: "Q_spades" });
    const p2Legal = getLegalActionsForSeat(s, "p2");
    expect(p2Legal.canTransferCardIds).toEqual(["Q_clubs"]);

    s = applyDurakAction(s, "p2", { type: "transfer", cardId: "Q_clubs" });
    expect(s.table).toHaveLength(2);
    expect(s.attacker).toBe("p2");
    expect(s.defender).toBe("p1");
  });

  it("detects both clean victory and simultaneous empty-hand Draw, and hides opponent cards in player view", () => {
    const drawState: DurakGameState = {
      variant: "podkidnoy",
      deck: [],
      trumpSuit: "hearts",
      trumpCard: card("6", "hearts"),
      hands: {
        p1: [card("8", "spades")],
        p2: [card("9", "spades")],
      },
      table: [],
      discardCount: 34,
      attacker: "p1",
      defender: "p2",
      phase: "bout",
      maxAttacksForBout: 1,
      boutNumber: 12,
      turnNumber: 40,
      winnerSeat: null,
      isDraw: false,
      winReason: null,
      lastEvent: "",
    };

    // Verify player view hides opponent's secret card
    const viewP1 = buildDurakPlayerView(drawState, "p1");
    expect(viewP1.myHand).toHaveLength(1);
    expect(viewP1.opponentHandCount).toBe(1);
    expect((viewP1 as unknown as Record<string, unknown>).hands).toBeUndefined();

    let s = applyDurakAction(drawState, "p1", { type: "attack", cardId: "8_spades" });
    s = applyDurakAction(s, "p2", { type: "defend", cardId: "9_spades", attackIndex: 0 });
    expect(s.phase).toBe("finished");
    expect(s.isDraw).toBe(true);
    expect(s.winnerSeat).toBeNull();
    expect(s.winReason).toBe("draw");

    // ELO check for win & draw
    const winElo = calculateDurakEloUpdate(1200, 1200, 1);
    expect(winElo.newP1Elo).toBe(1216);
    expect(winElo.newP2Elo).toBe(1184);
    const drawElo = calculateDurakEloUpdate(1200, 1200, 0.5);
    expect(drawElo.p1Delta).toBe(0);
    expect(drawElo.p2Delta).toBe(0);
  });

  it("runs Beginner, Professional, and Guru Durak NPCs cleanly to completion in both Podkidnoy and Perevodnoy", () => {
    expect(DURAK_BOT_PROFILE_IDS).toEqual(["beginner", "professional", "guru"]);
    expect(DURAK_BOT_PROFILE_IDS).toContain(pickRandomDurakBotProfile(() => 0.4));

    const matchups: Array<["podkidnoy" | "perevodnoy", DurakBotProfile, DurakBotProfile]> = [
      ["podkidnoy", "beginner", "professional"],
      ["podkidnoy", "professional", "guru"],
      ["perevodnoy", "beginner", "guru"],
    ];

    for (let idx = 0; idx < matchups.length; idx++) {
      const [variant, p1Prof, p2Prof] = matchups[idx]!;
      let seed = 31337 + idx * 997;
      const rng = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      let st = createInitialDurakState(variant, rng, "p1");
      let steps = 0;
      while (st.phase !== "finished" && steps < 400) {
        steps++;
        const actor = isDurakSeatTurnToAct(st, "p1") ? "p1" : "p2";
        const prof = actor === "p1" ? p1Prof : p2Prof;
        const action = chooseDurakBotAction(st, actor, prof, rng);
        expect(action).not.toBeNull();
        st = applyDurakAction(st, actor, action!);
      }
      expect(st.phase).toBe("finished");
      expect(st.deck).toHaveLength(0);
    }
  });

  it("Guru NPC protects Aces during taking phase (passes instead of donating Ace)", () => {
    const takingState: DurakGameState = {
      variant: "podkidnoy",
      deck: [card("7", "hearts"), card("8", "diamonds")],
      trumpSuit: "hearts",
      trumpCard: card("8", "diamonds"),
      hands: {
        p1: [card("A", "clubs"), card("9", "diamonds")],
        p2: [card("6", "spades"), card("7", "clubs"), card("8", "spades")],
      },
      table: [{ attack: card("A", "spades"), defense: null }],
      discardCount: 0,
      attacker: "p1",
      defender: "p2",
      phase: "taking",
      maxAttacksForBout: 3,
      boutNumber: 1,
      turnNumber: 3,
      winnerSeat: null,
      isDraw: false,
      winReason: null,
      lastEvent: "",
    };

    const guruChoice = chooseDurakBotAction(takingState, "p1", "guru");
    expect(guruChoice).toEqual({ type: "pass" });
  });
});

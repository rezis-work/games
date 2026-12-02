import { describe, expect, it } from "vitest";
import {
  JOKER_BOT_PROFILE_IDS,
  type JokerBotProfile,
  type JokerCard,
  type JokerHandRow,
  type JokerSeat,
  type JokerTrickPlay,
  applyBid,
  applyCallTrump,
  applyPlayCard,
  buildJokerPlayerView,
  calculateJokerEloUpdates,
  calculatePairsPulkaSummary,
  calculatePulkaSummary,
  chooseBotBid,
  chooseBotPlay,
  chooseBotTrump,
  createInitialJokerState,
  createJokerDeck,
  evaluateTrickWinner,
  getForbiddenDealerBid,
  getHandSchedule,
  getLegalCardIds,
  getPartnerSeat,
  getTeamIndex,
  isPartnerCurrentlyWinningTrick,
  pickRandomJokerBotProfile,
  scorePairsHand,
  scoreSingleHand,
} from "../src/logic.js";

function card(suit: JokerCard["suit"], rank: JokerCard["rank"]): JokerCard {
  const rankMap: Record<JokerCard["rank"], number> = {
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
  const isJoker = rank === "6" && (suit === "spades" || suit === "clubs");
  return {
    id: isJoker ? (suit === "spades" ? "JOKER_1" : "JOKER_2") : `${rank}_${suit}`,
    suit,
    rank,
    value: rankMap[rank],
    isJoker,
  };
}

describe("@casino/game-joker rules & engine", () => {
  it("builds the official 36-card Georgian deck with black 6s as Jokers and red 6s as regular cards", () => {
    const deck = createJokerDeck();
    expect(deck).toHaveLength(36);
    const jokers = deck.filter((c) => c.isJoker);
    expect(jokers.map((c) => c.id).sort()).toEqual(["JOKER_1", "JOKER_2"]);
    expect(deck.find((c) => c.id === "6_hearts")?.isJoker).toBe(false);
    expect(deck.find((c) => c.id === "6_diamonds")?.isJoker).toBe(false);
  });

  it("produces accurate Standard (24-hand) and 9s Only (16-hand) schedules", () => {
    const std = getHandSchedule("standard");
    expect(std).toHaveLength(24);
    expect(std.map((s) => s.cardsDealt)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 9, 8, 7, 6, 5, 4, 3, 2, 1, 9, 9, 9, 9,
    ]);
    expect(std.filter((s) => s.isNinePulka)).toHaveLength(8);

    const nines = getHandSchedule("nines");
    expect(nines).toHaveLength(16);
    expect(nines.every((s) => s.cardsDealt === 9 && s.isNinePulka)).toBe(true);
  });

  it("enforces 3+6 dealing and trump calling on 9-card hands", () => {
    const state = createInitialJokerState("nines", "fixed", () => 0.42, 0);

    expect(state.phase).toBe("calling_trump");
    expect(state.trumpCaller).toBe(1);
    expect(state.activeSeat).toBe(1);
    expect(state.hands.every((h) => h.length === 3)).toBe(true);
    expect(state.pendingDeal.every((p) => p.length === 6)).toBe(true);

    // Non-caller cannot call trump
    expect(() => applyCallTrump(state, 0, "hearts")).toThrow();

    // Caller selects No Trump (უკოზირო) -> all 4 players receive remaining 6 cards
    const afterTrump = applyCallTrump(state, 1, null);
    expect(afterTrump.phase).toBe("bidding");
    expect(afterTrump.trumpSuit).toBeNull();
    expect(afterTrump.activeSeat).toBe(1);
    expect(afterTrump.hands.every((h) => h.length === 9)).toBe(true);
    expect(afterTrump.pendingDeal.every((p) => p.length === 0)).toBe(true);
  });

  it("enforces the Golden Rule (Dealer Restriction) during bidding", () => {
    // 3-card hand, dealer is seat 0 -> seats 1, 2, 3 bid 1, 1, 0 (sum = 2) -> dealer cannot bid 1
    expect(getForbiddenDealerBid([null, 1, 1, 0], 0, 3)).toBe(1);
    // If sum already exceeds cardsDealt (e.g., 2, 1, 1 -> sum = 4 > 3), no bid is forbidden
    expect(getForbiddenDealerBid([null, 2, 1, 1], 0, 3)).toBeNull();

    // Verify in live state on 1-card Standard hand (dealer 0 -> seats 1,2,3 bid 0,0,0 -> dealer cannot bid 1)
    let st = createInitialJokerState("standard", "fixed", () => 0.37, 0);
    expect(st.cardsDealt).toBe(1);
    st = applyBid(st, 1, 0);
    st = applyBid(st, 2, 0);
    st = applyBid(st, 3, 0);
    expect(getForbiddenDealerBid(st.bids, st.dealer, st.cardsDealt)).toBe(1);
    expect(() => applyBid(st, 0, 1)).toThrow(/dealer restriction/i);
    st = applyBid(st, 0, 0);
    expect(st.phase).toBe("playing");
  });

  it("enforces highest-of-called-suit on Lead High Joker, follow suit, must trump, and Jokers always legal", () => {
    const hand = [
      card("hearts", "8"),
      card("hearts", "K"),
      card("spades", "A"),
      card("spades", "6"), // JOKER_1
    ];

    // Lead High Joker calling Hearts -> MUST play highest Heart (K♥) or own Joker
    const highLeadTrick: JokerTrickPlay[] = [
      { seat: 0, card: card("clubs", "6"), jokerMode: "high", declaredSuit: "hearts" },
    ];
    expect(getLegalCardIds(hand, highLeadTrick, "diamonds").sort()).toEqual([
      "JOKER_1",
      "K_hearts",
    ]);

    // Lead Low Joker calling Hearts -> any Heart or Joker is legal
    const lowLeadTrick: JokerTrickPlay[] = [
      { seat: 0, card: card("clubs", "6"), jokerMode: "low", declaredSuit: "hearts" },
    ];
    expect(getLegalCardIds(hand, lowLeadTrick, "diamonds").sort()).toEqual([
      "8_hearts",
      "JOKER_1",
      "K_hearts",
    ]);

    // Void in Clubs (led suit), holding Trump (Spades) -> MUST play Trump or Joker
    const clubLeadTrick: JokerTrickPlay[] = [{ seat: 0, card: card("clubs", "A") }];
    expect(getLegalCardIds(hand, clubLeadTrick, "spades").sort()).toEqual(["A_spades", "JOKER_1"]);

    // Void in Clubs and No Trump -> any card is legal
    expect(getLegalCardIds(hand, clubLeadTrick, null).sort()).toEqual([
      "8_hearts",
      "A_spades",
      "JOKER_1",
      "K_hearts",
    ]);
  });

  it("evaluates all Georgian Joker trick edge cases accurately", () => {
    // 1. Lead High Joker calling Hearts vs Trump Spades -> Trump wins!
    const t1: JokerTrickPlay[] = [
      { seat: 0, card: card("spades", "6"), jokerMode: "high", declaredSuit: "hearts" },
      { seat: 1, card: card("hearts", "A") },
      { seat: 2, card: card("spades", "7") }, // trump!
      { seat: 3, card: card("hearts", "K") },
    ];
    expect(evaluateTrickWinner(t1, "spades")).toBe(2);

    // 2. Lead High Joker calling Spades (which IS trump) -> Lead High Joker wins!
    const t2: JokerTrickPlay[] = [
      { seat: 0, card: card("spades", "6"), jokerMode: "high", declaredSuit: "spades" },
      { seat: 1, card: card("spades", "A") },
      { seat: 2, card: card("spades", "K") },
      { seat: 3, card: card("hearts", "A") },
    ];
    expect(evaluateTrickWinner(t2, "spades")).toBe(0);

    // 3. Two High Jokers in same trick -> Second High Joker wins!
    const t3: JokerTrickPlay[] = [
      { seat: 0, card: card("spades", "6"), jokerMode: "high", declaredSuit: "spades" },
      { seat: 1, card: card("spades", "A") },
      { seat: 2, card: card("clubs", "6"), jokerMode: "high" },
      { seat: 3, card: card("spades", "K") },
    ];
    expect(evaluateTrickWinner(t3, "spades")).toBe(2);

    // 4. Following Low Joker ALWAYS loses (even against low card)
    const t4: JokerTrickPlay[] = [
      { seat: 0, card: card("diamonds", "6") },
      { seat: 1, card: card("spades", "6"), jokerMode: "low" },
      { seat: 2, card: card("hearts", "A") },
      { seat: 3, card: card("clubs", "A") },
    ];
    expect(evaluateTrickWinner(t4, null)).toBe(0);

    // 5. Lead Low Joker calling Hearts -> lowest Heart beats it; if nobody has Heart or Trump, lead takes it
    const t5a: JokerTrickPlay[] = [
      { seat: 0, card: card("spades", "6"), jokerMode: "low", declaredSuit: "hearts" },
      { seat: 1, card: card("hearts", "6") },
      { seat: 2, card: card("clubs", "A") },
      { seat: 3, card: card("diamonds", "A") },
    ];
    expect(evaluateTrickWinner(t5a, null)).toBe(1);

    const t5b: JokerTrickPlay[] = [
      { seat: 0, card: card("spades", "6"), jokerMode: "low", declaredSuit: "hearts" },
      { seat: 1, card: card("clubs", "A") },
      { seat: 2, card: card("diamonds", "K") },
      { seat: 3, card: card("clubs", "Q") },
    ];
    expect(evaluateTrickWinner(t5b, null)).toBe(0);
  });

  it("matches official Georgian Joker single-hand scoring and Pulka Premium walkthrough (700 / 290 / -300 / 750)", () => {
    // Single-hand scoring checks
    expect(scoreSingleHand(0, 0, 3, false, "fixed")).toBe(50);
    expect(scoreSingleHand(2, 2, 3, false, "fixed")).toBe(150);
    expect(scoreSingleHand(3, 3, 3, false, "fixed")).toBe(300); // Sweep
    expect(scoreSingleHand(1, 3, 3, false, "fixed")).toBe(30); // Over-trick
    expect(scoreSingleHand(2, 1, 3, false, "fixed")).toBe(-200); // Fixed Khishti Pulka 1/3
    expect(scoreSingleHand(2, 1, 9, true, "fixed")).toBe(-500); // Fixed Khishti Pulka 2/4
    expect(scoreSingleHand(4, 2, 9, true, "per_trick")).toBe(-200); // Modern -100/missed trick

    // Exact 4-hand Pulka Premium walkthrough:
    // Seat 0 (Giorgi): Perfect Pulka [100, 150, 200, 50] -> sum 500 + max(200) = 700
    // Seat 1 (Nino):   Miss on H2    [150,  20, 120, 200] -> sum 490 - cut max(200) from Giorgi = 290
    // Seat 2 (Luka):   Miss on H1    [-500, 100, 50,  50] -> sum -300 (no premium, Nino had no premium -> uncut!)
    // Seat 3 (Tamar):  Perfect Pulka [150, 200, 150,  50] -> sum 550 + max(200) = 750 (left neighbor Seat 0 ALSO has Premium -> protected!)
    const rows: JokerHandRow[] = [
      {
        handIndex: 0,
        pulkaIndex: 0,
        cardsDealt: 9,
        dealer: 0,
        trumpSuit: "spades",
        bids: [1, 2, 3, 2],
        taken: [1, 2, 2, 2],
        scores: [100, 150, -500, 150],
        cutByPremium: [false, false, false, false],
      },
      {
        handIndex: 1,
        pulkaIndex: 0,
        cardsDealt: 9,
        dealer: 1,
        trumpSuit: "hearts",
        bids: [2, 1, 1, 3],
        taken: [2, 2, 1, 3],
        scores: [150, 20, 100, 200],
        cutByPremium: [false, false, false, false],
      },
      {
        handIndex: 2,
        pulkaIndex: 0,
        cardsDealt: 9,
        dealer: 2,
        trumpSuit: "diamonds",
        bids: [3, 1, 0, 2],
        taken: [3, 1, 0, 2],
        scores: [200, 120, 50, 150],
        cutByPremium: [false, false, false, false],
      },
      {
        handIndex: 3,
        pulkaIndex: 0,
        cardsDealt: 9,
        dealer: 3,
        trumpSuit: "clubs",
        bids: [0, 3, 0, 0],
        taken: [0, 3, 0, 0],
        scores: [50, 200, 50, 50],
        cutByPremium: [false, false, false, false],
      },
    ];

    const summary = calculatePulkaSummary(0, rows);
    expect(summary.hasPremium).toEqual([true, false, false, true]);
    expect(summary.premiumBonus).toEqual([200, 0, 0, 200]);
    expect(summary.premiumCut).toEqual([0, 200, 0, 0]);
    expect(summary.pulkaTotals).toEqual([700, 290, -300, 750]);
    // Verify the exact cell marked cutByPremium on the sheet for Nino (row 3, seat 1 = 200)
    expect(rows[3]!.cutByPremium[1]).toBe(true);
    expect(rows[2]!.cutByPremium[0]).toBe(false);
  });

  it("sanitizes hidden opponent hands and pendingDeal in player views", () => {
    const state = createInitialJokerState("nines", "fixed", () => 0.19, 0);

    const view = buildJokerPlayerView(state, 2);
    expect(view.mySeat).toBe(2);
    expect(view.myHand).toEqual(state.hands[2]);
    expect(view.handCounts).toEqual([3, 3, 3, 3]);
    expect("hands" in view).toBe(false);
    expect("pendingDeal" in view).toBe(false);
  });

  it("completes a full 16-hand 9s-Only match driven by Smart Bots with exact Pulka totals & zero-sum ELO", () => {
    let seed = 1337;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let state = createInitialJokerState("nines", "fixed", rng, 0);

    let steps = 0;
    while (state.phase !== "finished" && steps < 3000) {
      steps++;
      const seat: JokerSeat = state.activeSeat;
      if (state.phase === "calling_trump") {
        const trump = chooseBotTrump(state.hands[seat]!);
        state = applyCallTrump(state, seat, trump);
      } else if (state.phase === "bidding") {
        const bid = chooseBotBid(state, seat);
        state = applyBid(state, seat, bid);
      } else if (state.phase === "playing") {
        const play = chooseBotPlay(state, seat);
        state = applyPlayCard(state, seat, play, rng);
      }
    }

    expect(state.phase).toBe("finished");
    expect(state.history).toHaveLength(16);
    expect(state.pulkaSummaries).toHaveLength(4);
    expect(state.winnerSeats.length).toBeGreaterThanOrEqual(1);

    // Total cumulative score MUST equal sum of the 4 Pulka totals for every seat
    for (let s = 0; s < 4; s++) {
      const sumPulkas = state.pulkaSummaries.reduce((acc, p) => acc + p.pulkaTotals[s]!, 0);
      expect(state.totals[s]).toBe(sumPulkas);
    }

    // Pairwise 4-player ELO check (returns updated ratings)
    const nextElos = calculateJokerEloUpdates([1200, 1200, 1200, 1200], state.totals);
    expect(nextElos).toHaveLength(4);
    const eloDeltaSum = nextElos.reduce((a, b) => a + (b - 1200), 0);
    expect(Math.abs(eloDeltaSum)).toBeLessThanOrEqual(4); // integer rounding tolerance
  });

  it("completes a full 24-hand Standard match driven by Smart Bots", () => {
    let seed = 9001;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let state = createInitialJokerState("standard", "per_trick", rng, 2);

    let steps = 0;
    while (state.phase !== "finished" && steps < 4000) {
      steps++;
      const seat: JokerSeat = state.activeSeat;
      if (state.phase === "calling_trump") {
        state = applyCallTrump(state, seat, chooseBotTrump(state.hands[seat]!));
      } else if (state.phase === "bidding") {
        state = applyBid(state, seat, chooseBotBid(state, seat));
      } else if (state.phase === "playing") {
        state = applyPlayCard(state, seat, chooseBotPlay(state, seat), rng);
      }
    }

    expect(state.phase).toBe("finished");
    expect(state.history).toHaveLength(24);
    expect(state.pulkaSummaries).toHaveLength(4);
    // Verify that starting Hand 2 cleans the table (lastCompletedTrick === null) and records replay events
    let hand1 = createInitialJokerState("standard", "fixed", () => 0.31, 0);
    // 1-card hand: 4 bids + 4 plays -> deals Hand 2!
    for (let i = 0; i < 4; i++) {
      const seat = hand1.activeSeat;
      hand1 = applyBid(hand1, seat, chooseBotBid(hand1, seat));
    }
    for (let i = 0; i < 4; i++) {
      const seat = hand1.activeSeat;
      hand1 = applyPlayCard(hand1, seat, chooseBotPlay(hand1, seat), () => 0.31);
    }
    expect(hand1.handIndex).toBe(1);
    expect(hand1.currentTrick).toEqual([]);
    expect(hand1.lastCompletedTrick).toBeNull();
    expect(hand1.recentActions?.some((e) => e.type === "play" && e.handCompleted)).toBe(true);
  });

  it("runs all 7 NPC personalities (beginner, intermediate, master, guru, hammer, selfish, gambler) legally across full matches", () => {
    expect(JOKER_BOT_PROFILE_IDS).toEqual([
      "beginner",
      "intermediate",
      "master",
      "guru",
      "hammer",
      "selfish",
      "gambler",
    ]);
    expect(JOKER_BOT_PROFILE_IDS).toContain(pickRandomJokerBotProfile(() => 0.6));

    // Match 1: Beginner + Master + Guru + Hammer
    // Match 2: Intermediate + Selfish + Gambler + Hammer
    const lineups: Array<[JokerBotProfile, JokerBotProfile, JokerBotProfile, JokerBotProfile]> = [
      ["beginner", "master", "guru", "hammer"],
      ["intermediate", "selfish", "gambler", "hammer"],
    ];

    for (let lIdx = 0; lIdx < lineups.length; lIdx++) {
      const profiles = lineups[lIdx]!;
      let seed = 4242 + lIdx * 777;
      const rng = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      let st = createInitialJokerState("nines", "fixed", rng, 0);
      let steps = 0;
      while (st.phase !== "finished" && steps < 3000) {
        steps++;
        const seat = st.activeSeat;
        const prof = profiles[seat]!;
        if (st.phase === "calling_trump") {
          st = applyCallTrump(st, seat, chooseBotTrump(st.hands[seat]!, prof, rng));
        } else if (st.phase === "bidding") {
          st = applyBid(st, seat, chooseBotBid(st, seat, prof, rng));
        } else if (st.phase === "playing") {
          st = applyPlayCard(st, seat, chooseBotPlay(st, seat, prof, rng), rng);
        }
      }
      expect(st.phase).toBe("finished");
      expect(st.history).toHaveLength(16);
    }
  });

  it("Hammer NPC actively sabotages the leading rival (steals needed tricks & forces over-tricks when full)", () => {
    const base = createInitialJokerState("nines", "fixed", () => 0.25, 0);
    // Seat 0 is the leading target (score +500), Seat 1 is Hammer (has Ace & 7 of Hearts)
    const sabotageStealState = {
      ...base,
      phase: "playing" as const,
      trumpSuit: null,
      activeSeat: 1 as JokerSeat,
      totals: [500, 0, 100, 100] as [number, number, number, number],
      bids: [3, 0, 2, 2] as [number | null, number | null, number | null, number | null],
      tricksTaken: [1, 0, 0, 0] as [number, number, number, number], // Target Seat 0 still NEEDS tricks, Hammer bid 0!
      hands: [
        [card("clubs", "9")],
        [card("hearts", "A"), card("hearts", "7")],
        [card("clubs", "10")],
        [card("clubs", "J")],
      ] as [JokerCard[], JokerCard[], JokerCard[], JokerCard[]],
      currentTrick: [{ seat: 0 as JokerSeat, card: card("hearts", "K") }],
    };

    // Even though Hammer bid 0, Hammer STEALS the trick from Seat 0 with A♥ to wreck Seat 0!
    const stealPlay = chooseBotPlay(sabotageStealState, 1, "hammer");
    expect(stealPlay.cardId).toBe("A_hearts");

    // Now flip it: Target Seat 0 ALREADY HIT their bid (3/3) and is accidentally winning with K♥ ->
    // Hammer plays 7♥ underneath to FORCE an unwanted over-trick onto Seat 0!
    const forceOverState = {
      ...sabotageStealState,
      bids: [3, 4, 2, 2] as [number | null, number | null, number | null, number | null],
      tricksTaken: [3, 0, 0, 0] as [number, number, number, number],
    };
    const dumpPlay = chooseBotPlay(forceOverState, 1, "hammer");
    expect(dumpPlay.cardId).toBe("7_hearts");
  });

  it("scores 2v2 Pairs (პარაში) single hands accurately (combined bids/tricks, Double-Pass +100/+50, sweep, over-trick, Khishti)", () => {
    expect(getPartnerSeat(0)).toBe(2);
    expect(getPartnerSeat(1)).toBe(3);
    expect(getTeamIndex(0)).toBe(0);
    expect(getTeamIndex(2)).toBe(0);
    expect(getTeamIndex(1)).toBe(1);
    expect(getTeamIndex(3)).toBe(1);

    // Combined Exact (e.g. Seat 0 bid 2 + Seat 2 bid 3 = 5, took 4 + 1 = 5 -> 5*50+50 = 300)
    expect(scorePairsHand(5, 5, 9, true, "fixed", 100)).toBe(300);
    // Double-Pass exact (0+0 / 0 -> +100 Tbilisi default OR +50 house toggle)
    expect(scorePairsHand(0, 0, 9, true, "fixed", 100)).toBe(100);
    expect(scorePairsHand(0, 0, 9, true, "fixed", 50)).toBe(50);
    expect(scorePairsHand(0, 0, 1, false, "fixed", 100)).toBe(100);
    // 1-card hand where everyone passes (0+0+0+0): team that takes 1 gets +10, other gets +100
    expect(scorePairsHand(0, 1, 1, false, "fixed", 100)).toBe(10);
    // Combined Sweep (all 9 tricks)
    expect(scorePairsHand(9, 9, 9, true, "fixed", 100)).toBe(900);
    // Over-trick
    expect(scorePairsHand(3, 5, 9, true, "fixed", 100)).toBe(50);
    // Khishti (fixed vs per-trick)
    expect(scorePairsHand(5, 3, 9, true, "fixed", 100)).toBe(-500);
    expect(scorePairsHand(5, 3, 6, false, "fixed", 100)).toBe(-200);
    expect(scorePairsHand(5, 3, 9, true, "per_trick", 100)).toBe(-200);
  });

  it("computes 2-Team Pulka Premium (პრემია) accurately: one team cuts other vs both perfect mutual protection", () => {
    // Scenario A: Team 0 (Seats 0 & 2) is perfect across 4 hands, Team 1 (Seats 1 & 3) missed Hand 2
    const rowsA: JokerHandRow[] = [
      {
        handIndex: 0,
        pulkaIndex: 0,
        cardsDealt: 9,
        dealer: 0,
        trumpSuit: "spades",
        bids: [2, 2, 3, 1], // Team0 bid 5, Team1 bid 3
        taken: [4, 2, 1, 2], // Team0 took 5 (exact -> 300), Team1 took 4 (over -> 40)
        scores: [300, 40, 300, 40],
        cutByPremium: [false, false, false, false],
      },
      {
        handIndex: 1,
        pulkaIndex: 0,
        cardsDealt: 9,
        dealer: 1,
        trumpSuit: "hearts",
        bids: [0, 3, 0, 2], // Team0 Double Pass (0), Team1 bid 5
        taken: [0, 3, 0, 2], // Wait: 9 cards -> let's use 5-card Pulka hands to be realistic
        scores: [100, 300, 100, 300],
        cutByPremium: [false, false, false, false],
      },
    ];
    // Hand 1: Team0 took 5==5 (300), Team1 took 4!=3 (40)
    // Hand 2: Team0 took 0==0 (100), Team1 took 5==5 (300)
    const sumA = calculatePairsPulkaSummary(0, rowsA);
    expect(sumA.hasPremium).toEqual([true, false, true, false]);
    expect(sumA.premiumBonus).toEqual([300, 0, 300, 0]);
    expect(sumA.premiumCut).toEqual([0, 300, 0, 300]);
    expect(sumA.pulkaTotals).toEqual([700, 40, 700, 40]);
    // Both partner slots on Team 1's highest positive row (row 1 = 300) must be marked cutByPremium!
    expect(rowsA[1]!.cutByPremium).toEqual([false, true, false, true]);

    // Scenario B: BOTH teams perfect -> mutual protection, neither cuts the other!
    const rowsB: JokerHandRow[] = [
      {
        handIndex: 0,
        pulkaIndex: 0,
        cardsDealt: 5,
        dealer: 0,
        trumpSuit: "spades",
        bids: [1, 1, 2, 1], // Team0 = 3, Team1 = 2
        taken: [2, 0, 1, 2], // Team0 = 3 (200), Team1 = 2 (150)
        scores: [200, 150, 200, 150],
        cutByPremium: [false, false, false, false],
      },
    ];
    const sumB = calculatePairsPulkaSummary(0, rowsB);
    expect(sumB.hasPremium).toEqual([true, true, true, true]);
    expect(sumB.premiumBonus).toEqual([200, 150, 200, 150]);
    expect(sumB.premiumCut).toEqual([0, 0, 0, 0]);
    expect(sumB.pulkaTotals).toEqual([400, 300, 400, 300]);
    expect(rowsB[0]!.cutByPremium).toEqual([false, false, false, false]);
  });

  it("prevents friendly-fire in 2v2 Pairs: partner-aware bots duck when partner is winning, while Selfish Guru still steals", () => {
    const base = createInitialJokerState("nines", "fixed", () => 0.5, 0, "pairs", 100);
    // Seat 0 led A♥, Seat 1 played 7♥ -> Seat 0 (partner of Seat 2) is currently winning!
    // Seat 2 holds JOKER_1 and 8♥ and Team 0 still needs tricks.
    const pairState = {
      ...base,
      phase: "playing" as const,
      trumpSuit: "spades" as const,
      activeSeat: 2 as JokerSeat,
      bids: [2, 2, 2, 2] as [number | null, number | null, number | null, number | null],
      tricksTaken: [0, 0, 0, 0] as [number, number, number, number],
      hands: [
        [card("diamonds", "9")],
        [card("diamonds", "10")],
        [card("spades", "6"), card("hearts", "8")], // JOKER_1 + 8♥
        [card("hearts", "9")],
      ] as [JokerCard[], JokerCard[], JokerCard[], JokerCard[]],
      currentTrick: [
        { seat: 0 as JokerSeat, card: card("hearts", "A") },
        { seat: 1 as JokerSeat, card: card("hearts", "7") },
      ],
    };

    expect(isPartnerCurrentlyWinningTrick(pairState, 2)).toBe(true);
    expect(isPartnerCurrentlyWinningTrick(pairState, 3)).toBe(false);

    // Guru bot MUST duck with 8♥ and NOT burn High Joker on its own partner's A♥!
    const guruPlay = chooseBotPlay(pairState, 2, "guru");
    expect(guruPlay.cardId).toBe("8_hearts");

    // Selfish Guru ignores partner and plays High Joker for its own personal bid!
    const selfishPlay = chooseBotPlay(pairState, 2, "selfish");
    expect(selfishPlay.cardId).toBe("JOKER_1");
    expect(selfishPlay.jokerMode).toBe("high");
  });

  it("completes a full 16-hand 2v2 Pairs (პარაში) match driven by bots with identical partner totals", () => {
    let seed = 7777;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let state = createInitialJokerState("nines", "fixed", rng, 0, "pairs", 100);
    const profiles: [JokerBotProfile, JokerBotProfile, JokerBotProfile, JokerBotProfile] = [
      "guru",
      "hammer",
      "master",
      "gambler",
    ];

    let steps = 0;
    while (state.phase !== "finished" && steps < 3000) {
      steps++;
      const seat = state.activeSeat;
      const prof = profiles[seat]!;
      if (state.phase === "calling_trump") {
        state = applyCallTrump(state, seat, chooseBotTrump(state.hands[seat]!, prof, rng));
      } else if (state.phase === "bidding") {
        state = applyBid(state, seat, chooseBotBid(state, seat, prof, rng));
      } else if (state.phase === "playing") {
        state = applyPlayCard(state, seat, chooseBotPlay(state, seat, prof, rng), rng);
      }
    }

    expect(state.phase).toBe("finished");
    expect(state.teamMode).toBe("pairs");
    expect(state.history).toHaveLength(16);
    expect(state.pulkaSummaries).toHaveLength(4);
    // Partners MUST have identical team scores!
    expect(state.totals[0]).toBe(state.totals[2]);
    expect(state.totals[1]).toBe(state.totals[3]);
    expect([2, 4]).toContain(state.winnerSeats.length);
  });
});

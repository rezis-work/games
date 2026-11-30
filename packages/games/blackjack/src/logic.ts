import {
  type MinorUnits,
  type RoundStatus,
  type StatefulGameLogic,
  type StatefulStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { BLACKJACK_MANIFEST } from "./manifest.js";

export type Suit = "spades" | "hearts" | "diamonds" | "clubs";
export type Rank = "A" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K";

export interface PlayingCard {
  readonly rank: Rank;
  readonly suit: Suit;
}

export type HandOutcome = "active" | "blackjack" | "win" | "push" | "bust" | "lose";

export interface PlayerHandState {
  readonly cards: readonly PlayingCard[];
  readonly wager: MinorUnits;
  readonly doubled: boolean;
  readonly isSplit: boolean;
  readonly stood: boolean;
  readonly outcome: HandOutcome;
  readonly payout: MinorUnits;
}

export interface BlackjackConfig {
  readonly decks?: number;
}

export type BlackjackAction =
  | { readonly type: "hit" }
  | { readonly type: "stand" }
  | { readonly type: "double" }
  | { readonly type: "split" };

export interface BlackjackServerState {
  readonly shoe: readonly PlayingCard[];
  readonly shoeIndex: number;
  readonly dealerCards: readonly PlayingCard[];
  readonly hands: readonly PlayerHandState[];
  readonly activeHandIndex: number;
  readonly settled: boolean;
}

export interface BlackjackPublicHand {
  readonly cards: readonly PlayingCard[];
  readonly total: number;
  readonly soft: boolean;
  readonly wager: MinorUnits;
  readonly doubled: boolean;
  readonly isSplit: boolean;
  readonly outcome: HandOutcome;
  readonly payout: MinorUnits;
}

export interface BlackjackPublicState {
  /** Second dealer card is `null` (face down) while the round is still active */
  readonly dealerCards: readonly (PlayingCard | null)[];
  readonly dealerTotal: number;
  readonly dealerRevealed: boolean;
  readonly hands: readonly BlackjackPublicHand[];
  readonly activeHandIndex: number;
  readonly active: boolean;
  readonly canHit: boolean;
  readonly canStand: boolean;
  readonly canDouble: boolean;
  readonly canSplit: boolean;
  readonly totalPayout: MinorUnits;
}

const SUITS: readonly Suit[] = ["spades", "hearts", "diamonds", "clubs"];
const RANKS: readonly Rank[] = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

export function cardPointValue(rank: Rank): number {
  if (rank === "A") return 11;
  if (rank === "K" || rank === "Q" || rank === "J") return 10;
  return Number(rank);
}

export function evaluateBlackjackHand(
  cards: readonly PlayingCard[],
  isSplit = false,
): { total: number; soft: boolean; isBlackjack: boolean; isBust: boolean } {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    if (card.rank === "A") {
      aces += 1;
      total += 11;
    } else {
      total += cardPointValue(card.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return {
    total,
    soft: aces > 0,
    isBlackjack: !isSplit && cards.length === 2 && total === 21,
    isBust: total > 21,
  };
}

function buildShoe(decks: number, rng: RngSource): PlayingCard[] {
  const cards: PlayingCard[] = [];
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        cards.push({ rank, suit });
      }
    }
  }
  return rng.shuffle(cards);
}

export function validateBlackjackConfig(raw: unknown): BlackjackConfig {
  if (raw === undefined || raw === null) {
    return { decks: 6 };
  }
  if (typeof raw !== "object") {
    throw new Error("Blackjack config must be an object");
  }
  const decks = (raw as Record<string, unknown>).decks ?? 6;
  if (typeof decks !== "number" || !Number.isInteger(decks) || decks < 1 || decks > 8) {
    throw new Error("Blackjack decks must be an integer between 1 and 8");
  }
  return { decks };
}

export function validateBlackjackAction(raw: unknown): BlackjackAction {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Blackjack action must be an object");
  }
  const type = (raw as Record<string, unknown>).type;
  if (type === "hit" || type === "stand" || type === "double" || type === "split") {
    return { type };
  }
  throw new Error('Blackjack action must be "hit", "stand", "double", or "split"');
}

function settleDealerAndHands(state: BlackjackServerState): BlackjackServerState {
  let shoeIndex = state.shoeIndex;
  const dealerCards = [...state.dealerCards];

  const hasLivePlayerHand = state.hands.some(
    (h) => !evaluateBlackjackHand(h.cards, h.isSplit).isBust,
  );

  // Dealer stands on all 17s (S17)
  if (hasLivePlayerHand) {
    while (evaluateBlackjackHand(dealerCards).total < 17) {
      dealerCards.push(state.shoe[shoeIndex++]!);
    }
  }

  const dealerEval = evaluateBlackjackHand(dealerCards);

  const settledHands: PlayerHandState[] = state.hands.map((hand) => {
    const pEval = evaluateBlackjackHand(hand.cards, hand.isSplit);
    if (pEval.isBust) {
      return { ...hand, stood: true, outcome: "bust", payout: 0 };
    }
    if (pEval.isBlackjack && !dealerEval.isBlackjack) {
      return {
        ...hand,
        stood: true,
        outcome: "blackjack",
        payout: calculatePayout(hand.wager, 2.5),
      };
    }
    if (dealerEval.isBlackjack && !pEval.isBlackjack) {
      return { ...hand, stood: true, outcome: "lose", payout: 0 };
    }
    if (dealerEval.isBust || pEval.total > dealerEval.total) {
      return { ...hand, stood: true, outcome: "win", payout: hand.wager * 2 };
    }
    if (pEval.total === dealerEval.total) {
      return { ...hand, stood: true, outcome: "push", payout: hand.wager };
    }
    return { ...hand, stood: true, outcome: "lose", payout: 0 };
  });

  return {
    ...state,
    shoeIndex,
    dealerCards,
    hands: settledHands,
    settled: true,
  };
}

function advanceOrSettle(state: BlackjackServerState): BlackjackServerState {
  let nextIdx = state.activeHandIndex;
  while (nextIdx < state.hands.length) {
    const hand = state.hands[nextIdx]!;
    const evalH = evaluateBlackjackHand(hand.cards, hand.isSplit);
    if (!hand.stood && !evalH.isBust && evalH.total < 21) {
      return { ...state, activeHandIndex: nextIdx };
    }
    nextIdx += 1;
  }
  return settleDealerAndHands({ ...state, activeHandIndex: state.hands.length });
}

export function toBlackjackPublicState(
  state: BlackjackServerState,
  revealSecrets: boolean,
): BlackjackPublicState {
  const revealed = revealSecrets || state.settled;
  const dealerCards: (PlayingCard | null)[] = revealed
    ? [...state.dealerCards]
    : [state.dealerCards[0]!, null];
  const dealerTotal = revealed
    ? evaluateBlackjackHand(state.dealerCards).total
    : cardPointValue(state.dealerCards[0]!.rank);

  const hands: BlackjackPublicHand[] = state.hands.map((h) => {
    const ev = evaluateBlackjackHand(h.cards, h.isSplit);
    return {
      cards: [...h.cards],
      total: ev.total,
      soft: ev.soft,
      wager: h.wager,
      doubled: h.doubled,
      isSplit: h.isSplit,
      outcome: h.outcome,
      payout: h.payout,
    };
  });

  const active = !state.settled;
  const activeHand = active ? state.hands[state.activeHandIndex] : undefined;
  const canDouble = Boolean(activeHand && activeHand.cards.length === 2 && !activeHand.doubled);
  const canSplit = Boolean(
    activeHand &&
      state.hands.length === 1 &&
      activeHand.cards.length === 2 &&
      cardPointValue(activeHand.cards[0]!.rank) === cardPointValue(activeHand.cards[1]!.rank),
  );

  const totalPayout = state.hands.reduce((sum, h) => sum + h.payout, 0);

  return {
    dealerCards,
    dealerTotal,
    dealerRevealed: revealed,
    hands,
    activeHandIndex: state.activeHandIndex,
    active,
    canHit: active,
    canStand: active,
    canDouble,
    canSplit,
    totalPayout,
  };
}

function summarizeStep(
  state: BlackjackServerState,
  additionalWager?: MinorUnits,
): StatefulStepResult<BlackjackServerState, BlackjackPublicState> {
  const totalWager = state.hands.reduce((s, h) => s + h.wager, 0);
  const totalPayout = state.hands.reduce((s, h) => s + h.payout, 0);

  let status: RoundStatus = "active";
  if (state.settled) {
    if (totalPayout > totalWager) status = "won";
    else if (totalPayout === totalWager) status = "push";
    else status = "lost";
  }

  return {
    serverState: state,
    publicState: toBlackjackPublicState(state, state.settled),
    status,
    payout: state.settled ? totalPayout : 0,
    multiplier:
      state.settled && totalWager > 0 ? Math.round((totalPayout / totalWager) * 10000) / 10000 : 0,
    additionalWager,
  };
}

export const blackjackGameLogic: StatefulGameLogic<
  BlackjackConfig,
  BlackjackAction,
  BlackjackServerState,
  BlackjackPublicState
> = {
  kind: "stateful",
  manifest: BLACKJACK_MANIFEST,
  validateConfig: validateBlackjackConfig,
  validateAction: validateBlackjackAction,

  start({ wager, config: rawConfig, rng }) {
    assertValidWager(wager, BLACKJACK_MANIFEST.minBet, BLACKJACK_MANIFEST.maxBet);
    const config = validateBlackjackConfig(rawConfig);
    const shoe = buildShoe(config.decks ?? 6, rng);

    const p1 = shoe[0]!;
    const d1 = shoe[1]!;
    const p2 = shoe[2]!;
    const d2 = shoe[3]!;

    const initial: BlackjackServerState = {
      shoe,
      shoeIndex: 4,
      dealerCards: [d1, d2],
      hands: [
        {
          cards: [p1, p2],
          wager,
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

    const pEval = evaluateBlackjackHand([p1, p2]);
    const dEval = evaluateBlackjackHand([d1, d2]);
    if (pEval.isBlackjack || dEval.isBlackjack) {
      return summarizeStep(settleDealerAndHands(initial));
    }

    return summarizeStep(initial);
  },

  applyAction({ serverState, action: rawAction }) {
    if (serverState.settled) {
      throw new Error("Blackjack round is already settled");
    }
    const action = validateBlackjackAction(rawAction);
    const idx = serverState.activeHandIndex;
    const hand = serverState.hands[idx];
    if (!hand) {
      throw new Error("No active Blackjack hand");
    }

    let shoeIndex = serverState.shoeIndex;
    const hands = [...serverState.hands];

    if (action.type === "hit") {
      const nextCard = serverState.shoe[shoeIndex++]!;
      const nextCards = [...hand.cards, nextCard];
      const ev = evaluateBlackjackHand(nextCards, hand.isSplit);
      hands[idx] = {
        ...hand,
        cards: nextCards,
        stood: ev.total >= 21,
        outcome: ev.isBust ? "bust" : "active",
      };
      return summarizeStep(advanceOrSettle({ ...serverState, shoeIndex, hands }));
    }

    if (action.type === "stand") {
      hands[idx] = { ...hand, stood: true };
      return summarizeStep(advanceOrSettle({ ...serverState, hands }));
    }

    if (action.type === "double") {
      if (hand.cards.length !== 2 || hand.doubled) {
        throw new Error("Double Down is only allowed on an initial 2-card hand");
      }
      const additionalWager = hand.wager;
      const nextCard = serverState.shoe[shoeIndex++]!;
      const nextCards = [...hand.cards, nextCard];
      const ev = evaluateBlackjackHand(nextCards, hand.isSplit);
      hands[idx] = {
        ...hand,
        cards: nextCards,
        wager: hand.wager * 2,
        doubled: true,
        stood: true,
        outcome: ev.isBust ? "bust" : "active",
      };
      return summarizeStep(advanceOrSettle({ ...serverState, shoeIndex, hands }), additionalWager);
    }

    // Split pair
    if (
      serverState.hands.length !== 1 ||
      hand.cards.length !== 2 ||
      cardPointValue(hand.cards[0]!.rank) !== cardPointValue(hand.cards[1]!.rank)
    ) {
      throw new Error("Split is only allowed on an initial pair of equal value");
    }

    const additionalWager = hand.wager;
    const c1 = serverState.shoe[shoeIndex++]!;
    const c2 = serverState.shoe[shoeIndex++]!;
    const h1Cards = [hand.cards[0]!, c1];
    const h2Cards = [hand.cards[1]!, c2];

    const splitHands: PlayerHandState[] = [
      {
        cards: h1Cards,
        wager: hand.wager,
        doubled: false,
        isSplit: true,
        stood: evaluateBlackjackHand(h1Cards, true).total === 21,
        outcome: "active",
        payout: 0,
      },
      {
        cards: h2Cards,
        wager: hand.wager,
        doubled: false,
        isSplit: true,
        stood: evaluateBlackjackHand(h2Cards, true).total === 21,
        outcome: "active",
        payout: 0,
      },
    ];

    return summarizeStep(
      advanceOrSettle({ ...serverState, shoeIndex, hands: splitHands, activeHandIndex: 0 }),
      additionalWager,
    );
  },

  toPublicState: toBlackjackPublicState,
};

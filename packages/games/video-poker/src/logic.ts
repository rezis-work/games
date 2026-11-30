import { type StatefulGameLogic, assertValidWager, calculatePayout } from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { VIDEO_POKER_MANIFEST } from "./manifest.js";

export type PokerSuit = "spades" | "hearts" | "diamonds" | "clubs";
export type PokerRank =
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "10"
  | "J"
  | "Q"
  | "K"
  | "A";

export interface PokerCard {
  readonly rank: PokerRank;
  readonly suit: PokerSuit;
}

export type PokerHandRank =
  | "royal_flush"
  | "straight_flush"
  | "four_of_a_kind"
  | "full_house"
  | "flush"
  | "straight"
  | "three_of_a_kind"
  | "two_pair"
  | "jacks_or_better"
  | "nothing";

export interface PaytableRow {
  readonly rank: Exclude<PokerHandRank, "nothing">;
  readonly label: string;
  readonly multiplier: number;
}

/** Authentic 9/6 Full-Pay Jacks or Better paytable (~99.54% optimal RTP) */
export const JACKS_OR_BETTER_PAYTABLE: readonly PaytableRow[] = [
  { rank: "royal_flush", label: "Royal Flush", multiplier: 800 },
  { rank: "straight_flush", label: "Straight Flush", multiplier: 50 },
  { rank: "four_of_a_kind", label: "Four of a Kind", multiplier: 25 },
  { rank: "full_house", label: "Full House", multiplier: 9 },
  { rank: "flush", label: "Flush", multiplier: 6 },
  { rank: "straight", label: "Straight", multiplier: 4 },
  { rank: "three_of_a_kind", label: "Three of a Kind", multiplier: 3 },
  { rank: "two_pair", label: "Two Pair", multiplier: 2 },
  { rank: "jacks_or_better", label: "Jacks or Better", multiplier: 1 },
];

const PAYTABLE_MAP = new Map<PokerHandRank, number>(
  JACKS_OR_BETTER_PAYTABLE.map((row) => [row.rank, row.multiplier]),
);

const SUITS: readonly PokerSuit[] = ["spades", "hearts", "diamonds", "clubs"];
const RANKS: readonly PokerRank[] = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
  "A",
];

const RANK_VALUES: Record<PokerRank, number> = {
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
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

export interface EvaluatedPokerHand {
  readonly handRank: PokerHandRank;
  readonly label: string;
  readonly multiplier: number;
  readonly winningIndices: readonly number[];
}

export function evaluatePokerHand(cards: readonly PokerCard[]): EvaluatedPokerHand {
  if (cards.length !== 5) {
    throw new Error("Video Poker hand must contain exactly 5 cards");
  }

  const values = cards.map((c) => RANK_VALUES[c.rank]);
  const isFlush = cards.every((c) => c.suit === cards[0]!.suit);

  const sortedUnique = Array.from(new Set(values)).sort((a, b) => a - b);
  const isRegularStraight = sortedUnique.length === 5 && sortedUnique[4]! - sortedUnique[0]! === 4;
  const isWheelStraight =
    sortedUnique.length === 5 &&
    sortedUnique[0] === 2 &&
    sortedUnique[1] === 3 &&
    sortedUnique[2] === 4 &&
    sortedUnique[3] === 5 &&
    sortedUnique[4] === 14;
  const isStraight = isRegularStraight || isWheelStraight;
  const isRoyal = isFlush && isRegularStraight && sortedUnique[0] === 10 && sortedUnique[4] === 14;

  const allFive = [0, 1, 2, 3, 4];

  if (isRoyal) {
    return {
      handRank: "royal_flush",
      label: "Royal Flush",
      multiplier: 800,
      winningIndices: allFive,
    };
  }
  if (isFlush && isStraight) {
    return {
      handRank: "straight_flush",
      label: "Straight Flush",
      multiplier: 50,
      winningIndices: allFive,
    };
  }

  // Group card indices by rank value
  const byValue = new Map<number, number[]>();
  values.forEach((v, idx) => {
    const arr = byValue.get(v) ?? [];
    arr.push(idx);
    byValue.set(v, arr);
  });

  const groups = Array.from(byValue.entries()).sort(
    (a, b) => b[1].length - a[1].length || b[0] - a[0],
  );
  const counts = groups.map((g) => g[1].length);

  if (counts[0] === 4) {
    return {
      handRank: "four_of_a_kind",
      label: "Four of a Kind",
      multiplier: 25,
      winningIndices: groups[0]![1],
    };
  }
  if (counts[0] === 3 && counts[1] === 2) {
    return {
      handRank: "full_house",
      label: "Full House",
      multiplier: 9,
      winningIndices: allFive,
    };
  }
  if (isFlush) {
    return { handRank: "flush", label: "Flush", multiplier: 6, winningIndices: allFive };
  }
  if (isStraight) {
    return { handRank: "straight", label: "Straight", multiplier: 4, winningIndices: allFive };
  }
  if (counts[0] === 3) {
    return {
      handRank: "three_of_a_kind",
      label: "Three of a Kind",
      multiplier: 3,
      winningIndices: groups[0]![1],
    };
  }
  if (counts[0] === 2 && counts[1] === 2) {
    return {
      handRank: "two_pair",
      label: "Two Pair",
      multiplier: 2,
      winningIndices: [...groups[0]![1], ...groups[1]![1]],
    };
  }
  if (counts[0] === 2 && groups[0]![0] >= 11) {
    return {
      handRank: "jacks_or_better",
      label: "Jacks or Better",
      multiplier: 1,
      winningIndices: groups[0]![1],
    };
  }

  return {
    handRank: "nothing",
    label: "No Winning Hand",
    multiplier: PAYTABLE_MAP.get("nothing") ?? 0,
    winningIndices: [],
  };
}

export interface VideoPokerConfig {
  readonly variant?: "jacks_or_better";
}

export interface VideoPokerAction {
  readonly type: "draw";
  /** 5 booleans indicating which dealt cards to keep */
  readonly holds: readonly [boolean, boolean, boolean, boolean, boolean];
}

export interface VideoPokerServerState {
  readonly deck: readonly PokerCard[];
  readonly cards: readonly PokerCard[];
  readonly holds: readonly boolean[];
  readonly settled: boolean;
}

export interface VideoPokerPublicState {
  readonly cards: readonly PokerCard[];
  readonly holds: readonly boolean[];
  readonly evaluation: EvaluatedPokerHand;
  readonly active: boolean;
}

function createShuffledDeck(rng: RngSource): PokerCard[] {
  const deck: PokerCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ rank, suit });
    }
  }
  return rng.shuffle(deck);
}

export function validateVideoPokerConfig(raw: unknown): VideoPokerConfig {
  if (raw === undefined || raw === null) {
    return { variant: "jacks_or_better" };
  }
  if (typeof raw !== "object") {
    throw new Error("Video Poker config must be an object");
  }
  return { variant: "jacks_or_better" };
}

export function validateVideoPokerAction(raw: unknown): VideoPokerAction {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Video Poker action must be an object");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.type !== "draw") {
    throw new Error('Video Poker action type must be "draw"');
  }
  const holds = obj.holds;
  if (!Array.isArray(holds) || holds.length !== 5 || !holds.every((v) => typeof v === "boolean")) {
    throw new Error("Video Poker draw action requires holds: boolean[5]");
  }
  return {
    type: "draw",
    holds: holds as [boolean, boolean, boolean, boolean, boolean],
  };
}

export function toVideoPokerPublicState(state: VideoPokerServerState): VideoPokerPublicState {
  return {
    cards: [...state.cards],
    holds: [...state.holds],
    evaluation: evaluatePokerHand(state.cards),
    active: !state.settled,
  };
}

export const videoPokerGameLogic: StatefulGameLogic<
  VideoPokerConfig,
  VideoPokerAction,
  VideoPokerServerState,
  VideoPokerPublicState
> = {
  kind: "stateful",
  manifest: VIDEO_POKER_MANIFEST,
  validateConfig: validateVideoPokerConfig,
  validateAction: validateVideoPokerAction,

  start({ wager, config, rng }) {
    assertValidWager(wager, VIDEO_POKER_MANIFEST.minBet, VIDEO_POKER_MANIFEST.maxBet);
    validateVideoPokerConfig(config);

    const deck = createShuffledDeck(rng);
    const cards = deck.slice(0, 5);
    const serverState: VideoPokerServerState = {
      deck,
      cards,
      holds: [false, false, false, false, false],
      settled: false,
    };

    return {
      serverState,
      publicState: toVideoPokerPublicState(serverState),
      status: "active",
      payout: 0,
      multiplier: 0,
    };
  },

  applyAction({ wager, serverState, action: rawAction }) {
    if (serverState.settled) {
      throw new Error("Video Poker round is already settled");
    }
    const action = validateVideoPokerAction(rawAction);

    let deckCursor = 5;
    const nextCards: PokerCard[] = serverState.cards.map((card, i) =>
      action.holds[i] ? card : serverState.deck[deckCursor++]!,
    );

    const nextState: VideoPokerServerState = {
      ...serverState,
      cards: nextCards,
      holds: [...action.holds],
      settled: true,
    };

    const evaluation = evaluatePokerHand(nextCards);
    const payout = calculatePayout(wager, evaluation.multiplier);

    return {
      serverState: nextState,
      publicState: toVideoPokerPublicState(nextState),
      status: payout > 0 ? "won" : "lost",
      payout,
      multiplier: evaluation.multiplier,
    };
  },

  toPublicState: (state) => toVideoPokerPublicState(state),
};

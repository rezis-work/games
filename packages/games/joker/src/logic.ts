export type JokerSuit = "spades" | "hearts" | "diamonds" | "clubs";
export type JokerRank = "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K" | "A";
export type JokerSeat = 0 | 1 | 2 | 3;
export type JokerVariant = "standard" | "nines";
export type KhishtiMode = "fixed" | "per_trick";
export type JokerPlayMode = "high" | "low";
export type JokerPhase = "calling_trump" | "bidding" | "playing" | "finished";

export interface JokerCard {
  id: string;
  suit: JokerSuit;
  rank: JokerRank;
  value: number; // 6..14 (Ace = 14)
  isJoker: boolean; // true for 6♠ and 6♣
}

export interface JokerTrickPlay {
  seat: JokerSeat;
  card: JokerCard;
  jokerMode?: JokerPlayMode;
  declaredSuit?: JokerSuit;
}

export interface JokerHandRow {
  handIndex: number; // 0-based across full game
  pulkaIndex: number; // 0..3
  cardsDealt: number; // 1..9
  dealer: JokerSeat;
  trumpSuit: JokerSuit | null;
  bids: [number, number, number, number];
  taken: [number, number, number, number];
  scores: [number, number, number, number];
  /** True if this row's score was crossed out (cut to 0) by a neighbor's Pulka Premium */
  cutByPremium: [boolean, boolean, boolean, boolean];
}

export interface JokerPulkaSummary {
  pulkaIndex: number; // 0..3
  hasPremium: [boolean, boolean, boolean, boolean];
  premiumBonus: [number, number, number, number];
  premiumCut: [number, number, number, number]; // positive number deducted
  pulkaTotals: [number, number, number, number];
}

export interface JokerCompletedTrick {
  plays: JokerTrickPlay[];
  winner: JokerSeat;
  trickNumber: number;
}

export type JokerReplayEvent =
  | {
      turnNumber: number;
      handIndex: number;
      type: "trump";
      seat: JokerSeat;
      trumpSuit: JokerSuit | null;
    }
  | {
      turnNumber: number;
      handIndex: number;
      type: "bid";
      seat: JokerSeat;
      bid: number;
    }
  | {
      turnNumber: number;
      handIndex: number;
      type: "play";
      play: JokerTrickPlay;
      trickAfter: JokerTrickPlay[];
      trickNumber: number;
      trickWinner?: JokerSeat;
      handCompleted?: boolean;
    };

export interface JokerGameState {
  variant: JokerVariant;
  khishtiMode: KhishtiMode;
  handIndex: number; // 0..23 (standard) or 0..15 (nines)
  pulkaIndex: number; // 0..3
  totalHands: number;
  cardsDealt: number;
  dealer: JokerSeat;
  trumpSuit: JokerSuit | null;
  trumpCard: JokerCard | null; // flipped card in 1-8 card hands
  trumpCaller: JokerSeat | null; // (dealer + 1) % 4 in 9-card hands
  phase: JokerPhase;
  activeSeat: JokerSeat;
  hands: [JokerCard[], JokerCard[], JokerCard[], JokerCard[]];
  /** Hidden remaining 6 cards per player during 9-card "calling_trump" phase */
  pendingDeal: [JokerCard[], JokerCard[], JokerCard[], JokerCard[]];
  bids: [number | null, number | null, number | null, number | null];
  tricksTaken: [number, number, number, number];
  currentTrick: JokerTrickPlay[];
  lastCompletedTrick: JokerCompletedTrick | null;
  trickNumber: number; // 1..cardsDealt
  history: JokerHandRow[];
  pulkaSummaries: JokerPulkaSummary[];
  totals: [number, number, number, number];
  winnerSeats: JokerSeat[];
  turnNumber: number;
  lastEvent: string;
  /** Rolling log of recent actions for smooth sequential client playback animations */
  recentActions?: JokerReplayEvent[];
}

export interface JokerPlayerView {
  variant: JokerVariant;
  khishtiMode: KhishtiMode;
  mySeat: JokerSeat;
  myHand: JokerCard[];
  handCounts: [number, number, number, number];
  handIndex: number;
  pulkaIndex: number;
  totalHands: number;
  cardsDealt: number;
  dealer: JokerSeat;
  trumpSuit: JokerSuit | null;
  trumpCard: JokerCard | null;
  trumpCaller: JokerSeat | null;
  phase: JokerPhase;
  activeSeat: JokerSeat;
  bids: [number | null, number | null, number | null, number | null];
  forbiddenDealerBid: number | null;
  tricksTaken: [number, number, number, number];
  currentTrick: JokerTrickPlay[];
  lastCompletedTrick: JokerCompletedTrick | null;
  trickNumber: number;
  history: JokerHandRow[];
  pulkaSummaries: JokerPulkaSummary[];
  totals: [number, number, number, number];
  winnerSeats: JokerSeat[];
  legalCardIds: string[];
  turnNumber: number;
  lastEvent: string;
  recentActions: JokerReplayEvent[];
}

export const DEFAULT_JOKER_WAGER = 5_000; // $50.00 in minor units

export const JOKER_SUITS: JokerSuit[] = ["spades", "hearts", "diamonds", "clubs"];
export const JOKER_RANKS: Array<{ rank: JokerRank; value: number }> = [
  { rank: "6", value: 6 },
  { rank: "7", value: 7 },
  { rank: "8", value: 8 },
  { rank: "9", value: 9 },
  { rank: "10", value: 10 },
  { rank: "J", value: 11 },
  { rank: "Q", value: 12 },
  { rank: "K", value: 13 },
  { rank: "A", value: 14 },
];

export const JOKER_SUIT_SYMBOL: Record<JokerSuit, string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
};

export interface HandScheduleSlot {
  pulkaIndex: number;
  cardsDealt: number;
  isNinePulka: boolean;
}

export function getHandSchedule(variant: JokerVariant): HandScheduleSlot[] {
  if (variant === "nines") {
    const out: HandScheduleSlot[] = [];
    for (let p = 0; p < 4; p++) {
      for (let h = 0; h < 4; h++) {
        out.push({ pulkaIndex: p, cardsDealt: 9, isNinePulka: true });
      }
    }
    return out;
  }

  // Standard 24-hand Georgian Joker:
  // Pulka 1: 1..8 (8 hands)
  // Pulka 2: 9,9,9,9 (4 hands)
  // Pulka 3: 8..1 (8 hands)
  // Pulka 4: 9,9,9,9 (4 hands)
  const blocks: Array<{ pulkaIndex: number; cards: number[]; isNinePulka: boolean }> = [
    { pulkaIndex: 0, cards: [1, 2, 3, 4, 5, 6, 7, 8], isNinePulka: false },
    { pulkaIndex: 1, cards: [9, 9, 9, 9], isNinePulka: true },
    { pulkaIndex: 2, cards: [8, 7, 6, 5, 4, 3, 2, 1], isNinePulka: false },
    { pulkaIndex: 3, cards: [9, 9, 9, 9], isNinePulka: true },
  ];
  const out: HandScheduleSlot[] = [];
  for (const b of blocks) {
    for (const c of b.cards) {
      out.push({ pulkaIndex: b.pulkaIndex, cardsDealt: c, isNinePulka: b.isNinePulka });
    }
  }
  return out;
}

export function nextSeat(seat: JokerSeat): JokerSeat {
  return ((seat + 1) % 4) as JokerSeat;
}

export function createJokerDeck(): JokerCard[] {
  const deck: JokerCard[] = [];
  for (const suit of JOKER_SUITS) {
    for (const { rank, value } of JOKER_RANKS) {
      const isJoker = rank === "6" && (suit === "spades" || suit === "clubs");
      deck.push({
        id: isJoker ? (suit === "spades" ? "JOKER_1" : "JOKER_2") : `${rank}_${suit}`,
        suit,
        rank,
        value,
        isJoker,
      });
    }
  }
  return deck;
}

export function shuffleJokerDeck(cards: JokerCard[], rng: () => number = Math.random): JokerCard[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/** Sort player hand cleanly: non-trumps grouped by suit, trumps to the right, Jokers rightmost. */
export function sortJokerHand(hand: JokerCard[], trumpSuit: JokerSuit | null): JokerCard[] {
  const suitOrder: Record<JokerSuit, number> = {
    spades: 0,
    hearts: 1,
    clubs: 2,
    diamonds: 3,
  };
  return [...hand].sort((a, b) => {
    if (a.isJoker !== b.isJoker) return a.isJoker ? 1 : -1;
    if (a.isJoker && b.isJoker) return a.id.localeCompare(b.id);
    const aTrump = trumpSuit && a.suit === trumpSuit ? 1 : 0;
    const bTrump = trumpSuit && b.suit === trumpSuit ? 1 : 0;
    if (aTrump !== bTrump) return aTrump - bTrump;
    if (suitOrder[a.suit] !== suitOrder[b.suit]) return suitOrder[a.suit] - suitOrder[b.suit];
    return a.value - b.value;
  });
}

export function formatJokerCardLabel(card: JokerCard): string {
  if (card.isJoker) return card.id === "JOKER_1" ? "🃏 Black" : "🃏 Gold";
  return `${card.rank}${JOKER_SUIT_SYMBOL[card.suit]}`;
}

function dealHandIntoState(
  base: Omit<
    JokerGameState,
    | "handIndex"
    | "pulkaIndex"
    | "cardsDealt"
    | "dealer"
    | "trumpSuit"
    | "trumpCard"
    | "trumpCaller"
    | "phase"
    | "activeSeat"
    | "hands"
    | "pendingDeal"
    | "bids"
    | "tricksTaken"
    | "currentTrick"
    | "trickNumber"
    | "lastEvent"
  >,
  handIndex: number,
  dealer: JokerSeat,
  rng: () => number,
): JokerGameState {
  const schedule = getHandSchedule(base.variant);
  const slot = schedule[handIndex]!;
  const deck = shuffleJokerDeck(createJokerDeck(), rng);
  const firstActor = nextSeat(dealer);

  const hands: [JokerCard[], JokerCard[], JokerCard[], JokerCard[]] = [[], [], [], []];
  const pendingDeal: [JokerCard[], JokerCard[], JokerCard[], JokerCard[]] = [[], [], [], []];

  if (slot.cardsDealt === 9) {
    // 9-card hands: deal 3 cards first; player to dealer's left calls Trump (or No Trump), then deal remaining 6!
    let cursor = 0;
    for (let s = 0; s < 4; s++) {
      hands[s] = sortJokerHand(deck.slice(cursor, cursor + 3), null);
      cursor += 3;
    }
    for (let s = 0; s < 4; s++) {
      pendingDeal[s] = deck.slice(cursor, cursor + 6);
      cursor += 6;
    }
    return {
      ...base,
      handIndex,
      pulkaIndex: slot.pulkaIndex,
      cardsDealt: 9,
      dealer,
      trumpSuit: null,
      trumpCard: null,
      trumpCaller: firstActor,
      phase: "calling_trump",
      activeSeat: firstActor,
      hands,
      pendingDeal,
      bids: [null, null, null, null],
      tricksTaken: [0, 0, 0, 0],
      currentTrick: [],
      trickNumber: 1,
      lastEvent: `Pulka ${slot.pulkaIndex + 1} • Hand ${handIndex + 1} (9 cards): Seat ${firstActor + 1} chooses Trump from first 3 cards.`,
    };
  }

  // 1-8 card hands: deal all cards and flip the next card face-up for Trump (Joker = No Trump!)
  let cursor = 0;
  for (let s = 0; s < 4; s++) {
    hands[s] = deck.slice(cursor, cursor + slot.cardsDealt);
    cursor += slot.cardsDealt;
  }
  const trumpCard = deck[cursor]!;
  const trumpSuit: JokerSuit | null = trumpCard.isJoker ? null : trumpCard.suit;
  for (let s = 0; s < 4; s++) {
    hands[s] = sortJokerHand(hands[s]!, trumpSuit);
  }

  return {
    ...base,
    handIndex,
    pulkaIndex: slot.pulkaIndex,
    cardsDealt: slot.cardsDealt,
    dealer,
    trumpSuit,
    trumpCard,
    trumpCaller: null,
    phase: "bidding",
    activeSeat: firstActor,
    hands,
    pendingDeal,
    bids: [null, null, null, null],
    tricksTaken: [0, 0, 0, 0],
    currentTrick: [],
    trickNumber: 1,
    lastEvent: trumpSuit
      ? `Pulka ${slot.pulkaIndex + 1} • Hand ${handIndex + 1} (${slot.cardsDealt}c): Trump is ${JOKER_SUIT_SYMBOL[trumpSuit]} (${formatJokerCardLabel(trumpCard)}).`
      : `Pulka ${slot.pulkaIndex + 1} • Hand ${handIndex + 1} (${slot.cardsDealt}c): Joker flipped — No Trump!`,
  };
}

export function createInitialJokerState(
  variant: JokerVariant = "standard",
  khishtiMode: KhishtiMode = "fixed",
  rng: () => number = Math.random,
  initialDealer: JokerSeat = 0,
): JokerGameState {
  const schedule = getHandSchedule(variant);
  return dealHandIntoState(
    {
      variant,
      khishtiMode,
      totalHands: schedule.length,
      lastCompletedTrick: null,
      history: [],
      pulkaSummaries: [],
      totals: [0, 0, 0, 0],
      winnerSeats: [],
      turnNumber: 1,
      recentActions: [],
    },
    0,
    initialDealer,
    rng,
  );
}

/** Computes the forbidden bid for the dealer (4th bidder), or null if unrestricted. */
export function getForbiddenDealerBid(
  bids: readonly [number | null, number | null, number | null, number | null],
  dealer: JokerSeat,
  cardsDealt: number,
): number | null {
  let sum = 0;
  for (let s = 0; s < 4; s++) {
    if (s === dealer) continue;
    const b = bids[s];
    if (b === null || b === undefined) return null; // Not dealer's turn yet
    sum += b;
  }
  const forbidden = cardsDealt - sum;
  if (forbidden < 0 || forbidden > cardsDealt) return null;
  return forbidden;
}

/**
 * Returns the exact list of legal card IDs a player may play right now,
 * obeying ALL Georgian Joker suit, highest-card-on-High-Joker, and must-trump rules.
 */
export function getLegalCardIds(
  hand: readonly JokerCard[],
  currentTrick: readonly JokerTrickPlay[],
  trumpSuit: JokerSuit | null,
): string[] {
  if (hand.length === 0) return [];
  if (currentTrick.length === 0) {
    return hand.map((c) => c.id);
  }

  const jokers = hand.filter((c) => c.isJoker);
  const nonJokers = hand.filter((c) => !c.isJoker);
  const lead = currentTrick[0]!;

  // Determine the required suit and whether the highest card of that suit is mandatory
  const requiredSuit: JokerSuit = lead.card.isJoker ? lead.declaredSuit! : lead.card.suit;
  const mustPlayHighestOfSuit = lead.card.isJoker && lead.jokerMode === "high";

  const matchingSuitCards = nonJokers.filter((c) => c.suit === requiredSuit);
  if (matchingSuitCards.length > 0) {
    if (mustPlayHighestOfSuit) {
      let maxVal = -1;
      for (const c of matchingSuitCards) {
        if (c.value > maxVal) maxVal = c.value;
      }
      const highestOnly = matchingSuitCards.filter((c) => c.value === maxVal);
      return [...highestOnly, ...jokers].map((c) => c.id);
    }
    return [...matchingSuitCards, ...jokers].map((c) => c.id);
  }

  // Void in required suit -> MUST trump if holding any trump card (and trumpSuit != null)
  if (trumpSuit !== null) {
    const trumpCards = nonJokers.filter((c) => c.suit === trumpSuit);
    if (trumpCards.length > 0) {
      return [...trumpCards, ...jokers].map((c) => c.id);
    }
  }

  // Void in both required suit and trump -> any card is legal!
  return hand.map((c) => c.id);
}

/**
 * Evaluates who wins a completed 4-card trick under official Georgian Joker rules:
 * 1. Following High Joker(s): LAST High Joker wins (2nd High Joker beats Lead High Joker).
 * 2. Lead High Joker: wins UNLESS beaten by a Trump (when a non-trump suit was called) or 2nd High Joker.
 * 3. Following Low Joker: ALWAYS loses (never accidentally wins).
 * 4. Normal Lead or Lead Low Joker: highest Trump wins; else highest card of led/called suit wins.
 */
export function evaluateTrickWinner(
  trick: readonly JokerTrickPlay[],
  trumpSuit: JokerSuit | null,
): JokerSeat {
  if (trick.length === 0) {
    throw new Error("Cannot evaluate empty trick");
  }
  const lead = trick[0]!;

  // 1. Check for any following High Joker (indices 1..3) — last one wins unconditionally!
  let lastFollowingHighJoker: JokerTrickPlay | null = null;
  for (let i = 1; i < trick.length; i++) {
    const play = trick[i]!;
    if (play.card.isJoker && play.jokerMode === "high") {
      lastFollowingHighJoker = play;
    }
  }
  if (lastFollowingHighJoker) {
    return lastFollowingHighJoker.seat;
  }

  // 2. Lead is a High Joker (and no following High Joker beat it)
  if (lead.card.isJoker && lead.jokerMode === "high") {
    const calledSuit = lead.declaredSuit!;
    // If a non-trump suit was called and a following player played a Trump, highest Trump beats it
    if (trumpSuit !== null && calledSuit !== trumpSuit) {
      let bestTrump: JokerTrickPlay | null = null;
      for (let i = 1; i < trick.length; i++) {
        const play = trick[i]!;
        if (!play.card.isJoker && play.card.suit === trumpSuit) {
          if (!bestTrump || play.card.value > bestTrump.card.value) {
            bestTrump = play;
          }
        }
      }
      if (bestTrump) return bestTrump.seat;
    }
    return lead.seat;
  }

  // 3. Normal Lead OR Lead Low Joker
  const effectiveSuit: JokerSuit = lead.card.isJoker ? lead.declaredSuit! : lead.card.suit;

  // Check highest non-Joker Trump first
  if (trumpSuit !== null) {
    let bestTrump: JokerTrickPlay | null = null;
    for (const play of trick) {
      if (!play.card.isJoker && play.card.suit === trumpSuit) {
        if (!bestTrump || play.card.value > bestTrump.card.value) {
          bestTrump = play;
        }
      }
    }
    if (bestTrump) return bestTrump.seat;
  }

  // Check highest non-Joker of the effective led/called suit
  let bestSuit: JokerTrickPlay | null = null;
  for (const play of trick) {
    if (!play.card.isJoker && play.card.suit === effectiveSuit) {
      if (!bestSuit || play.card.value > bestSuit.card.value) {
        bestSuit = play;
      }
    }
  }
  if (bestSuit) return bestSuit.seat;

  // Fallback (Lead Low Joker when literally nobody held calledSuit or trumpSuit): lead holds it
  return lead.seat;
}

/** Computes official Georgian Joker single-hand points. */
export function scoreSingleHand(
  bid: number,
  taken: number,
  cardsDealt: number,
  isNinePulka: boolean,
  khishtiMode: KhishtiMode,
): number {
  if (taken === bid) {
    if (bid === 0) return 50; // Exact Pass
    if (bid === cardsDealt) return bid * 100; // All tricks ("ყველა" / Sweep)
    return bid * 50 + 50;
  }
  if (taken > bid) {
    // Over-trick ("გადაწერა"): +10 per trick taken
    return taken * 10;
  }
  // Under-trick ("ხიშტი" / Khishti)
  if (khishtiMode === "per_trick") {
    return -(bid - taken) * 100;
  }
  return isNinePulka ? -500 : -200;
}

/**
 * Runs the exact Georgian Pulka & Premium ("პრემია") calculation on a completed block of hands:
 * - hasPremium[i] iff every hand in the Pulka was an Exact Match (taken === bid)
 * - If all 4 earn Premium: everyone adds +maxHand[i], nobody cut
 * - If 1..3 earn Premium: each winner adds +maxHand[i]; left neighbor (i + 1) % 4 loses
 *   their highest positive single-hand score (crossed out on the sheet) unless also protected by Premium!
 */
export function calculatePulkaSummary(
  pulkaIndex: number,
  pulkaRows: JokerHandRow[],
): JokerPulkaSummary {
  const hasPremium: [boolean, boolean, boolean, boolean] = [true, true, true, true];
  const baseSums: [number, number, number, number] = [0, 0, 0, 0];
  const maxHandVal: [number, number, number, number] = [0, 0, 0, 0];
  const maxHandRowIdx: [number, number, number, number] = [-1, -1, -1, -1];

  for (let rIdx = 0; rIdx < pulkaRows.length; rIdx++) {
    const row = pulkaRows[rIdx]!;
    for (let s = 0; s < 4; s++) {
      const score = row.scores[s]!;
      baseSums[s]! += score;
      if (row.taken[s] !== row.bids[s]) {
        hasPremium[s] = false;
      }
      if (score > maxHandVal[s]!) {
        maxHandVal[s] = score;
        maxHandRowIdx[s] = rIdx;
      }
    }
  }

  const premiumCount = hasPremium.filter(Boolean).length;
  const premiumBonus: [number, number, number, number] = [0, 0, 0, 0];
  const premiumCut: [number, number, number, number] = [0, 0, 0, 0];

  if (premiumCount === 4) {
    for (let s = 0; s < 4; s++) {
      premiumBonus[s] = Math.max(0, maxHandVal[s]!);
    }
  } else if (premiumCount >= 1 && premiumCount <= 3) {
    for (let s = 0; s < 4; s++) {
      if (!hasPremium[s]) continue;
      premiumBonus[s] = Math.max(0, maxHandVal[s]!);
      const leftNeighbor = ((s + 1) % 4) as JokerSeat;
      if (!hasPremium[leftNeighbor]) {
        const cutAmount = Math.max(0, maxHandVal[leftNeighbor]!);
        if (cutAmount > 0 && maxHandRowIdx[leftNeighbor]! >= 0) {
          premiumCut[leftNeighbor] = cutAmount;
          pulkaRows[maxHandRowIdx[leftNeighbor]!]!.cutByPremium[leftNeighbor] = true;
        }
      }
    }
  }

  const pulkaTotals: [number, number, number, number] = [
    baseSums[0] + premiumBonus[0] - premiumCut[0],
    baseSums[1] + premiumBonus[1] - premiumCut[1],
    baseSums[2] + premiumBonus[2] - premiumCut[2],
    baseSums[3] + premiumBonus[3] - premiumCut[3],
  ];

  return {
    pulkaIndex,
    hasPremium,
    premiumBonus,
    premiumCut,
    pulkaTotals,
  };
}

function cloneState(state: JokerGameState): JokerGameState {
  return {
    ...state,
    hands: [[...state.hands[0]], [...state.hands[1]], [...state.hands[2]], [...state.hands[3]]],
    pendingDeal: [
      [...state.pendingDeal[0]],
      [...state.pendingDeal[1]],
      [...state.pendingDeal[2]],
      [...state.pendingDeal[3]],
    ],
    bids: [...state.bids] as [number | null, number | null, number | null, number | null],
    tricksTaken: [...state.tricksTaken] as [number, number, number, number],
    currentTrick: state.currentTrick.map((p) => ({ ...p })),
    history: state.history.map((r) => ({
      ...r,
      bids: [...r.bids] as [number, number, number, number],
      taken: [...r.taken] as [number, number, number, number],
      scores: [...r.scores] as [number, number, number, number],
      cutByPremium: [...r.cutByPremium] as [boolean, boolean, boolean, boolean],
    })),
    pulkaSummaries: state.pulkaSummaries.map((p) => ({
      ...p,
      hasPremium: [...p.hasPremium] as [boolean, boolean, boolean, boolean],
      premiumBonus: [...p.premiumBonus] as [number, number, number, number],
      premiumCut: [...p.premiumCut] as [number, number, number, number],
      pulkaTotals: [...p.pulkaTotals] as [number, number, number, number],
    })),
    totals: [...state.totals] as [number, number, number, number],
    winnerSeats: [...state.winnerSeats],
    recentActions: state.recentActions ? [...state.recentActions] : [],
  };
}

function pushReplayEvent(state: JokerGameState, event: JokerReplayEvent): void {
  const list = state.recentActions ? [...state.recentActions, event] : [event];
  state.recentActions = list.length > 18 ? list.slice(list.length - 18) : list;
}

/** Step 1 (9-card hands): Caller picks Trump suit (or null for No Trump) from first 3 cards. */
export function applyCallTrump(
  state: JokerGameState,
  seat: JokerSeat,
  trumpSuit: JokerSuit | null,
): JokerGameState {
  if (state.phase !== "calling_trump") {
    throw new Error("Trump cannot be called in this phase.");
  }
  if (state.activeSeat !== seat) {
    throw new Error("It is not your turn to call Trump.");
  }

  const next = cloneState(state);
  next.trumpSuit = trumpSuit;
  for (let s = 0; s < 4; s++) {
    next.hands[s] = sortJokerHand([...next.hands[s]!, ...next.pendingDeal[s]!], trumpSuit);
    next.pendingDeal[s] = [];
  }
  next.phase = "bidding";
  next.activeSeat = nextSeat(next.dealer);
  next.turnNumber += 1;
  pushReplayEvent(next, {
    turnNumber: next.turnNumber,
    handIndex: next.handIndex,
    type: "trump",
    seat,
    trumpSuit,
  });
  next.lastEvent = trumpSuit
    ? `Seat ${seat + 1} called ${JOKER_SUIT_SYMBOL[trumpSuit]} as Trump! Remaining 6 cards dealt.`
    : `Seat ${seat + 1} called No Trump (Bez Kozir)! Remaining 6 cards dealt.`;
  return next;
}

/** Step 2: Place a bid ("წერა") obeying the Golden Rule (Dealer Restriction). */
export function applyBid(state: JokerGameState, seat: JokerSeat, bid: number): JokerGameState {
  if (state.phase !== "bidding") {
    throw new Error("Bidding is not active right now.");
  }
  if (state.activeSeat !== seat) {
    throw new Error("It is not your turn to bid.");
  }
  if (!Number.isInteger(bid) || bid < 0 || bid > state.cardsDealt) {
    throw new Error(`Bid must be between 0 and ${state.cardsDealt}.`);
  }

  if (seat === state.dealer) {
    const forbidden = getForbiddenDealerBid(state.bids, state.dealer, state.cardsDealt);
    if (forbidden !== null && bid === forbidden) {
      throw new Error(`Dealer restriction: you cannot bid ${forbidden}.`);
    }
  }

  const next = cloneState(state);
  next.bids[seat] = bid;
  next.turnNumber += 1;
  pushReplayEvent(next, {
    turnNumber: next.turnNumber,
    handIndex: next.handIndex,
    type: "bid",
    seat,
    bid,
  });

  const allBid = next.bids.every((b) => b !== null);
  if (allBid) {
    next.phase = "playing";
    next.activeSeat = nextSeat(next.dealer);
    next.lastEvent = `Seat ${seat + 1} bid ${bid === 0 ? "Pass (0)" : bid}. Play begins!`;
  } else {
    next.activeSeat = nextSeat(seat);
    next.lastEvent = `Seat ${seat + 1} bid ${bid === 0 ? "Pass (0)" : bid}.`;
  }
  return next;
}

/** Step 3: Play a card into the active trick (with Joker mode & suit if playing a Joker). */
export function applyPlayCard(
  state: JokerGameState,
  seat: JokerSeat,
  input: {
    cardId: string;
    jokerMode?: JokerPlayMode;
    declaredSuit?: JokerSuit;
  },
  rng: () => number = Math.random,
): JokerGameState {
  if (state.phase !== "playing") {
    throw new Error("Card play is not active right now.");
  }
  if (state.activeSeat !== seat) {
    throw new Error("It is not your turn to play a card.");
  }

  const legalIds = getLegalCardIds(state.hands[seat]!, state.currentTrick, state.trumpSuit);
  if (!legalIds.includes(input.cardId)) {
    throw new Error("Illegal card play — you must follow suit or trump.");
  }

  const next = cloneState(state);
  const cardIdx = next.hands[seat]!.findIndex((c) => c.id === input.cardId);
  const [card] = next.hands[seat]!.splice(cardIdx, 1);

  const play: JokerTrickPlay = { seat, card: card! };
  if (card!.isJoker) {
    const mode: JokerPlayMode = input.jokerMode ?? "high";
    play.jokerMode = mode;
    if (next.currentTrick.length === 0) {
      if (!input.declaredSuit) {
        throw new Error("Leading with a Joker requires naming a suit.");
      }
      play.declaredSuit = input.declaredSuit;
    }
  }

  next.currentTrick.push(play);
  next.turnNumber += 1;

  // Trick still in progress (< 4 cards)
  if (next.currentTrick.length < 4) {
    next.activeSeat = nextSeat(seat);
    pushReplayEvent(next, {
      turnNumber: next.turnNumber,
      handIndex: next.handIndex,
      type: "play",
      play,
      trickAfter: next.currentTrick.map((p) => ({ ...p })),
      trickNumber: next.trickNumber,
    });
    next.lastEvent = card!.isJoker
      ? play.declaredSuit
        ? `Seat ${seat + 1} led Joker (${play.jokerMode === "high" ? "HIGH" : "LOW"} ${JOKER_SUIT_SYMBOL[play.declaredSuit]}).`
        : `Seat ${seat + 1} played Joker (${play.jokerMode === "high" ? "HIGH" : "LOW"}).`
      : `Seat ${seat + 1} played ${formatJokerCardLabel(card!)}.`;
    return next;
  }

  // Trick complete (4 cards played)!
  const completedTrickPlays = next.currentTrick.map((p) => ({ ...p }));
  const trickWinner = evaluateTrickWinner(completedTrickPlays, next.trumpSuit);
  const handCompleted = next.trickNumber >= next.cardsDealt;
  next.tricksTaken[trickWinner] = (next.tricksTaken[trickWinner] ?? 0) + 1;
  next.lastCompletedTrick = {
    plays: completedTrickPlays,
    winner: trickWinner,
    trickNumber: next.trickNumber,
  };
  pushReplayEvent(next, {
    turnNumber: next.turnNumber,
    handIndex: next.handIndex,
    type: "play",
    play,
    trickAfter: completedTrickPlays,
    trickNumber: next.trickNumber,
    trickWinner,
    handCompleted,
  });
  next.currentTrick = [];

  // Hand still has more tricks left
  if (next.trickNumber < next.cardsDealt) {
    next.trickNumber += 1;
    next.activeSeat = trickWinner;
    next.lastEvent = `Seat ${trickWinner + 1} won trick #${next.lastCompletedTrick.trickNumber}!`;
    return next;
  }

  // Hand finished -> score hand & check Pulka completion!
  const schedule = getHandSchedule(next.variant);
  const slot = schedule[next.handIndex]!;
  const bidsTuple: [number, number, number, number] = [
    next.bids[0] ?? 0,
    next.bids[1] ?? 0,
    next.bids[2] ?? 0,
    next.bids[3] ?? 0,
  ];
  const takenTuple: [number, number, number, number] = [...next.tricksTaken] as [
    number,
    number,
    number,
    number,
  ];
  const scoresTuple: [number, number, number, number] = [
    scoreSingleHand(
      bidsTuple[0],
      takenTuple[0],
      next.cardsDealt,
      slot.isNinePulka,
      next.khishtiMode,
    ),
    scoreSingleHand(
      bidsTuple[1],
      takenTuple[1],
      next.cardsDealt,
      slot.isNinePulka,
      next.khishtiMode,
    ),
    scoreSingleHand(
      bidsTuple[2],
      takenTuple[2],
      next.cardsDealt,
      slot.isNinePulka,
      next.khishtiMode,
    ),
    scoreSingleHand(
      bidsTuple[3],
      takenTuple[3],
      next.cardsDealt,
      slot.isNinePulka,
      next.khishtiMode,
    ),
  ];

  const completedRow: JokerHandRow = {
    handIndex: next.handIndex,
    pulkaIndex: next.pulkaIndex,
    cardsDealt: next.cardsDealt,
    dealer: next.dealer,
    trumpSuit: next.trumpSuit,
    bids: bidsTuple,
    taken: takenTuple,
    scores: scoresTuple,
    cutByPremium: [false, false, false, false],
  };
  next.history.push(completedRow);

  // Check if this hand ends the current Pulka!
  const nextSlot = schedule[next.handIndex + 1];
  const pulkaEnded = !nextSlot || nextSlot.pulkaIndex !== next.pulkaIndex;

  if (pulkaEnded) {
    const pulkaRows = next.history.filter((r) => r.pulkaIndex === next.pulkaIndex);
    const summary = calculatePulkaSummary(next.pulkaIndex, pulkaRows);
    next.pulkaSummaries.push(summary);
  }

  // Recompute cumulative totals cleanly (completed Pulkas + any in-progress Pulka rows)
  const totals: [number, number, number, number] = [0, 0, 0, 0];
  const summarizedPulkas = new Set(next.pulkaSummaries.map((p) => p.pulkaIndex));
  for (const ps of next.pulkaSummaries) {
    for (let s = 0; s < 4; s++) {
      totals[s] = (totals[s] ?? 0) + (ps.pulkaTotals[s] ?? 0);
    }
  }
  for (const row of next.history) {
    if (!summarizedPulkas.has(row.pulkaIndex)) {
      for (let s = 0; s < 4; s++) {
        totals[s] = (totals[s] ?? 0) + (row.scores[s] ?? 0);
      }
    }
  }
  next.totals = totals;

  // Game Over after final hand of Pulka 4!
  if (!nextSlot) {
    const maxScore = Math.max(...totals);
    const winners: JokerSeat[] = [];
    for (let s = 0; s < 4; s++) {
      if (totals[s] === maxScore) winners.push(s as JokerSeat);
    }
    next.phase = "finished";
    next.winnerSeats = winners;
    next.lastEvent =
      winners.length === 1
        ? `Game complete! Seat ${winners[0]! + 1} wins with ${maxScore} points!`
        : `Game complete! Tied victory at ${maxScore} points!`;
    return next;
  }

  // Deal next hand clockwise on a 100% CLEAN table!
  return dealHandIntoState(
    {
      variant: next.variant,
      khishtiMode: next.khishtiMode,
      totalHands: next.totalHands,
      lastCompletedTrick: null,
      history: next.history,
      pulkaSummaries: next.pulkaSummaries,
      totals: next.totals,
      winnerSeats: [],
      turnNumber: next.turnNumber,
      recentActions: next.recentActions ?? [],
    },
    next.handIndex + 1,
    nextSeat(next.dealer),
    rng,
  );
}

/** Builds a strictly sanitized per-seat view — NEVER leaks opponents' cards or pending deal! */
export function buildJokerPlayerView(state: JokerGameState, seat: JokerSeat): JokerPlayerView {
  const forbiddenDealerBid =
    state.phase === "bidding" && state.activeSeat === state.dealer
      ? getForbiddenDealerBid(state.bids, state.dealer, state.cardsDealt)
      : null;

  const legalCardIds =
    state.phase === "playing" && state.activeSeat === seat
      ? getLegalCardIds(state.hands[seat]!, state.currentTrick, state.trumpSuit)
      : [];

  return {
    variant: state.variant,
    khishtiMode: state.khishtiMode,
    mySeat: seat,
    myHand: sortJokerHand(state.hands[seat]!, state.trumpSuit),
    handCounts: [
      state.hands[0].length,
      state.hands[1].length,
      state.hands[2].length,
      state.hands[3].length,
    ],
    handIndex: state.handIndex,
    pulkaIndex: state.pulkaIndex,
    totalHands: state.totalHands,
    cardsDealt: state.cardsDealt,
    dealer: state.dealer,
    trumpSuit: state.trumpSuit,
    trumpCard: state.trumpCard,
    trumpCaller: state.trumpCaller,
    phase: state.phase,
    activeSeat: state.activeSeat,
    bids: state.bids,
    forbiddenDealerBid,
    tricksTaken: state.tricksTaken,
    currentTrick: state.currentTrick,
    lastCompletedTrick: state.lastCompletedTrick,
    trickNumber: state.trickNumber,
    history: state.history,
    pulkaSummaries: state.pulkaSummaries,
    totals: state.totals,
    winnerSeats: state.winnerSeats,
    legalCardIds,
    turnNumber: state.turnNumber,
    lastEvent: state.lastEvent,
    recentActions: state.recentActions ?? [],
  };
}

// ============================================================================
// SMART BOT AI & AFK AUTO-PLAY (100% Legal Rules-Compliant)
// ============================================================================

export function chooseBotTrump(hand3: readonly JokerCard[]): JokerSuit | null {
  const scores: Record<JokerSuit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  for (const c of hand3) {
    if (!c.isJoker) {
      scores[c.suit] += c.value >= 12 ? 3 : 1.5;
    }
  }
  let bestSuit: JokerSuit | null = null;
  let bestVal = 0;
  for (const s of JOKER_SUITS) {
    if (scores[s] > bestVal) {
      bestVal = scores[s];
      bestSuit = s;
    }
  }
  return bestVal >= 3 ? bestSuit : null;
}

export function chooseBotBid(state: JokerGameState, seat: JokerSeat): number {
  const hand = state.hands[seat]!;
  let est = 0;
  for (const c of hand) {
    if (c.isJoker) {
      est += 0.95;
    } else if (state.trumpSuit && c.suit === state.trumpSuit) {
      est += c.value >= 13 ? 0.9 : c.value >= 10 ? 0.55 : 0.25;
    } else if (c.value === 14) {
      est += 0.7;
    } else if (c.value === 13) {
      est += 0.35;
    }
  }
  let bid = Math.max(0, Math.min(state.cardsDealt, Math.round(est)));
  if (seat === state.dealer) {
    const forbidden = getForbiddenDealerBid(state.bids, state.dealer, state.cardsDealt);
    if (forbidden !== null && bid === forbidden) {
      bid = bid > 0 ? bid - 1 : Math.min(state.cardsDealt, bid + 1);
    }
  }
  return bid;
}

export function chooseBotPlay(
  state: JokerGameState,
  seat: JokerSeat,
): { cardId: string; jokerMode?: JokerPlayMode; declaredSuit?: JokerSuit } {
  const hand = state.hands[seat]!;
  const legalIds = getLegalCardIds(hand, state.currentTrick, state.trumpSuit);
  const legalCards = hand.filter((c) => legalIds.includes(c.id));
  const wantToWin = (state.tricksTaken[seat] ?? 0) < (state.bids[seat] ?? 0);

  // Pick longest non-trump suit (or trump suit) for Joker declaration
  const pickBestSuit = (): JokerSuit => {
    if (wantToWin && state.trumpSuit) return state.trumpSuit;
    const counts: Record<JokerSuit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
    for (const c of hand) {
      if (!c.isJoker) counts[c.suit]++;
    }
    let best: JokerSuit = "spades";
    for (const s of JOKER_SUITS) {
      if (counts[s] > counts[best]) best = s;
    }
    return best;
  };

  const nonJokers = legalCards.filter((c) => !c.isJoker);
  const jokers = legalCards.filter((c) => c.isJoker);

  if (wantToWin) {
    // Try strongest non-joker card first (prefer trump or high card), or Joker High!
    if (nonJokers.length > 0) {
      const sortedHigh = [...nonJokers].sort((a, b) => {
        const aT = state.trumpSuit && a.suit === state.trumpSuit ? 100 : 0;
        const bT = state.trumpSuit && b.suit === state.trumpSuit ? 100 : 0;
        return bT + b.value - (aT + a.value);
      });
      // If leading and holding a Joker & still need tricks, or if strongest card is weak, use Joker High
      if (jokers.length > 0 && (sortedHigh[0]!.value < 12 || state.currentTrick.length === 3)) {
        return {
          cardId: jokers[0]!.id,
          jokerMode: "high",
          declaredSuit: state.currentTrick.length === 0 ? pickBestSuit() : undefined,
        };
      }
      return { cardId: sortedHigh[0]!.id };
    }
    return {
      cardId: jokers[0]!.id,
      jokerMode: "high",
      declaredSuit: state.currentTrick.length === 0 ? pickBestSuit() : undefined,
    };
  }

  // Already met bid -> try to LOSE tricks! Play lowest non-trump card, or Joker Low!
  if (nonJokers.length > 0) {
    const sortedLow = [...nonJokers].sort((a, b) => {
      const aT = state.trumpSuit && a.suit === state.trumpSuit ? 100 : 0;
      const bT = state.trumpSuit && b.suit === state.trumpSuit ? 100 : 0;
      return aT + a.value - (bT + b.value);
    });
    return { cardId: sortedLow[0]!.id };
  }
  return {
    cardId: jokers[0]!.id,
    jokerMode: "low",
    declaredSuit: state.currentTrick.length === 0 ? pickBestSuit() : undefined,
  };
}

/** Multi-player pairwise K=24 ELO updates across 4 seats ranked by final score. */
export function calculateJokerEloUpdates(
  elos: [number, number, number, number],
  totals: [number, number, number, number],
): [number, number, number, number] {
  const k = 24 / 3; // scaled for 3 opponents
  const next: [number, number, number, number] = [...elos];
  for (let i = 0; i < 4; i++) {
    let delta = 0;
    for (let j = 0; j < 4; j++) {
      if (i === j) continue;
      const expected = 1 / (1 + 10 ** ((elos[j]! - elos[i]!) / 400));
      const actual = totals[i]! > totals[j]! ? 1 : totals[i]! === totals[j]! ? 0.5 : 0;
      delta += k * (actual - expected);
    }
    next[i] = Math.max(100, Math.round(elos[i]! + delta));
  }
  return next;
}

export type DurakSuit = "spades" | "hearts" | "diamonds" | "clubs";
export type DurakRank = "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K" | "A";
export type DurakSeat = "p1" | "p2";
export type DurakVariant = "podkidnoy" | "perevodnoy";
export type DurakPhase = "bout" | "taking" | "finished";
export type DurakWinReason = "emptied" | "draw" | "forfeit";

export interface DurakCard {
  id: string;
  suit: DurakSuit;
  rank: DurakRank;
  value: number; // 6..14 (Ace = 14)
}

export interface DurakTablePair {
  attack: DurakCard;
  defense: DurakCard | null;
}

export interface DurakGameState {
  variant: DurakVariant;
  deck: DurakCard[]; // deck[0] = next draw; deck[deck.length - 1] = trumpCard
  trumpSuit: DurakSuit;
  trumpCard: DurakCard;
  hands: Record<DurakSeat, DurakCard[]>;
  table: DurakTablePair[];
  discardCount: number;
  attacker: DurakSeat;
  defender: DurakSeat;
  phase: DurakPhase;
  maxAttacksForBout: number;
  boutNumber: number;
  turnNumber: number;
  winnerSeat: DurakSeat | null;
  isDraw: boolean;
  winReason: DurakWinReason | null;
  lastEvent: string;
}

export interface DurakLegalActions {
  canAttackCardIds: string[];
  canDefendPairs: Array<{ cardId: string; attackIndex: number }>;
  canTransferCardIds: string[];
  canPass: boolean; // End bout (Bita) OR finish throwing in during "taking"
  canTake: boolean; // Defender declares Take Cards
}

export interface DurakPlayerView {
  variant: DurakVariant;
  mySeat: DurakSeat;
  myHand: DurakCard[];
  opponentHandCount: number;
  deckCount: number;
  trumpSuit: DurakSuit;
  trumpCard: DurakCard;
  trumpCardInDeck: boolean;
  table: DurakTablePair[];
  discardCount: number;
  attacker: DurakSeat;
  defender: DurakSeat;
  phase: DurakPhase;
  maxAttacksForBout: number;
  boutNumber: number;
  turnNumber: number;
  winnerSeat: DurakSeat | null;
  isDraw: boolean;
  winReason: DurakWinReason | null;
  lastEvent: string;
  legalActions: DurakLegalActions;
}

export type DurakAction =
  | { type: "attack"; cardId: string }
  | { type: "defend"; cardId: string; attackIndex: number }
  | { type: "transfer"; cardId: string }
  | { type: "pass" }
  | { type: "take" };

export const DEFAULT_DURAK_WAGER = 5_000; // $50.00 in minor units (cents)

export const DURAK_SUITS: DurakSuit[] = ["spades", "hearts", "diamonds", "clubs"];
export const DURAK_RANKS: Array<{ rank: DurakRank; value: number }> = [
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

export const SUIT_SYMBOL: Record<DurakSuit, string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
};

export function oppositeSeat(seat: DurakSeat): DurakSeat {
  return seat === "p1" ? "p2" : "p1";
}

export function createDurakDeck(): DurakCard[] {
  const deck: DurakCard[] = [];
  for (const suit of DURAK_SUITS) {
    for (const { rank, value } of DURAK_RANKS) {
      deck.push({
        id: `${rank}_${suit}`,
        suit,
        rank,
        value,
      });
    }
  }
  return deck;
}

export function shuffleCards(cards: DurakCard[], rng: () => number = Math.random): DurakCard[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/** Sort hand nicely: non-trumps grouped by suit then value ascending, trumps on the right ascending. */
export function sortHand(hand: DurakCard[], trumpSuit: DurakSuit): DurakCard[] {
  const suitOrder: Record<DurakSuit, number> = {
    spades: 0,
    hearts: 1,
    clubs: 2,
    diamonds: 3,
  };
  return [...hand].sort((a, b) => {
    const aTrump = a.suit === trumpSuit ? 1 : 0;
    const bTrump = b.suit === trumpSuit ? 1 : 0;
    if (aTrump !== bTrump) return aTrump - bTrump;
    if (a.value !== b.value) return a.value - b.value;
    return suitOrder[a.suit] - suitOrder[b.suit];
  });
}

export function formatCardLabel(card: DurakCard): string {
  return `${card.rank}${SUIT_SYMBOL[card.suit]}`;
}

export function canBeat(
  attackCard: DurakCard,
  defenseCard: DurakCard,
  trumpSuit: DurakSuit,
): boolean {
  if (defenseCard.suit === attackCard.suit) {
    return defenseCard.value > attackCard.value;
  }
  return defenseCard.suit === trumpSuit && attackCard.suit !== trumpSuit;
}

function lowestTrumpValue(hand: DurakCard[], trumpSuit: DurakSuit): number {
  let lowest = Number.POSITIVE_INFINITY;
  for (const card of hand) {
    if (card.suit === trumpSuit && card.value < lowest) {
      lowest = card.value;
    }
  }
  return lowest;
}

export function createInitialDurakState(
  variant: DurakVariant = "podkidnoy",
  rng: () => number = Math.random,
  fallbackFirstAttacker: DurakSeat = "p1",
): DurakGameState {
  const shuffled = shuffleCards(createDurakDeck(), rng);
  const p1Hand = shuffled.slice(0, 6);
  const p2Hand = shuffled.slice(6, 12);
  const deck = shuffled.slice(12); // 24 cards remaining
  const trumpCard = deck[deck.length - 1]!;
  const trumpSuit = trumpCard.suit;

  const p1Low = lowestTrumpValue(p1Hand, trumpSuit);
  const p2Low = lowestTrumpValue(p2Hand, trumpSuit);
  let attacker: DurakSeat = fallbackFirstAttacker;
  let openerMsg = `Trump is ${SUIT_SYMBOL[trumpSuit]} (${formatCardLabel(trumpCard)}).`;
  if (p1Low < p2Low) {
    attacker = "p1";
    openerMsg = `Player 1 holds the lowest trump (${SUIT_SYMBOL[trumpSuit]}) and attacks first!`;
  } else if (p2Low < p1Low) {
    attacker = "p2";
    openerMsg = `Player 2 holds the lowest trump (${SUIT_SYMBOL[trumpSuit]}) and attacks first!`;
  }
  const defender = oppositeSeat(attacker);

  return {
    variant,
    deck,
    trumpSuit,
    trumpCard,
    hands: {
      p1: sortHand(p1Hand, trumpSuit),
      p2: sortHand(p2Hand, trumpSuit),
    },
    table: [],
    discardCount: 0,
    attacker,
    defender,
    phase: "bout",
    maxAttacksForBout: Math.min(6, defender === "p1" ? p1Hand.length : p2Hand.length),
    boutNumber: 1,
    turnNumber: 1,
    winnerSeat: null,
    isDraw: false,
    winReason: null,
    lastEvent: openerMsg,
  };
}

function getTableRanks(table: DurakTablePair[]): Set<DurakRank> {
  const ranks = new Set<DurakRank>();
  for (const pair of table) {
    ranks.add(pair.attack.rank);
    if (pair.defense) {
      ranks.add(pair.defense.rank);
    }
  }
  return ranks;
}

function countUndefended(table: DurakTablePair[]): number {
  let count = 0;
  for (const pair of table) {
    if (!pair.defense) count++;
  }
  return count;
}

export function getLegalActionsForSeat(state: DurakGameState, seat: DurakSeat): DurakLegalActions {
  const empty: DurakLegalActions = {
    canAttackCardIds: [],
    canDefendPairs: [],
    canTransferCardIds: [],
    canPass: false,
    canTake: false,
  };

  if (state.phase === "finished") return empty;

  const myHand = state.hands[seat];
  const undefended = countUndefended(state.table);

  if (seat === state.attacker) {
    const canAttackCardIds: string[] = [];
    const defenderHandLen = state.hands[state.defender].length;

    // During "bout", attacker cannot leave more undefended cards than defender holds.
    // During "taking", attacker can throw in matching ranks up to maxAttacksForBout
    // (as long as total undefended never exceeds defender's hand size at bout start, which maxAttacksForBout enforces).
    const canAddMoreSlots =
      state.table.length < state.maxAttacksForBout &&
      (state.phase === "taking" ? true : undefended < defenderHandLen);

    if (canAddMoreSlots) {
      if (state.table.length === 0) {
        for (const card of myHand) {
          canAttackCardIds.push(card.id);
        }
      } else {
        const tableRanks = getTableRanks(state.table);
        for (const card of myHand) {
          if (tableRanks.has(card.rank)) {
            canAttackCardIds.push(card.id);
          }
        }
      }
    }

    // Attacker can pass:
    // - In "bout" phase: when there's at least 1 card on table and ALL are defended (Bita!)
    // - In "taking" phase: to stop throwing in and let defender pick up the table!
    const canPass = state.phase === "taking" || (state.table.length > 0 && undefended === 0);

    return {
      canAttackCardIds,
      canDefendPairs: [],
      canTransferCardIds: [],
      canPass,
      canTake: false,
    };
  }

  // Defender actions
  if (seat === state.defender && state.phase === "bout") {
    const canDefendPairs: Array<{ cardId: string; attackIndex: number }> = [];
    for (let i = 0; i < state.table.length; i++) {
      const pair = state.table[i]!;
      if (pair.defense !== null) continue;
      for (const card of myHand) {
        if (canBeat(pair.attack, card, state.trumpSuit)) {
          canDefendPairs.push({ cardId: card.id, attackIndex: i });
        }
      }
    }

    const canTransferCardIds: string[] = [];
    if (
      state.variant === "perevodnoy" &&
      state.table.length > 0 &&
      undefended === state.table.length && // no cards beaten yet
      state.table.length < 6 &&
      state.hands[state.attacker].length >= state.table.length + 1
    ) {
      const targetRank = state.table[0]!.attack.rank;
      for (const card of myHand) {
        if (card.rank === targetRank) {
          canTransferCardIds.push(card.id);
        }
      }
    }

    const canTake = undefended > 0;

    return {
      canAttackCardIds: [],
      canDefendPairs,
      canTransferCardIds,
      canPass: false,
      canTake,
    };
  }

  return empty;
}

function cloneState(state: DurakGameState): DurakGameState {
  return {
    ...state,
    deck: [...state.deck],
    hands: {
      p1: [...state.hands.p1],
      p2: [...state.hands.p2],
    },
    table: state.table.map((p) => ({ attack: p.attack, defense: p.defense })),
  };
}

function refillHands(state: DurakGameState, drawOrder: DurakSeat[]): void {
  for (const seat of drawOrder) {
    while (state.hands[seat].length < 6 && state.deck.length > 0) {
      const drawn = state.deck.shift()!;
      state.hands[seat].push(drawn);
    }
    state.hands[seat] = sortHand(state.hands[seat], state.trumpSuit);
  }
}

function checkGameEnd(state: DurakGameState): boolean {
  if (state.deck.length > 0) return false;
  const p1Empty = state.hands.p1.length === 0;
  const p2Empty = state.hands.p2.length === 0;
  if (!p1Empty && !p2Empty) return false;

  state.phase = "finished";
  if (p1Empty && p2Empty) {
    state.isDraw = true;
    state.winnerSeat = null;
    state.winReason = "draw";
    state.lastEvent = "Both players emptied their hands — Draw! Stakes refunded.";
  } else if (p1Empty) {
    state.isDraw = false;
    state.winnerSeat = "p1";
    state.winReason = "emptied";
    state.lastEvent = "Player 1 emptied their hand and wins!";
  } else {
    state.isDraw = false;
    state.winnerSeat = "p2";
    state.winReason = "emptied";
    state.lastEvent = "Player 2 emptied their hand and wins!";
  }
  return true;
}

function finalizeBita(state: DurakGameState, reasonNote?: string): DurakGameState {
  let discardedNow = 0;
  for (const pair of state.table) {
    discardedNow += 1 + (pair.defense ? 1 : 0);
  }
  state.discardCount += discardedNow;
  state.table = [];

  // Attacker refills first, defender refills second (official Durak rule)
  refillHands(state, [state.attacker, state.defender]);

  if (checkGameEnd(state)) {
    return state;
  }

  // Defender successfully defended and now becomes the next attacker!
  const prevDefender = state.defender;
  state.defender = state.attacker;
  state.attacker = prevDefender;
  state.phase = "bout";
  state.boutNumber += 1;
  state.maxAttacksForBout = Math.min(6, state.hands[state.defender].length);
  state.lastEvent = reasonNote ?? `Bita! ${discardedNow} cards discarded — roles swap.`;
  return state;
}

function finalizeTake(state: DurakGameState): DurakGameState {
  const pickedUp: DurakCard[] = [];
  for (const pair of state.table) {
    pickedUp.push(pair.attack);
    if (pair.defense) pickedUp.push(pair.defense);
  }
  state.hands[state.defender] = sortHand(
    [...state.hands[state.defender], ...pickedUp],
    state.trumpSuit,
  );
  state.table = [];

  // Attacker refills first, defender refills if still below 6
  refillHands(state, [state.attacker, state.defender]);

  if (checkGameEnd(state)) {
    return state;
  }

  // Same attacker continues attacking!
  state.phase = "bout";
  state.boutNumber += 1;
  state.maxAttacksForBout = Math.min(6, state.hands[state.defender].length);
  state.lastEvent = `Defender picked up ${pickedUp.length} cards — same attacker goes again!`;
  return state;
}

export function applyDurakAction(
  state: DurakGameState,
  seat: DurakSeat,
  action: DurakAction,
): DurakGameState {
  if (state.phase === "finished") {
    throw new Error("Game is already finished.");
  }

  const legal = getLegalActionsForSeat(state, seat);
  const next = cloneState(state);
  next.turnNumber += 1;

  if (action.type === "attack") {
    if (!legal.canAttackCardIds.includes(action.cardId)) {
      throw new Error("That card cannot be played to attack right now.");
    }
    const idx = next.hands[seat].findIndex((c) => c.id === action.cardId);
    const [card] = next.hands[seat].splice(idx, 1);
    next.table.push({ attack: card!, defense: null });

    if (next.phase === "taking") {
      next.lastEvent = `Attacker threw in ${formatCardLabel(card!)} for the defender to pick up!`;
      // If attacker can no longer throw in any more cards, auto-resolve the pickup cleanly!
      const afterLegal = getLegalActionsForSeat(next, seat);
      if (afterLegal.canAttackCardIds.length === 0) {
        return finalizeTake(next);
      }
      return next;
    }

    next.lastEvent =
      next.table.length === 1
        ? `Attack opened with ${formatCardLabel(card!)}.`
        : `Threw in ${formatCardLabel(card!)}!`;
    return next;
  }

  if (action.type === "defend") {
    const isLegal = legal.canDefendPairs.some(
      (p) => p.cardId === action.cardId && p.attackIndex === action.attackIndex,
    );
    if (!isLegal) {
      throw new Error("That card cannot beat the selected attack card.");
    }
    const idx = next.hands[seat].findIndex((c) => c.id === action.cardId);
    const [card] = next.hands[seat].splice(idx, 1);
    const targetPair = next.table[action.attackIndex]!;
    targetPair.defense = card!;
    next.lastEvent = `Defended ${formatCardLabel(targetPair.attack)} with ${formatCardLabel(card!)}.`;

    const remainingUndefended = countUndefended(next.table);
    if (remainingUndefended === 0) {
      // Check if bout MUST end automatically (attacker has no legal throw-ins, or either hand empty with no deck, or cap reached)
      const attackerLegal = getLegalActionsForSeat(next, next.attacker);
      if (
        attackerLegal.canAttackCardIds.length === 0 ||
        next.hands[next.defender].length === 0 ||
        next.hands[next.attacker].length === 0
      ) {
        return finalizeBita(
          next,
          `Defended ${formatCardLabel(targetPair.attack)} with ${formatCardLabel(card!)} — Bita!`,
        );
      }
    }
    return next;
  }

  if (action.type === "transfer") {
    if (!legal.canTransferCardIds.includes(action.cardId)) {
      throw new Error("Transfer (Perevodnoy) is not allowed with that card right now.");
    }
    const idx = next.hands[seat].findIndex((c) => c.id === action.cardId);
    const [card] = next.hands[seat].splice(idx, 1);
    next.table.push({ attack: card!, defense: null });

    // Swap attacker and defender!
    const newAttacker = next.defender;
    const newDefender = next.attacker;
    next.attacker = newAttacker;
    next.defender = newDefender;
    next.maxAttacksForBout = Math.min(6, next.hands[newDefender].length);
    next.lastEvent = `Perevodnoy! Transferred the attack with ${formatCardLabel(card!)}!`;

    // If the player who transferred just emptied their hand with an empty deck, they win immediately!
    if (next.deck.length === 0 && next.hands[newAttacker].length === 0) {
      next.phase = "finished";
      next.winnerSeat = newAttacker;
      next.isDraw = false;
      next.winReason = "emptied";
      next.lastEvent = `Perevodnoy with ${formatCardLabel(card!)} — hand emptied for the win!`;
    }
    return next;
  }

  if (action.type === "take") {
    if (!legal.canTake) {
      throw new Error("You cannot take cards right now.");
    }
    next.phase = "taking";
    // Check if attacker has any matching-rank cards they can throw in before defender picks up
    const attackerLegal = getLegalActionsForSeat(next, next.attacker);
    if (attackerLegal.canAttackCardIds.length === 0) {
      return finalizeTake(next);
    }
    next.lastEvent = "Defender chose to take — attacker may throw in matching cards or pass.";
    return next;
  }

  if (action.type === "pass") {
    if (!legal.canPass) {
      throw new Error("You cannot end the bout right now.");
    }
    if (next.phase === "taking") {
      return finalizeTake(next);
    }
    return finalizeBita(next);
  }

  throw new Error("Unsupported Durak action.");
}

export function buildDurakPlayerView(state: DurakGameState, seat: DurakSeat): DurakPlayerView {
  const opp = oppositeSeat(seat);
  return {
    variant: state.variant,
    mySeat: seat,
    myHand: sortHand(state.hands[seat], state.trumpSuit),
    opponentHandCount: state.hands[opp].length,
    deckCount: state.deck.length,
    trumpSuit: state.trumpSuit,
    trumpCard: state.trumpCard,
    trumpCardInDeck: state.deck.length > 0,
    table: state.table,
    discardCount: state.discardCount,
    attacker: state.attacker,
    defender: state.defender,
    phase: state.phase,
    maxAttacksForBout: state.maxAttacksForBout,
    boutNumber: state.boutNumber,
    turnNumber: state.turnNumber,
    winnerSeat: state.winnerSeat,
    isDraw: state.isDraw,
    winReason: state.winReason,
    lastEvent: state.lastEvent,
    legalActions: getLegalActionsForSeat(state, seat),
  };
}

/** Standard K=32 ELO update supporting Win (1.0), Loss (0.0), or Draw (0.5). */
export function calculateDurakEloUpdate(
  p1Elo: number,
  p2Elo: number,
  p1Score: 0 | 0.5 | 1,
): { newP1Elo: number; newP2Elo: number; p1Delta: number; p2Delta: number } {
  const k = 32;
  const expectedP1 = 1 / (1 + 10 ** ((p2Elo - p1Elo) / 400));
  const p1Delta = Math.round(k * (p1Score - expectedP1));
  const p2Delta = p1Delta === 0 ? 0 : -p1Delta;
  return {
    newP1Elo: Math.max(100, p1Elo + p1Delta),
    newP2Elo: Math.max(100, p2Elo + p2Delta),
    p1Delta,
    p2Delta,
  };
}

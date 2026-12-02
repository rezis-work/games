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

export type DurakReplayEvent =
  | {
      readonly turnNumber: number;
      readonly boutNumber: number;
      readonly kind: "attack" | "defend" | "transfer";
      readonly seat: DurakSeat;
      readonly card: DurakCard;
      readonly attackIndex?: number;
      readonly tableAfter: readonly DurakTablePair[];
    }
  | {
      readonly turnNumber: number;
      readonly boutNumber: number;
      readonly kind: "bita" | "take";
      readonly takerSeat: DurakSeat | null;
      readonly tableSnapshot: readonly DurakTablePair[];
      readonly discardCountAfter: number;
    };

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
  recentActions?: DurakReplayEvent[];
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
  recentActions?: readonly DurakReplayEvent[];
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

function cloneTable(table: readonly DurakTablePair[]): DurakTablePair[] {
  return table.map((p) => ({ attack: p.attack, defense: p.defense }));
}

function pushReplayEvent(state: DurakGameState, ev: DurakReplayEvent): void {
  const list = [...(state.recentActions ?? []), ev];
  state.recentActions = list.length > 16 ? list.slice(-16) : list;
}

function cloneState(state: DurakGameState): DurakGameState {
  return {
    ...state,
    deck: [...state.deck],
    hands: {
      p1: [...state.hands.p1],
      p2: [...state.hands.p2],
    },
    table: cloneTable(state.table),
    recentActions: [...(state.recentActions ?? [])],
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
  const tableSnapshot = cloneTable(state.table);
  let discardedNow = 0;
  for (const pair of state.table) {
    discardedNow += 1 + (pair.defense ? 1 : 0);
  }
  state.discardCount += discardedNow;
  pushReplayEvent(state, {
    turnNumber: state.turnNumber,
    boutNumber: state.boutNumber,
    kind: "bita",
    takerSeat: null,
    tableSnapshot,
    discardCountAfter: state.discardCount,
  });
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
  const tableSnapshot = cloneTable(state.table);
  const pickedUp: DurakCard[] = [];
  for (const pair of state.table) {
    pickedUp.push(pair.attack);
    if (pair.defense) pickedUp.push(pair.defense);
  }
  pushReplayEvent(state, {
    turnNumber: state.turnNumber,
    boutNumber: state.boutNumber,
    kind: "take",
    takerSeat: state.defender,
    tableSnapshot,
    discardCountAfter: state.discardCount,
  });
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
    pushReplayEvent(next, {
      turnNumber: next.turnNumber,
      boutNumber: next.boutNumber,
      kind: "attack",
      seat,
      card: card!,
      tableAfter: cloneTable(next.table),
    });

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
    pushReplayEvent(next, {
      turnNumber: next.turnNumber,
      boutNumber: next.boutNumber,
      kind: "defend",
      seat,
      card: card!,
      attackIndex: action.attackIndex,
      tableAfter: cloneTable(next.table),
    });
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
    pushReplayEvent(next, {
      turnNumber: next.turnNumber,
      boutNumber: next.boutNumber,
      kind: "transfer",
      seat,
      card: card!,
      tableAfter: cloneTable(next.table),
    });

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
    recentActions: state.recentActions ?? [],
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

// ============================================================================
// NPC BOT ENGINE (Beginner, Professional, Guru)
// ============================================================================

export type DurakBotProfile = "beginner" | "professional" | "guru";

export interface DurakBotProfileInfo {
  readonly id: DurakBotProfile;
  readonly icon: string;
  readonly defaultName: string;
  readonly tier: number;
}

export const DURAK_BOT_PROFILES: readonly DurakBotProfileInfo[] = [
  { id: "beginner", icon: "🐣", defaultName: "Beginner", tier: 1 },
  { id: "professional", icon: "💼", defaultName: "Professional", tier: 2 },
  { id: "guru", icon: "🧠", defaultName: "Guru", tier: 3 },
] as const;

export const DURAK_BOT_PROFILE_IDS: readonly DurakBotProfile[] = DURAK_BOT_PROFILES.map(
  (p) => p.id,
);

export function pickRandomDurakBotProfile(rng: () => number = Math.random): DurakBotProfile {
  const idx = Math.floor(rng() * DURAK_BOT_PROFILE_IDS.length);
  return DURAK_BOT_PROFILE_IDS[idx] ?? "professional";
}

export function getDurakBotProfileInfo(profile: DurakBotProfile): DurakBotProfileInfo {
  return DURAK_BOT_PROFILES.find((p) => p.id === profile) ?? DURAK_BOT_PROFILES[1]!;
}

/** Returns true when `seat` is the player currently expected to take an action. */
export function isDurakSeatTurnToAct(state: DurakGameState, seat: DurakSeat): boolean {
  if (state.phase === "finished") return false;
  if (state.phase === "taking") {
    return seat === state.attacker;
  }
  // phase === "bout"
  const undefended = countUndefended(state.table);
  if (state.table.length === 0 || undefended === 0) {
    return seat === state.attacker;
  }
  return seat === state.defender;
}

function durakCardCost(card: DurakCard, trumpSuit: DurakSuit, deckCount: number): number {
  const isTrump = card.suit === trumpSuit;
  return card.value + (isTrump ? (deckCount > 0 ? 18 : 14) : 0);
}

/**
 * Selects a legal Durak action for an NPC seat at the requested skill tier:
 * - beginner: casual, noisy card choices
 * - professional: clean fundamentals, cheapest defense, non-trump attacks, Perevodnoy transfers
 * - guru: pair-cluster attacks, avoids introducing new ranks on defense, protects trumps/Aces, tactical endgame
 */
export function chooseDurakBotAction(
  state: DurakGameState,
  seat: DurakSeat,
  profile: DurakBotProfile = "professional",
  rng: () => number = Math.random,
): DurakAction | null {
  if (!isDurakSeatTurnToAct(state, seat)) return null;

  const legal = getLegalActionsForSeat(state, seat);
  const hand = state.hands[seat];
  const cardById = new Map(hand.map((c) => [c.id, c]));
  const deckCount = state.deck.length;

  // =========================================================================
  // ATTACKER DECISIONS (open bout, follow-up throw-in, or taking throw-in)
  // =========================================================================
  if (seat === state.attacker) {
    const attackCards = legal.canAttackCardIds
      .map((id) => cardById.get(id))
      .filter((c): c is DurakCard => Boolean(c));

    // 1. Opening a fresh bout (table empty -> MUST attack!)
    if (state.table.length === 0) {
      if (attackCards.length === 0) return null;

      if (profile === "beginner" && rng() < 0.45) {
        const pick = attackCards[Math.floor(rng() * attackCards.length)]!;
        return { type: "attack", cardId: pick.id };
      }

      if (profile === "guru") {
        // Count duplicates per rank (pairs/triples are deadly opening leads!)
        const rankCounts = new Map<DurakRank, number>();
        for (const c of hand) {
          rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
        }
        const sorted = [...attackCards].sort((a, b) => {
          const aCost = durakCardCost(a, state.trumpSuit, deckCount);
          const bCost = durakCardCost(b, state.trumpSuit, deckCount);
          // Give a strong bonus to low non-trump pairs
          const aPairBonus =
            (rankCounts.get(a.rank) ?? 1) >= 2 && a.suit !== state.trumpSuit && a.value <= 11
              ? -4.5
              : 0;
          const bPairBonus =
            (rankCounts.get(b.rank) ?? 1) >= 2 && b.suit !== state.trumpSuit && b.value <= 11
              ? -4.5
              : 0;
          return aCost + aPairBonus - (bCost + bPairBonus);
        });
        return { type: "attack", cardId: sorted[0]!.id };
      }

      // Professional / Beginner fallback: cheapest card
      const sorted = [...attackCards].sort(
        (a, b) =>
          durakCardCost(a, state.trumpSuit, deckCount) -
          durakCardCost(b, state.trumpSuit, deckCount),
      );
      return { type: "attack", cardId: sorted[0]!.id };
    }

    // 2. Follow-up throw-in (during "bout" when all defended, OR during "taking")
    if (attackCards.length > 0) {
      const sorted = [...attackCards].sort(
        (a, b) =>
          durakCardCost(a, state.trumpSuit, deckCount) -
          durakCardCost(b, state.trumpSuit, deckCount),
      );
      const cheapest = sorted[0]!;
      const isTrump = cheapest.suit === state.trumpSuit;

      // Instant win check in endgame: if throwing in empties our hand with 0 deck, ALWAYS throw it!
      if (deckCount === 0 && hand.length === 1) {
        return { type: "attack", cardId: cheapest.id };
      }

      if (profile === "beginner") {
        if (!legal.canPass || rng() < 0.65) {
          const pick = sorted[Math.floor(rng() * Math.min(2, sorted.length))]!;
          return { type: "attack", cardId: pick.id };
        }
        return { type: "pass" };
      }

      if (state.phase === "taking") {
        // Defender is already picking up! Never donate valuable Aces or trumps unless endgame kill!
        if (profile === "guru") {
          const shouldThrow =
            (!isTrump && cheapest.value <= 10) ||
            (deckCount === 0 && !isTrump && cheapest.value <= 12) ||
            (deckCount === 0 && hand.length <= 2);
          return shouldThrow ? { type: "attack", cardId: cheapest.id } : { type: "pass" };
        }
        // Professional: throw non-trumps <= Jack
        return !isTrump && cheapest.value <= 11
          ? { type: "attack", cardId: cheapest.id }
          : { type: "pass" };
      }

      // Phase === "bout" (all cards defended -> decide whether to keep attacking or Bita)
      if (profile === "guru") {
        const shouldPress =
          !isTrump ||
          (deckCount === 0 && (cheapest.value <= 10 || hand.length <= 2)) ||
          (deckCount > 0 && cheapest.value <= 8 && hand.length >= 4);
        if (shouldPress) {
          return { type: "attack", cardId: cheapest.id };
        }
        return legal.canPass ? { type: "pass" } : { type: "attack", cardId: cheapest.id };
      }

      // Professional: press with any non-trump or low trump in endgame
      if (!isTrump || (deckCount === 0 && cheapest.value <= 9)) {
        return { type: "attack", cardId: cheapest.id };
      }
      return legal.canPass ? { type: "pass" } : { type: "attack", cardId: cheapest.id };
    }

    if (legal.canPass) {
      return { type: "pass" };
    }
    return null;
  }

  // =========================================================================
  // DEFENDER DECISIONS (transfer, defend, or take)
  // =========================================================================
  if (seat === state.defender) {
    // 1. Perevodnoy transfer check
    if (legal.canTransferCardIds.length > 0) {
      const transferCards = legal.canTransferCardIds
        .map((id) => cardById.get(id))
        .filter((c): c is DurakCard => Boolean(c))
        .sort(
          (a, b) =>
            durakCardCost(a, state.trumpSuit, deckCount) -
            durakCardCost(b, state.trumpSuit, deckCount),
        );
      const bestTransfer = transferCards[0]!;
      const isTrumpTransfer = bestTransfer.suit === state.trumpSuit;

      if (profile === "guru") {
        if (!isTrumpTransfer || deckCount === 0 || bestTransfer.value <= 9) {
          return { type: "transfer", cardId: bestTransfer.id };
        }
      } else if (profile === "professional") {
        if (!isTrumpTransfer || bestTransfer.value <= 8) {
          return { type: "transfer", cardId: bestTransfer.id };
        }
      } else if (rng() < 0.35) {
        return { type: "transfer", cardId: bestTransfer.id };
      }
    }

    // 2. Defend undefended attack card
    if (legal.canDefendPairs.length > 0) {
      if (profile === "beginner" && rng() < 0.4) {
        const pick = legal.canDefendPairs[Math.floor(rng() * legal.canDefendPairs.length)]!;
        return { type: "defend", cardId: pick.cardId, attackIndex: pick.attackIndex };
      }

      const tableRanks = getTableRanks(state.table);
      const scored = legal.canDefendPairs
        .map((pair) => {
          const c = cardById.get(pair.cardId)!;
          let cost = durakCardCost(c, state.trumpSuit, deckCount);
          if (profile === "guru") {
            // Grandmaster Durak rule: prefer defending with a rank ALREADY on the table
            // so we don't unlock a brand-new rank for the attacker to throw in!
            if (tableRanks.has(c.rank)) {
              cost -= 3.5;
            }
          }
          return { pair, card: c, cost };
        })
        .sort((a, b) => a.cost - b.cost);

      const best = scored[0]!;

      // Strategic Take (Guru / Professional): while deck is deep (> 8 cards), don't burn Ace/King
      // of trumps just to survive a small early bout — take the cards & dominate the endgame!
      if (
        profile === "guru" &&
        deckCount > 8 &&
        best.card.suit === state.trumpSuit &&
        best.card.value >= 13 &&
        state.table.length <= 2 &&
        legal.canTake
      ) {
        return { type: "take" };
      }

      return { type: "defend", cardId: best.pair.cardId, attackIndex: best.pair.attackIndex };
    }

    // 3. Cannot defend -> Take
    if (legal.canTake) {
      return { type: "take" };
    }
  }

  return null;
}

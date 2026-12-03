export type BuraSuit = "spades" | "hearts" | "diamonds" | "clubs";
/** Official 3-Card Bura uses a 20-card deck ONLY: J, Q, K, 10, A (no 6, 7, 8, 9!) */
export type BuraRank = "J" | "Q" | "K" | "10" | "A";
export type BuraSeat = "p1" | "p2";
export type BuraPhase = "lead" | "defend" | "responding_raise" | "finished";
export type BuraTargetScore = 11 | 21;
export type BuraRaiseLevel = 1 | 2 | 3 | 4 | 5 | 6;
export type BuraRoundEndKind =
  | "declared_31"
  | "false_31"
  | "bura"
  | "counter_bura"
  | "fold"
  | "showdown"
  | "draw"
  | "forfeit";

export interface BuraCard {
  readonly id: string;
  readonly suit: BuraSuit;
  readonly rank: BuraRank;
  /** Official 3-Card Bura (20-card deck) points: A=11, 10=10, K=4, Q=3, J=2 (120 pts total) */
  readonly points: number;
  /** Trick-taking strength: A=5, 10=4, K=3, Q=2, J=1 */
  readonly strength: number;
}

export interface BuraPendingRaise {
  readonly from: BuraSeat;
  readonly nextLevel: BuraRaiseLevel;
}

export interface BuraRoundSummary {
  readonly roundNumber: number;
  readonly winner: BuraSeat | null;
  readonly kind: BuraRoundEndKind;
  readonly matchPointsAwarded: number;
  readonly p1CardPoints: number;
  readonly p2CardPoints: number;
  readonly p1WonCards: readonly BuraCard[];
  readonly p2WonCards: readonly BuraCard[];
  readonly revealedBuraHand?: readonly BuraCard[];
  readonly claimerSeat?: BuraSeat;
  readonly matchScoreAfter: { readonly p1: number; readonly p2: number };
}

export type BuraReplayEvent =
  | {
      readonly turnNumber: number;
      readonly roundNumber: number;
      readonly kind: "attack";
      readonly seat: BuraSeat;
      readonly cards: readonly BuraCard[];
      readonly combo?: "malutka" | "moscow";
    }
  | {
      readonly turnNumber: number;
      readonly roundNumber: number;
      readonly kind: "defend";
      readonly seat: BuraSeat;
      readonly attackCards: readonly BuraCard[];
      readonly defenseCards: readonly BuraCard[];
      readonly defenseCount?: number;
      readonly faceDown?: boolean;
      readonly trickWinner: BuraSeat;
      readonly defenderWon: boolean;
    }
  | {
      readonly turnNumber: number;
      readonly roundNumber: number;
      readonly kind: "raise";
      readonly seat: BuraSeat;
      readonly nextLevel: BuraRaiseLevel;
    }
  | {
      readonly turnNumber: number;
      readonly roundNumber: number;
      readonly kind: "accept_raise";
      readonly seat: BuraSeat;
      readonly stakeLevel: BuraRaiseLevel;
    }
  | {
      readonly turnNumber: number;
      readonly roundNumber: number;
      readonly kind: "round_end";
      readonly summary: BuraRoundSummary;
    };

export interface BuraGameState {
  readonly targetScore: BuraTargetScore;
  readonly roundNumber: number;
  readonly turnNumber: number;
  readonly matchScore: { readonly p1: number; readonly p2: number };
  readonly deck: readonly BuraCard[]; // deck[0] = next draw, deck[deck.length - 1] = face-up trumpCard
  readonly trumpSuit: BuraSuit;
  readonly trumpCard: BuraCard;
  readonly hands: { readonly p1: readonly BuraCard[]; readonly p2: readonly BuraCard[] };
  readonly wonCards: { readonly p1: readonly BuraCard[]; readonly p2: readonly BuraCard[] };
  readonly tableAttack: readonly BuraCard[];
  readonly leader: BuraSeat;
  readonly phase: BuraPhase;
  readonly stakeLevel: BuraRaiseLevel;
  /** null initially (either player may say Davi). After accept, ONLY cubeOwner may raise next. */
  readonly cubeOwner: BuraSeat | null;
  readonly pendingRaise: BuraPendingRaise | null;
  readonly burasHit: { readonly p1: number; readonly p2: number };
  readonly winnerSeat: BuraSeat | null;
  readonly winReason: BuraRoundEndKind | null;
  readonly lastEvent: string;
  readonly lastRoundSummary: BuraRoundSummary | null;
  readonly recentActions: readonly BuraReplayEvent[];
}

export interface BuraLegalActions {
  readonly canAttack: boolean;
  readonly canDefend: boolean;
  readonly requiredDefenseCount: number;
  readonly canDeclare31: boolean;
  readonly canDeclareBura: boolean;
  readonly canDeclareMalutka: boolean;
  readonly canDeclareMoscow: boolean;
  readonly canRaise: boolean;
  readonly nextRaiseLevel: BuraRaiseLevel | null;
  readonly canRespondRaise: boolean;
}

export interface BuraPlayerView {
  readonly mySeat: BuraSeat;
  readonly targetScore: BuraTargetScore;
  readonly roundNumber: number;
  readonly turnNumber: number;
  readonly matchScore: { readonly p1: number; readonly p2: number };
  readonly myHand: readonly BuraCard[];
  readonly opponentHandCount: number;
  /** Strictly memory-based: only counts of won cards are shown during the round (never point totals!) */
  readonly myWonCount: number;
  readonly oppWonCount: number;
  readonly deckCount: number;
  readonly trumpSuit: BuraSuit;
  readonly trumpCard: BuraCard;
  readonly trumpCardInDeck: boolean;
  readonly tableAttack: readonly BuraCard[];
  readonly leader: BuraSeat;
  readonly phase: BuraPhase;
  readonly stakeLevel: BuraRaiseLevel;
  readonly cubeOwner: BuraSeat | null;
  readonly pendingRaise: BuraPendingRaise | null;
  readonly winnerSeat: BuraSeat | null;
  readonly winReason: BuraRoundEndKind | null;
  readonly lastEvent: string;
  readonly lastRoundSummary: BuraRoundSummary | null;
  readonly legalActions: BuraLegalActions;
  readonly recentActions: readonly BuraReplayEvent[];
}

export type BuraAction =
  | { readonly type: "attack"; readonly cardIds: readonly string[] }
  | { readonly type: "defend"; readonly cardIds: readonly string[]; readonly faceDown?: boolean }
  | { readonly type: "declare_31" }
  | { readonly type: "declare_bura" }
  | { readonly type: "declare_malutka" }
  | { readonly type: "declare_moscow" }
  | { readonly type: "raise" }
  | { readonly type: "accept_raise" }
  | { readonly type: "fold_raise" };

export const DEFAULT_BURA_WAGER = 5_000; // $50.00 in minor units (cents)
export const DEFAULT_BURA_TARGET: BuraTargetScore = 11;

export const BURA_SUITS: readonly BuraSuit[] = ["spades", "hearts", "diamonds", "clubs"];

export const BURA_SUIT_SYMBOL: Record<BuraSuit, string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
};

export const BURA_RANK_SPECS: readonly {
  readonly rank: BuraRank;
  readonly points: number;
  readonly strength: number;
}[] = [
  { rank: "J", points: 2, strength: 1 },
  { rank: "Q", points: 3, strength: 2 },
  { rank: "K", points: 4, strength: 3 },
  { rank: "10", points: 10, strength: 4 },
  { rank: "A", points: 11, strength: 5 },
];

export const BURA_RAISE_INFO: Record<
  BuraRaiseLevel,
  { readonly en: string; readonly ka: string; readonly points: number }
> = {
  1: { en: "1 pt", ka: "1 ქულა", points: 1 },
  2: { en: "Davi (2)", ka: "დავი (2)", points: 2 },
  3: { en: "Se (3)", ka: "სე (3)", points: 3 },
  4: { en: "Chari (4)", ka: "ჩარი (4)", points: 4 },
  5: { en: "Panj (5)", ka: "ფანჯი (5)", points: 5 },
  6: { en: "Shash (6)", ka: "შაში (6)", points: 6 },
};

export function oppositeBuraSeat(seat: BuraSeat): BuraSeat {
  return seat === "p1" ? "p2" : "p1";
}

export function createBuraDeck(): BuraCard[] {
  const deck: BuraCard[] = [];
  for (const suit of BURA_SUITS) {
    for (const spec of BURA_RANK_SPECS) {
      deck.push({
        id: `${spec.rank}_${suit}`,
        suit,
        rank: spec.rank,
        points: spec.points,
        strength: spec.strength,
      });
    }
  }
  return deck;
}

export function shuffleBuraCards(
  cards: readonly BuraCard[],
  rng: () => number = Math.random,
): BuraCard[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export function sortBuraHand(hand: readonly BuraCard[], trumpSuit: BuraSuit): BuraCard[] {
  const suitOrder: Record<BuraSuit, number> = {
    spades: 0,
    hearts: 1,
    clubs: 2,
    diamonds: 3,
  };
  return [...hand].sort((a, b) => {
    const aTrump = a.suit === trumpSuit ? 1 : 0;
    const bTrump = b.suit === trumpSuit ? 1 : 0;
    if (aTrump !== bTrump) return aTrump - bTrump;
    if (a.suit !== b.suit) return suitOrder[a.suit] - suitOrder[b.suit];
    return a.strength - b.strength;
  });
}

export function sumBuraPoints(cards: readonly BuraCard[]): number {
  let total = 0;
  for (const c of cards) total += c.points;
  return total;
}

export function formatBuraCardLabel(card: BuraCard): string {
  return `${card.rank}${BURA_SUIT_SYMBOL[card.suit]}`;
}

export function buraCardBeats(defense: BuraCard, attack: BuraCard, trumpSuit: BuraSuit): boolean {
  if (defense.suit === attack.suit) {
    return defense.strength > attack.strength;
  }
  return defense.suit === trumpSuit && attack.suit !== trumpSuit;
}

/**
 * Exact bipartite matching check for 1, 2, or 3 cards:
 * Defender wins the trick iff there exists a 1-to-1 pairing where every defense card beats its paired attack card.
 */
export function canDefenseBeatAttack(
  attackCards: readonly BuraCard[],
  defenseCards: readonly BuraCard[],
  trumpSuit: BuraSuit,
): boolean {
  const n = attackCards.length;
  if (n === 0 || defenseCards.length !== n) return false;
  if (n === 1) {
    return buraCardBeats(defenseCards[0]!, attackCards[0]!, trumpSuit);
  }
  if (n === 2) {
    return (
      (buraCardBeats(defenseCards[0]!, attackCards[0]!, trumpSuit) &&
        buraCardBeats(defenseCards[1]!, attackCards[1]!, trumpSuit)) ||
      (buraCardBeats(defenseCards[0]!, attackCards[1]!, trumpSuit) &&
        buraCardBeats(defenseCards[1]!, attackCards[0]!, trumpSuit))
    );
  }
  // n === 3: check all 6 permutations of defenseCards
  const perms: readonly [number, number, number][] = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  for (const [p0, p1, p2] of perms) {
    if (
      buraCardBeats(defenseCards[p0]!, attackCards[0]!, trumpSuit) &&
      buraCardBeats(defenseCards[p1]!, attackCards[1]!, trumpSuit) &&
      buraCardBeats(defenseCards[p2]!, attackCards[2]!, trumpSuit)
    ) {
      return true;
    }
  }
  return false;
}

export function hasBuraCombo(hand: readonly BuraCard[], trumpSuit: BuraSuit): boolean {
  return hand.length === 3 && hand.every((c) => c.suit === trumpSuit);
}

export function hasMoscowCombo(hand: readonly BuraCard[]): boolean {
  return hand.length === 3 && hand.every((c) => c.rank === "A");
}

export function hasMalutkaCombo(hand: readonly BuraCard[], trumpSuit: BuraSuit): boolean {
  if (hand.length !== 3) return false;
  const suit = hand[0]!.suit;
  return suit !== trumpSuit && hand.every((c) => c.suit === suit);
}

export function isValidBuraAttack(cards: readonly BuraCard[]): boolean {
  if (cards.length < 1 || cards.length > 3) return false;
  const suit = cards[0]!.suit;
  return cards.every((c) => c.suit === suit);
}

function dealNewRound(
  params: {
    targetScore: BuraTargetScore;
    roundNumber: number;
    turnNumber: number;
    matchScore: { p1: number; p2: number };
    burasHit: { p1: number; p2: number };
    leader: BuraSeat;
    lastEvent: string;
    lastRoundSummary: BuraRoundSummary | null;
    recentActions: readonly BuraReplayEvent[];
  },
  rng: () => number = Math.random,
): BuraGameState {
  const shuffled = shuffleBuraCards(createBuraDeck(), rng);
  const p1Hand = shuffled.slice(0, 3);
  const p2Hand = shuffled.slice(3, 6);
  const trumpCard = shuffled[6]!;
  // Remaining 29 cards on top, face-up trumpCard placed crosswise at the VERY BOTTOM (drawn last!)
  const remainingDeck = [...shuffled.slice(7), trumpCard];

  return {
    targetScore: params.targetScore,
    roundNumber: params.roundNumber,
    turnNumber: params.turnNumber,
    matchScore: { ...params.matchScore },
    deck: remainingDeck,
    trumpSuit: trumpCard.suit,
    trumpCard,
    hands: {
      p1: sortBuraHand(p1Hand, trumpCard.suit),
      p2: sortBuraHand(p2Hand, trumpCard.suit),
    },
    wonCards: { p1: [], p2: [] },
    tableAttack: [],
    leader: params.leader,
    phase: "lead",
    stakeLevel: 1,
    cubeOwner: null,
    pendingRaise: null,
    burasHit: { ...params.burasHit },
    winnerSeat: null,
    winReason: null,
    lastEvent: params.lastEvent,
    lastRoundSummary: params.lastRoundSummary,
    recentActions: params.recentActions.slice(-18),
  };
}

export function createInitialBuraState(
  targetScore: BuraTargetScore = DEFAULT_BURA_TARGET,
  rng: () => number = Math.random,
  firstLeader: BuraSeat = "p1",
): BuraGameState {
  return dealNewRound(
    {
      targetScore,
      roundNumber: 1,
      turnNumber: 0,
      matchScore: { p1: 0, p2: 0 },
      burasHit: { p1: 0, p2: 0 },
      leader: firstLeader,
      lastEvent: "Round 1 dealt — first to 31+ points wins the round!",
      lastRoundSummary: null,
      recentActions: [],
    },
    rng,
  );
}

export function getBuraLegalActions(state: BuraGameState, seat: BuraSeat): BuraLegalActions {
  const empty: BuraLegalActions = {
    canAttack: false,
    canDefend: false,
    requiredDefenseCount: 0,
    canDeclare31: false,
    canDeclareBura: false,
    canDeclareMalutka: false,
    canDeclareMoscow: false,
    canRaise: false,
    nextRaiseLevel: null,
    canRespondRaise: false,
  };

  if (state.phase === "finished") return empty;

  if (state.phase === "responding_raise") {
    const isResponder = state.pendingRaise !== null && state.pendingRaise.from !== seat;
    return {
      ...empty,
      canRespondRaise: isResponder,
    };
  }

  const hand = state.hands[seat];
  const opp = oppositeBuraSeat(seat);
  const isLeader = state.leader === seat;

  if (state.phase === "defend") {
    const isDefender = !isLeader;
    return {
      ...empty,
      canDefend: isDefender && hand.length >= state.tableAttack.length,
      requiredDefenseCount: isDefender ? state.tableAttack.length : 0,
    };
  }

  // phase === "lead" (tableAttack is empty)
  const myHasBura = hasBuraCombo(hand, state.trumpSuit);
  const myHasMoscow = hasMoscowCombo(hand);
  const myHasMalutka = hasMalutkaCombo(hand, state.trumpSuit);
  const oppHasBura = hasBuraCombo(state.hands[opp], state.trumpSuit);

  // Special combinations can steal the lead even when it's not your turn,
  // respecting priority: Bura > Moscow > Malutka, and natural leader breaks ties!
  const canDeclareBura = myHasBura;
  const canDeclareMoscow = myHasMoscow && (isLeader || !oppHasBura);
  const canDeclareMalutka =
    myHasMalutka &&
    (isLeader ||
      (!oppHasBura &&
        !hasMoscowCombo(state.hands[opp]) &&
        !hasMalutkaCombo(state.hands[opp], state.trumpSuit)));

  const canRaiseNow =
    isLeader &&
    state.stakeLevel < 6 &&
    state.stakeLevel < state.targetScore &&
    (state.cubeOwner === null || state.cubeOwner === seat);

  const nextRaiseLevel = canRaiseNow ? ((state.stakeLevel + 1) as BuraRaiseLevel) : null;

  return {
    canAttack: isLeader && hand.length > 0,
    canDefend: false,
    requiredDefenseCount: 0,
    canDeclare31: isLeader && state.wonCards[seat].length > 0,
    canDeclareBura,
    canDeclareMalutka,
    canDeclareMoscow,
    canRaise: canRaiseNow,
    nextRaiseLevel,
    canRespondRaise: false,
  };
}

function appendReplay(
  list: readonly BuraReplayEvent[],
  ev: BuraReplayEvent,
): readonly BuraReplayEvent[] {
  const next = [...list, ev];
  return next.length > 18 ? next.slice(-18) : next;
}

function concludeRound(
  state: BuraGameState,
  params: {
    winner: BuraSeat | null;
    kind: BuraRoundEndKind;
    pointsAwarded: number;
    eventText: string;
    revealedBuraHand?: readonly BuraCard[];
    claimerSeat?: BuraSeat;
    buraWinnerSeat?: BuraSeat;
    turnNumber: number;
    recentActions: readonly BuraReplayEvent[];
  },
  rng: () => number,
): BuraGameState {
  const p1Pts = sumBuraPoints(state.wonCards.p1);
  const p2Pts = sumBuraPoints(state.wonCards.p2);
  const nextScore = {
    p1: state.matchScore.p1 + (params.winner === "p1" ? params.pointsAwarded : 0),
    p2: state.matchScore.p2 + (params.winner === "p2" ? params.pointsAwarded : 0),
  };
  const nextBuras = {
    p1: state.burasHit.p1 + (params.buraWinnerSeat === "p1" ? 1 : 0),
    p2: state.burasHit.p2 + (params.buraWinnerSeat === "p2" ? 1 : 0),
  };

  const summary: BuraRoundSummary = {
    roundNumber: state.roundNumber,
    winner: params.winner,
    kind: params.kind,
    matchPointsAwarded: params.winner ? params.pointsAwarded : 0,
    p1CardPoints: p1Pts,
    p2CardPoints: p2Pts,
    p1WonCards: [...state.wonCards.p1],
    p2WonCards: [...state.wonCards.p2],
    revealedBuraHand: params.revealedBuraHand ? [...params.revealedBuraHand] : undefined,
    claimerSeat: params.claimerSeat,
    matchScoreAfter: nextScore,
  };

  const actionsWithEnd = appendReplay(params.recentActions, {
    turnNumber: params.turnNumber,
    roundNumber: state.roundNumber,
    kind: "round_end",
    summary,
  });

  // Check if match target score (11 or 21) was reached!
  if (params.winner && nextScore[params.winner] >= state.targetScore) {
    return {
      ...state,
      turnNumber: params.turnNumber,
      matchScore: nextScore,
      burasHit: nextBuras,
      tableAttack: [],
      pendingRaise: null,
      phase: "finished",
      winnerSeat: params.winner,
      winReason: params.kind,
      lastEvent: params.eventText,
      lastRoundSummary: summary,
      recentActions: actionsWithEnd,
    };
  }

  // Otherwise deal the next round immediately (UI smoothly shows Round Summary before dealing new cards!)
  const nextLeader: BuraSeat = params.winner ?? oppositeBuraSeat(state.leader);
  return dealNewRound(
    {
      targetScore: state.targetScore,
      roundNumber: state.roundNumber + 1,
      turnNumber: params.turnNumber,
      matchScore: nextScore,
      burasHit: nextBuras,
      leader: nextLeader,
      lastEvent: params.eventText,
      lastRoundSummary: summary,
      recentActions: actionsWithEnd,
    },
    rng,
  );
}

export function applyBuraAction(
  state: BuraGameState,
  seat: BuraSeat,
  action: BuraAction,
  rng: () => number = Math.random,
): BuraGameState {
  if (state.phase === "finished") {
    throw new Error("Match is already finished.");
  }

  const legal = getBuraLegalActions(state, seat);
  const opp = oppositeBuraSeat(seat);
  const nextTurn = state.turnNumber + 1;

  // 1. Doubling Cube: Raise (Davi / Se / Chari / Panj / Shash)
  if (action.type === "raise") {
    if (!legal.canRaise || !legal.nextRaiseLevel) {
      throw new Error("You cannot raise the stakes right now.");
    }
    const nextLevel = legal.nextRaiseLevel;
    const recent = appendReplay(state.recentActions, {
      turnNumber: nextTurn,
      roundNumber: state.roundNumber,
      kind: "raise",
      seat,
      nextLevel,
    });
    return {
      ...state,
      turnNumber: nextTurn,
      phase: "responding_raise",
      pendingRaise: { from: seat, nextLevel },
      lastEvent: `Proposed ${BURA_RAISE_INFO[nextLevel].en}!`,
      recentActions: recent,
    };
  }

  // 2. Accept Raise -> transfer cube ownership to responder
  if (action.type === "accept_raise") {
    if (!legal.canRespondRaise || !state.pendingRaise) {
      throw new Error("No raise to accept right now.");
    }
    const acceptedLevel = state.pendingRaise.nextLevel;
    const recent = appendReplay(state.recentActions, {
      turnNumber: nextTurn,
      roundNumber: state.roundNumber,
      kind: "accept_raise",
      seat,
      stakeLevel: acceptedLevel,
    });
    return {
      ...state,
      turnNumber: nextTurn,
      phase: "lead",
      stakeLevel: acceptedLevel,
      cubeOwner: seat,
      pendingRaise: null,
      lastEvent: `Accepted ${BURA_RAISE_INFO[acceptedLevel].en} — round now worth ${acceptedLevel} pts!`,
      recentActions: recent,
    };
  }

  // 3. Fold Raise -> proposer wins the previous accepted stakeLevel immediately
  if (action.type === "fold_raise") {
    if (!legal.canRespondRaise || !state.pendingRaise) {
      throw new Error("No raise to fold right now.");
    }
    const winner = state.pendingRaise.from;
    const pts = state.stakeLevel;
    return concludeRound(
      state,
      {
        winner,
        kind: "fold",
        pointsAwarded: pts,
        eventText: `Folded to ${BURA_RAISE_INFO[state.pendingRaise.nextLevel].en} — opponent wins ${pts} pt${pts === 1 ? "" : "s"}!`,
        turnNumber: nextTurn,
        recentActions: state.recentActions,
      },
      rng,
    );
  }

  // 4. Declare BURA (3 Trumps -> instant round win unless opponent holds a stronger Bura!)
  if (action.type === "declare_bura") {
    if (!legal.canDeclareBura) {
      throw new Error("You do not hold a Bura (3 Trump cards) right now.");
    }
    const myHand = state.hands[seat];
    const oppHand = state.hands[opp];
    const oppCounterBura =
      hasBuraCombo(oppHand, state.trumpSuit) &&
      canDefenseBeatAttack(myHand, oppHand, state.trumpSuit);

    const winner = oppCounterBura ? opp : seat;
    const kind: BuraRoundEndKind = oppCounterBura ? "counter_bura" : "bura";
    return concludeRound(
      state,
      {
        winner,
        kind,
        pointsAwarded: state.stakeLevel,
        eventText: oppCounterBura
          ? `Counter-BURA! Opponent's 3 trumps beat all 3 cards for +${state.stakeLevel} pts!`
          : `★ BURA (3 Trumps)! Won the round immediately for +${state.stakeLevel} pts!`,
        revealedBuraHand: oppCounterBura ? oppHand : myHand,
        claimerSeat: seat,
        buraWinnerSeat: winner,
        turnNumber: nextTurn,
        recentActions: state.recentActions,
      },
      rng,
    );
  }

  // 5. Declare Malutka (3 same non-trump suit) or Moscow (3 Aces) -> Steals lead & attacks with all 3 cards!
  if (action.type === "declare_malutka" || action.type === "declare_moscow") {
    const isMoscow = action.type === "declare_moscow";
    if (isMoscow ? !legal.canDeclareMoscow : !legal.canDeclareMalutka) {
      throw new Error(
        isMoscow
          ? "You cannot declare Moscow (3 Aces) right now."
          : "You cannot declare Malutka (3 same-suit cards) right now.",
      );
    }
    const attackCards = [...state.hands[seat]];
    const recent = appendReplay(state.recentActions, {
      turnNumber: nextTurn,
      roundNumber: state.roundNumber,
      kind: "attack",
      seat,
      cards: attackCards,
      combo: isMoscow ? "moscow" : "malutka",
    });
    return {
      ...state,
      turnNumber: nextTurn,
      leader: seat,
      phase: "defend",
      hands: {
        ...state.hands,
        [seat]: [],
      },
      tableAttack: attackCards,
      lastEvent: isMoscow
        ? `★ MOSCOW (3 Aces)! Stole the lead with ${attackCards.map(formatBuraCardLabel).join(" ")}!`
        : `★ MALUTKA! Stole the lead with ${attackCards.map(formatBuraCardLabel).join(" ")}!`,
      recentActions: recent,
    };
  }

  // 6. Declare 31 ("საკმარისია" / "ვჩერდები")
  if (action.type === "declare_31") {
    if (!legal.canDeclare31) {
      throw new Error(
        "You can only declare 31 on your turn to lead after winning at least 1 trick.",
      );
    }
    const pts = sumBuraPoints(state.wonCards[seat]);
    const validClaim = pts >= 31;
    const winner = validClaim ? seat : opp;
    return concludeRound(
      state,
      {
        winner,
        kind: validClaim ? "declared_31" : "false_31",
        pointsAwarded: state.stakeLevel,
        eventText: validClaim
          ? `Declared 31 with ${pts} pts — Round won (+${state.stakeLevel} pts)!`
          : `False 31 claim (only ${pts} pts)! Opponent wins +${state.stakeLevel} pts!`,
        claimerSeat: seat,
        turnNumber: nextTurn,
        recentActions: state.recentActions,
      },
      rng,
    );
  }

  // 7. Attack (Lead 1, 2, or 3 cards of the exact same suit)
  if (action.type === "attack") {
    if (!legal.canAttack) {
      throw new Error("It is not your turn to attack.");
    }
    const uniqueIds = Array.from(new Set(action.cardIds));
    if (
      uniqueIds.length !== action.cardIds.length ||
      uniqueIds.length < 1 ||
      uniqueIds.length > 3
    ) {
      throw new Error("Select 1, 2, or 3 cards of the same suit.");
    }
    const myHand = state.hands[seat];
    const selected: BuraCard[] = [];
    for (const cid of uniqueIds) {
      const card = myHand.find((c) => c.id === cid);
      if (!card) throw new Error("Selected card is not in your hand.");
      selected.push(card);
    }
    if (!isValidBuraAttack(selected)) {
      throw new Error("All attacking cards must be of the exact same suit.");
    }
    if (selected.length > state.hands[opp].length) {
      throw new Error("Cannot attack with more cards than the opponent holds.");
    }

    const remainingHand = myHand.filter((c) => !uniqueIds.includes(c.id));
    const recent = appendReplay(state.recentActions, {
      turnNumber: nextTurn,
      roundNumber: state.roundNumber,
      kind: "attack",
      seat,
      cards: selected,
    });

    return {
      ...state,
      turnNumber: nextTurn,
      phase: "defend",
      hands: {
        ...state.hands,
        [seat]: remainingHand,
      },
      tableAttack: selected,
      lastEvent: `Attacked with ${selected.map(formatBuraCardLabel).join(" ")}!`,
      recentActions: recent,
    };
  }

  // 8. Defend (Respond with exact same number of cards — beat all or slough!)
  if (action.type === "defend") {
    if (!legal.canDefend) {
      throw new Error("It is not your turn to defend.");
    }
    const uniqueIds = Array.from(new Set(action.cardIds));
    if (
      uniqueIds.length !== action.cardIds.length ||
      uniqueIds.length !== state.tableAttack.length
    ) {
      throw new Error(`You must play exactly ${state.tableAttack.length} card(s).`);
    }
    const myHand = state.hands[seat];
    const defenseCards: BuraCard[] = [];
    for (const cid of uniqueIds) {
      const card = myHand.find((c) => c.id === cid);
      if (!card) throw new Error("Selected card is not in your hand.");
      defenseCards.push(card);
    }

    const isFaceDown = Boolean(action.faceDown);
    const defenderWon = isFaceDown
      ? false
      : canDefenseBeatAttack(state.tableAttack, defenseCards, state.trumpSuit);
    const attackerSeat = state.leader;
    const trickWinner: BuraSeat = defenderWon ? seat : attackerSeat;
    const trickLoser: BuraSeat = oppositeBuraSeat(trickWinner);

    const trickLoot = [...state.tableAttack, ...defenseCards];
    const nextWon = {
      p1: [...state.wonCards.p1, ...(trickWinner === "p1" ? trickLoot : [])],
      p2: [...state.wonCards.p2, ...(trickWinner === "p2" ? trickLoot : [])],
    };

    const p1HandMut =
      seat === "p1" ? myHand.filter((c) => !uniqueIds.includes(c.id)) : [...state.hands.p1];
    const p2HandMut =
      seat === "p2" ? myHand.filter((c) => !uniqueIds.includes(c.id)) : [...state.hands.p2];
    const deckMut = [...state.deck];

    // Official End-of-Deck Draw Rule:
    // Winner draws first, loser draws second, up to 3 cards each — only draw if enough cards remain
    // to replenish equally (in 2P 20-card Bura deckMut.length starts at 14 and stays even; if < 2, leftover stays dead).
    const winnerHand = trickWinner === "p1" ? p1HandMut : p2HandMut;
    const loserHand = trickLoser === "p1" ? p1HandMut : p2HandMut;
    const needWinner = Math.max(0, 3 - winnerHand.length);
    const needLoser = Math.max(0, 3 - loserHand.length);
    const totalNeeded = needWinner + needLoser;

    if (totalNeeded > 0 && deckMut.length >= 2) {
      const drawEach = Math.min(needWinner, needLoser, Math.floor(deckMut.length / 2));
      for (let i = 0; i < drawEach; i++) {
        winnerHand.push(deckMut.shift()!);
      }
      for (let i = 0; i < drawEach; i++) {
        loserHand.push(deckMut.shift()!);
      }
    }

    const recentAfterDef = appendReplay(state.recentActions, {
      turnNumber: nextTurn,
      roundNumber: state.roundNumber,
      kind: "defend",
      seat,
      attackCards: [...state.tableAttack],
      defenseCards,
      defenseCount: defenseCards.length,
      faceDown: isFaceDown,
      trickWinner,
      defenderWon,
    });

    const updatedMid: BuraGameState = {
      ...state,
      turnNumber: nextTurn,
      deck: deckMut,
      hands: {
        p1: sortBuraHand(p1HandMut, state.trumpSuit),
        p2: sortBuraHand(p2HandMut, state.trumpSuit),
      },
      wonCards: nextWon,
      tableAttack: [],
      leader: trickWinner,
      phase: "lead",
      lastEvent: defenderWon
        ? `Cut with ${defenseCards.map(formatBuraCardLabel).join(" ")} — Defender wins the trick!`
        : isFaceDown
          ? `Gave ${defenseCards.length} card${defenseCards.length > 1 ? "s" : ""} face-down — Attacker takes the trick!`
          : `Sloughed ${defenseCards.map(formatBuraCardLabel).join(" ")} — Attacker takes the trick!`,
      recentActions: recentAfterDef,
    };

    // If all cards are played out and nobody claimed 31 -> automatic Showdown!
    if (updatedMid.hands.p1.length === 0 && updatedMid.hands.p2.length === 0) {
      const p1Pts = sumBuraPoints(updatedMid.wonCards.p1);
      const p2Pts = sumBuraPoints(updatedMid.wonCards.p2);
      const showdownWinner: BuraSeat | null =
        p1Pts >= 31 && p1Pts > p2Pts ? "p1" : p2Pts >= 31 && p2Pts > p1Pts ? "p2" : null;
      return concludeRound(
        updatedMid,
        {
          winner: showdownWinner,
          kind: showdownWinner ? "showdown" : "draw",
          pointsAwarded: updatedMid.stakeLevel,
          eventText: showdownWinner
            ? `Showdown (${p1Pts}–${p2Pts}) — ${showdownWinner === "p1" ? "P1" : "P2"} wins +${updatedMid.stakeLevel} pts!`
            : `Showdown Draw (${p1Pts}–${p2Pts}) — ყაიმი! 0 points awarded.`,
          turnNumber: nextTurn,
          recentActions: recentAfterDef,
        },
        rng,
      );
    }

    return updatedMid;
  }

  throw new Error("Unsupported Bura action.");
}

export function buildBuraPlayerView(state: BuraGameState, seat: BuraSeat): BuraPlayerView {
  const opp = oppositeBuraSeat(seat);
  // Redact opponent's face-down sloughed cards so hidden gives stay strictly secret!
  const visibleActions: readonly BuraReplayEvent[] = state.recentActions.map((ev) => {
    if (ev.kind === "defend" && ev.faceDown && ev.seat !== seat) {
      return {
        ...ev,
        defenseCards: [],
        defenseCount: ev.defenseCount ?? ev.defenseCards.length,
      };
    }
    return ev;
  });
  return {
    mySeat: seat,
    targetScore: state.targetScore,
    roundNumber: state.roundNumber,
    turnNumber: state.turnNumber,
    matchScore: state.matchScore,
    myHand: state.hands[seat],
    opponentHandCount: state.hands[opp].length,
    myWonCount: state.wonCards[seat].length,
    oppWonCount: state.wonCards[opp].length,
    deckCount: state.deck.length,
    trumpSuit: state.trumpSuit,
    trumpCard: state.trumpCard,
    trumpCardInDeck: state.deck.length > 0,
    tableAttack: state.tableAttack,
    leader: state.leader,
    phase: state.phase,
    stakeLevel: state.stakeLevel,
    cubeOwner: state.cubeOwner,
    pendingRaise: state.pendingRaise,
    winnerSeat: state.winnerSeat,
    winReason: state.winReason,
    lastEvent: state.lastEvent,
    lastRoundSummary: state.lastRoundSummary,
    legalActions: getBuraLegalActions(state, seat),
    recentActions: visibleActions,
  };
}

/** Standard K=32 ELO update for 1v1 Bura matches */
export function calculateBuraEloUpdate(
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
// 3-TIER NPC BOT ENGINE (Beginner, Professional, Guru)
// ============================================================================

export type BuraBotProfile = "beginner" | "professional" | "guru";

export interface BuraBotProfileInfo {
  readonly id: BuraBotProfile;
  readonly icon: string;
  readonly defaultName: string;
  readonly tier: number;
}

export const BURA_BOT_PROFILES: readonly BuraBotProfileInfo[] = [
  { id: "beginner", icon: "🐣", defaultName: "Beginner", tier: 1 },
  { id: "professional", icon: "💼", defaultName: "Professional", tier: 2 },
  { id: "guru", icon: "🧠", defaultName: "Guru", tier: 3 },
] as const;

export const BURA_BOT_PROFILE_IDS: readonly BuraBotProfile[] = BURA_BOT_PROFILES.map((p) => p.id);

export function pickRandomBuraBotProfile(rng: () => number = Math.random): BuraBotProfile {
  return BURA_BOT_PROFILE_IDS[Math.floor(rng() * BURA_BOT_PROFILE_IDS.length)] ?? "professional";
}

export function getBuraBotProfileInfo(profile: BuraBotProfile): BuraBotProfileInfo {
  return BURA_BOT_PROFILES.find((p) => p.id === profile) ?? BURA_BOT_PROFILES[1]!;
}

function getAllSubsetsOfSize<T>(arr: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const res: T[][] = [];
  function backtrack(start: number, cur: T[]) {
    if (cur.length === k) {
      res.push([...cur]);
      return;
    }
    for (let i = start; i < arr.length; i++) {
      cur.push(arr[i]!);
      backtrack(i + 1, cur);
      cur.pop();
    }
  }
  backtrack(0, []);
  return res;
}

function evaluateHandPower(hand: readonly BuraCard[], trumpSuit: BuraSuit): number {
  let score = 0;
  for (const c of hand) {
    if (c.suit === trumpSuit) {
      score += 18 + c.strength * 3.5 + c.points;
    } else {
      score += c.points * 1.1 + c.strength * 1.2;
    }
  }
  if (hasBuraCombo(hand, trumpSuit)) score += 120;
  else if (hasMoscowCombo(hand)) score += 45;
  else if (hasMalutkaCombo(hand, trumpSuit)) score += 26;
  return score;
}

export function chooseBuraBotAction(
  state: BuraGameState,
  seat: BuraSeat,
  profile: BuraBotProfile = "professional",
  rng: () => number = Math.random,
): BuraAction | null {
  const legal = getBuraLegalActions(state, seat);
  const hand = state.hands[seat];
  const myPts = sumBuraPoints(state.wonCards[seat]);
  const opp = oppositeBuraSeat(seat);
  const oppPts = sumBuraPoints(state.wonCards[opp]);
  const handPower = evaluateHandPower(hand, state.trumpSuit);

  // 1. Responding to opponent's Davi/Se/Chari raise!
  if (legal.canRespondRaise) {
    // Always accept if holding Bura!
    if (hasBuraCombo(hand, state.trumpSuit)) {
      return { type: "accept_raise" };
    }
    // Always accept if we ALREADY have 31+ points!
    if (myPts >= 31) {
      return { type: "accept_raise" };
    }
    if (profile === "beginner") {
      return rng() < 0.7 ? { type: "accept_raise" } : { type: "fold_raise" };
    }
    const strengthScore = myPts * 1.4 + handPower * 0.7 - (state.pendingRaise?.nextLevel ?? 2) * 8;
    const threshold = profile === "guru" ? 36 : 30;
    return strengthScore >= threshold ? { type: "accept_raise" } : { type: "fold_raise" };
  }

  // 2. Leading phase actions
  if (state.phase === "lead") {
    // Guru trick: if holding Bura AND it's our turn to lead AND we can say Davi/Se first,
    // raise stakes BEFORE revealing Bura to win double points!
    if (legal.canDeclareBura) {
      if (profile === "guru" && legal.canRaise) {
        return { type: "raise" };
      }
      return { type: "declare_bura" };
    }

    // Declare 31!
    if (legal.canDeclare31) {
      if (profile === "beginner") {
        // Beginner occasionally forgets to call 31 until 36+, or rarely miscounts at 27-30!
        if (myPts >= 36 || (myPts >= 31 && rng() < 0.75)) {
          return { type: "declare_31" };
        }
        if (myPts >= 27 && myPts <= 30 && rng() < 0.08) {
          return { type: "declare_31" };
        }
      } else {
        // Pro & Guru track their captured points accurately!
        if (myPts >= 31) {
          return { type: "declare_31" };
        }
      }
    }

    // Moscow (3 Aces) or Malutka (3 same suit) steal/lead!
    if (legal.canDeclareMoscow) {
      if (profile === "guru" && legal.canRaise && myPts >= 14) {
        return { type: "raise" };
      }
      return { type: "declare_moscow" };
    }
    if (legal.canDeclareMalutka) {
      if (profile === "guru" && legal.canRaise && myPts >= 18) {
        return { type: "raise" };
      }
      return { type: "declare_malutka" };
    }

    // Strategic Davi / Se / Chari raise before attacking!
    if (legal.canRaise) {
      if (profile === "guru") {
        const strongLead =
          (myPts >= 22 && handPower >= 38 && oppPts < 22) || (myPts >= 26 && handPower >= 24);
        if (strongLead && rng() < 0.72) {
          return { type: "raise" };
        }
      } else if (profile === "professional") {
        if (myPts >= 24 && handPower >= 40 && rng() < 0.45) {
          return { type: "raise" };
        }
      }
    }

    if (!legal.canAttack || hand.length === 0) return null;

    // Group cards by suit to evaluate 1, 2, or 3-card attacks
    const bySuit = new Map<BuraSuit, BuraCard[]>();
    for (const c of hand) {
      const list = bySuit.get(c.suit) ?? [];
      list.push(c);
      bySuit.set(c.suit, list);
    }

    const maxLen = Math.min(3, state.hands[opp].length);

    if (profile === "beginner") {
      const pick = hand[Math.floor(rng() * hand.length)]!;
      return { type: "attack", cardIds: [pick.id] };
    }

    // Professional & Guru attack selection (20-card deck: J=1, Q=2, K=3, 10=4, A=5):
    // - Prefer attacking with a 2-card trump pair or high trump+point pair to crush opponent
    // - Or lead a 2-card non-trump combo of low/medium cards to force opponent to burn trumps or give up the trick
    // - Avoid leading a naked 10 or Ace of non-trump if we have safer bait (J/Q/K) unless opponent is low on trumps
    const candidates: Array<{ cards: BuraCard[]; score: number }> = [];
    for (const [suit, cards] of bySuit.entries()) {
      const isTrump = suit === state.trumpSuit;
      for (let size = 1; size <= Math.min(cards.length, maxLen); size++) {
        for (const combo of getAllSubsetsOfSize(cards, size)) {
          const pts = sumBuraPoints(combo);
          const avgStr = combo.reduce((a, c) => a + c.strength, 0) / combo.length;
          let sc = 0;

          if (isTrump) {
            // Leading multi-trumps or high trumps (A/10 -> strength >= 4) is devastating!
            if (size >= 2) sc += 32 + pts * 1.4;
            else if (combo[0]!.strength >= 4) sc += 24 + pts;
            else sc += 8 - combo[0]!.strength; // save small trumps (J/Q/K) for cutting opponent's Aces/10s!
          } else {
            // Non-trump multi-card attack forces opponent to beat ALL cards!
            if (size >= 2) {
              sc += 26 + (combo.some((c) => c.strength >= 4) ? 10 : 6) - pts * 0.2;
            } else {
              // Single non-trump: Guru prefers baiting with cheaper J/Q/K (2-4 pts) rather than risking naked 10/A
              const c = combo[0]!;
              if (c.points <= 4) sc += 17 + (4 - c.strength);
              else sc += profile === "guru" ? 11 + avgStr : 14;
            }
          }

          if (profile === "professional") {
            sc += rng() * 4;
          } else {
            sc += rng() * 1.5;
          }
          candidates.push({ cards: combo, score: sc });
        }
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    return best ? { type: "attack", cardIds: best.cards.map((c) => c.id) } : null;
  }

  // 3. Defending phase (must play exact same number of cards — beat all or slough cheapest junk!)
  if (state.phase === "defend" && legal.canDefend) {
    const need = legal.requiredDefenseCount;
    const allCombos = getAllSubsetsOfSize(hand, need);
    if (allCombos.length === 0) return null;

    if (profile === "beginner" && rng() < 0.3) {
      const rnd = allCombos[Math.floor(rng() * allCombos.length)]!;
      const wins = canDefenseBeatAttack(state.tableAttack, rnd, state.trumpSuit);
      return { type: "defend", cardIds: rnd.map((c) => c.id), faceDown: !wins };
    }

    const attackPts = sumBuraPoints(state.tableAttack);
    const winningCombos = allCombos.filter((combo) =>
      canDefenseBeatAttack(state.tableAttack, combo, state.trumpSuit),
    );

    if (winningCombos.length > 0) {
      // Score each winning defense: prefer spending cheapest trumps/lowest points to capture maximum attack points!
      const rankedWins = winningCombos
        .map((combo) => {
          const trumpCost = combo.filter((c) => c.suit === state.trumpSuit).length;
          const strengthCost = combo.reduce((a, c) => a + c.strength, 0);
          const ptValue = sumBuraPoints(combo);
          // Taking an attack with our Ace/10 OF THE SAME SUIT (or trump Ace/10) is GREAT because we keep those points!
          const netGain = attackPts + ptValue;
          const cost = trumpCost * 9 + strengthCost * 1.2;
          return { combo, score: netGain * 1.8 - cost };
        })
        .sort((a, b) => b.score - a.score);

      const bestWin = rankedWins[0]!;
      // Guru/Pro check: if attack has 0 points and beating it requires burning high trumps when we're not near 31,
      // consider sloughing 0-point junk instead!
      const cheapestSlough = [...allCombos].sort((a, b) => {
        const aCost =
          sumBuraPoints(a) * 10 +
          a.filter((c) => c.suit === state.trumpSuit).length * 25 +
          a.reduce((s, c) => s + c.strength, 0);
        const bCost =
          sumBuraPoints(b) * 10 +
          b.filter((c) => c.suit === state.trumpSuit).length * 25 +
          b.reduce((s, c) => s + c.strength, 0);
        return aCost - bCost;
      })[0]!;

      const cheapestSloughPts = sumBuraPoints(cheapestSlough);
      const cheapestSloughTrumps = cheapestSlough.filter((c) => c.suit === state.trumpSuit).length;
      const winTrumps = bestWin.combo.filter((c) => c.suit === state.trumpSuit).length;

      if (
        profile === "guru" &&
        attackPts <= 3 &&
        winTrumps > 0 &&
        cheapestSloughPts <= 3 &&
        cheapestSloughTrumps === 0 &&
        myPts + sumBuraPoints(bestWin.combo) < 31
      ) {
        return { type: "defend", cardIds: cheapestSlough.map((c) => c.id), faceDown: true };
      }

      return { type: "defend", cardIds: bestWin.combo.map((c) => c.id), faceDown: false };
    }

    // Cannot beat the attack -> SLOUGH (გატანება) face-down the lowest-point, non-trump junk cards!
    const bestSlough = [...allCombos].sort((a, b) => {
      const aCost =
        sumBuraPoints(a) * 12 +
        a.filter((c) => c.suit === state.trumpSuit).length * 28 +
        a.reduce((s, c) => s + c.strength, 0);
      const bCost =
        sumBuraPoints(b) * 12 +
        b.filter((c) => c.suit === state.trumpSuit).length * 28 +
        b.reduce((s, c) => s + c.strength, 0);
      return aCost - bCost;
    })[0]!;

    return { type: "defend", cardIds: bestSlough.map((c) => c.id), faceDown: true };
  }

  return null;
}

/**
 * Advances all pending NPC Bot turns (seat === "p2") until it's the human's ("p1") turn to act or match ends.
 * Stops cleanly if human can respond to a raise, defend, or lead!
 */
export function runPendingBuraBotTurns(
  state: BuraGameState,
  botProfile: BuraBotProfile,
  rng: () => number = Math.random,
): BuraGameState {
  let cur = state;
  for (let guard = 0; guard < 18; guard++) {
    if (cur.phase === "finished") break;
    const p1Legal = getBuraLegalActions(cur, "p1");
    const p2Legal = getBuraLegalActions(cur, "p2");

    // If it's P1's turn to respond to raise or defend, STOP immediately!
    if (p1Legal.canRespondRaise || p1Legal.canDefend) break;

    // If P2 (bot) has a mandatory action (defend, respond to raise, or is leader) OR steals with Bura/Malutka/Moscow:
    const botMustAct = p2Legal.canRespondRaise || p2Legal.canDefend || p2Legal.canAttack;
    const botSteals =
      !p1Legal.canDeclareBura &&
      (p2Legal.canDeclareBura ||
        (!p1Legal.canDeclareMoscow && p2Legal.canDeclareMoscow) ||
        (!p1Legal.canDeclareMalutka && p2Legal.canDeclareMalutka));

    if (!botMustAct && !botSteals) break;

    const act = chooseBuraBotAction(cur, "p2", botProfile, rng);
    if (!act) break;
    cur = applyBuraAction(cur, "p2", act, rng);
  }
  return cur;
}

export type DominoSeat = "p1" | "p2";
export type DominoVariant = "draw" | "block";
export type DominoTargetScore = 100 | 150;
export type DominoEnd = "left" | "right";
export type DominoPhase = "playing" | "finished";
export type DominoRoundEndKind = "domino" | "blocked" | "blocked_draw" | "forfeit";

export interface DominoTile {
  readonly id: string;
  /** Canonical low pip (0..6) */
  readonly a: number;
  /** Canonical high pip (0..6), always a <= b */
  readonly b: number;
  readonly pips: number;
  readonly isDouble: boolean;
}

/** A tile placed in the ordered chain from open left end (index 0) to open right end (index length-1). */
export interface DominoChainTile {
  readonly id: string;
  /** Pip facing the left direction (index 0's `left` is the open left end!) */
  readonly left: number;
  /** Pip facing the right direction (last tile's `right` is the open right end!) */
  readonly right: number;
  readonly isDouble: boolean;
  readonly playedBy: DominoSeat;
}

export interface DominoRoundSummary {
  readonly roundNumber: number;
  readonly winner: DominoSeat | null;
  readonly kind: DominoRoundEndKind;
  readonly pointsAwarded: number;
  readonly p1PipsLeft: number;
  readonly p2PipsLeft: number;
  readonly p1RemainingTiles: readonly DominoTile[];
  readonly p2RemainingTiles: readonly DominoTile[];
  readonly matchScoreAfter: { readonly p1: number; readonly p2: number };
}

export type DominoReplayEvent =
  | {
      readonly turnNumber: number;
      readonly roundNumber: number;
      readonly kind: "play";
      readonly seat: DominoSeat;
      readonly tile: DominoTile;
      readonly end: DominoEnd;
      readonly leftEndAfter: number;
      readonly rightEndAfter: number;
    }
  | {
      readonly turnNumber: number;
      readonly roundNumber: number;
      readonly kind: "draw";
      readonly seat: DominoSeat;
      readonly count: number;
      readonly boneyardAfter: number;
    }
  | {
      readonly turnNumber: number;
      readonly roundNumber: number;
      readonly kind: "pass";
      readonly seat: DominoSeat;
      readonly leftEnd: number | null;
      readonly rightEnd: number | null;
    }
  | {
      readonly turnNumber: number;
      readonly roundNumber: number;
      readonly kind: "round_end";
      readonly summary: DominoRoundSummary;
    };

export interface DominoLegalPlay {
  readonly tileId: string;
  readonly ends: readonly DominoEnd[];
}

export interface DominoLegalActions {
  readonly isMyTurn: boolean;
  readonly plays: readonly DominoLegalPlay[];
  readonly canDraw: boolean;
  readonly canPass: boolean;
  readonly requiredOpeningTileId: string | null;
}

export interface DominoGameState {
  readonly variant: DominoVariant;
  readonly targetScore: DominoTargetScore;
  readonly roundNumber: number;
  readonly turnNumber: number;
  readonly matchScore: { readonly p1: number; readonly p2: number };
  readonly hands: { readonly p1: readonly DominoTile[]; readonly p2: readonly DominoTile[] };
  readonly boneyard: readonly DominoTile[];
  readonly chain: readonly DominoChainTile[];
  /** Index inside `chain` of the opening anchor tile so the table stays anchored cleanly */
  readonly anchorIndex: number;
  readonly turn: DominoSeat;
  /** On Round 1 opening move, the highest double (or highest tile) must be led */
  readonly requiredOpeningTileId: string | null;
  readonly consecutivePasses: number;
  readonly lastPlayedBy: DominoSeat | null;
  /** Numbers each player has knocked/passed on during the current round (used by Guru AI) */
  readonly knockedNumbers: { readonly p1: readonly number[]; readonly p2: readonly number[] };
  readonly phase: DominoPhase;
  readonly winnerSeat: DominoSeat | null;
  readonly winReason: DominoRoundEndKind | null;
  readonly dominosWon: { readonly p1: number; readonly p2: number };
  readonly lastEvent: string;
  readonly lastRoundSummary: DominoRoundSummary | null;
  readonly recentActions: readonly DominoReplayEvent[];
}

export interface DominoPlayerView {
  readonly mySeat: DominoSeat;
  readonly variant: DominoVariant;
  readonly targetScore: DominoTargetScore;
  readonly roundNumber: number;
  readonly turnNumber: number;
  readonly matchScore: { readonly p1: number; readonly p2: number };
  readonly myHand: readonly DominoTile[];
  readonly opponentTileCount: number;
  readonly boneyardCount: number;
  readonly boneyardDrawableCount: number;
  readonly boneyardReserve: number;
  readonly chain: readonly DominoChainTile[];
  readonly anchorIndex: number;
  readonly leftEnd: number | null;
  readonly rightEnd: number | null;
  readonly turn: DominoSeat;
  readonly phase: DominoPhase;
  readonly winnerSeat: DominoSeat | null;
  readonly winReason: DominoRoundEndKind | null;
  readonly lastEvent: string;
  readonly lastRoundSummary: DominoRoundSummary | null;
  readonly legalActions: DominoLegalActions;
  readonly recentActions: readonly DominoReplayEvent[];
}

export type DominoAction =
  | { readonly type: "play"; readonly tileId: string; readonly end?: DominoEnd }
  | { readonly type: "draw" }
  | { readonly type: "pass" };

export const DEFAULT_DOMINO_WAGER = 5_000; // $50.00
export const DEFAULT_DOMINO_VARIANT: DominoVariant = "draw";
export const DEFAULT_DOMINO_TARGET: DominoTargetScore = 100;
export const DOMINO_HAND_SIZE_2P = 7;
/** Official 2-player Draw Dominoes rule: leave the last 2 boneyard tiles undrawn */
export const DOMINO_BONEYARD_RESERVE_2P = 2;

export function oppositeDominoSeat(seat: DominoSeat): DominoSeat {
  return seat === "p1" ? "p2" : "p1";
}

/** Creates the complete standard Double-Six set of 28 unique tiles ([0|0]..[6|6]). */
export function createDoubleSixSet(): DominoTile[] {
  const tiles: DominoTile[] = [];
  for (let a = 0; a <= 6; a++) {
    for (let b = a; b <= 6; b++) {
      tiles.push({
        id: `${a}-${b}`,
        a,
        b,
        pips: a + b,
        isDouble: a === b,
      });
    }
  }
  return tiles;
}

export function shuffleDominoTiles(
  tiles: readonly DominoTile[],
  rng: () => number = Math.random,
): DominoTile[] {
  const copy = [...tiles];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export function sortDominoHand(hand: readonly DominoTile[]): DominoTile[] {
  return [...hand].sort((x, y) => {
    if (x.pips !== y.pips) return x.pips - y.pips;
    if (x.b !== y.b) return x.b - y.b;
    return x.a - y.a;
  });
}

export function sumDominoPips(hand: readonly DominoTile[]): number {
  let total = 0;
  for (const t of hand) total += t.pips;
  return total;
}

export function getChainEnds(chain: readonly DominoChainTile[]): {
  leftEnd: number | null;
  rightEnd: number | null;
} {
  if (chain.length === 0) return { leftEnd: null, rightEnd: null };
  return {
    leftEnd: chain[0]!.left,
    rightEnd: chain[chain.length - 1]!.right,
  };
}

/**
 * Determines who starts Round 1 per official rules:
 * 1. Highest double ([6|6] down to [0|0]).
 * 2. If no doubles are held by either player, highest single tile pip sum (breaking ties by highest side).
 */
export function determineOpeningStarter(
  p1Hand: readonly DominoTile[],
  p2Hand: readonly DominoTile[],
): { starter: DominoSeat; openingTileId: string } {
  let bestDoubleSeat: DominoSeat | null = null;
  let bestDoubleTile: DominoTile | null = null;

  for (const [seat, hand] of [
    ["p1", p1Hand],
    ["p2", p2Hand],
  ] as const) {
    for (const tile of hand) {
      if (tile.isDouble) {
        if (!bestDoubleTile || tile.a > bestDoubleTile.a) {
          bestDoubleTile = tile;
          bestDoubleSeat = seat;
        }
      }
    }
  }

  if (bestDoubleSeat && bestDoubleTile) {
    return { starter: bestDoubleSeat, openingTileId: bestDoubleTile.id };
  }

  let bestSeat: DominoSeat = "p1";
  let bestTile: DominoTile = p1Hand[0]!;
  for (const [seat, hand] of [
    ["p1", p1Hand],
    ["p2", p2Hand],
  ] as const) {
    for (const tile of hand) {
      if (tile.pips > bestTile.pips || (tile.pips === bestTile.pips && tile.b > bestTile.b)) {
        bestTile = tile;
        bestSeat = seat;
      }
    }
  }
  return { starter: bestSeat, openingTileId: bestTile.id };
}

function dealDominoRound(
  params: {
    variant: DominoVariant;
    targetScore: DominoTargetScore;
    roundNumber: number;
    turnNumber: number;
    matchScore: { readonly p1: number; readonly p2: number };
    dominosWon: { readonly p1: number; readonly p2: number };
    fixedStarter?: DominoSeat;
    lastEvent?: string;
    lastRoundSummary?: DominoRoundSummary | null;
    recentActions?: readonly DominoReplayEvent[];
  },
  rng: () => number,
): DominoGameState {
  const deck = shuffleDominoTiles(createDoubleSixSet(), rng);
  const p1Hand = sortDominoHand(deck.slice(0, DOMINO_HAND_SIZE_2P));
  const p2Hand = sortDominoHand(deck.slice(DOMINO_HAND_SIZE_2P, DOMINO_HAND_SIZE_2P * 2));
  const boneyard = deck.slice(DOMINO_HAND_SIZE_2P * 2);

  let starter: DominoSeat;
  let requiredOpeningTileId: string | null = null;

  if (params.fixedStarter) {
    starter = params.fixedStarter;
    requiredOpeningTileId = null;
  } else {
    const opening = determineOpeningStarter(p1Hand, p2Hand);
    starter = opening.starter;
    requiredOpeningTileId = opening.openingTileId;
  }

  return {
    variant: params.variant,
    targetScore: params.targetScore,
    roundNumber: params.roundNumber,
    turnNumber: params.turnNumber,
    matchScore: params.matchScore,
    hands: { p1: p1Hand, p2: p2Hand },
    boneyard,
    chain: [],
    anchorIndex: 0,
    turn: starter,
    requiredOpeningTileId,
    consecutivePasses: 0,
    lastPlayedBy: null,
    knockedNumbers: { p1: [], p2: [] },
    phase: "playing",
    winnerSeat: null,
    winReason: null,
    dominosWon: params.dominosWon,
    lastEvent:
      params.lastEvent ??
      (requiredOpeningTileId
        ? `Round #${params.roundNumber} dealt — [${requiredOpeningTileId.replace("-", "|")}] leads!`
        : `Round #${params.roundNumber} dealt!`),
    lastRoundSummary: params.lastRoundSummary ?? null,
    recentActions: params.recentActions ?? [],
  };
}

export function createInitialDominoState(
  variant: DominoVariant = DEFAULT_DOMINO_VARIANT,
  targetScore: DominoTargetScore = DEFAULT_DOMINO_TARGET,
  rng: () => number = Math.random,
): DominoGameState {
  return dealDominoRound(
    {
      variant,
      targetScore,
      roundNumber: 1,
      turnNumber: 0,
      matchScore: { p1: 0, p2: 0 },
      dominosWon: { p1: 0, p2: 0 },
    },
    rng,
  );
}

export function getDrawableBoneyardCount(state: DominoGameState): number {
  if (state.variant !== "draw") return 0;
  return Math.max(0, state.boneyard.length - DOMINO_BONEYARD_RESERVE_2P);
}

export function getPlayableEndsForTile(
  tile: DominoTile,
  chain: readonly DominoChainTile[],
): DominoEnd[] {
  if (chain.length === 0) return ["left"];
  const { leftEnd, rightEnd } = getChainEnds(chain);
  const ends: DominoEnd[] = [];
  if (leftEnd !== null && (tile.a === leftEnd || tile.b === leftEnd)) {
    ends.push("left");
  }
  if (rightEnd !== null && (tile.a === rightEnd || tile.b === rightEnd)) {
    // Only offer both ends when the chain actually has distinct playable open sides
    // (Wait: even when leftEnd === rightEnd, placing on left vs right places the tile visually on that side!)
    ends.push("right");
  }
  return ends;
}

export function getDominoLegalActions(
  state: DominoGameState,
  seat: DominoSeat,
): DominoLegalActions {
  if (state.phase !== "playing" || state.turn !== seat) {
    return {
      isMyTurn: false,
      plays: [],
      canDraw: false,
      canPass: false,
      requiredOpeningTileId: null,
    };
  }

  const hand = state.hands[seat];
  const plays: DominoLegalPlay[] = [];

  if (state.chain.length === 0 && state.requiredOpeningTileId) {
    const req = hand.find((t) => t.id === state.requiredOpeningTileId);
    if (req) {
      plays.push({ tileId: req.id, ends: ["left"] });
    }
  } else {
    for (const tile of hand) {
      const ends = getPlayableEndsForTile(tile, state.chain);
      if (ends.length > 0) {
        plays.push({ tileId: tile.id, ends });
      }
    }
  }

  const drawable = getDrawableBoneyardCount(state);
  const canDraw = plays.length === 0 && drawable > 0;
  // Strictly forbidden to pass if holding a playable tile or if drawable boneyard tiles remain!
  const canPass = plays.length === 0 && !canDraw;

  return {
    isMyTurn: true,
    plays,
    canDraw,
    canPass,
    requiredOpeningTileId: state.chain.length === 0 ? state.requiredOpeningTileId : null,
  };
}

function appendDominoReplay(
  list: readonly DominoReplayEvent[],
  ev: DominoReplayEvent,
): readonly DominoReplayEvent[] {
  const next = [...list, ev];
  return next.length > 24 ? next.slice(-24) : next;
}

function concludeDominoRound(
  state: DominoGameState,
  params: {
    winner: DominoSeat | null;
    kind: DominoRoundEndKind;
    pointsAwarded: number;
    eventText: string;
    turnNumber: number;
    recentActions: readonly DominoReplayEvent[];
    nextStarter: DominoSeat;
    dominoWinner?: DominoSeat;
  },
  rng: () => number,
): DominoGameState {
  const p1Pips = sumDominoPips(state.hands.p1);
  const p2Pips = sumDominoPips(state.hands.p2);

  const nextScore = {
    p1: state.matchScore.p1 + (params.winner === "p1" ? params.pointsAwarded : 0),
    p2: state.matchScore.p2 + (params.winner === "p2" ? params.pointsAwarded : 0),
  };
  const nextDominos = {
    p1: state.dominosWon.p1 + (params.dominoWinner === "p1" ? 1 : 0),
    p2: state.dominosWon.p2 + (params.dominoWinner === "p2" ? 1 : 0),
  };

  const summary: DominoRoundSummary = {
    roundNumber: state.roundNumber,
    winner: params.winner,
    kind: params.kind,
    pointsAwarded: params.winner ? params.pointsAwarded : 0,
    p1PipsLeft: p1Pips,
    p2PipsLeft: p2Pips,
    p1RemainingTiles: [...state.hands.p1],
    p2RemainingTiles: [...state.hands.p2],
    matchScoreAfter: nextScore,
  };

  const actionsWithEnd = appendDominoReplay(params.recentActions, {
    turnNumber: params.turnNumber,
    roundNumber: state.roundNumber,
    kind: "round_end",
    summary,
  });

  if (params.winner && nextScore[params.winner] >= state.targetScore) {
    return {
      ...state,
      turnNumber: params.turnNumber,
      matchScore: nextScore,
      dominosWon: nextDominos,
      phase: "finished",
      winnerSeat: params.winner,
      winReason: params.kind,
      lastEvent: params.eventText,
      lastRoundSummary: summary,
      recentActions: actionsWithEnd,
    };
  }

  return dealDominoRound(
    {
      variant: state.variant,
      targetScore: state.targetScore,
      roundNumber: state.roundNumber + 1,
      turnNumber: params.turnNumber,
      matchScore: nextScore,
      dominosWon: nextDominos,
      fixedStarter: params.nextStarter,
      lastEvent: params.eventText,
      lastRoundSummary: summary,
      recentActions: actionsWithEnd,
    },
    rng,
  );
}

export function applyDominoAction(
  state: DominoGameState,
  seat: DominoSeat,
  action: DominoAction,
  rng: () => number = Math.random,
): DominoGameState {
  if (state.phase === "finished") {
    throw new Error("Match is already finished.");
  }
  if (state.turn !== seat) {
    throw new Error("It is not your turn.");
  }

  const legal = getDominoLegalActions(state, seat);
  const opp = oppositeDominoSeat(seat);
  const nextTurn = state.turnNumber + 1;

  // 1. PLAY TILE
  if (action.type === "play") {
    const playOption = legal.plays.find((p) => p.tileId === action.tileId);
    if (!playOption) {
      throw new Error("That tile cannot be played right now.");
    }
    const chosenEnd: DominoEnd = action.end ?? playOption.ends[0]!;
    if (!playOption.ends.includes(chosenEnd)) {
      throw new Error(`Tile cannot be played on the ${chosenEnd} end.`);
    }

    const hand = state.hands[seat];
    const tile = hand.find((t) => t.id === action.tileId)!;
    const remainingHand = hand.filter((t) => t.id !== action.tileId);

    let nextChain: DominoChainTile[];
    let nextAnchorIndex = state.anchorIndex;

    if (state.chain.length === 0) {
      nextChain = [
        {
          id: tile.id,
          left: tile.a,
          right: tile.b,
          isDouble: tile.isDouble,
          playedBy: seat,
        },
      ];
      nextAnchorIndex = 0;
    } else if (chosenEnd === "left") {
      const openLeft = state.chain[0]!.left;
      // Right side of the new tile touches openLeft!
      const placedLeft = tile.b === openLeft ? tile.a : tile.b;
      const placedRight = openLeft;
      nextChain = [
        {
          id: tile.id,
          left: placedLeft,
          right: placedRight,
          isDouble: tile.isDouble,
          playedBy: seat,
        },
        ...state.chain,
      ];
      nextAnchorIndex = state.anchorIndex + 1;
    } else {
      const openRight = state.chain[state.chain.length - 1]!.right;
      // Left side of the new tile touches openRight!
      const placedLeft = openRight;
      const placedRight = tile.a === openRight ? tile.b : tile.a;
      nextChain = [
        ...state.chain,
        {
          id: tile.id,
          left: placedLeft,
          right: placedRight,
          isDouble: tile.isDouble,
          playedBy: seat,
        },
      ];
    }

    const { leftEnd, rightEnd } = getChainEnds(nextChain);
    const recentAfterPlay = appendDominoReplay(state.recentActions, {
      turnNumber: nextTurn,
      roundNumber: state.roundNumber,
      kind: "play",
      seat,
      tile,
      end: chosenEnd,
      leftEndAfter: leftEnd!,
      rightEndAfter: rightEnd!,
    });

    const midState: DominoGameState = {
      ...state,
      turnNumber: nextTurn,
      hands: {
        ...state.hands,
        [seat]: remainingHand,
      },
      chain: nextChain,
      anchorIndex: nextAnchorIndex,
      turn: opp,
      requiredOpeningTileId: null,
      consecutivePasses: 0,
      lastPlayedBy: seat,
      lastEvent: `Played [${tile.a}|${tile.b}]!`,
      recentActions: recentAfterPlay,
    };

    // DOMINO! Player emptied their hand -> wins all pips left in opponent's hand!
    if (remainingHand.length === 0) {
      const oppPips = sumDominoPips(midState.hands[opp]);
      return concludeDominoRound(
        midState,
        {
          winner: seat,
          kind: "domino",
          pointsAwarded: oppPips,
          eventText:
            oppPips > 0
              ? `DOMINO! Scored +${oppPips} pts from opponent's hand!`
              : "DOMINO! (Opponent held only [0|0] — +0 pts)",
          turnNumber: nextTurn,
          recentActions: recentAfterPlay,
          nextStarter: seat,
          dominoWinner: seat,
        },
        rng,
      );
    }

    return midState;
  }

  // 2. DRAW FROM BONEYARD (Draw Dominoes only, respects official 2-tile reserve)
  if (action.type === "draw") {
    if (!legal.canDraw) {
      throw new Error("You cannot draw from the boneyard right now.");
    }
    const nextBoneyard = [...state.boneyard];
    const drawn = nextBoneyard.shift()!;
    const nextHand = sortDominoHand([...state.hands[seat], drawn]);

    const recentAfterDraw = appendDominoReplay(state.recentActions, {
      turnNumber: nextTurn,
      roundNumber: state.roundNumber,
      kind: "draw",
      seat,
      count: 1,
      boneyardAfter: nextBoneyard.length,
    });

    return {
      ...state,
      turnNumber: nextTurn,
      hands: {
        ...state.hands,
        [seat]: nextHand,
      },
      boneyard: nextBoneyard,
      // Turn stays with the drawing player until they can play or must pass!
      lastEvent: `Drew a tile from the boneyard (${nextBoneyard.length} left).`,
      recentActions: recentAfterDraw,
    };
  }

  // 3. PASS ("KNOCK") — strictly forbidden if holding a playable tile or drawable boneyard tiles!
  if (action.type === "pass") {
    if (!legal.canPass) {
      throw new Error("You cannot pass while you have a playable tile or can draw.");
    }

    const { leftEnd, rightEnd } = getChainEnds(state.chain);
    const prevKnocked = state.knockedNumbers[seat];
    const nextKnocked = Array.from(
      new Set([
        ...prevKnocked,
        ...(leftEnd !== null ? [leftEnd] : []),
        ...(rightEnd !== null ? [rightEnd] : []),
      ]),
    );

    const recentAfterPass = appendDominoReplay(state.recentActions, {
      turnNumber: nextTurn,
      roundNumber: state.roundNumber,
      kind: "pass",
      seat,
      leftEnd,
      rightEnd,
    });

    const nextConsecutivePasses = state.consecutivePasses + 1;
    const passedState: DominoGameState = {
      ...state,
      turnNumber: nextTurn,
      turn: opp,
      consecutivePasses: nextConsecutivePasses,
      knockedNumbers: {
        ...state.knockedNumbers,
        [seat]: nextKnocked,
      },
      lastEvent: "Knocked (Pass)!",
      recentActions: recentAfterPass,
    };

    // BLOCKED / LOCKED GAME! Both players passed consecutively with no drawable tiles left!
    if (nextConsecutivePasses >= 2) {
      const p1Pips = sumDominoPips(passedState.hands.p1);
      const p2Pips = sumDominoPips(passedState.hands.p2);
      if (p1Pips === p2Pips) {
        return concludeDominoRound(
          passedState,
          {
            winner: null,
            kind: "blocked_draw",
            pointsAwarded: 0,
            eventText: `Blocked Tie (${p1Pips}–${p2Pips}) — Draw! 0 points awarded.`,
            turnNumber: nextTurn,
            recentActions: recentAfterPass,
            nextStarter: passedState.lastPlayedBy ?? seat,
          },
          rng,
        );
      }

      const winner: DominoSeat = p1Pips < p2Pips ? "p1" : "p2";
      // Standard tournament rule: blocked winner scores the difference between pip totals!
      const diff = Math.abs(p1Pips - p2Pips);
      return concludeDominoRound(
        passedState,
        {
          winner,
          kind: "blocked",
          pointsAwarded: diff,
          eventText: `Blocked Game (${p1Pips} vs ${p2Pips}) — Winner scores +${diff} pts!`,
          turnNumber: nextTurn,
          recentActions: recentAfterPass,
          nextStarter: winner,
        },
        rng,
      );
    }

    return passedState;
  }

  throw new Error("Unsupported Domino action.");
}

export function buildDominoPlayerView(state: DominoGameState, seat: DominoSeat): DominoPlayerView {
  const opp = oppositeDominoSeat(seat);
  const { leftEnd, rightEnd } = getChainEnds(state.chain);
  return {
    mySeat: seat,
    variant: state.variant,
    targetScore: state.targetScore,
    roundNumber: state.roundNumber,
    turnNumber: state.turnNumber,
    matchScore: state.matchScore,
    myHand: state.hands[seat],
    opponentTileCount: state.hands[opp].length,
    boneyardCount: state.boneyard.length,
    boneyardDrawableCount: getDrawableBoneyardCount(state),
    boneyardReserve: state.variant === "draw" ? DOMINO_BONEYARD_RESERVE_2P : 0,
    chain: state.chain,
    anchorIndex: state.anchorIndex,
    leftEnd,
    rightEnd,
    turn: state.turn,
    phase: state.phase,
    winnerSeat: state.winnerSeat,
    winReason: state.winReason,
    lastEvent: state.lastEvent,
    lastRoundSummary: state.lastRoundSummary,
    legalActions: getDominoLegalActions(state, seat),
    recentActions: state.recentActions,
  };
}

/** Standard K=32 ELO update for 1v1 Dominoes matches */
export function calculateDominoEloUpdate(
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

export type DominoBotProfile = "beginner" | "professional" | "guru";

export interface DominoBotProfileInfo {
  readonly id: DominoBotProfile;
  readonly icon: string;
  readonly defaultName: string;
  readonly tier: number;
}

export const DOMINO_BOT_PROFILES: readonly DominoBotProfileInfo[] = [
  { id: "beginner", icon: "🐣", defaultName: "Beginner", tier: 1 },
  { id: "professional", icon: "💼", defaultName: "Professional", tier: 2 },
  { id: "guru", icon: "🧠", defaultName: "Guru", tier: 3 },
] as const;

export const DOMINO_BOT_PROFILE_IDS: readonly DominoBotProfile[] = DOMINO_BOT_PROFILES.map(
  (p) => p.id,
);

export function pickRandomDominoBotProfile(rng: () => number = Math.random): DominoBotProfile {
  return (
    DOMINO_BOT_PROFILE_IDS[Math.floor(rng() * DOMINO_BOT_PROFILE_IDS.length)] ?? "professional"
  );
}

export function getDominoBotProfileInfo(profile: DominoBotProfile): DominoBotProfileInfo {
  return DOMINO_BOT_PROFILES.find((p) => p.id === profile) ?? DOMINO_BOT_PROFILES[1]!;
}

export function chooseDominoBotAction(
  state: DominoGameState,
  seat: DominoSeat,
  profile: DominoBotProfile = "professional",
  rng: () => number = Math.random,
): DominoAction | null {
  const legal = getDominoLegalActions(state, seat);
  if (!legal.isMyTurn) return null;

  if (legal.plays.length === 0) {
    if (legal.canDraw) return { type: "draw" };
    if (legal.canPass) return { type: "pass" };
    return null;
  }

  const hand = state.hands[seat];
  const opp = oppositeDominoSeat(seat);
  const oppKnocked = new Set(state.knockedNumbers[opp]);

  // Expand all legal (tile, end) pairs
  const candidates: Array<{ tile: DominoTile; end: DominoEnd }> = [];
  for (const play of legal.plays) {
    const tile = hand.find((t) => t.id === play.tileId)!;
    for (const end of play.ends) {
      candidates.push({ tile, end });
    }
  }

  if (candidates.length === 1) {
    return { type: "play", tileId: candidates[0]!.tile.id, end: candidates[0]!.end };
  }

  if (profile === "beginner") {
    const pick = candidates[Math.floor(rng() * candidates.length)]!;
    return { type: "play", tileId: pick.tile.id, end: pick.end };
  }

  // Count how many times each pip value (0..6) has already been played on the board
  const playedSuitCount = new Array<number>(7).fill(0);
  for (const ct of state.chain) {
    playedSuitCount[ct.left] = (playedSuitCount[ct.left] ?? 0) + 1;
    if (!ct.isDouble) {
      playedSuitCount[ct.right] = (playedSuitCount[ct.right] ?? 0) + 1;
    }
  }

  const { leftEnd, rightEnd } = getChainEnds(state.chain);

  const scored = candidates.map(({ tile, end }) => {
    const remaining = hand.filter((t) => t.id !== tile.id);
    const remSuitCount = new Array<number>(7).fill(0);
    for (const r of remaining) {
      remSuitCount[r.a] = (remSuitCount[r.a] ?? 0) + 1;
      if (!r.isDouble) remSuitCount[r.b] = (remSuitCount[r.b] ?? 0) + 1;
    }

    // Resulting open ends after placing this tile
    let nextLeft: number;
    let nextRight: number;
    if (state.chain.length === 0) {
      nextLeft = tile.a;
      nextRight = tile.b;
    } else if (end === "left") {
      nextLeft = tile.b === leftEnd ? tile.a : tile.b;
      nextRight = rightEnd!;
    } else {
      nextLeft = leftEnd!;
      nextRight = tile.a === rightEnd ? tile.b : tile.a;
    }

    let score = 0;

    // 1. Shed heavy tiles & dangerous high doubles early (especially [6|6], [5|5], [6|5])
    score += tile.pips * 2.1;
    if (tile.isDouble) {
      score += 8 + tile.a * 1.6;
    }

    // 2. Keep diversity / flexibility on the resulting open ends so we stay playable
    const coverLeft = remSuitCount[nextLeft] ?? 0;
    const coverRight = remSuitCount[nextRight] ?? 0;
    score += coverLeft * 4.5 + coverRight * 4.5;
    if (coverLeft === 0 && coverRight === 0 && remaining.length > 0) {
      score -= 14; // Avoid stranding ourselves if possible!
    }

    // 3. Guru tactical mastery:
    //    - Target numbers the opponent already knocked/passed on!
    //    - Force dead/scarce ends when we have lower pips than opponent or hold the last tiles
    //    - Set up double-end locks (both ends equal to a number opponent lacks!)
    if (profile === "guru") {
      if (oppKnocked.has(nextLeft)) score += 16;
      if (oppKnocked.has(nextRight)) score += 16;
      if (nextLeft === nextRight && oppKnocked.has(nextLeft)) {
        score += 24; // Brutal double-end lock on opponent's dead suit!
      }
      // Favor suits where we hold many of the remaining unseen tiles (scarcity control)
      const leftSeen = (playedSuitCount[nextLeft] ?? 0) + coverLeft;
      const rightSeen = (playedSuitCount[nextRight] ?? 0) + coverRight;
      if (leftSeen >= 5) score += 6;
      if (rightSeen >= 5) score += 6;
      // Preserve [0|0] when game is getting tight as a 0-pip shield unless we're winning out
      if (tile.id === "0-0" && remaining.length > 1) {
        score -= 6;
      }
      score += rng() * 1.2;
    } else {
      score += rng() * 4.0;
    }

    return { tile, end, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0]!;
  return { type: "play", tileId: best.tile.id, end: best.end };
}

/**
 * Advances all pending NPC Bot turns (`seat === "p2"`) until it's the human's (`"p1"`) turn or match finishes.
 * Guards against infinite loops even across multi-draw turns.
 */
export function runPendingDominoBotTurns(
  state: DominoGameState,
  botProfile: DominoBotProfile,
  rng: () => number = Math.random,
): DominoGameState {
  let cur = state;
  let guard = 0;
  while (cur.phase === "playing" && cur.turn === "p2" && guard < 36) {
    const action = chooseDominoBotAction(cur, "p2", botProfile, rng);
    if (!action) break;
    cur = applyDominoAction(cur, "p2", action, rng);
    guard += 1;
  }
  return cur;
}

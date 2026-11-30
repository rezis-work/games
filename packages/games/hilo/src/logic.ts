import {
  type StatefulGameLogic,
  type StatefulStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import { HILO_MANIFEST } from "./manifest.js";

export const HILO_HOUSE_EDGE = 0.01;
export const HILO_MAX_STEPS = 48;
export const HILO_MAX_SKIPS = 10;
export const HILO_MAX_MULTIPLIER = 10_000;

export type HiLoSuit = "spades" | "hearts" | "diamonds" | "clubs";
export type HiLoRank = "A" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K";

export interface HiLoCard {
  readonly rank: HiLoRank;
  readonly suit: HiLoSuit;
  readonly value: number; // 1 (Ace low) .. 13 (King high)
}

export type HiLoGuess = "higher" | "lower";

export interface HiLoConfig {
  readonly start?: boolean;
}

export type HiLoAction =
  | { readonly type: "guess"; readonly choice: HiLoGuess }
  | { readonly type: "skip" }
  | { readonly type: "cashout" };

export interface HiLoTrailItem {
  readonly card: HiLoCard;
  readonly action: "start" | "higher" | "lower" | "skip";
  readonly won: boolean;
}

export interface HiLoOdds {
  readonly higherLabel: string;
  readonly lowerLabel: string;
  readonly higherChance: number;
  readonly lowerChance: number;
  readonly higherNextMultiplier: number;
  readonly lowerNextMultiplier: number;
}

export interface HiLoServerState {
  readonly deck: readonly HiLoCard[]; // pre-committed 60-card sequence (hidden from client)
  readonly cursor: number;
  readonly trail: readonly HiLoTrailItem[];
  readonly fairMultiplier: number; // exact product of (1 / P_i)
  readonly streak: number;
  readonly skipsUsed: number;
  readonly settled: boolean;
  readonly lost: boolean;
}

export interface HiLoPublicState {
  readonly currentCard: HiLoCard;
  readonly trail: readonly HiLoTrailItem[];
  readonly streak: number;
  readonly skipsRemaining: number;
  readonly currentMultiplier: number;
  readonly odds: HiLoOdds;
  readonly active: boolean;
  readonly lost: boolean;
}

const SUITS: readonly HiLoSuit[] = ["spades", "hearts", "diamonds", "clubs"];
const RANKS: readonly HiLoRank[] = [
  "A",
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
];

function cardFromIndex(idx: number): HiLoCard {
  const rankIdx = idx % 13;
  const suitIdx = Math.floor(idx / 13) % 4;
  return {
    rank: RANKS[rankIdx]!,
    suit: SUITS[suitIdx]!,
    value: rankIdx + 1,
  };
}

export function getStepProbability(currentValue: number, choice: HiLoGuess): number {
  if (currentValue === 1) {
    // Ace: Higher is 2..K (12/13), Lower is Same Ace (1/13)
    return choice === "higher" ? 12 / 13 : 1 / 13;
  }
  if (currentValue === 13) {
    // King: Higher is Same King (1/13), Lower is A..Q (12/13)
    return choice === "higher" ? 1 / 13 : 12 / 13;
  }
  // 2..Q: Higher or Same vs Lower or Same
  return choice === "higher" ? (14 - currentValue) / 13 : currentValue / 13;
}

export function isGuessWinning(
  currentValue: number,
  nextValue: number,
  choice: HiLoGuess,
): boolean {
  if (currentValue === 1) {
    return choice === "higher" ? nextValue > 1 : nextValue === 1;
  }
  if (currentValue === 13) {
    return choice === "higher" ? nextValue === 13 : nextValue < 13;
  }
  return choice === "higher" ? nextValue >= currentValue : nextValue <= currentValue;
}

export function computeDisplayMultiplier(fairMultiplier: number, streak: number): number {
  if (streak <= 0) return 0;
  const raw = (1 - HILO_HOUSE_EDGE) * fairMultiplier;
  return Math.min(HILO_MAX_MULTIPLIER, Math.floor(raw * 100) / 100);
}

export function computeHiLoOdds(currentValue: number, fairMultiplier: number): HiLoOdds {
  const higherChance = getStepProbability(currentValue, "higher");
  const lowerChance = getStepProbability(currentValue, "lower");
  const higherNextMultiplier = computeDisplayMultiplier(fairMultiplier / higherChance, 1);
  const lowerNextMultiplier = computeDisplayMultiplier(fairMultiplier / lowerChance, 1);

  return {
    higherLabel:
      currentValue === 1 ? "Higher (2–K)" : currentValue === 13 ? "Same (K)" : "Higher or Same",
    lowerLabel:
      currentValue === 13 ? "Lower (A–Q)" : currentValue === 1 ? "Same (A)" : "Lower or Same",
    higherChance,
    lowerChance,
    higherNextMultiplier,
    lowerNextMultiplier,
  };
}

export function validateHiLoConfig(raw: unknown): HiLoConfig {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object") {
    throw new Error("Hi-Lo config must be an object");
  }
  return {};
}

export function validateHiLoAction(raw: unknown): HiLoAction {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Hi-Lo action must be an object");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.type === "cashout") return { type: "cashout" };
  if (obj.type === "skip") return { type: "skip" };
  if (obj.type === "guess") {
    if (obj.choice !== "higher" && obj.choice !== "lower") {
      throw new Error('Hi-Lo guess choice must be "higher" or "lower"');
    }
    return { type: "guess", choice: obj.choice };
  }
  throw new Error('Hi-Lo action must be "guess", "skip", or "cashout"');
}

export function toHiLoPublicState(state: HiLoServerState): HiLoPublicState {
  const currentCard = state.deck[state.cursor]!;
  const currentMultiplier = state.lost
    ? 0
    : computeDisplayMultiplier(state.fairMultiplier, state.streak);
  return {
    currentCard,
    trail: [...state.trail],
    streak: state.streak,
    skipsRemaining: Math.max(0, HILO_MAX_SKIPS - state.skipsUsed),
    currentMultiplier,
    odds: computeHiLoOdds(currentCard.value, state.fairMultiplier),
    active: !state.settled,
    lost: state.lost,
  };
}

export const hiloGameLogic: StatefulGameLogic<
  HiLoConfig,
  HiLoAction,
  HiLoServerState,
  HiLoPublicState
> = {
  kind: "stateful",
  manifest: HILO_MANIFEST,
  validateConfig: validateHiLoConfig,
  validateAction: validateHiLoAction,

  start({ wager, config, rng }): StatefulStepResult<HiLoServerState, HiLoPublicState> {
    assertValidWager(wager, HILO_MANIFEST.minBet, HILO_MANIFEST.maxBet);
    validateHiLoConfig(config);

    // Pre-commit 60 independent uniform cards from a 52-card deck
    const deck: HiLoCard[] = Array.from({ length: HILO_MAX_STEPS + HILO_MAX_SKIPS + 2 }, () =>
      cardFromIndex(rng.nextInt(52)),
    );
    const firstCard = deck[0]!;
    const serverState: HiLoServerState = {
      deck,
      cursor: 0,
      trail: [{ card: firstCard, action: "start", won: true }],
      fairMultiplier: 1,
      streak: 0,
      skipsUsed: 0,
      settled: false,
      lost: false,
    };

    return {
      serverState,
      publicState: toHiLoPublicState(serverState),
      status: "active",
      payout: 0,
      multiplier: 0,
    };
  },

  applyAction({
    wager,
    serverState,
    action: rawAction,
  }): StatefulStepResult<HiLoServerState, HiLoPublicState> {
    if (serverState.settled) {
      throw new Error("Hi-Lo round is already settled");
    }
    const action = validateHiLoAction(rawAction);

    if (action.type === "cashout") {
      if (serverState.streak <= 0) {
        throw new Error("Win at least one Hi-Lo prediction before cashing out");
      }
      const mult = computeDisplayMultiplier(serverState.fairMultiplier, serverState.streak);
      const payout = calculatePayout(wager, mult);
      const settledState: HiLoServerState = { ...serverState, settled: true };
      return {
        serverState: settledState,
        publicState: toHiLoPublicState(settledState),
        status: "cashed_out",
        payout,
        multiplier: mult,
      };
    }

    if (action.type === "skip") {
      if (serverState.skipsUsed >= HILO_MAX_SKIPS) {
        throw new Error("No skips remaining in this round");
      }
      const nextCursor = serverState.cursor + 1;
      const nextCard = serverState.deck[nextCursor]!;
      const nextState: HiLoServerState = {
        ...serverState,
        cursor: nextCursor,
        skipsUsed: serverState.skipsUsed + 1,
        trail: [...serverState.trail, { card: nextCard, action: "skip", won: true }],
      };
      return {
        serverState: nextState,
        publicState: toHiLoPublicState(nextState),
        status: "active",
        payout: 0,
        multiplier: computeDisplayMultiplier(nextState.fairMultiplier, nextState.streak),
      };
    }

    // Guess higher / lower
    const currentCard = serverState.deck[serverState.cursor]!;
    const nextCursor = serverState.cursor + 1;
    const nextCard = serverState.deck[nextCursor]!;
    const won = isGuessWinning(currentCard.value, nextCard.value, action.choice);

    if (!won) {
      const lostState: HiLoServerState = {
        ...serverState,
        cursor: nextCursor,
        trail: [...serverState.trail, { card: nextCard, action: action.choice, won: false }],
        settled: true,
        lost: true,
      };
      return {
        serverState: lostState,
        publicState: toHiLoPublicState(lostState),
        status: "lost",
        payout: 0,
        multiplier: 0,
      };
    }

    const p = getStepProbability(currentCard.value, action.choice);
    const nextFair = serverState.fairMultiplier / p;
    const nextStreak = serverState.streak + 1;
    const mult = computeDisplayMultiplier(nextFair, nextStreak);
    const reachedCap = nextStreak >= HILO_MAX_STEPS || mult >= HILO_MAX_MULTIPLIER;

    const nextState: HiLoServerState = {
      ...serverState,
      cursor: nextCursor,
      trail: [...serverState.trail, { card: nextCard, action: action.choice, won: true }],
      fairMultiplier: nextFair,
      streak: nextStreak,
      settled: reachedCap,
      lost: false,
    };

    return {
      serverState: nextState,
      publicState: toHiLoPublicState(nextState),
      status: reachedCap ? "won" : "active",
      payout: reachedCap ? calculatePayout(wager, mult) : 0,
      multiplier: mult,
    };
  },

  toPublicState: (state) => toHiLoPublicState(state),
};

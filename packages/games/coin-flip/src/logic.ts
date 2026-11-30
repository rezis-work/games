import {
  type StatefulGameLogic,
  type StatefulStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import { COIN_FLIP_MANIFEST } from "./manifest.js";

export const COIN_FLIP_MAX_STREAK = 20;
export const COIN_FLIP_HOUSE_EDGE = 0.01;

export type CoinSide = "heads" | "tails";

export interface CoinFlipConfig {
  readonly side: CoinSide;
}

export type CoinFlipAction =
  | { readonly type: "flip"; readonly side: CoinSide }
  | { readonly type: "cashout" };

export interface CoinFlipHistoryItem {
  readonly picked: CoinSide;
  readonly result: CoinSide;
  readonly won: boolean;
}

export interface CoinFlipServerState {
  /** Pre-committed deterministic sequence of 20 coin tosses (hidden from client) */
  readonly outcomes: readonly CoinSide[];
  readonly history: readonly CoinFlipHistoryItem[];
  readonly streak: number;
  readonly settled: boolean;
  readonly lost: boolean;
}

export interface CoinFlipPublicState {
  readonly history: readonly CoinFlipHistoryItem[];
  readonly lastFlip: CoinFlipHistoryItem | null;
  readonly streak: number;
  readonly currentMultiplier: number;
  readonly nextMultiplier: number;
  readonly active: boolean;
  readonly lost: boolean;
}

export function calculateCoinFlipMultiplier(streak: number): number {
  if (streak <= 0) return 0;
  return Math.floor((1 - COIN_FLIP_HOUSE_EDGE) * 2 ** streak * 100) / 100;
}

function assertCoinSide(raw: unknown): CoinSide {
  if (raw !== "heads" && raw !== "tails") {
    throw new Error('Coin side must be "heads" or "tails"');
  }
  return raw;
}

export function validateCoinFlipConfig(raw: unknown): CoinFlipConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Coin Flip config must be an object");
  }
  return { side: assertCoinSide((raw as Record<string, unknown>).side) };
}

export function validateCoinFlipAction(raw: unknown): CoinFlipAction {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Coin Flip action must be an object");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.type === "cashout") return { type: "cashout" };
  if (obj.type === "flip") {
    return { type: "flip", side: assertCoinSide(obj.side) };
  }
  throw new Error('Coin Flip action must be "flip" or "cashout"');
}

export function toCoinFlipPublicState(state: CoinFlipServerState): CoinFlipPublicState {
  const currentMultiplier = state.lost ? 0 : calculateCoinFlipMultiplier(state.streak);
  const nextMultiplier =
    !state.settled && state.streak < COIN_FLIP_MAX_STREAK
      ? calculateCoinFlipMultiplier(state.streak + 1)
      : currentMultiplier;

  return {
    history: [...state.history],
    lastFlip: state.history[state.history.length - 1] ?? null,
    streak: state.streak,
    currentMultiplier,
    nextMultiplier,
    active: !state.settled,
    lost: state.lost,
  };
}

export const coinFlipGameLogic: StatefulGameLogic<
  CoinFlipConfig,
  CoinFlipAction,
  CoinFlipServerState,
  CoinFlipPublicState
> = {
  kind: "stateful",
  manifest: COIN_FLIP_MANIFEST,
  validateConfig: validateCoinFlipConfig,
  validateAction: validateCoinFlipAction,

  start({
    wager,
    config: rawConfig,
    rng,
  }): StatefulStepResult<CoinFlipServerState, CoinFlipPublicState> {
    assertValidWager(wager, COIN_FLIP_MANIFEST.minBet, COIN_FLIP_MANIFEST.maxBet);
    const config = validateCoinFlipConfig(rawConfig);

    const outcomes: CoinSide[] = Array.from({ length: COIN_FLIP_MAX_STREAK }, () =>
      rng.nextInt(2) === 0 ? "heads" : "tails",
    );

    const firstResult = outcomes[0]!;
    const won = firstResult === config.side;
    const history: CoinFlipHistoryItem[] = [{ picked: config.side, result: firstResult, won }];

    const serverState: CoinFlipServerState = {
      outcomes,
      history,
      streak: won ? 1 : 0,
      settled: !won,
      lost: !won,
    };

    return {
      serverState,
      publicState: toCoinFlipPublicState(serverState),
      status: won ? "active" : "lost",
      payout: 0,
      multiplier: won ? calculateCoinFlipMultiplier(1) : 0,
    };
  },

  applyAction({
    wager,
    serverState,
    action: rawAction,
  }): StatefulStepResult<CoinFlipServerState, CoinFlipPublicState> {
    if (serverState.settled) {
      throw new Error("Coin Flip round is already settled");
    }
    const action = validateCoinFlipAction(rawAction);

    if (action.type === "cashout") {
      if (serverState.streak <= 0) {
        throw new Error("Win at least one flip before cashing out");
      }
      const mult = calculateCoinFlipMultiplier(serverState.streak);
      const payout = calculatePayout(wager, mult);
      const settledState: CoinFlipServerState = { ...serverState, settled: true };
      return {
        serverState: settledState,
        publicState: toCoinFlipPublicState(settledState),
        status: "cashed_out",
        payout,
        multiplier: mult,
      };
    }

    const idx = serverState.history.length;
    const result = serverState.outcomes[idx]!;
    const won = result === action.side;
    const history = [...serverState.history, { picked: action.side, result, won }];

    if (!won) {
      const lostState: CoinFlipServerState = {
        ...serverState,
        history,
        streak: 0,
        settled: true,
        lost: true,
      };
      return {
        serverState: lostState,
        publicState: toCoinFlipPublicState(lostState),
        status: "lost",
        payout: 0,
        multiplier: 0,
      };
    }

    const nextStreak = serverState.streak + 1;
    const mult = calculateCoinFlipMultiplier(nextStreak);
    const hitMax = nextStreak >= COIN_FLIP_MAX_STREAK;

    const nextState: CoinFlipServerState = {
      ...serverState,
      history,
      streak: nextStreak,
      settled: hitMax,
      lost: false,
    };

    return {
      serverState: nextState,
      publicState: toCoinFlipPublicState(nextState),
      status: hitMax ? "won" : "active",
      payout: hitMax ? calculatePayout(wager, mult) : 0,
      multiplier: mult,
    };
  },

  toPublicState: (state) => toCoinFlipPublicState(state),
};

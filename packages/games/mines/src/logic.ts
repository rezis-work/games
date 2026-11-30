import {
  type MinorUnits,
  type StatefulGameLogic,
  type StatefulStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { MINES_MANIFEST } from "./manifest.js";

export const MINES_GRID_SIZE = 25;
export const MINES_MIN_COUNT = 1;
export const MINES_MAX_COUNT = 24;
export const MINES_HOUSE_EDGE = 0.01;

export interface MinesConfig {
  readonly mineCount: number;
}

export type MinesAction =
  | { readonly type: "reveal"; readonly tile: number }
  | { readonly type: "cashout" };

export interface MinesServerState {
  readonly mineCount: number;
  readonly mines: readonly number[];
  readonly revealedSafe: readonly number[];
  readonly hitMine: number | null;
  readonly settled: boolean;
}

export interface MinesPublicState {
  readonly mineCount: number;
  readonly revealedSafe: readonly number[];
  readonly hitMine: number | null;
  /** Only populated once the round ends (won, cashed_out, or lost) */
  readonly mines: readonly number[] | null;
  readonly currentMultiplier: number;
  readonly nextMultiplier: number;
  readonly remainingSafe: number;
  readonly active: boolean;
}

/**
 * Exact combinatorics multiplier for revealing `revealedCount` safe tiles
 * on a 25-tile board containing `mineCount` mines with a 1% house edge.
 */
export function calculateMinesMultiplier(mineCount: number, revealedCount: number): number {
  if (revealedCount <= 0) {
    return 1;
  }
  const safeTotal = MINES_GRID_SIZE - mineCount;
  if (revealedCount > safeTotal) {
    throw new Error("revealedCount exceeds available safe tiles");
  }
  let survivalProb = 1;
  for (let i = 0; i < revealedCount; i++) {
    survivalProb *= (safeTotal - i) / (MINES_GRID_SIZE - i);
  }
  return Math.floor(((1 - MINES_HOUSE_EDGE) / survivalProb) * 10000) / 10000;
}

export function validateMinesConfig(raw: unknown): MinesConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Mines config must be an object");
  }
  const mineCount = (raw as Record<string, unknown>).mineCount;
  if (
    typeof mineCount !== "number" ||
    !Number.isInteger(mineCount) ||
    mineCount < MINES_MIN_COUNT ||
    mineCount > MINES_MAX_COUNT
  ) {
    throw new Error(
      `mineCount must be an integer between ${MINES_MIN_COUNT} and ${MINES_MAX_COUNT}`,
    );
  }
  return { mineCount };
}

export function validateMinesAction(raw: unknown): MinesAction {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Mines action must be an object");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.type === "cashout") {
    return { type: "cashout" };
  }
  if (obj.type === "reveal") {
    const tile = obj.tile;
    if (
      typeof tile !== "number" ||
      !Number.isInteger(tile) ||
      tile < 0 ||
      tile >= MINES_GRID_SIZE
    ) {
      throw new Error(`tile must be an integer between 0 and ${MINES_GRID_SIZE - 1}`);
    }
    return { type: "reveal", tile };
  }
  throw new Error('Mines action type must be "reveal" or "cashout"');
}

export function toMinesPublicState(
  state: MinesServerState,
  revealSecrets: boolean,
): MinesPublicState {
  const safeTotal = MINES_GRID_SIZE - state.mineCount;
  const revealedCount = state.revealedSafe.length;
  const remainingSafe = Math.max(0, safeTotal - revealedCount);
  const currentMultiplier =
    state.hitMine !== null
      ? 0
      : revealedCount === 0
        ? 1
        : calculateMinesMultiplier(state.mineCount, revealedCount);
  const nextMultiplier =
    remainingSafe > 0 && !state.settled
      ? calculateMinesMultiplier(state.mineCount, revealedCount + 1)
      : currentMultiplier;

  return {
    mineCount: state.mineCount,
    revealedSafe: [...state.revealedSafe],
    hitMine: state.hitMine,
    mines: revealSecrets || state.settled ? [...state.mines] : null,
    currentMultiplier,
    nextMultiplier,
    remainingSafe,
    active: !state.settled,
  };
}

export const minesGameLogic: StatefulGameLogic<
  MinesConfig,
  MinesAction,
  MinesServerState,
  MinesPublicState
> = {
  kind: "stateful",
  manifest: MINES_MANIFEST,
  validateConfig: validateMinesConfig,
  validateAction: validateMinesAction,

  start({ wager, config: rawConfig, rng }): StatefulStepResult<MinesServerState, MinesPublicState> {
    assertValidWager(wager, MINES_MANIFEST.minBet, MINES_MANIFEST.maxBet);
    const config = validateMinesConfig(rawConfig);

    const allTiles = Array.from({ length: MINES_GRID_SIZE }, (_, i) => i);
    const shuffled = rng.shuffle(allTiles);
    const mines = shuffled.slice(0, config.mineCount).sort((a, b) => a - b);

    const serverState: MinesServerState = {
      mineCount: config.mineCount,
      mines,
      revealedSafe: [],
      hitMine: null,
      settled: false,
    };

    return {
      serverState,
      publicState: toMinesPublicState(serverState, false),
      status: "active",
      payout: 0,
      multiplier: 0,
    };
  },

  applyAction({
    wager,
    serverState,
    action: rawAction,
  }): StatefulStepResult<MinesServerState, MinesPublicState> {
    if (serverState.settled) {
      throw new Error("Mines round is already settled");
    }
    const action = validateMinesAction(rawAction);

    if (action.type === "cashout") {
      if (serverState.revealedSafe.length === 0) {
        throw new Error("Reveal at least one safe gem before cashing out");
      }
      const multiplier = calculateMinesMultiplier(
        serverState.mineCount,
        serverState.revealedSafe.length,
      );
      const payout = calculatePayout(wager, multiplier);
      const nextState: MinesServerState = {
        ...serverState,
        settled: true,
      };
      return {
        serverState: nextState,
        publicState: toMinesPublicState(nextState, true),
        status: "cashed_out",
        payout,
        multiplier,
      };
    }

    const tile = action.tile;
    if (serverState.revealedSafe.includes(tile)) {
      throw new Error(`Tile ${tile} is already revealed`);
    }

    if (serverState.mines.includes(tile)) {
      const nextState: MinesServerState = {
        ...serverState,
        hitMine: tile,
        settled: true,
      };
      return {
        serverState: nextState,
        publicState: toMinesPublicState(nextState, true),
        status: "lost",
        payout: 0,
        multiplier: 0,
      };
    }

    const revealedSafe = [...serverState.revealedSafe, tile];
    const safeTotal = MINES_GRID_SIZE - serverState.mineCount;
    const clearedAll = revealedSafe.length === safeTotal;
    const multiplier = calculateMinesMultiplier(serverState.mineCount, revealedSafe.length);

    if (clearedAll) {
      const nextState: MinesServerState = {
        ...serverState,
        revealedSafe,
        settled: true,
      };
      return {
        serverState: nextState,
        publicState: toMinesPublicState(nextState, true),
        status: "won",
        payout: calculatePayout(wager, multiplier),
        multiplier,
      };
    }

    const nextState: MinesServerState = {
      ...serverState,
      revealedSafe,
    };
    return {
      serverState: nextState,
      publicState: toMinesPublicState(nextState, false),
      status: "active",
      payout: 0,
      multiplier,
    };
  },

  toPublicState: toMinesPublicState,
};

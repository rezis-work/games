import {
  type StatefulGameLogic,
  type StatefulStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import { DRAGON_TOWER_MANIFEST } from "./manifest.js";

export const DRAGON_TOWER_FLOORS = 9;
export const DRAGON_TOWER_HOUSE_EDGE = 0.01;

export const DRAGON_TOWER_DIFFICULTIES = ["easy", "medium", "hard", "expert"] as const;
export type DragonTowerDifficulty = (typeof DRAGON_TOWER_DIFFICULTIES)[number];

export interface DifficultySpec {
  readonly cols: number;
  readonly safeCount: number;
  readonly skullCount: number;
}

export const DIFFICULTY_SPECS: Record<DragonTowerDifficulty, DifficultySpec> = {
  easy: { cols: 4, safeCount: 3, skullCount: 1 },
  medium: { cols: 3, safeCount: 2, skullCount: 1 },
  hard: { cols: 2, safeCount: 1, skullCount: 1 },
  expert: { cols: 3, safeCount: 1, skullCount: 2 },
};

export type TowerCell = "egg" | "skull";

export interface DragonTowerConfig {
  readonly difficulty: DragonTowerDifficulty;
}

export type DragonTowerAction =
  | { readonly type: "pick"; readonly col: number }
  | { readonly type: "cashout" };

export interface DragonTowerServerState {
  readonly difficulty: DragonTowerDifficulty;
  /** rows[0] is Floor 1 (bottom), rows[8] is Floor 9 (summit) */
  readonly rows: readonly (readonly TowerCell[])[];
  /** Chosen column index for each cleared floor (0..currentFloor-1) */
  readonly picks: readonly number[];
  readonly currentFloor: number;
  readonly hitCol: number | null;
  readonly settled: boolean;
}

export interface DragonTowerPublicState {
  readonly difficulty: DragonTowerDifficulty;
  readonly cols: number;
  readonly floors: number;
  readonly currentFloor: number;
  readonly picks: readonly number[];
  readonly hitCol: number | null;
  /** Only populated once the round settles */
  readonly revealedRows: readonly (readonly TowerCell[])[] | null;
  readonly currentMultiplier: number;
  readonly nextMultiplier: number;
  readonly multiplierLadder: readonly number[];
  readonly active: boolean;
}

export function calculateDragonTowerMultiplier(
  difficulty: DragonTowerDifficulty,
  clearedFloors: number,
): number {
  if (clearedFloors <= 0) return 1;
  const spec = DIFFICULTY_SPECS[difficulty];
  const survivalProb = (spec.safeCount / spec.cols) ** clearedFloors;
  return Math.floor(((1 - DRAGON_TOWER_HOUSE_EDGE) / survivalProb) * 10000) / 10000;
}

export function getDragonTowerLadder(difficulty: DragonTowerDifficulty): readonly number[] {
  return Array.from({ length: DRAGON_TOWER_FLOORS }, (_, i) =>
    calculateDragonTowerMultiplier(difficulty, i + 1),
  );
}

export function validateDragonTowerConfig(raw: unknown): DragonTowerConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Dragon Tower config must be an object");
  }
  const difficulty = (raw as Record<string, unknown>).difficulty;
  if (
    typeof difficulty !== "string" ||
    !DRAGON_TOWER_DIFFICULTIES.includes(difficulty as DragonTowerDifficulty)
  ) {
    throw new Error(
      `Dragon Tower difficulty must be one of: ${DRAGON_TOWER_DIFFICULTIES.join(", ")}`,
    );
  }
  return { difficulty: difficulty as DragonTowerDifficulty };
}

export function validateDragonTowerAction(raw: unknown): DragonTowerAction {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Dragon Tower action must be an object");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.type === "cashout") {
    return { type: "cashout" };
  }
  if (obj.type === "pick") {
    const col = obj.col;
    if (typeof col !== "number" || !Number.isInteger(col) || col < 0 || col > 3) {
      throw new Error("pick col must be an integer in [0, 3]");
    }
    return { type: "pick", col };
  }
  throw new Error('Dragon Tower action must be "pick" or "cashout"');
}

export function toDragonTowerPublicState(
  state: DragonTowerServerState,
  revealSecrets: boolean,
): DragonTowerPublicState {
  const spec = DIFFICULTY_SPECS[state.difficulty];
  const cleared = state.picks.length;
  const currentMultiplier =
    state.hitCol !== null
      ? 0
      : cleared === 0
        ? 1
        : calculateDragonTowerMultiplier(state.difficulty, cleared);
  const nextMultiplier =
    !state.settled && cleared < DRAGON_TOWER_FLOORS
      ? calculateDragonTowerMultiplier(state.difficulty, cleared + 1)
      : currentMultiplier;

  return {
    difficulty: state.difficulty,
    cols: spec.cols,
    floors: DRAGON_TOWER_FLOORS,
    currentFloor: state.currentFloor,
    picks: [...state.picks],
    hitCol: state.hitCol,
    revealedRows: revealSecrets || state.settled ? state.rows.map((r) => [...r]) : null,
    currentMultiplier,
    nextMultiplier,
    multiplierLadder: getDragonTowerLadder(state.difficulty),
    active: !state.settled,
  };
}

export const dragonTowerGameLogic: StatefulGameLogic<
  DragonTowerConfig,
  DragonTowerAction,
  DragonTowerServerState,
  DragonTowerPublicState
> = {
  kind: "stateful",
  manifest: DRAGON_TOWER_MANIFEST,
  validateConfig: validateDragonTowerConfig,
  validateAction: validateDragonTowerAction,

  start({
    wager,
    config: rawConfig,
    rng,
  }): StatefulStepResult<DragonTowerServerState, DragonTowerPublicState> {
    assertValidWager(wager, DRAGON_TOWER_MANIFEST.minBet, DRAGON_TOWER_MANIFEST.maxBet);
    const config = validateDragonTowerConfig(rawConfig);
    const spec = DIFFICULTY_SPECS[config.difficulty];

    const baseRow: TowerCell[] = [
      ...new Array<TowerCell>(spec.safeCount).fill("egg"),
      ...new Array<TowerCell>(spec.skullCount).fill("skull"),
    ];

    const rows: TowerCell[][] = [];
    for (let f = 0; f < DRAGON_TOWER_FLOORS; f++) {
      rows.push(rng.shuffle(baseRow));
    }

    const serverState: DragonTowerServerState = {
      difficulty: config.difficulty,
      rows,
      picks: [],
      currentFloor: 0,
      hitCol: null,
      settled: false,
    };

    return {
      serverState,
      publicState: toDragonTowerPublicState(serverState, false),
      status: "active",
      payout: 0,
      multiplier: 0,
    };
  },

  applyAction({
    wager,
    serverState,
    action: rawAction,
  }): StatefulStepResult<DragonTowerServerState, DragonTowerPublicState> {
    if (serverState.settled) {
      throw new Error("Dragon Tower round is already settled");
    }
    const action = validateDragonTowerAction(rawAction);

    if (action.type === "cashout") {
      if (serverState.picks.length === 0) {
        throw new Error("Clear at least one floor before cashing out");
      }
      const multiplier = calculateDragonTowerMultiplier(
        serverState.difficulty,
        serverState.picks.length,
      );
      const payout = calculatePayout(wager, multiplier);
      const settledState: DragonTowerServerState = { ...serverState, settled: true };
      return {
        serverState: settledState,
        publicState: toDragonTowerPublicState(settledState, true),
        status: "cashed_out",
        payout,
        multiplier,
      };
    }

    const spec = DIFFICULTY_SPECS[serverState.difficulty];
    if (action.col < 0 || action.col >= spec.cols) {
      throw new Error(`Column ${action.col} out of range for ${serverState.difficulty} difficulty`);
    }

    const floorRow = serverState.rows[serverState.currentFloor]!;
    const cell = floorRow[action.col]!;

    if (cell === "skull") {
      const lostState: DragonTowerServerState = {
        ...serverState,
        hitCol: action.col,
        settled: true,
      };
      return {
        serverState: lostState,
        publicState: toDragonTowerPublicState(lostState, true),
        status: "lost",
        payout: 0,
        multiplier: 0,
      };
    }

    const picks = [...serverState.picks, action.col];
    const nextFloor = serverState.currentFloor + 1;
    const reachedSummit = nextFloor >= DRAGON_TOWER_FLOORS;
    const multiplier = calculateDragonTowerMultiplier(serverState.difficulty, picks.length);

    if (reachedSummit) {
      const wonState: DragonTowerServerState = {
        ...serverState,
        picks,
        currentFloor: nextFloor,
        settled: true,
      };
      return {
        serverState: wonState,
        publicState: toDragonTowerPublicState(wonState, true),
        status: "won",
        payout: calculatePayout(wager, multiplier),
        multiplier,
      };
    }

    const nextState: DragonTowerServerState = {
      ...serverState,
      picks,
      currentFloor: nextFloor,
    };
    return {
      serverState: nextState,
      publicState: toDragonTowerPublicState(nextState, false),
      status: "active",
      payout: 0,
      multiplier,
    };
  },

  toPublicState: toDragonTowerPublicState,
};

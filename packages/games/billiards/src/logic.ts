import {
  type BilliardsBall,
  type BilliardsVariant,
  FOOT_SPOT,
  HEAD_SPOT,
  HEAD_STRING_X,
  SNOOKER_BAULK_X,
  SNOOKER_D_RADIUS,
  SNOOKER_SPOTS,
  type ShotAudioEvent,
  type ShotInput,
  type ShotKeyframe,
  TABLE_H,
  TABLE_POCKETS,
  TABLE_W,
  findOpenSpot,
  getBallRadius,
  isCuePlacementLegal,
  simulateBilliardsShot,
} from "./physics.js";

export type BilliardsSeat = "p1" | "p2";
export type BilliardsGroup = "solids" | "stripes";
export type BilliardsBotProfile = "beginner" | "professional" | "guru";
export type SnookerTarget =
  | "red"
  | "color"
  | "yellow"
  | "green"
  | "brown"
  | "blue"
  | "pink"
  | "black";

export interface BilliardsBotProfileInfo {
  readonly profile: BilliardsBotProfile;
  readonly name: string;
  readonly elo: number;
  readonly tagline: string;
}

export const BILLIARDS_BOT_PROFILES: Record<BilliardsBotProfile, BilliardsBotProfileInfo> = {
  beginner: {
    profile: "beginner",
    name: "Rookie Cue Bot",
    elo: 980,
    tagline: "Casual pub shooter — forgiving aim & simple cuts",
  },
  professional: {
    profile: "professional",
    name: "Shark Pool Pro",
    elo: 1420,
    tagline: "Sharp cut angles & consistent run-outs",
  },
  guru: {
    profile: "guru",
    name: "Efren Maestro AI",
    elo: 1850,
    tagline: "Laser-accurate championship sniper",
  },
};

export const DEFAULT_BILLIARDS_WAGER = 5_000; // $50.00
export const DEFAULT_BILLIARDS_VARIANT: BilliardsVariant = "eight_ball";

export interface LastShotReplay {
  readonly shotNumber: number;
  readonly shooter: BilliardsSeat;
  readonly cueBallId: number;
  readonly angle: number;
  readonly power: number;
  readonly spinX: number;
  readonly spinY: number;
  readonly keyframes: ShotKeyframe[];
  readonly audioEvents: ShotAudioEvent[];
  readonly durationSec: number;
  readonly pocketedBallIds: number[];
  readonly foul: boolean;
  readonly callout: string;
}

export interface BilliardsGameState {
  readonly variant: BilliardsVariant;
  balls: BilliardsBall[];
  turn: BilliardsSeat;
  activeCueBallId: number; // 0 for 8-ball & 9-ball; any unpotted ball in Russian Free Pyramid after break!
  phase: "break" | "playing" | "finished";
  ballInHand: boolean; // true on break (behind head string) or after opponent foul (anywhere)
  ballInHandKitchenOnly: boolean;
  // 8-Ball specific groups (null while table is open)
  p1Group: BilliardsGroup | null;
  p2Group: BilliardsGroup | null;
  // Russian Pyramid score (first to 8) / Snooker frame points / Pool potted counts
  p1Score: number;
  p2Score: number;
  // Snooker-specific live frame state
  snookerTarget?: SnookerTarget;
  currentBreak?: number;
  p1HighBreak?: number;
  p2HighBreak?: number;
  shotCount: number;
  foulMessage: string | null;
  lastCallout: string;
  lastShot: LastShotReplay | null;
  winner: BilliardsSeat | null;
  winReason: string | null;
}

export type BilliardsAction =
  | {
      readonly type: "shoot";
      readonly cueBallId?: number;
      readonly angle: number;
      readonly power: number;
      readonly spinX?: number;
      readonly spinY?: number;
    }
  | {
      readonly type: "place_cue";
      readonly x: number;
      readonly y: number;
    }
  | {
      readonly type: "select_cue_ball";
      readonly ballId: number;
    };

export function getBilliardsBotProfileInfo(profile: BilliardsBotProfile): BilliardsBotProfileInfo {
  return BILLIARDS_BOT_PROFILES[profile];
}

export function pickRandomBilliardsBotProfile(
  rng: () => number = Math.random,
): BilliardsBotProfile {
  const list: BilliardsBotProfile[] = ["beginner", "professional", "guru"];
  return list[Math.floor(rng() * list.length)]!;
}

export function otherSeat(seat: BilliardsSeat): BilliardsSeat {
  return seat === "p1" ? "p2" : "p1";
}

/** Standard ball visual metadata (colors & solid/stripe classification) */
export interface BallVisualStyle {
  readonly id: number;
  readonly colorHex: number;
  readonly cssHex: string;
  readonly isStripe: boolean;
  readonly label: string;
}

export const POOL_BALL_STYLES: Record<number, BallVisualStyle> = {
  0: { id: 0, colorHex: 0xf8fafc, cssHex: "#f8fafc", isStripe: false, label: "Cue" },
  1: { id: 1, colorHex: 0xfacc15, cssHex: "#facc15", isStripe: false, label: "1" },
  2: { id: 2, colorHex: 0x2563eb, cssHex: "#2563eb", isStripe: false, label: "2" },
  3: { id: 3, colorHex: 0xef4444, cssHex: "#ef4444", isStripe: false, label: "3" },
  4: { id: 4, colorHex: 0x7c3aed, cssHex: "#7c3aed", isStripe: false, label: "4" },
  5: { id: 5, colorHex: 0xf97316, cssHex: "#f97316", isStripe: false, label: "5" },
  6: { id: 6, colorHex: 0x16a34a, cssHex: "#16a34a", isStripe: false, label: "6" },
  7: { id: 7, colorHex: 0x881337, cssHex: "#881337", isStripe: false, label: "7" },
  8: { id: 8, colorHex: 0x111827, cssHex: "#111827", isStripe: false, label: "8" },
  9: { id: 9, colorHex: 0xfacc15, cssHex: "#facc15", isStripe: true, label: "9" },
  10: { id: 10, colorHex: 0x2563eb, cssHex: "#2563eb", isStripe: true, label: "10" },
  11: { id: 11, colorHex: 0xef4444, cssHex: "#ef4444", isStripe: true, label: "11" },
  12: { id: 12, colorHex: 0x7c3aed, cssHex: "#7c3aed", isStripe: true, label: "12" },
  13: { id: 13, colorHex: 0xf97316, cssHex: "#f97316", isStripe: true, label: "13" },
  14: { id: 14, colorHex: 0x16a34a, cssHex: "#16a34a", isStripe: true, label: "14" },
  15: { id: 15, colorHex: 0x881337, cssHex: "#881337", isStripe: true, label: "15" },
};

export const SNOOKER_COLOR_STYLES: Record<
  number,
  {
    readonly colorHex: number;
    readonly cssHex: string;
    readonly name: string;
    readonly points: number;
  }
> = {
  0: { colorHex: 0xf8fafc, cssHex: "#f8fafc", name: "Cue", points: 4 },
  2: { colorHex: 0xfacc15, cssHex: "#facc15", name: "Yellow", points: 2 },
  3: { colorHex: 0x16a34a, cssHex: "#16a34a", name: "Green", points: 3 },
  4: { colorHex: 0x92400e, cssHex: "#92400e", name: "Brown", points: 4 },
  5: { colorHex: 0x2563eb, cssHex: "#2563eb", name: "Blue", points: 5 },
  6: { colorHex: 0xf472b6, cssHex: "#f472b6", name: "Pink", points: 6 },
  7: { colorHex: 0x111827, cssHex: "#111827", name: "Black", points: 7 },
};

export function getSnookerBallPoints(ballId: number): number {
  if (ballId >= 8) return 1; // Red
  if (ballId >= 2 && ballId <= 7) return ballId;
  return 4; // Cue ball scratch minimum
}

export function getSnookerBallName(ballId: number): string {
  if (ballId >= 8) return "Red (1)";
  return SNOOKER_COLOR_STYLES[ballId]?.name ?? `Ball #${ballId}`;
}

export function getBallGroup(ballId: number): BilliardsGroup | "eight" | "cue" {
  if (ballId === 0) return "cue";
  if (ballId === 8) return "eight";
  return ballId <= 7 ? "solids" : "stripes";
}

/** Builds official WPA 8-Ball triangle rack (8 in center, one solid & one stripe on back corners) */
function buildEightBallRack(): BilliardsBall[] {
  const r = getBallRadius("eight_ball");
  const dx = r * 2 * 0.872;
  const dy = r * 2 * 1.015;
  // Standard legal 8-ball row order (15 balls: center=8, back corners=solid 5 & stripe 15)
  const order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 6, 5, 13, 7, 14, 15];
  const balls: BilliardsBall[] = [
    { id: 0, x: HEAD_SPOT.x, y: HEAD_SPOT.y, vx: 0, vy: 0, potted: false },
  ];
  let idx = 0;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      const x = Math.round((FOOT_SPOT.x + row * dx) * 10) / 10;
      const y = Math.round((FOOT_SPOT.y + (col - row / 2) * dy) * 10) / 10;
      balls.push({ id: order[idx++]!, x, y, vx: 0, vy: 0, potted: false });
    }
  }
  return balls;
}

/** Builds official WPA 9-Ball diamond rack (1 at apex on foot spot, 9 dead center!) */
function buildNineBallRack(): BilliardsBall[] {
  const r = getBallRadius("nine_ball");
  const dx = r * 2 * 0.872;
  const dy = r * 2 * 1.015;
  const layout: Array<{ row: number; offsets: number[]; ids: number[] }> = [
    { row: 0, offsets: [0], ids: [1] },
    { row: 1, offsets: [-0.5, 0.5], ids: [2, 3] },
    { row: 2, offsets: [-1, 0, 1], ids: [4, 9, 5] },
    { row: 3, offsets: [-0.5, 0.5], ids: [6, 7] },
    { row: 4, offsets: [0], ids: [8] },
  ];
  const balls: BilliardsBall[] = [
    { id: 0, x: HEAD_SPOT.x, y: HEAD_SPOT.y, vx: 0, vy: 0, potted: false },
  ];
  for (const l of layout) {
    l.offsets.forEach((off, i) => {
      balls.push({
        id: l.ids[i]!,
        x: Math.round((FOOT_SPOT.x + l.row * dx) * 10) / 10,
        y: Math.round((FOOT_SPOT.y + off * dy) * 10) / 10,
        vx: 0,
        vy: 0,
        potted: false,
      });
    });
  }
  return balls;
}

/** Builds official IPC Russian Free Pyramid rack (15 ivory balls 1..15 + crimson cue ball 0) */
function buildPyramidRack(): BilliardsBall[] {
  const r = getBallRadius("pyramid");
  const dx = r * 2 * 0.872;
  const dy = r * 2 * 1.015;
  const balls: BilliardsBall[] = [
    { id: 0, x: HEAD_SPOT.x, y: HEAD_SPOT.y, vx: 0, vy: 0, potted: false },
  ];
  let num = 1;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      const x = Math.round((FOOT_SPOT.x + row * dx) * 10) / 10;
      const y = Math.round((FOOT_SPOT.y + (col - row / 2) * dy) * 10) / 10;
      balls.push({ id: num++, x, y, vx: 0, vy: 0, potted: false });
    }
  }
  return balls;
}

/** Builds official WPBSA 15-Red Snooker rack (Cue 0 in D + 6 Colors 2..7 + 15 Reds 8..22!) */
function buildSnookerRack(): BilliardsBall[] {
  const r = getBallRadius("snooker");
  const dx = r * 2 * 0.876;
  const dy = r * 2 * 1.02;
  const balls: BilliardsBall[] = [
    // Cue ball starts inside the D
    { id: 0, x: SNOOKER_BAULK_X - 36, y: TABLE_H / 2 + 38, vx: 0, vy: 0, potted: false },
  ];
  // 6 Colored balls on their official spots (id === point value: 2..7!)
  for (const cid of [2, 3, 4, 5, 6, 7]) {
    const sp = SNOOKER_SPOTS[cid]!;
    balls.push({ id: cid, x: sp.x, y: sp.y, vx: 0, vy: 0, potted: false });
  }
  // 15 Reds (ids 8..22) in a tight 5-row triangle right behind the Pink spot!
  const apexX = (SNOOKER_SPOTS[6]?.x ?? 725) + r * 2 + 4;
  let redId = 8;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      const x = Math.round((apexX + row * dx) * 10) / 10;
      const y = Math.round((TABLE_H / 2 + (col - row / 2) * dy) * 10) / 10;
      balls.push({ id: redId++, x, y, vx: 0, vy: 0, potted: false });
    }
  }
  return balls;
}

const SNOOKER_ENDGAME_ORDER: ReadonlyArray<{
  readonly id: number;
  readonly target: SnookerTarget;
}> = [
  { id: 2, target: "yellow" },
  { id: 3, target: "green" },
  { id: 4, target: "brown" },
  { id: 5, target: "blue" },
  { id: 6, target: "pink" },
  { id: 7, target: "black" },
];

function getNextSnookerEndgameTarget(balls: readonly BilliardsBall[]): SnookerTarget | null {
  for (const step of SNOOKER_ENDGAME_ORDER) {
    if (balls.some((b) => b.id === step.id && !b.potted)) return step.target;
  }
  return null;
}

function respotSnookerColor(ball: BilliardsBall, balls: readonly BilliardsBall[]): void {
  const r = getBallRadius("snooker");
  const isClear = (x: number, y: number) =>
    balls.every((b) => b.potted || b.id === ball.id || Math.hypot(b.x - x, b.y - y) >= r * 2 + 1.5);

  // Official WPBSA rule: own spot -> highest available color spot -> nearest open spot
  const own = SNOOKER_SPOTS[ball.id];
  if (own && isClear(own.x, own.y)) {
    ball.potted = false;
    ball.x = own.x;
    ball.y = own.y;
    return;
  }
  for (const cid of [7, 6, 5, 4, 3, 2]) {
    const sp = SNOOKER_SPOTS[cid];
    if (sp && isClear(sp.x, sp.y)) {
      ball.potted = false;
      ball.x = sp.x;
      ball.y = sp.y;
      return;
    }
  }
  const open = findOpenSpot(
    own?.x ?? FOOT_SPOT.x,
    own?.y ?? FOOT_SPOT.y,
    balls,
    "snooker",
    ball.id,
  );
  ball.potted = false;
  ball.x = open.x;
  ball.y = open.y;
}

export function createInitialBilliardsState(
  variant: BilliardsVariant = DEFAULT_BILLIARDS_VARIANT,
  starter: BilliardsSeat = "p1",
): BilliardsGameState {
  const balls =
    variant === "nine_ball"
      ? buildNineBallRack()
      : variant === "pyramid"
        ? buildPyramidRack()
        : variant === "snooker"
          ? buildSnookerRack()
          : buildEightBallRack();

  const introCallout =
    variant === "eight_ball"
      ? "8-Ball Pool • Break from behind the head string!"
      : variant === "nine_ball"
        ? "9-Ball Rotation • Hit the 1-ball first on the break!"
        : variant === "snooker"
          ? "Official Snooker • Break from the D onto the Reds! Alternate Red (1) → Color (2–7)!"
          : "Russian Free Pyramid • Break with the Crimson ball, then shoot ANY ball! First to 8 wins!";

  return {
    variant,
    balls,
    turn: starter,
    activeCueBallId: 0,
    phase: "break",
    ballInHand: true,
    ballInHandKitchenOnly: true,
    p1Group: null,
    p2Group: null,
    p1Score: 0,
    p2Score: 0,
    ...(variant === "snooker"
      ? { snookerTarget: "red" as const, currentBreak: 0, p1HighBreak: 0, p2HighBreak: 0 }
      : {}),
    shotCount: 0,
    foulMessage: null,
    lastCallout: introCallout,
    lastShot: null,
    winner: null,
    winReason: null,
  };
}

export function getLowestRemainingBallId(balls: readonly BilliardsBall[]): number | null {
  let lowest: number | null = null;
  for (const b of balls) {
    if (b.potted || b.id === 0) continue;
    if (lowest === null || b.id < lowest) lowest = b.id;
  }
  return lowest;
}

/** Returns IDs of legal first-contact object balls for the active player */
export function getLegalTargetBallIds(state: BilliardsGameState): number[] {
  if (state.phase === "finished") return [];

  if (state.variant === "nine_ball") {
    const low = getLowestRemainingBallId(state.balls);
    return low !== null ? [low] : [];
  }

  if (state.variant === "pyramid") {
    return state.balls.filter((b) => !b.potted && b.id !== state.activeCueBallId).map((b) => b.id);
  }

  if (state.variant === "snooker") {
    const target = state.snookerTarget ?? "red";
    if (target === "red") {
      return state.balls.filter((b) => !b.potted && b.id >= 8).map((b) => b.id);
    }
    if (target === "color") {
      return state.balls.filter((b) => !b.potted && b.id >= 2 && b.id <= 7).map((b) => b.id);
    }
    const step = SNOOKER_ENDGAME_ORDER.find((s) => s.target === target);
    if (step) {
      return state.balls.some((b) => b.id === step.id && !b.potted) ? [step.id] : [];
    }
    return [];
  }

  // 8-Ball Pool
  const myGroup = state.turn === "p1" ? state.p1Group : state.p2Group;
  if (!myGroup) {
    // Open table: any solid or stripe (NOT the 8-ball first!)
    return state.balls.filter((b) => !b.potted && b.id !== 0 && b.id !== 8).map((b) => b.id);
  }
  const groupBalls = state.balls
    .filter((b) => !b.potted && getBallGroup(b.id) === myGroup)
    .map((b) => b.id);
  if (groupBalls.length > 0) return groupBalls;
  // All group balls cleared -> shoot the 8-Ball!
  const eight = state.balls.find((b) => !b.potted && b.id === 8);
  return eight ? [8] : [];
}

/** Places cue ball during Ball-in-Hand (break kitchen or full-table after foul) */
export function applyPlaceCueBall(
  state: BilliardsGameState,
  seat: BilliardsSeat,
  x: number,
  y: number,
): BilliardsGameState {
  if (state.phase === "finished") throw new Error("Match is already finished");
  if (state.turn !== seat) throw new Error("Wait for your turn");
  if (!state.ballInHand) throw new Error("Cue ball is not in hand");

  if (
    !isCuePlacementLegal(
      x,
      y,
      state.balls,
      state.activeCueBallId,
      state.variant,
      state.ballInHandKitchenOnly,
    )
  ) {
    throw new Error(
      state.ballInHandKitchenOnly
        ? "Place cue ball behind the head string line without overlapping balls"
        : "Place cue ball cleanly on the table without overlapping balls",
    );
  }

  const nextBalls = state.balls.map((b) =>
    b.id === state.activeCueBallId
      ? { ...b, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, potted: false }
      : { ...b },
  );

  return {
    ...state,
    balls: nextBalls,
  };
}

/** Russian Free Pyramid: active player may pick ANY unpotted ball on the table as their cue ball! */
export function applySelectCueBall(
  state: BilliardsGameState,
  seat: BilliardsSeat,
  ballId: number,
): BilliardsGameState {
  if (state.phase === "finished") throw new Error("Match is already finished");
  if (state.turn !== seat) throw new Error("Wait for your turn");
  if (state.variant !== "pyramid" || state.phase === "break") {
    throw new Error(
      "Free cue-ball selection is only active in Russian Free Pyramid after the break",
    );
  }
  const found = state.balls.find((b) => b.id === ballId && !b.potted);
  if (!found) throw new Error("Select a ball currently on the table");

  return {
    ...state,
    activeCueBallId: ballId,
    lastCallout:
      ballId === 0
        ? "Selected Crimson Cue Ball — aim & strike!"
        : `Free Pyramid: Selected Ivory Ball #${ballId} as your shooter!`,
  };
}

/** Executes a shot, runs deterministic physics, and enforces official WPA / IPC referee rules! */
export function applyBilliardsShot(
  state: BilliardsGameState,
  seat: BilliardsSeat,
  rawInput: {
    readonly cueBallId?: number;
    readonly angle: number;
    readonly power: number;
    readonly spinX?: number;
    readonly spinY?: number;
  },
): BilliardsGameState {
  if (state.phase === "finished") throw new Error("Match is already finished");
  if (state.turn !== seat) throw new Error("It is not your turn");
  if (!Number.isFinite(rawInput.angle) || !Number.isFinite(rawInput.power)) {
    throw new Error("Invalid shot parameters");
  }

  const wasBreak = state.phase === "break";
  let cueBallId = state.activeCueBallId;
  if (state.variant === "pyramid" && !wasBreak && typeof rawInput.cueBallId === "number") {
    const valid = state.balls.some((b) => b.id === rawInput.cueBallId && !b.potted);
    if (valid) cueBallId = rawInput.cueBallId;
  }

  const shotInput: ShotInput = {
    cueBallId,
    angle: rawInput.angle,
    power: Math.max(0.08, Math.min(1, rawInput.power)),
    spinX: Math.max(-1, Math.min(1, rawInput.spinX ?? 0)),
    spinY: Math.max(-1, Math.min(1, rawInput.spinY ?? 0)),
  };

  // Pre-shot legal target IDs (needed for 8-ball & 9-ball first-hit check!)
  const legalTargetsBefore = getLegalTargetBallIds({ ...state, activeCueBallId: cueBallId });
  const sim = simulateBilliardsShot(state.balls, state.variant, shotInput);
  const nextBalls = sim.finalBalls.map((b) => ({ ...b }));
  const opp = otherSeat(seat);

  const shotNumber = state.shotCount + 1;
  let nextTurn: BilliardsSeat = opp;
  let nextPhase: BilliardsGameState["phase"] = "playing";
  let nextBallInHand = false;
  let nextKitchenOnly = false;
  let p1Group = state.p1Group;
  let p2Group = state.p2Group;
  let p1Score = state.p1Score;
  let p2Score = state.p2Score;
  let snookerTarget: SnookerTarget | undefined = state.snookerTarget;
  let currentBreak = state.currentBreak ?? 0;
  let p1HighBreak = state.p1HighBreak ?? 0;
  let p2HighBreak = state.p2HighBreak ?? 0;
  let foul = false;
  let foulMessage: string | null = null;
  let callout = "Turn passes.";
  let winner: BilliardsSeat | null = null;
  let winReason: string | null = null;
  let nextActiveCueBallId = 0;

  // =========================================================================
  // REFEREE 1: WPA 8-BALL POOL
  // =========================================================================
  if (state.variant === "eight_ball") {
    const scratched = sim.pocketedBallIds.includes(0);
    const pottedEight = sim.pocketedBallIds.includes(8);
    const pottedObjects = sim.pocketedBallIds.filter((id) => id !== 0 && id !== 8);
    const myGroup = seat === "p1" ? p1Group : p2Group;
    const shootingForEight =
      myGroup !== null && legalTargetsBefore.length === 1 && legalTargetsBefore[0] === 8;

    // Check standard fouls
    if (scratched) {
      foul = true;
      foulMessage = "Scratch! Cue ball pocketed — Opponent gets Ball in Hand.";
    } else if (sim.firstHitBallId === null) {
      foul = true;
      foulMessage = "Foul! Failed to strike any object ball — Ball in Hand.";
    } else if (!wasBreak && !legalTargetsBefore.includes(sim.firstHitBallId)) {
      foul = true;
      foulMessage =
        sim.firstHitBallId === 8
          ? "Foul! Hit the 8-Ball first before clearing your group — Ball in Hand."
          : "Foul! Wrong group contacted first — Ball in Hand.";
    } else if (
      wasBreak &&
      pottedObjects.length === 0 &&
      !pottedEight &&
      sim.breakRailBallCount < 3
    ) {
      foul = true;
      foulMessage = "Weak break! Fewer than 3 balls reached a cushion — Ball in Hand.";
    } else if (!wasBreak && sim.pocketedBallIds.length === 0 && !sim.railHitAfterContact) {
      foul = true;
      foulMessage = "Foul! No ball reached a rail after contact — Ball in Hand.";
    }

    // 8-Ball pocketing rules!
    if (pottedEight) {
      if (wasBreak) {
        // Official WPA: 8-ball on break is NOT win/loss -> re-spot 8-ball cleanly!
        const eightBall = nextBalls.find((b) => b.id === 8)!;
        const spot = findOpenSpot(FOOT_SPOT.x, FOOT_SPOT.y, nextBalls, "eight_ball", 8);
        eightBall.potted = false;
        eightBall.x = spot.x;
        eightBall.y = spot.y;
        callout = foul
          ? "8-Ball spotted after break scratch — Opponent has Ball in Hand!"
          : "8-Ball potted on break & re-spotted! Table remains open.";
      } else if (shootingForEight && !foul) {
        winner = seat;
        winReason = "eight_ball_win";
        nextPhase = "finished";
        callout = "🎱 8-BALL SUNK CLEANLY! MATCH WON!";
      } else {
        winner = opp;
        winReason = foul ? "eight_ball_scratch" : "eight_ball_early";
        nextPhase = "finished";
        callout = foul
          ? "💥 FOUL ON THE 8-BALL! Opponent wins the rack!"
          : "💥 8-BALL POCKETED EARLY! Opponent wins the rack!";
      }
    }

    if (nextPhase !== "finished") {
      // Re-spot cue ball cleanly if scratched
      if (scratched) {
        const cueB = nextBalls.find((b) => b.id === 0)!;
        const spot = findOpenSpot(HEAD_SPOT.x, HEAD_SPOT.y, nextBalls, "eight_ball", 0);
        cueB.potted = false;
        cueB.x = spot.x;
        cueB.y = spot.y;
      }

      if (foul) {
        nextTurn = opp;
        nextBallInHand = true;
        nextKitchenOnly = false;
        callout = foulMessage ?? "Foul — Opponent gets Ball in Hand!";
      } else if (wasBreak) {
        if (pottedObjects.length > 0) {
          nextTurn = seat;
          callout = `🔥 Great break! Potted ${pottedObjects.length} ball${pottedObjects.length > 1 ? "s" : ""} — Table is OPEN!`;
        } else {
          nextTurn = opp;
          callout = "Clean break! Table is OPEN — opponent to shoot.";
        }
      } else {
        // Assign Solids / Stripes if table was still open and a non-8 ball was legally potted!
        if (myGroup === null && pottedObjects.length > 0) {
          const firstGroup = getBallGroup(pottedObjects[0]!) as BilliardsGroup;
          if (seat === "p1") {
            p1Group = firstGroup;
            p2Group = firstGroup === "solids" ? "stripes" : "solids";
          } else {
            p2Group = firstGroup;
            p1Group = firstGroup === "solids" ? "stripes" : "solids";
          }
          nextTurn = seat;
          callout = `🎯 Groups locked! You claimed ${firstGroup.toUpperCase()} — shoot again!`;
        } else if (myGroup !== null) {
          const pottedOwn = pottedObjects.filter((id) => getBallGroup(id) === myGroup);
          if (pottedOwn.length > 0) {
            nextTurn = seat;
            const remainingOwn = nextBalls.filter(
              (b) => !b.potted && getBallGroup(b.id) === myGroup,
            ).length;
            callout =
              remainingOwn === 0
                ? "🔥 Group cleared! Sink the 8-BALL to win!"
                : `🔥 Nice pot! (${remainingOwn} ${myGroup} left) — shoot again!`;
          } else {
            nextTurn = opp;
            callout =
              pottedObjects.length > 0
                ? "Potted opponent's ball — turn passes."
                : "No pot — turn passes.";
          }
        } else {
          nextTurn = opp;
          callout = "Table still OPEN — turn passes.";
        }
      }
    }

    // Track potted group counts as scores for HUD clarity
    const solidsPotted = nextBalls.filter((b) => b.potted && b.id >= 1 && b.id <= 7).length;
    const stripesPotted = nextBalls.filter((b) => b.potted && b.id >= 9 && b.id <= 15).length;
    p1Score = p1Group === "solids" ? solidsPotted : p1Group === "stripes" ? stripesPotted : 0;
    p2Score = p2Group === "solids" ? solidsPotted : p2Group === "stripes" ? stripesPotted : 0;
  }

  // =========================================================================
  // REFEREE 2: WPA 9-BALL ROTATION POOL
  // =========================================================================
  else if (state.variant === "nine_ball") {
    const scratched = sim.pocketedBallIds.includes(0);
    const pottedNine = sim.pocketedBallIds.includes(9);
    const pottedObjects = sim.pocketedBallIds.filter((id) => id !== 0);
    const requiredLowest = legalTargetsBefore[0] ?? 1;

    if (scratched) {
      foul = true;
      foulMessage = "Scratch! Cue ball pocketed — Opponent gets Ball in Hand.";
    } else if (sim.firstHitBallId === null) {
      foul = true;
      foulMessage = `Foul! Must hit the #${requiredLowest} ball first — Ball in Hand.`;
    } else if (sim.firstHitBallId !== requiredLowest) {
      foul = true;
      foulMessage = `Foul! Hit #${sim.firstHitBallId} instead of lowest ball #${requiredLowest} — Ball in Hand.`;
    } else if (pottedObjects.length === 0 && !sim.railHitAfterContact) {
      foul = true;
      foulMessage = "Foul! No rail contacted after hit — Ball in Hand.";
    }

    if (pottedNine && !foul) {
      winner = seat;
      winReason = wasBreak ? "nine_on_snap" : "nine_ball_win";
      nextPhase = "finished";
      callout = wasBreak
        ? "⚡ 9-BALL ON THE SNAP!! INSTANT VICTORY!"
        : "🟡 9-BALL LEGALLY POCKETED!! MATCH WON!";
    } else {
      // If 9-ball was pocketed on a foul, official WPA rule: re-spot the 9-ball on the foot spot!
      if (pottedNine && foul) {
        const nine = nextBalls.find((b) => b.id === 9)!;
        const spot = findOpenSpot(FOOT_SPOT.x, FOOT_SPOT.y, nextBalls, "nine_ball", 9);
        nine.potted = false;
        nine.x = spot.x;
        nine.y = spot.y;
      }
      if (scratched) {
        const cueB = nextBalls.find((b) => b.id === 0)!;
        const spot = findOpenSpot(HEAD_SPOT.x, HEAD_SPOT.y, nextBalls, "nine_ball", 0);
        cueB.potted = false;
        cueB.x = spot.x;
        cueB.y = spot.y;
      }

      if (foul) {
        nextTurn = opp;
        nextBallInHand = true;
        callout = foulMessage ?? "Foul — Opponent gets Ball in Hand!";
      } else if (pottedObjects.length > 0) {
        nextTurn = seat;
        const nextLow = getLowestRemainingBallId(nextBalls);
        callout = `🔥 Legal pot! Next lowest target: #${nextLow ?? 9} — shoot again!`;
      } else {
        nextTurn = opp;
        const nextLow = getLowestRemainingBallId(nextBalls);
        callout = `Safe! Next lowest target: #${nextLow ?? 9}.`;
      }
    }

    // Score tracks total balls potted by each player in 9-ball
    if (!foul && pottedObjects.length > 0) {
      if (seat === "p1") p1Score += pottedObjects.length;
      else p2Score += pottedObjects.length;
    }
  }

  // =========================================================================
  // REFEREE 3: OFFICIAL WPBSA SNOOKER (15 REDS + 6 COLORS!)
  // =========================================================================
  else if (state.variant === "snooker") {
    const curTarget = state.snookerTarget ?? "red";
    const scratched = sim.pocketedBallIds.includes(0);
    const pottedReds = sim.pocketedBallIds.filter((id) => id >= 8);
    const pottedColors = sim.pocketedBallIds.filter((id) => id >= 2 && id <= 7);
    const redsRemainingBefore = state.balls.some((b) => !b.potted && b.id >= 8);
    const redsRemainingAfter = nextBalls.some((b) => !b.potted && b.id >= 8);
    const isEndgameColor = curTarget !== "red" && curTarget !== "color";

    // Compute foul & official WPBSA penalty points (4 to 7!)
    let foulPenalty = 4;
    const raisePenalty = (ballId: number) => {
      foulPenalty = Math.max(foulPenalty, getSnookerBallPoints(ballId));
    };

    if (scratched) {
      foul = true;
      foulMessage = "In-Off (Scratch)! Cue ball pocketed — Opponent gets penalty & Ball in the D!";
    } else if (sim.firstHitBallId === null) {
      foul = true;
      foulMessage = `Foul (Miss)! Failed to strike ${curTarget.toUpperCase()}.`;
    } else if (!legalTargetsBefore.includes(sim.firstHitBallId)) {
      foul = true;
      raisePenalty(sim.firstHitBallId);
      foulMessage = `Foul! Hit ${getSnookerBallName(sim.firstHitBallId)} instead of ${curTarget.toUpperCase()}.`;
    }

    // Check illegally potted balls
    if (curTarget === "red" && pottedColors.length > 0) {
      foul = true;
      for (const cid of pottedColors) raisePenalty(cid);
      foulMessage = `Foul! Potted ${getSnookerBallName(pottedColors[0]!)} while on Reds.`;
    } else if (curTarget === "color") {
      if (pottedReds.length > 0) {
        foul = true;
        foulMessage = "Foul! Potted a Red while shooting for a Color.";
      } else if (pottedColors.length > 1) {
        foul = true;
        for (const cid of pottedColors) raisePenalty(cid);
        foulMessage = "Foul! Potted multiple colors on one shot.";
      } else if (pottedColors.length === 1 && sim.firstHitBallId !== pottedColors[0]) {
        foul = true;
        raisePenalty(pottedColors[0]!);
        foulMessage = `Foul! Potted ${getSnookerBallName(pottedColors[0]!)} instead of nominated ball.`;
      }
    } else if (isEndgameColor) {
      const reqId = legalTargetsBefore[0];
      if (reqId) raisePenalty(reqId);
      const illegalPots = sim.pocketedBallIds.filter((id) => id !== 0 && id !== reqId);
      if (illegalPots.length > 0) {
        foul = true;
        for (const pid of illegalPots) raisePenalty(pid);
        foulMessage = `Foul! Potted ${getSnookerBallName(illegalPots[0]!)} instead of ${curTarget.toUpperCase()}.`;
      }
    }

    if (foul) {
      // Re-spot any pocketed colors (reds NEVER re-spot in Snooker!)
      for (const cid of pottedColors) {
        const cb = nextBalls.find((b) => b.id === cid);
        if (cb) respotSnookerColor(cb, nextBalls);
      }
      if (scratched) {
        const cueB = nextBalls.find((b) => b.id === 0)!;
        const openD = findOpenSpot(SNOOKER_BAULK_X - 36, TABLE_H / 2 + 38, nextBalls, "snooker", 0);
        cueB.potted = false;
        cueB.x = Math.min(SNOOKER_BAULK_X - 4, openD.x);
        cueB.y = openD.y;
        nextBallInHand = true;
        nextKitchenOnly = true;
      }

      if (opp === "p1") p1Score += foulPenalty;
      else p2Score += foulPenalty;
      currentBreak = 0;
      nextTurn = opp;
      snookerTarget = redsRemainingAfter
        ? "red"
        : (getNextSnookerEndgameTarget(nextBalls) ?? "black");
      callout = `⚠️ FOUL (+${foulPenalty} pts to opponent)! ${foulMessage ?? ""}`;
    } else {
      // Legal shot! Check if player scored
      let scoredPts = 0;
      if (curTarget === "red" && pottedReds.length > 0) {
        scoredPts = pottedReds.length;
        snookerTarget = "color";
      } else if (curTarget === "color" && pottedColors.length === 1) {
        const cid = pottedColors[0]!;
        scoredPts = getSnookerBallPoints(cid);
        // Official WPBSA: color potted during Red/Color cycle ALWAYS re-spots!
        const cb = nextBalls.find((b) => b.id === cid);
        if (cb) respotSnookerColor(cb, nextBalls);
        snookerTarget = redsRemainingAfter
          ? "red"
          : (getNextSnookerEndgameTarget(nextBalls) ?? "yellow");
      } else if (isEndgameColor && pottedColors.length === 1) {
        const cid = pottedColors[0]!;
        scoredPts = getSnookerBallPoints(cid);
        // Endgame colors stay down!
        const nextCol = getNextSnookerEndgameTarget(nextBalls);
        if (nextCol) {
          snookerTarget = nextCol;
        } else {
          // Black (7) potted — frame complete unless scores are tied (Re-Spotted Black!)
          if (seat === "p1") p1Score += scoredPts;
          else p2Score += scoredPts;
          currentBreak += scoredPts;
          if (seat === "p1") p1HighBreak = Math.max(p1HighBreak, currentBreak);
          else p2HighBreak = Math.max(p2HighBreak, currentBreak);

          if (p1Score === p2Score) {
            const blackB = nextBalls.find((b) => b.id === 7)!;
            respotSnookerColor(blackB, nextBalls);
            const cueB = nextBalls.find((b) => b.id === 0)!;
            cueB.potted = false;
            cueB.x = SNOOKER_BAULK_X - 36;
            cueB.y = TABLE_H / 2;
            nextBallInHand = true;
            nextKitchenOnly = true;
            nextTurn = opp;
            currentBreak = 0;
            snookerTarget = "black";
            callout = "⚡ FRAME TIED! RE-SPOTTED BLACK SUDDEN DEATH!";
          } else {
            winner = p1Score > p2Score ? "p1" : "p2";
            winReason = "snooker_frame_win";
            nextPhase = "finished";
            callout = `🏆 FRAME WON ${Math.max(p1Score, p2Score)}–${Math.min(p1Score, p2Score)}! (Break ${currentBreak})`;
          }
          scoredPts = -1; // handled above
        }
      }

      if (scoredPts > 0) {
        if (seat === "p1") p1Score += scoredPts;
        else p2Score += scoredPts;
        currentBreak += scoredPts;
        if (seat === "p1") p1HighBreak = Math.max(p1HighBreak, currentBreak);
        else p2HighBreak = Math.max(p2HighBreak, currentBreak);
        nextTurn = seat;
        callout =
          curTarget === "red"
            ? `🔴 +${scoredPts} Red! Break ${currentBreak} — Now nominate any COLOR (2–7)!`
            : `🎯 +${scoredPts} ${getSnookerBallName(pottedColors[0]!)}! Break ${currentBreak} — Next: ${snookerTarget?.toUpperCase()}!`;
      } else if (scoredPts === 0) {
        // Legal safety / miss — turn passes
        currentBreak = 0;
        nextTurn = opp;
        snookerTarget = redsRemainingAfter
          ? "red"
          : (getNextSnookerEndgameTarget(nextBalls) ?? "black");
        callout =
          !redsRemainingBefore && !redsRemainingAfter
            ? `Safety! Opponent on ${snookerTarget.toUpperCase()}.`
            : `No pot — Opponent on ${snookerTarget.toUpperCase()}.`;
      }
    }
  }

  // =========================================================================
  // REFEREE 4: IPC RUSSIAN BILLIARDS (FREE PYRAMID — FIRST TO 8 WINS!)
  // =========================================================================
  else {
    const pottedAny = sim.pocketedBallIds;
    const cuePotted = pottedAny.includes(cueBallId);
    const otherPotted = pottedAny.filter((id) => id !== cueBallId);

    // Legal hit: chosen cue ball MUST contact another ball first!
    // In Free Pyramid, pocketing YOUR cue ball off another ball ("Svoyak" / carom!) IS LEGAL & SCORES +1!
    if (sim.firstHitBallId === null) {
      foul = true;
      foulMessage = cuePotted
        ? "Foul! Direct scratch without hitting another ball — Opponent gets +1 penalty ball!"
        : "Foul! Missed all balls — Opponent gets +1 penalty ball!";
    } else if (pottedAny.length === 0 && !sim.railHitAfterContact) {
      foul = true;
      foulMessage = "Foul! No rail contacted after hit — Opponent gets +1 penalty ball!";
    }

    if (foul) {
      // Official Free Pyramid penalty: re-spot any illegally potted ball, and award opponent +1 point!
      for (const pid of pottedAny) {
        const b = nextBalls.find((x) => x.id === pid);
        if (b) {
          const spot = findOpenSpot(FOOT_SPOT.x, FOOT_SPOT.y, nextBalls, "pyramid", pid);
          b.potted = false;
          b.x = spot.x;
          b.y = spot.y;
        }
      }
      if (opp === "p1") p1Score += 1;
      else p2Score += 1;

      if (p1Score >= 8 || p2Score >= 8) {
        winner = p1Score >= 8 ? "p1" : "p2";
        winReason = "pyramid_8_balls";
        nextPhase = "finished";
        callout = "⚪ 8 BALLS SCORED BY PENALTY! RUSSIAN PYRAMID WON!";
      } else {
        nextTurn = opp;
        callout = foulMessage ?? "Pyramid Foul! +1 Penalty Point to Opponent!";
      }
    } else if (pottedAny.length > 0) {
      // Every legally pocketed ball (object ball OR Svoyak cue ball!) scores +1 point!
      const pts = pottedAny.length;
      if (seat === "p1") p1Score += pts;
      else p2Score += pts;

      if (p1Score >= 8 || p2Score >= 8) {
        winner = p1Score >= 8 ? "p1" : "p2";
        winReason = "pyramid_8_balls";
        nextPhase = "finished";
        callout = cuePotted
          ? "⚪🏆 WINNING SVOYAK (8/8)!! RUSSIAN PYRAMID CHAMPION!"
          : "⚪🏆 8 BALLS POCKETED!! RUSSIAN PYRAMID CHAMPION!";
      } else {
        nextTurn = seat;
        callout =
          cuePotted && otherPotted.length === 0
            ? `🔥 SVOYAK! (+${pts}) Choose any ball & shoot again!`
            : `🔥 Scored +${pts} ball${pts > 1 ? "s" : ""}! (${seat === "p1" ? p1Score : p2Score}/8) — shoot again!`;
      }
    } else {
      nextTurn = opp;
      callout = "No pot — Opponent chooses any ball as cue ball!";
    }

    // In Free Pyramid, ensure activeCueBallId points to an unpotted ball (prefer crimson 0 if still on table)
    const remaining = nextBalls.filter((b) => !b.potted);
    if (remaining.length > 0) {
      const keepCur = remaining.find((b) => b.id === cueBallId);
      const redBall = remaining.find((b) => b.id === 0);
      nextActiveCueBallId = (keepCur ?? redBall ?? remaining[0]!).id;
    }
  }

  return {
    ...state,
    balls: nextBalls,
    turn: nextTurn,
    activeCueBallId: state.variant === "pyramid" ? nextActiveCueBallId : 0,
    phase: nextPhase,
    ballInHand: nextPhase === "finished" ? false : nextBallInHand,
    ballInHandKitchenOnly: nextPhase === "finished" ? false : nextKitchenOnly,
    p1Group,
    p2Group,
    p1Score,
    p2Score,
    ...(state.variant === "snooker"
      ? { snookerTarget, currentBreak, p1HighBreak, p2HighBreak }
      : {}),
    shotCount: shotNumber,
    foulMessage: foul ? foulMessage : null,
    lastCallout: callout,
    lastShot: {
      shotNumber,
      shooter: seat,
      cueBallId,
      angle: shotInput.angle,
      power: shotInput.power,
      spinX: shotInput.spinX ?? 0,
      spinY: shotInput.spinY ?? 0,
      keyframes: sim.keyframes,
      audioEvents: sim.audioEvents,
      durationSec: sim.durationSec,
      pocketedBallIds: sim.pocketedBallIds,
      foul,
      callout,
    },
    winner,
    winReason,
  };
}

/** Checks if a straight line segment (ax,ay)->(bx,by) is blocked by another ball */
function isLineBlocked(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  balls: readonly BilliardsBall[],
  ignoreIds: ReadonlySet<number>,
  ballR: number,
): boolean {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1) return false;
  const clearR = ballR * 1.92;
  const clearSq = clearR * clearR;

  for (const b of balls) {
    if (b.potted || ignoreIds.has(b.id)) continue;
    const t = Math.max(0, Math.min(1, ((b.x - ax) * vx + (b.y - ay) * vy) / lenSq));
    const px = ax + vx * t;
    const py = ay + vy * t;
    const dSq = (b.x - px) * (b.x - px) + (b.y - py) * (b.y - py);
    if (dSq < clearSq) return true;
  }
  return false;
}

/**
 * Smart 3-Tier Billiards AI Bot:
 * Evaluates cut-shot geometry to every pocket, checks obstacle clearance, picks best cue ball in
 * Russian Free Pyramid, places smart Ball-in-Hand, and adds difficulty-calibrated realism!
 */
export function computeBilliardsBotShot(
  state: BilliardsGameState,
  profile: BilliardsBotProfile,
  rng: () => number = Math.random,
): {
  placeCue?: { x: number; y: number };
  cueBallId: number;
  angle: number;
  power: number;
  spinX: number;
  spinY: number;
} {
  const r = getBallRadius(state.variant);
  const jitterRad = profile === "guru" ? 0.011 : profile === "professional" ? 0.032 : 0.072;

  // 1. Opening Break Shot!
  if (state.phase === "break") {
    const cue = state.balls.find((b) => b.id === 0)!;
    if (state.variant === "snooker") {
      // Classic controlled Snooker safety break glancing the outer red pack!
      const outerRed = state.balls.find((b) => b.id === 18 && !b.potted) ??
        state.balls.find((b) => b.id >= 8 && !b.potted) ?? { x: 760, y: 280 };
      const baseAngle = Math.atan2(outerRed.y - cue.y, outerRed.x - cue.x);
      return {
        cueBallId: 0,
        angle: baseAngle + (rng() - 0.5) * 0.03,
        power: 0.64 + rng() * 0.08,
        spinX: 0.15,
        spinY: -0.1,
      };
    }
    const apex = state.balls.find((b) => b.id !== 0 && !b.potted) ?? {
      x: FOOT_SPOT.x,
      y: FOOT_SPOT.y,
    };
    const baseAngle = Math.atan2(apex.y - cue.y, apex.x - cue.x);
    return {
      cueBallId: 0,
      angle: baseAngle + (rng() - 0.5) * 0.04,
      power: 0.94 + rng() * 0.06,
      spinX: 0,
      spinY: 0.2,
    };
  }

  // Candidate cue balls (0 for 8-ball & 9-ball; up to 8 closest unpotted balls for Free Pyramid!)
  const candidateCues =
    state.variant === "pyramid"
      ? state.balls.filter((b) => !b.potted).slice(0, 10)
      : state.balls.filter((b) => b.id === state.activeCueBallId && !b.potted);

  // If Ball in Hand (8-ball / 9-ball): find best target + pocket and place cue ball behind ghost ball!
  let placeCue: { x: number; y: number } | undefined;
  let workingBalls = state.balls;

  if (state.ballInHand && state.variant !== "pyramid") {
    const targets = getLegalTargetBallIds(state);
    let bestSetup: { x: number; y: number; score: number } | null = null;
    for (const tid of targets) {
      const tb = state.balls.find((b) => b.id === tid && !b.potted);
      if (!tb) continue;
      for (const pkt of TABLE_POCKETS) {
        const pdx = pkt.x - tb.x;
        const pdy = pkt.y - tb.y;
        const pDist = Math.hypot(pdx, pdy);
        if (pDist < 20) continue;
        const nx = pdx / pDist;
        const ny = pdy / pDist;
        if (isLineBlocked(tb.x, tb.y, pkt.x, pkt.y, state.balls, new Set([0, tid]), r)) continue;
        // Place cue ball straight behind the object ball at ideal medium distance!
        const cx = tb.x - nx * 135;
        const cy = tb.y - ny * 135;
        if (
          isCuePlacementLegal(cx, cy, state.balls, 0, state.variant, state.ballInHandKitchenOnly)
        ) {
          const score = 1000 - pDist;
          if (!bestSetup || score > bestSetup.score) {
            bestSetup = { x: cx, y: cy, score };
          }
        }
      }
    }
    if (bestSetup) {
      placeCue = { x: Math.round(bestSetup.x * 10) / 10, y: Math.round(bestSetup.y * 10) / 10 };
      workingBalls = state.balls.map((b) =>
        b.id === 0 ? { ...b, x: placeCue!.x, y: placeCue!.y, potted: false } : b,
      );
    }
  }

  let bestShot: {
    cueBallId: number;
    angle: number;
    power: number;
    score: number;
  } | null = null;

  const workingState = { ...state, balls: workingBalls };

  for (const cue of candidateCues) {
    const cuePos = workingBalls.find((b) => b.id === cue.id)!;
    const legalTargets = getLegalTargetBallIds({ ...workingState, activeCueBallId: cue.id });

    for (const tid of legalTargets) {
      const tb = workingBalls.find((b) => b.id === tid && !b.potted);
      if (!tb) continue;

      for (const pkt of TABLE_POCKETS) {
        const pdx = pkt.x - tb.x;
        const pdy = pkt.y - tb.y;
        const pDist = Math.hypot(pdx, pdy);
        if (pDist < 10) continue;
        const pnx = pdx / pDist;
        const pny = pdy / pDist;

        // Ghost ball impact point
        const gx = tb.x - pnx * (r * 2);
        const gy = tb.y - pny * (r * 2);
        const cdx = gx - cuePos.x;
        const cdy = gy - cuePos.y;
        const cDist = Math.hypot(cdx, cdy);
        if (cDist < 4) continue;
        const cnx = cdx / cDist;
        const cny = cdy / cDist;

        // Cut angle alignment (cos = 1 is straight-in, <= 0.25 is too thin)
        const align = cnx * pnx + cny * pny;
        if (align < 0.28) continue;

        const ignore = new Set<number>([cue.id, tid]);
        const blockedCue = isLineBlocked(cuePos.x, cuePos.y, gx, gy, workingBalls, ignore, r);
        const blockedObj = isLineBlocked(tb.x, tb.y, pkt.x, pkt.y, workingBalls, ignore, r);
        if (blockedCue || blockedObj) continue;

        const valueBonus =
          state.variant === "snooker" && state.snookerTarget === "color"
            ? getSnookerBallPoints(tid) * 42
            : 0;
        const score =
          align * 600 - cDist * 0.45 - pDist * 0.5 + (pkt.isCorner ? 30 : 0) + valueBonus;
        if (!bestShot || score > bestShot.score) {
          const power = Math.max(0.32, Math.min(0.86, (cDist + pDist) / 1150 + 0.22));
          bestShot = {
            cueBallId: cue.id,
            angle: Math.atan2(cdy, cdx),
            power,
            score,
          };
        }
      }
    }
  }

  // Fallback: direct hit at nearest legal ball if no clean pot exists (avoids fouls!)
  if (!bestShot) {
    const cue = candidateCues[0] ?? workingBalls.find((b) => !b.potted)!;
    const targets = getLegalTargetBallIds({ ...workingState, activeCueBallId: cue.id });
    const fallbackTarget =
      workingBalls.find((b) => targets.includes(b.id) && !b.potted) ??
      workingBalls.find((b) => b.id !== cue.id && !b.potted);

    const ang = fallbackTarget ? Math.atan2(fallbackTarget.y - cue.y, fallbackTarget.x - cue.x) : 0;
    return {
      placeCue,
      cueBallId: cue.id,
      angle: ang + (rng() - 0.5) * jitterRad * 1.4,
      power: 0.58 + rng() * 0.16,
      spinX: 0,
      spinY: 0,
    };
  }

  return {
    placeCue,
    cueBallId: bestShot.cueBallId,
    angle: bestShot.angle + (rng() - 0.5) * 2 * jitterRad,
    power: Math.max(0.2, Math.min(0.95, bestShot.power + (rng() - 0.5) * 0.08)),
    spinX: 0,
    spinY: profile === "guru" ? 0.18 : 0,
  };
}

/** Standard K=32 ELO update */
export function calculateBilliardsEloUpdate(
  winnerElo: number,
  loserElo: number,
): { winnerNewElo: number; loserNewElo: number; delta: number } {
  const expectedWinner = 1 / (1 + 10 ** ((loserElo - winnerElo) / 400));
  const delta = Math.max(8, Math.round(32 * (1 - expectedWinner)));
  return {
    winnerNewElo: winnerElo + delta,
    loserNewElo: Math.max(600, loserElo - delta),
    delta,
  };
}

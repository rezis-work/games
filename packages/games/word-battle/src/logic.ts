import {
  WORD_BANK,
  type WordBattleCategory,
  type WordBattleDifficulty,
  type WordBattleLang,
  type WordEntry,
  countVowels,
  getDailyWordEntry,
  getUtcDateKey,
  hashString,
  normalizeWord,
  pickRandomWordEntry,
  splitChars,
  validateGuessWord,
} from "./words.js";

export type WordBattleMode =
  | "classic"
  | "head_to_head"
  | "speed"
  | "hint_battle"
  | "daily"
  | "survival"
  | "team"
  | "sudden_death";

export type BotDifficulty = "easy" | "medium" | "hard";

export type TileStatus = "correct" | "present" | "absent";

export type HintType =
  | "first_letter"
  | "last_letter"
  | "random_letter"
  | "category"
  | "definition"
  | "vowel_count";

export type TeamSide = "A" | "B";

export interface WordBattleSettings {
  readonly mode: WordBattleMode;
  readonly language: WordBattleLang;
  readonly difficulty: WordBattleDifficulty;
  readonly category: WordBattleCategory;
  readonly wordLength: number; // 4..7, default 5
  readonly maxAttempts: number; // 1..8, default 6 (1 in sudden_death)
  readonly roundDurationSec: number; // 30..300, default 120 (30 in speed)
  readonly hintsPerPlayer: number; // 0..6, default 2 (4 in hint_battle)
  readonly maxPlayers: number; // 1..8, default 4 (2 in head_to_head)
  readonly totalRounds: number; // 1..5, default 1 (3 in head_to_head & team, 99 in survival)
}

export interface GuessRecord {
  readonly word: string;
  readonly tiles: readonly TileStatus[];
  readonly submittedAtMs: number;
  readonly attemptIndex: number; // 1-based
}

export interface RevealedHint {
  readonly type: HintType;
  readonly label: string;
  readonly value: string;
  readonly position?: number;
  readonly letter?: string;
  readonly paidWithCoins?: boolean;
}

export interface PlayerRoundState {
  readonly guesses: readonly GuessRecord[];
  readonly solved: boolean;
  readonly eliminated: boolean;
  readonly solveAttempt: number | null;
  readonly solveTimeMs: number | null;
  readonly remainingSecOnSolve: number;
  readonly hintsUsed: number;
  readonly freeHintsUsed: number;
  readonly coinHintsUsed: number;
  readonly hints: readonly RevealedHint[];
  readonly roundScore: number;
  readonly basePoints: number;
  readonly timeBonus: number;
  readonly hintPenalty: number;
}

export interface WordBattlePlayer {
  readonly id: string;
  readonly username: string;
  readonly isBot: boolean;
  readonly botDifficulty?: BotDifficulty;
  readonly team?: TeamSide;
  readonly totalScore: number;
  readonly roundsWon: number;
  readonly survivalStreak: number;
  readonly survivalAlive: boolean;
  readonly totalRemainingSec: number;
  readonly fastestSolveMs: number | null;
  readonly round: PlayerRoundState;
  readonly nextBotGuessAtMs?: number;
}

export interface RoundHistoryEntry {
  readonly roundNumber: number;
  readonly secretWord: string;
  readonly category: string;
  readonly definition: string;
  readonly isTiebreaker: boolean;
  readonly winnerId: string | null;
  readonly winnerTeam: TeamSide | null;
  readonly results: readonly {
    readonly playerId: string;
    readonly username: string;
    readonly solved: boolean;
    readonly attempts: number;
    readonly solveTimeMs: number | null;
    readonly roundScore: number;
  }[];
}

export interface WordBattleState {
  readonly settings: WordBattleSettings;
  readonly phase: "lobby" | "playing" | "round_over" | "finished";
  readonly roundNumber: number;
  readonly isTiebreaker: boolean;
  readonly secretWord: string;
  readonly wordCategory: Exclude<WordBattleCategory, "all">;
  readonly wordDifficulty: WordBattleDifficulty;
  readonly wordDefinition: string;
  readonly usedWords: readonly string[];
  readonly roundStartedAtMs: number;
  readonly roundEndsAtMs: number;
  readonly players: readonly WordBattlePlayer[];
  readonly teamScores: { readonly A: number; readonly B: number };
  readonly roundWinnerId: string | null;
  readonly roundWinnerTeam: TeamSide | null;
  readonly matchWinnerId: string | null;
  readonly matchWinnerTeam: TeamSide | null;
  readonly winReason: string | null;
  readonly roundHistory: readonly RoundHistoryEntry[];
  readonly dailyDateKey?: string;
  readonly seq: number;
}

// ── Public (Cheat-Proof) View Types ─────────────────────────────────────────

export interface PublicGuessRecord {
  /** Visible for self or after round ends; hidden ("") for opponents mid-round */
  readonly word: string;
  readonly tiles: readonly TileStatus[];
  readonly attemptIndex: number;
}

export interface PublicPlayerView {
  readonly id: string;
  readonly username: string;
  readonly isBot: boolean;
  readonly botDifficulty?: BotDifficulty;
  readonly team?: TeamSide;
  readonly totalScore: number;
  readonly roundsWon: number;
  readonly survivalStreak: number;
  readonly survivalAlive: boolean;
  readonly solved: boolean;
  readonly eliminated: boolean;
  readonly solveAttempt: number | null;
  readonly solveTimeMs: number | null;
  readonly hintsUsed: number;
  readonly freeHintsUsed: number;
  readonly coinHintsUsed: number;
  readonly hints: readonly RevealedHint[];
  readonly roundScore: number;
  readonly basePoints: number;
  readonly timeBonus: number;
  readonly hintPenalty: number;
  readonly guesses: readonly PublicGuessRecord[];
}

export interface PublicWordBattleState {
  readonly settings: WordBattleSettings;
  readonly phase: "lobby" | "playing" | "round_over" | "finished";
  readonly roundNumber: number;
  readonly isTiebreaker: boolean;
  /** Only populated once viewer finished the round or round/match is over! */
  readonly secretWord: string | null;
  readonly wordCategory: string | null;
  readonly wordDefinition: string | null;
  readonly roundStartedAtMs: number;
  readonly roundEndsAtMs: number;
  readonly serverNowMs: number;
  readonly players: readonly PublicPlayerView[];
  readonly teamScores: { readonly A: number; readonly B: number };
  readonly roundWinnerId: string | null;
  readonly roundWinnerTeam: TeamSide | null;
  readonly matchWinnerId: string | null;
  readonly matchWinnerTeam: TeamSide | null;
  readonly winReason: string | null;
  readonly roundHistory: readonly RoundHistoryEntry[];
  readonly dailyDateKey?: string;
  readonly seq: number;
}

// ── Constants & Mode Defaults ───────────────────────────────────────────────

export const ATTEMPT_BASE_POINTS: readonly number[] = [100, 80, 60, 40, 25, 10];
export const HINT_PENALTY_POINTS = 10;
export const MAX_TIME_BONUS_POINTS = 20;
export const COIN_HINT_COST_MINOR = 250; // $2.50 virtual coins for an extra clue

export const MODE_DESCRIPTIONS: Record<
  WordBattleMode,
  { readonly name: string; readonly short: string; readonly icon: string }
> = {
  classic: {
    name: "Classic Battle",
    short: "First player to crack the 5-letter secret word wins!",
    icon: "⚔️",
  },
  head_to_head: {
    name: "Head-to-Head",
    short: "1v1 multi-round duel (Best of 3) with Sudden Death tiebreakers.",
    icon: "🥊",
  },
  speed: {
    name: "Speed Round",
    short: "High-voltage 30-second sprint — fastest solver takes the crown!",
    icon: "⚡",
  },
  hint_battle: {
    name: "Hint Battle",
    short: "4 tactical clues per player — spend hints smartly (-10 pts each).",
    icon: "💡",
  },
  daily: {
    name: "Daily Challenge",
    short: "Everyone worldwide guesses the exact same daily word!",
    icon: "📅",
  },
  survival: {
    name: "Survival Mode",
    short: "Endless escalating streak — keep solving until you miss!",
    icon: "🔥",
  },
  team: {
    name: "Team Battle",
    short: "Team Cyan vs Team Gold — combine your scores across 3 rounds!",
    icon: "🛡️",
  },
  sudden_death: {
    name: "Sudden Death",
    short: "One wrong guess eliminates you! High stakes, pure precision.",
    icon: "💀",
  },
};

export function resolveModeDefaults(
  mode: WordBattleMode,
  overrides?: Partial<WordBattleSettings>,
): WordBattleSettings {
  const base: WordBattleSettings = {
    mode,
    language: overrides?.language ?? "en",
    difficulty: overrides?.difficulty ?? "medium",
    category: overrides?.category ?? "all",
    wordLength: clampInt(overrides?.wordLength ?? 5, 4, 7),
    maxAttempts: clampInt(overrides?.maxAttempts ?? 6, 1, 8),
    roundDurationSec: clampInt(overrides?.roundDurationSec ?? 120, 30, 300),
    hintsPerPlayer: clampInt(overrides?.hintsPerPlayer ?? 2, 0, 6),
    maxPlayers: clampInt(overrides?.maxPlayers ?? 4, 1, 8),
    totalRounds: clampInt(overrides?.totalRounds ?? 1, 1, 5),
  };

  switch (mode) {
    case "head_to_head":
      return {
        ...base,
        maxPlayers: 2,
        totalRounds: clampInt(overrides?.totalRounds ?? 3, 2, 5),
      };
    case "speed":
      return {
        ...base,
        roundDurationSec: 30,
      };
    case "hint_battle":
      return {
        ...base,
        hintsPerPlayer: clampInt(overrides?.hintsPerPlayer ?? 4, 2, 6),
      };
    case "daily":
      return {
        ...base,
        wordLength: 5,
        maxAttempts: 6,
        roundDurationSec: 180,
        hintsPerPlayer: 2,
        maxPlayers: 1,
        totalRounds: 1,
        category: "all",
      };
    case "survival":
      return {
        ...base,
        totalRounds: 99,
        hintsPerPlayer: clampInt(overrides?.hintsPerPlayer ?? 2, 0, 6),
      };
    case "team":
      return {
        ...base,
        maxPlayers: clampInt(overrides?.maxPlayers ?? 4, 2, 8),
        totalRounds: clampInt(overrides?.totalRounds ?? 3, 1, 5),
      };
    case "sudden_death":
      return {
        ...base,
        maxAttempts: 1,
        hintsPerPlayer: clampInt(overrides?.hintsPerPlayer ?? 2, 0, 6),
      };
    default:
      return base;
  }
}

function clampInt(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

// ── Core Wordle Evaluation ──────────────────────────────────────────────────

/**
 * Standard duplicate-safe Wordle evaluation:
 * - Pass 1: exact position matches => "correct" (Green)
 * - Pass 2: remaining unmatched target letters => "present" (Yellow), otherwise "absent" (Gray)
 */
export function evaluateGuess(
  guessWord: string,
  secretWord: string,
  lang: WordBattleLang,
): TileStatus[] {
  const gChars = splitChars(normalizeWord(guessWord, lang));
  const sChars = splitChars(normalizeWord(secretWord, lang));
  const result: TileStatus[] = new Array<TileStatus>(gChars.length).fill("absent");
  const remaining = new Map<string, number>();

  for (let i = 0; i < sChars.length; i++) {
    if (gChars[i] === sChars[i]) {
      result[i] = "correct";
    } else {
      const ch = sChars[i]!;
      remaining.set(ch, (remaining.get(ch) ?? 0) + 1);
    }
  }

  for (let i = 0; i < gChars.length; i++) {
    if (result[i] === "correct") continue;
    const ch = gChars[i]!;
    const count = remaining.get(ch) ?? 0;
    if (count > 0) {
      result[i] = "present";
      remaining.set(ch, count - 1);
    }
  }

  return result;
}

export function getAttemptBasePoints(attemptIndex: number): number {
  if (attemptIndex <= 0) return 0;
  if (attemptIndex <= ATTEMPT_BASE_POINTS.length) {
    return ATTEMPT_BASE_POINTS[attemptIndex - 1]!;
  }
  return 10;
}

export function computeSolvedScore(
  attemptIndex: number,
  remainingSec: number,
  roundDurationSec: number,
  hintsUsed: number,
): {
  basePoints: number;
  timeBonus: number;
  hintPenalty: number;
  roundScore: number;
} {
  const basePoints = getAttemptBasePoints(attemptIndex);
  const clampedRem = Math.max(0, Math.min(roundDurationSec, remainingSec));
  const timeBonus =
    roundDurationSec > 0 ? Math.round((clampedRem / roundDurationSec) * MAX_TIME_BONUS_POINTS) : 0;
  const hintPenalty = hintsUsed * HINT_PENALTY_POINTS;
  const roundScore = Math.max(0, basePoints + timeBonus - hintPenalty);
  return { basePoints, timeBonus, hintPenalty, roundScore };
}

export function computePartialScore(
  guesses: readonly GuessRecord[],
  hintsUsed: number,
): {
  basePoints: number;
  timeBonus: number;
  hintPenalty: number;
  roundScore: number;
} {
  let best = 0;
  for (const g of guesses) {
    let pts = 0;
    for (const tile of g.tiles) {
      if (tile === "correct") pts += 4;
      else if (tile === "present") pts += 1;
    }
    if (pts > best) best = pts;
  }
  const hintPenalty = hintsUsed * HINT_PENALTY_POINTS;
  return {
    basePoints: best,
    timeBonus: 0,
    hintPenalty,
    roundScore: Math.max(0, best - hintPenalty),
  };
}

// ── State Creation & Round Lifecycle ────────────────────────────────────────

export function createEmptyRoundState(): PlayerRoundState {
  return {
    guesses: [],
    solved: false,
    eliminated: false,
    solveAttempt: null,
    solveTimeMs: null,
    remainingSecOnSolve: 0,
    hintsUsed: 0,
    freeHintsUsed: 0,
    coinHintsUsed: 0,
    hints: [],
    roundScore: 0,
    basePoints: 0,
    timeBonus: 0,
    hintPenalty: 0,
  };
}

export function createLobbyState(
  settings: WordBattleSettings,
  host: { id: string; username: string },
  extraPlayers: readonly {
    id: string;
    username: string;
    isBot: boolean;
    botDifficulty?: BotDifficulty;
    team?: TeamSide;
  }[] = [],
): WordBattleState {
  const players: WordBattlePlayer[] = [
    {
      id: host.id,
      username: host.username,
      isBot: false,
      team: settings.mode === "team" ? "A" : undefined,
      totalScore: 0,
      roundsWon: 0,
      survivalStreak: 0,
      survivalAlive: true,
      totalRemainingSec: 0,
      fastestSolveMs: null,
      round: createEmptyRoundState(),
    },
  ];

  for (let i = 0; i < extraPlayers.length; i++) {
    const p = extraPlayers[i]!;
    if (players.some((existing) => existing.id === p.id)) continue;
    const autoTeam: TeamSide | undefined =
      settings.mode === "team" ? (p.team ?? (players.length % 2 === 1 ? "B" : "A")) : undefined;
    players.push({
      id: p.id,
      username: p.username,
      isBot: p.isBot,
      botDifficulty: p.botDifficulty,
      team: autoTeam,
      totalScore: 0,
      roundsWon: 0,
      survivalStreak: 0,
      survivalAlive: true,
      totalRemainingSec: 0,
      fastestSolveMs: null,
      round: createEmptyRoundState(),
    });
  }

  return {
    settings,
    phase: "lobby",
    roundNumber: 0,
    isTiebreaker: false,
    secretWord: "",
    wordCategory: "general",
    wordDifficulty: settings.difficulty,
    wordDefinition: "",
    usedWords: [],
    roundStartedAtMs: 0,
    roundEndsAtMs: 0,
    players,
    teamScores: { A: 0, B: 0 },
    roundWinnerId: null,
    roundWinnerTeam: null,
    matchWinnerId: null,
    matchWinnerTeam: null,
    winReason: null,
    roundHistory: [],
    dailyDateKey: settings.mode === "daily" ? getUtcDateKey() : undefined,
    seq: 1,
  };
}

function botIntervalMs(
  diff: BotDifficulty | undefined,
  roundDurationSec: number,
  seed: number,
): number {
  const speedScale = roundDurationSec <= 40 ? 0.52 : 1;
  const jitter = seed % 1800;
  if (diff === "hard") return Math.round((2800 + jitter) * speedScale);
  if (diff === "easy") return Math.round((7800 + jitter * 1.4) * speedScale);
  return Math.round((4800 + jitter * 1.2) * speedScale);
}

function selectWordForRound(state: WordBattleState, roundNumber: number, seed: number): WordEntry {
  const { settings } = state;
  if (settings.mode === "daily") {
    const dateKey = state.dailyDateKey ?? getUtcDateKey();
    return getDailyWordEntry(settings.language, dateKey);
  }

  // Survival escalates difficulty as streak climbs!
  let difficulty: WordBattleDifficulty = settings.difficulty;
  if (settings.mode === "survival") {
    if (roundNumber <= 2) difficulty = "easy";
    else if (roundNumber <= 4) difficulty = "medium";
    else if (roundNumber <= 6) difficulty = "hard";
    else difficulty = "expert";
  }

  return pickRandomWordEntry({
    lang: settings.language,
    length: settings.wordLength,
    category: settings.category,
    difficulty,
    excludeWords: new Set(state.usedWords),
    seed,
  });
}

export function startRound(
  state: WordBattleState,
  nowMs: number = Date.now(),
  options?: { isTiebreaker?: boolean; seed?: number },
): WordBattleState {
  const isTiebreaker = options?.isTiebreaker ?? false;
  const nextRoundNum = state.roundNumber + 1;
  const seed = options?.seed ?? hashString(`${nowMs}:${nextRoundNum}:${state.seq}`);
  const entry = selectWordForRound(state, nextRoundNum, seed);
  const durationMs = state.settings.roundDurationSec * 1000;

  const players = state.players.map((p, idx) => {
    const eliminated = state.settings.mode === "survival" && !p.survivalAlive;
    return {
      ...p,
      round: {
        ...createEmptyRoundState(),
        eliminated,
      },
      nextBotGuessAtMs:
        p.isBot && !eliminated
          ? nowMs +
            botIntervalMs(p.botDifficulty, state.settings.roundDurationSec, seed + idx * 313)
          : undefined,
    };
  });

  return {
    ...state,
    phase: "playing",
    roundNumber: nextRoundNum,
    isTiebreaker,
    secretWord: entry.word,
    wordCategory: entry.category,
    wordDifficulty: entry.difficulty,
    wordDefinition: entry.definition,
    usedWords: [...state.usedWords, entry.word],
    roundStartedAtMs: nowMs,
    roundEndsAtMs: nowMs + durationMs,
    players,
    roundWinnerId: null,
    roundWinnerTeam: null,
    seq: state.seq + 1,
  };
}

// ── Guess Submission ────────────────────────────────────────────────────────

export function submitGuess(
  state: WordBattleState,
  playerId: string,
  rawGuess: string,
  nowMs: number = Date.now(),
):
  | { ok: true; state: WordBattleState; tiles: TileStatus[]; solved: boolean }
  | { ok: false; error: string } {
  if (state.phase !== "playing") {
    return { ok: false, error: "Round is not currently active" };
  }

  if (nowMs > state.roundEndsAtMs + 500) {
    return { ok: false, error: "Time is up for this round" };
  }

  const pIdx = state.players.findIndex((p) => p.id === playerId);
  if (pIdx < 0) return { ok: false, error: "Player is not in this match" };

  const player = state.players[pIdx]!;
  if (player.round.solved) {
    return { ok: false, error: "You already cracked this word!" };
  }
  if (player.round.eliminated) {
    return { ok: false, error: "You have been eliminated this round" };
  }

  const maxAttempts = state.isTiebreaker ? 1 : state.settings.maxAttempts;
  if (player.round.guesses.length >= maxAttempts) {
    return { ok: false, error: "No attempts remaining" };
  }

  const validated = validateGuessWord(rawGuess, state.settings.language, state.settings.wordLength);
  if (!validated.ok) {
    return validated;
  }

  // Prevent submitting exact duplicate word by the same player in the same round
  if (player.round.guesses.some((g) => g.word === validated.word)) {
    return { ok: false, error: "You already guessed that word" };
  }

  const tiles = evaluateGuess(validated.word, state.secretWord, state.settings.language);
  const solved = tiles.every((t) => t === "correct");
  const attemptIndex = player.round.guesses.length + 1;
  const elapsedMs = Math.max(200, nowMs - state.roundStartedAtMs);
  const remainingSec = Math.max(0, (state.roundEndsAtMs - nowMs) / 1000);

  const newGuess: GuessRecord = {
    word: validated.word,
    tiles,
    submittedAtMs: nowMs,
    attemptIndex,
  };
  const nextGuesses = [...player.round.guesses, newGuess];

  let nextRound: PlayerRoundState;
  if (solved) {
    const scored = computeSolvedScore(
      attemptIndex,
      remainingSec,
      state.settings.roundDurationSec,
      player.round.hintsUsed,
    );
    nextRound = {
      ...player.round,
      guesses: nextGuesses,
      solved: true,
      solveAttempt: attemptIndex,
      solveTimeMs: elapsedMs,
      remainingSecOnSolve: remainingSec,
      ...scored,
    };
  } else {
    const isSuddenDeathElim = state.settings.mode === "sudden_death" || state.isTiebreaker;
    const outOfAttempts = nextGuesses.length >= maxAttempts;
    const partial = computePartialScore(nextGuesses, player.round.hintsUsed);
    nextRound = {
      ...player.round,
      guesses: nextGuesses,
      eliminated: isSuddenDeathElim || outOfAttempts,
      ...partial,
    };
  }

  const nextPlayers = state.players.map((p, idx) => {
    if (idx !== pIdx) return p;
    const nextFastest =
      solved && (p.fastestSolveMs === null || elapsedMs < p.fastestSolveMs)
        ? elapsedMs
        : p.fastestSolveMs;
    return {
      ...p,
      fastestSolveMs: nextFastest,
      round: nextRound,
      nextBotGuessAtMs:
        p.isBot && !nextRound.solved && !nextRound.eliminated
          ? nowMs +
            botIntervalMs(
              p.botDifficulty,
              state.settings.roundDurationSec,
              hashString(`${nowMs}:${p.id}:${attemptIndex}`),
            )
          : undefined,
    };
  });

  let nextState: WordBattleState = {
    ...state,
    players: nextPlayers,
    seq: state.seq + 1,
  };

  // Check if round should finalize immediately!
  const shouldEndImmediately = checkShouldFinalizeRound(nextState, solved);
  if (shouldEndImmediately) {
    nextState = finalizeRound(nextState);
  }

  return { ok: true, state: nextState, tiles, solved };
}

function checkShouldFinalizeRound(state: WordBattleState, justSolved: boolean): boolean {
  const { mode } = state.settings;

  // Classic Battle & Sudden Death & Tiebreaker: first player to solve immediately wins the round!
  if (justSolved && (mode === "classic" || mode === "sudden_death" || state.isTiebreaker)) {
    return true;
  }

  // Sudden Death: if only 1 player remains alive (and >1 players started), or everyone eliminated
  const activeRemaining = state.players.filter((p) => !p.round.solved && !p.round.eliminated);
  if (activeRemaining.length === 0) {
    return true;
  }

  // In Sudden Death with >= 2 players, if all others are eliminated and 1 player hasn't missed yet,
  // let them either finish or win on timeout — wait: if someone already solved we returned true above.
  // If nobody solved yet and only 1 alive in sudden_death, they win by elimination!
  if (
    (mode === "sudden_death" || state.isTiebreaker) &&
    state.players.length >= 2 &&
    activeRemaining.length === 1 &&
    state.players.every((p) => !p.round.solved)
  ) {
    return true;
  }

  return false;
}

// ── Hints System (All 6 Types) ──────────────────────────────────────────────

export function useHint(
  state: WordBattleState,
  playerId: string,
  hintType: HintType,
  options?: { allowCoinPurchase?: boolean },
):
  | { ok: true; state: WordBattleState; hint: RevealedHint; usedCoins: boolean }
  | { ok: false; error: string; requiresCoins?: boolean } {
  if (state.phase !== "playing") {
    return { ok: false, error: "Hints can only be used during an active round" };
  }

  const pIdx = state.players.findIndex((p) => p.id === playerId);
  if (pIdx < 0) return { ok: false, error: "Player not in match" };
  const player = state.players[pIdx]!;

  if (player.round.solved || player.round.eliminated) {
    return { ok: false, error: "You have already finished this round" };
  }

  // Prevent buying the exact same non-random hint twice
  if (hintType !== "random_letter" && player.round.hints.some((h) => h.type === hintType)) {
    return { ok: false, error: "You already unlocked this clue" };
  }

  const hasFreeHint = player.round.freeHintsUsed < state.settings.hintsPerPlayer;
  let usedCoins = false;
  if (!hasFreeHint) {
    if (!options?.allowCoinPurchase) {
      return {
        ok: false,
        error: "No free hints remaining — unlock an extra clue with virtual coins",
        requiresCoins: true,
      };
    }
    usedCoins = true;
  }

  const chars = splitChars(state.secretWord);
  let hint: RevealedHint;

  switch (hintType) {
    case "first_letter":
      hint = {
        type: "first_letter",
        label: "First Letter",
        value: `Starts with "${chars[0]}"`,
        position: 0,
        letter: chars[0],
        paidWithCoins: usedCoins,
      };
      break;
    case "last_letter":
      hint = {
        type: "last_letter",
        label: "Last Letter",
        value: `Ends with "${chars[chars.length - 1]}"`,
        position: chars.length - 1,
        letter: chars[chars.length - 1],
        paidWithCoins: usedCoins,
      };
      break;
    case "random_letter": {
      // Find positions not yet revealed via green tiles or prior letter hints
      const revealedPositions = new Set<number>();
      for (const h of player.round.hints) {
        if (h.position !== undefined) revealedPositions.add(h.position);
      }
      for (const g of player.round.guesses) {
        g.tiles.forEach((tile, idx) => {
          if (tile === "correct") revealedPositions.add(idx);
        });
      }
      const unrevealed: number[] = [];
      for (let i = 0; i < chars.length; i++) {
        if (!revealedPositions.has(i)) unrevealed.push(i);
      }
      if (unrevealed.length === 0) {
        return { ok: false, error: "All letters are already revealed!" };
      }
      const pickIdx =
        hashString(`${state.secretWord}:${player.id}:${player.round.hintsUsed}`) %
        unrevealed.length;
      const pos = unrevealed[pickIdx]!;
      hint = {
        type: "random_letter",
        label: `Letter #${pos + 1}`,
        value: `Position ${pos + 1} is "${chars[pos]}"`,
        position: pos,
        letter: chars[pos],
        paidWithCoins: usedCoins,
      };
      break;
    }
    case "category":
      hint = {
        type: "category",
        label: "Category",
        value: state.wordCategory.charAt(0).toUpperCase() + state.wordCategory.slice(1),
        paidWithCoins: usedCoins,
      };
      break;
    case "definition":
      hint = {
        type: "definition",
        label: "Definition",
        value: state.wordDefinition,
        paidWithCoins: usedCoins,
      };
      break;
    case "vowel_count": {
      const vowels = countVowels(state.secretWord, state.settings.language);
      hint = {
        type: "vowel_count",
        label: "Vowel Count",
        value: `${vowels} vowel${vowels === 1 ? "" : "s"} in the secret word`,
        paidWithCoins: usedCoins,
      };
      break;
    }
  }

  const nextHintsUsed = player.round.hintsUsed + 1;
  const partial = computePartialScore(player.round.guesses, nextHintsUsed);

  const nextPlayers = state.players.map((p, idx) =>
    idx === pIdx
      ? {
          ...p,
          round: {
            ...p.round,
            hintsUsed: nextHintsUsed,
            freeHintsUsed: p.round.freeHintsUsed + (usedCoins ? 0 : 1),
            coinHintsUsed: p.round.coinHintsUsed + (usedCoins ? 1 : 0),
            hints: [...p.round.hints, hint],
            ...partial,
          },
        }
      : p,
  );

  return {
    ok: true,
    hint,
    usedCoins,
    state: {
      ...state,
      players: nextPlayers,
      seq: state.seq + 1,
    },
  };
}

// ── Round Finalization & Match Winning Rules ────────────────────────────────

export function finalizeRound(state: WordBattleState): WordBattleState {
  if (state.phase !== "playing") return state;

  const { mode, totalRounds } = state.settings;

  // Compute round winner according to official rules:
  // 1. Solved players beat unsolved players.
  // 2. Among solved players: fastest solveTimeMs wins (tiebreaker: highest roundScore).
  // 3. If nobody solved: highest roundScore wins (tiebreaker: in sudden_death, non-eliminated player wins!).
  const sortedForRound = [...state.players].sort((a, b) => {
    if (a.round.solved !== b.round.solved) return a.round.solved ? -1 : 1;
    if (a.round.solved && b.round.solved) {
      const tA = a.round.solveTimeMs ?? Number.MAX_SAFE_INTEGER;
      const tB = b.round.solveTimeMs ?? Number.MAX_SAFE_INTEGER;
      if (tA !== tB) return tA - tB;
      return b.round.roundScore - a.round.roundScore;
    }
    if (
      (mode === "sudden_death" || state.isTiebreaker) &&
      a.round.eliminated !== b.round.eliminated
    ) {
      return a.round.eliminated ? 1 : -1;
    }
    return b.round.roundScore - a.round.roundScore;
  });

  let roundWinnerId: string | null = null;
  let roundWinnerTeam: TeamSide | null = null;

  if (mode === "team") {
    const teamARound = state.players
      .filter((p) => p.team === "A")
      .reduce((acc, p) => acc + p.round.roundScore, 0);
    const teamBRound = state.players
      .filter((p) => p.team === "B")
      .reduce((acc, p) => acc + p.round.roundScore, 0);
    if (teamARound > teamBRound) roundWinnerTeam = "A";
    else if (teamBRound > teamARound) roundWinnerTeam = "B";
    else {
      // Tiebreak by fastest solver in the round
      const fastest = sortedForRound[0];
      if (fastest?.round.solved && fastest.team) roundWinnerTeam = fastest.team;
    }
  } else {
    const top = sortedForRound[0];
    const second = sortedForRound[1];
    if (top) {
      const isTied =
        second !== undefined &&
        top.round.solved === second.round.solved &&
        top.round.roundScore === second.round.roundScore &&
        (top.round.solveTimeMs ?? 0) === (second.round.solveTimeMs ?? 0) &&
        top.round.eliminated === second.round.eliminated;
      if (!isTied && (top.round.solved || top.round.roundScore > 0 || !top.round.eliminated)) {
        roundWinnerId = top.id;
      }
    }
  }

  // Accumulate player totals & survival status
  const updatedPlayers = state.players.map((p) => {
    const wonRound = mode === "team" ? p.team === roundWinnerTeam : p.id === roundWinnerId;
    const survived = mode === "survival" ? p.survivalAlive && p.round.solved : p.survivalAlive;
    return {
      ...p,
      totalScore: p.totalScore + p.round.roundScore,
      roundsWon: p.roundsWon + (wonRound ? 1 : 0),
      survivalStreak: mode === "survival" && survived ? p.survivalStreak + 1 : p.survivalStreak,
      survivalAlive: survived,
      totalRemainingSec: p.totalRemainingSec + p.round.remainingSecOnSolve,
    };
  });

  const nextTeamScores = {
    A: updatedPlayers.filter((p) => p.team === "A").reduce((acc, p) => acc + p.totalScore, 0),
    B: updatedPlayers.filter((p) => p.team === "B").reduce((acc, p) => acc + p.totalScore, 0),
  };

  const historyEntry: RoundHistoryEntry = {
    roundNumber: state.roundNumber,
    secretWord: state.secretWord,
    category: state.wordCategory,
    definition: state.wordDefinition,
    isTiebreaker: state.isTiebreaker,
    winnerId: roundWinnerId,
    winnerTeam: roundWinnerTeam,
    results: sortedForRound.map((p) => ({
      playerId: p.id,
      username: p.username,
      solved: p.round.solved,
      attempts: p.round.guesses.length,
      solveTimeMs: p.round.solveTimeMs,
      roundScore: p.round.roundScore,
    })),
  };

  // Determine whether the entire match is finished or continues to another round
  let matchFinished = false;
  let matchWinnerId: string | null = null;
  let matchWinnerTeam: TeamSide | null = null;
  let winReason: string | null = null;

  if (mode === "survival") {
    const alive = updatedPlayers.filter((p) => p.survivalAlive);
    if (updatedPlayers.length === 1) {
      if (alive.length === 0) {
        matchFinished = true;
        matchWinnerId = updatedPlayers[0]!.survivalStreak > 0 ? updatedPlayers[0]!.id : null;
        winReason = `Survived ${updatedPlayers[0]!.survivalStreak} word${updatedPlayers[0]!.survivalStreak === 1 ? "" : "s"}`;
      }
    } else if (alive.length <= 1) {
      matchFinished = true;
      const ranked = [...updatedPlayers].sort(
        (a, b) =>
          b.survivalStreak - a.survivalStreak ||
          b.totalScore - a.totalScore ||
          b.totalRemainingSec - a.totalRemainingSec,
      );
      matchWinnerId = ranked[0]?.id ?? null;
      winReason = alive.length === 1 ? "Last survivor standing!" : "Highest survival streak!";
    }
  } else if (mode === "team") {
    if (state.roundNumber >= totalRounds || state.isTiebreaker) {
      if (nextTeamScores.A !== nextTeamScores.B) {
        matchFinished = true;
        matchWinnerTeam = nextTeamScores.A > nextTeamScores.B ? "A" : "B";
        winReason = `Team ${matchWinnerTeam === "A" ? "Cyan" : "Gold"} wins ${Math.max(nextTeamScores.A, nextTeamScores.B)}–${Math.min(nextTeamScores.A, nextTeamScores.B)}`;
      } else if (state.isTiebreaker) {
        // Remaining time tiebreaker
        const timeA = updatedPlayers
          .filter((p) => p.team === "A")
          .reduce((a, p) => a + p.totalRemainingSec, 0);
        const timeB = updatedPlayers
          .filter((p) => p.team === "B")
          .reduce((a, p) => a + p.totalRemainingSec, 0);
        matchFinished = true;
        matchWinnerTeam = timeA >= timeB ? "A" : "B";
        winReason = "Tiebreaker decided by remaining time!";
      }
      // Else: stay in round_over so nextRound launches a Sudden Death tiebreaker!
    }
  } else if (state.roundNumber >= totalRounds || state.isTiebreaker) {
    const ranked = [...updatedPlayers].sort((a, b) => {
      if (
        (mode === "sudden_death" || state.isTiebreaker) &&
        a.round.eliminated !== b.round.eliminated
      ) {
        return a.round.eliminated ? 1 : -1;
      }
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.roundsWon !== a.roundsWon) return b.roundsWon - a.roundsWon;
      if (Math.abs(b.totalRemainingSec - a.totalRemainingSec) > 0.05) {
        return b.totalRemainingSec - a.totalRemainingSec;
      }
      const fA = a.fastestSolveMs ?? Number.MAX_SAFE_INTEGER;
      const fB = b.fastestSolveMs ?? Number.MAX_SAFE_INTEGER;
      return fA - fB;
    });

    const first = ranked[0];
    const second = ranked[1];
    const isExactTie =
      second !== undefined &&
      first !== undefined &&
      first.round.eliminated === second.round.eliminated &&
      first.totalScore === second.totalScore &&
      Math.abs(first.totalRemainingSec - second.totalRemainingSec) <= 0.05 &&
      !state.isTiebreaker;

    if (!isExactTie) {
      matchFinished = true;
      if (updatedPlayers.length === 1) {
        matchWinnerId = first?.round.solved ? first.id : null;
        winReason = first?.round.solved
          ? `Solved in ${first.round.solveAttempt} attempt${first.round.solveAttempt === 1 ? "" : "s"}!`
          : `Word was ${state.secretWord}`;
      } else {
        matchWinnerId = first?.id ?? null;
        if (first?.round.solved) {
          winReason = `${first.username} cracked the word fastest!`;
        } else if (mode === "sudden_death" && first && !first.round.eliminated) {
          winReason = `${first.username} survived Sudden Death!`;
        } else {
          winReason = `${first?.username ?? "Winner"} won on points!`;
        }
      }
    }
  }

  return {
    ...state,
    phase: matchFinished ? "finished" : "round_over",
    players: updatedPlayers,
    teamScores: nextTeamScores,
    roundWinnerId,
    roundWinnerTeam,
    matchWinnerId,
    matchWinnerTeam,
    winReason,
    roundHistory: [...state.roundHistory, historyEntry],
    seq: state.seq + 1,
  };
}

export function needsTiebreakerNext(state: WordBattleState): boolean {
  if (state.phase !== "round_over") return false;
  if (state.settings.mode === "survival") return false;
  return state.roundNumber >= state.settings.totalRounds;
}

// ── AI Bot Solver & Tick Engine ─────────────────────────────────────────────

export function generateBotGuess(
  state: WordBattleState,
  bot: WordBattlePlayer,
  seed: number,
): string {
  const { language, wordLength } = state.settings;
  const diff = bot.botDifficulty ?? "medium";
  const guessedSet = new Set(bot.round.guesses.map((g) => g.word));

  const pool = WORD_BANK.filter(
    (w) => w.lang === language && w.length === wordLength && !guessedSet.has(w.word),
  ).map((w) => w.word);

  // Build constraints from prior guesses
  const knownGreen = new Map<number, string>();
  const requiredYellow = new Set<string>();
  const forbiddenAt = new Map<number, Set<string>>();
  const absentLetters = new Set<string>();

  for (const g of bot.round.guesses) {
    const gChars = splitChars(g.word);
    const presentOrCorrect = new Set<string>();
    g.tiles.forEach((tile, idx) => {
      const ch = gChars[idx]!;
      if (tile === "correct") {
        knownGreen.set(idx, ch);
        presentOrCorrect.add(ch);
      } else if (tile === "present") {
        requiredYellow.add(ch);
        presentOrCorrect.add(ch);
        let set = forbiddenAt.get(idx);
        if (!set) {
          set = new Set<string>();
          forbiddenAt.set(idx, set);
        }
        set.add(ch);
      }
    });
    g.tiles.forEach((tile, idx) => {
      const ch = gChars[idx]!;
      if (tile === "absent" && !presentOrCorrect.has(ch)) {
        absentLetters.add(ch);
      }
    });
  }

  // Filter pool by difficulty intelligence
  const matchesConstraints = (candidate: string, strict: boolean): boolean => {
    const chars = splitChars(candidate);
    for (const [pos, letter] of knownGreen) {
      if (chars[pos] !== letter) return false;
    }
    if (strict) {
      for (const req of requiredYellow) {
        if (!chars.includes(req)) return false;
      }
      for (const [pos, badSet] of forbiddenAt) {
        if (badSet.has(chars[pos]!)) return false;
      }
      for (const bad of absentLetters) {
        if (chars.includes(bad)) return false;
      }
    }
    return true;
  };

  const strictCandidates = pool.filter((w) => matchesConstraints(w, true));
  const looseCandidates = pool.filter((w) => matchesConstraints(w, false));

  // Hard bots have a controlled probability of locking onto the secret word once narrowed down
  const attemptNum = bot.round.guesses.length + 1;
  const directSolveChance =
    diff === "hard"
      ? attemptNum >= 3
        ? 0.55
        : attemptNum === 2
          ? 0.25
          : 0.04
      : diff === "medium"
        ? attemptNum >= 4
          ? 0.4
          : attemptNum === 3
            ? 0.16
            : 0.02
        : attemptNum >= 5
          ? 0.22
          : 0.01;

  const roll = (hashString(`${seed}:${bot.id}:${attemptNum}`) % 1000) / 1000;
  if (roll < directSolveChance && !guessedSet.has(state.secretWord)) {
    return state.secretWord;
  }

  if (diff === "hard" && strictCandidates.length > 0) {
    // Exclude secret word on attempt 1 unless roll hit above so Hard bots feel realistic
    const filtered =
      attemptNum === 1 && strictCandidates.length > 1
        ? strictCandidates.filter((w) => w !== state.secretWord)
        : strictCandidates;
    return filtered[seed % filtered.length]!;
  }

  if (diff === "medium" && strictCandidates.length > 0) {
    const list =
      attemptNum <= 2 && strictCandidates.length > 1
        ? strictCandidates.filter((w) => w !== state.secretWord)
        : strictCandidates;
    return list[seed % list.length]!;
  }

  if (looseCandidates.length > 0) {
    const list =
      attemptNum <= 3 && looseCandidates.length > 1
        ? looseCandidates.filter((w) => w !== state.secretWord)
        : looseCandidates;
    return list[seed % list.length]!;
  }

  return pool[seed % Math.max(1, pool.length)] ?? state.secretWord;
}

/**
 * Advances expired timers and any due AI bot guesses cleanly on the server.
 * Pure & deterministic given `nowMs`.
 */
export function tickWordBattleState(
  state: WordBattleState,
  nowMs: number = Date.now(),
): { state: WordBattleState; changed: boolean } {
  if (state.phase !== "playing") {
    return { state, changed: false };
  }

  let current = state;
  let changed = false;

  // 1. Check timeout first
  if (nowMs >= current.roundEndsAtMs) {
    return { state: finalizeRound(current), changed: true };
  }

  // 2. Process any AI bots whose scheduled guess timestamp has passed (at most 1 guess per bot per tick)
  for (const p of current.players) {
    if (current.phase !== "playing") break;
    if (!p.isBot || p.round.solved || p.round.eliminated) continue;
    if (p.nextBotGuessAtMs && nowMs >= p.nextBotGuessAtMs) {
      const seed = hashString(`${current.secretWord}:${p.id}:${p.round.guesses.length}:${nowMs}`);
      const guess = generateBotGuess(current, p, seed);
      const res = submitGuess(current, p.id, guess, nowMs);
      if (res.ok) {
        current = res.state;
        changed = true;
      }
    }
  }

  return { state: current, changed };
}

// ── Public Sanitizer (Anti-Cheat) ───────────────────────────────────────────

export function toPublicWordBattleState(
  state: WordBattleState,
  viewerId: string | null,
  nowMs: number = Date.now(),
): PublicWordBattleState {
  const viewer = viewerId ? state.players.find((p) => p.id === viewerId) : undefined;
  const roundOver = state.phase === "round_over" || state.phase === "finished";
  const revealSecret =
    roundOver || Boolean(viewer && (viewer.round.solved || viewer.round.eliminated));

  return {
    settings: state.settings,
    phase: state.phase,
    roundNumber: state.roundNumber,
    isTiebreaker: state.isTiebreaker,
    secretWord: revealSecret ? state.secretWord : null,
    wordCategory: revealSecret ? state.wordCategory : null,
    wordDefinition: revealSecret ? state.wordDefinition : null,
    roundStartedAtMs: state.roundStartedAtMs,
    roundEndsAtMs: state.roundEndsAtMs,
    serverNowMs: nowMs,
    players: state.players.map((p) => {
      const isSelf = p.id === viewerId;
      const revealGuesses = isSelf || roundOver;
      return {
        id: p.id,
        username: p.username,
        isBot: p.isBot,
        botDifficulty: p.botDifficulty,
        team: p.team,
        totalScore: p.totalScore,
        roundsWon: p.roundsWon,
        survivalStreak: p.survivalStreak,
        survivalAlive: p.survivalAlive,
        solved: p.round.solved,
        eliminated: p.round.eliminated,
        solveAttempt: p.round.solveAttempt,
        solveTimeMs: p.round.solveTimeMs,
        hintsUsed: p.round.hintsUsed,
        freeHintsUsed: p.round.freeHintsUsed,
        coinHintsUsed: p.round.coinHintsUsed,
        hints: isSelf || roundOver ? p.round.hints : [],
        roundScore: p.round.roundScore,
        basePoints: p.round.basePoints,
        timeBonus: p.round.timeBonus,
        hintPenalty: p.round.hintPenalty,
        guesses: p.round.guesses.map((g) => ({
          word: revealGuesses ? g.word : "",
          tiles: g.tiles,
          attemptIndex: g.attemptIndex,
        })),
      };
    }),
    teamScores: state.teamScores,
    roundWinnerId: state.roundWinnerId,
    roundWinnerTeam: state.roundWinnerTeam,
    matchWinnerId: state.matchWinnerId,
    matchWinnerTeam: state.matchWinnerTeam,
    winReason: state.winReason,
    roundHistory: state.roundHistory,
    dailyDateKey: state.dailyDateKey,
    seq: state.seq,
  };
}

// ── XP, Ranks & Achievements ────────────────────────────────────────────────

export interface RankTier {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly minXp: number;
  readonly nextXp: number | null;
}

export const RANK_TIERS: readonly RankTier[] = [
  { id: "novice", name: "Word Novice", icon: "🌱", minXp: 0, nextXp: 250 },
  { id: "scribe", name: "Scribe", icon: "✍️", minXp: 250, nextXp: 700 },
  { id: "wordsmith", name: "Wordsmith", icon: "🔨", minXp: 700, nextXp: 1500 },
  { id: "lexicon", name: "Lexicon Master", icon: "📘", minXp: 1500, nextXp: 3000 },
  { id: "linguist", name: "Polyglot Ace", icon: "🌐", minXp: 3000, nextXp: 5500 },
  { id: "grandmaster", name: "Grandmaster", icon: "👑", minXp: 5500, nextXp: 10000 },
  { id: "legend", name: "Word Legend", icon: "⚡", minXp: 10000, nextXp: null },
];

export function getRankForXp(xp: number): RankTier {
  let current = RANK_TIERS[0]!;
  for (const tier of RANK_TIERS) {
    if (xp >= tier.minXp) current = tier;
  }
  return current;
}

export interface AchievementDef {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly icon: string;
  readonly xpReward: number;
}

export const WORD_BATTLE_ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: "first_win",
    title: "First Victory",
    description: "Win your first Word Battle match",
    icon: "🏆",
    xpReward: 50,
  },
  {
    id: "one_shot",
    title: "Mind Reader",
    description: "Crack a secret word on the very first attempt",
    icon: "🎯",
    xpReward: 150,
  },
  {
    id: "speed_demon",
    title: "Speed Demon",
    description: "Solve a secret word in under 15 seconds",
    icon: "⚡",
    xpReward: 100,
  },
  {
    id: "streak_3",
    title: "Hot Streak",
    description: "Win 3 matches in a row",
    icon: "🔥",
    xpReward: 100,
  },
  {
    id: "streak_5",
    title: "Unstoppable",
    description: "Win 5 matches in a row",
    icon: "💫",
    xpReward: 200,
  },
  {
    id: "no_hints",
    title: "Pure Genius",
    description: "Win a match without using a single hint",
    icon: "🧠",
    xpReward: 75,
  },
  {
    id: "polyglot",
    title: "Polyglot",
    description: "Win matches in 2 or more different languages",
    icon: "🌍",
    xpReward: 120,
  },
  {
    id: "daily_hero",
    title: "Daily Champion",
    description: "Solve a Daily Challenge word",
    icon: "📅",
    xpReward: 80,
  },
  {
    id: "survivor_5",
    title: "Survivalist",
    description: "Reach a 5-word streak in Survival Mode",
    icon: "🛡️",
    xpReward: 150,
  },
  {
    id: "team_player",
    title: "Team Captain",
    description: "Win a Team Battle match",
    icon: "🤝",
    xpReward: 90,
  },
];

export function evaluateNewAchievements(params: {
  existing: readonly string[];
  won: boolean;
  mode: WordBattleMode;
  firstAttemptSolve: boolean;
  fastestSolveMs: number | null;
  usedAnyHint: boolean;
  winStreak: number;
  languagesWonCount: number;
  survivalStreak: number;
  solvedDaily: boolean;
}): string[] {
  const owned = new Set(params.existing);
  const unlocked: string[] = [];

  const grant = (id: string, condition: boolean) => {
    if (condition && !owned.has(id)) {
      owned.add(id);
      unlocked.push(id);
    }
  };

  grant("first_win", params.won);
  grant("one_shot", params.firstAttemptSolve);
  grant("speed_demon", params.fastestSolveMs !== null && params.fastestSolveMs < 15_000);
  grant("streak_3", params.winStreak >= 3);
  grant("streak_5", params.winStreak >= 5);
  grant("no_hints", params.won && !params.usedAnyHint);
  grant("polyglot", params.languagesWonCount >= 2);
  grant("daily_hero", params.solvedDaily);
  grant("survivor_5", params.survivalStreak >= 5);
  grant("team_player", params.won && params.mode === "team");

  return unlocked;
}

import {
  FAST_MONEY_QUESTIONS,
  MAIN_SURVEY_QUESTIONS,
  type SurveyQuestion,
  isFastMoneyDuplicate,
  matchSurveyAnswer,
} from "./questions.js";

export type FeudTeam = "team1" | "team2";
export type FeudMode = "classic_4" | "tv_300";
export type FeudBotProfile = "beginner" | "professional" | "guru";

export type FeudPhase =
  | "face_off_buzz"
  | "face_off_answer"
  | "face_off_challenge"
  | "play_or_pass"
  | "playing_board"
  | "steal"
  | "round_summary"
  | "fast_money_intro"
  | "fast_money_p1"
  | "fast_money_p2"
  | "finished";

export type FeudEventKind =
  | "round_start"
  | "buzz"
  | "reveal"
  | "strike"
  | "control_won"
  | "play_choice"
  | "pass_choice"
  | "steal_opportunity"
  | "steal_success"
  | "steal_fail"
  | "board_cleared"
  | "sudden_death"
  | "fast_money_start"
  | "fast_money_answer"
  | "fast_money_duplicate"
  | "fast_money_complete"
  | "game_over";

export interface FeudMember {
  readonly userId: string;
  readonly username: string;
  readonly isBot: boolean;
}

export interface FeudBotProfileInfo {
  readonly profile: FeudBotProfile;
  readonly name: string;
  readonly elo: number;
  readonly tagline: string;
  readonly buzzDelayMs: readonly [number, number];
}

export const FEUD_BOT_PROFILES: Record<FeudBotProfile, FeudBotProfileInfo> = {
  beginner: {
    profile: "beginner",
    name: "Sunny Rookie",
    elo: 980,
    tagline: "Casual studio contestant — slower buzz & occasional strikes",
    buzzDelayMs: [2400, 3900],
  },
  professional: {
    profile: "professional",
    name: "Survey Shark",
    elo: 1420,
    tagline: "Sharp TV veteran — quick buzz & strong steals",
    buzzDelayMs: [1450, 2600],
  },
  guru: {
    profile: "guru",
    name: "Steve's Champion",
    elo: 1860,
    tagline: "Lightning podium reflexes & top-answer accuracy",
    buzzDelayMs: [850, 1700],
  },
};

export const DEFAULT_FEUD_WAGER = 5_000; // $50.00
export const DEFAULT_FEUD_MODE: FeudMode = "classic_4";
export const FEUD_TARGET_SCORE = 300;
export const FAST_MONEY_TARGET_SCORE = 200;

export interface FeudBoardSlot {
  readonly id: string;
  readonly rank: number; // 1-based
  readonly label: string;
  readonly points: number;
  revealed: boolean;
  revealedByTeam: FeudTeam | null;
}

export interface FeudPublicBoardSlot {
  readonly id: string;
  readonly rank: number;
  readonly label: string | null;
  readonly points: number | null;
  readonly revealed: boolean;
  readonly revealedByTeam: FeudTeam | null;
}

export interface FastMoneyEntry {
  readonly questionIndex: number;
  readonly guess: string;
  readonly matchedLabel: string | null;
  readonly matchedAnswerId: string | null;
  readonly points: number;
}

export interface FastMoneyState {
  readonly questionIds: readonly string[];
  readonly activePass: 1 | 2;
  readonly activeQuestionIndex: number; // 0..4
  readonly pass1PlayerId: string | null;
  readonly pass2PlayerId: string | null;
  readonly pass1Answers: Array<FastMoneyEntry | null>;
  readonly pass2Answers: Array<FastMoneyEntry | null>;
  readonly pass1Score: number;
  readonly pass2Score: number;
  readonly totalScore: number;
  readonly wonBonus: boolean;
  readonly lastDuplicateWarning: string | null;
  readonly passStartedAtMs: number;
}

export interface FeudRoundSnapshot {
  readonly roundNumber: number; // 1..4 (5 = Sudden Death)
  readonly multiplier: 1 | 2 | 3;
  readonly isSuddenDeath: boolean;
  readonly questionId: string;
  readonly category: string;
  readonly prompt: string;
  readonly slots: FeudBoardSlot[];
  roundPot: number;
  strikes: number;
  faceOffBuzzerTeam: FeudTeam | null;
  faceOffFirstTeam: FeudTeam | null;
  faceOffFirstRank: number | null; // 0-based index, null if missed
  faceOffFirstGuess: string | null;
  faceOffSecondGuess: string | null;
  faceOffAttempt: number; // increments when both miss so lineup rotates
  faceOffWinnerTeam: FeudTeam | null;
  controllingTeam: FeudTeam | null;
  lineupCursor: { team1: number; team2: number };
  roundWinnerTeam: FeudTeam | null;
  roundPointsAwarded: number;
}

export interface FeudGameState {
  readonly mode: FeudMode;
  readonly team1Name: string;
  readonly team2Name: string;
  readonly team1Members: readonly FeudMember[];
  readonly team2Members: readonly FeudMember[];
  readonly deckQuestionIds: readonly string[];
  readonly fastMoneyQuestionIds: readonly string[];
  phase: FeudPhase;
  team1Score: number;
  team2Score: number;
  round: FeudRoundSnapshot;
  fastMoney: FastMoneyState | null;
  winnerTeam: FeudTeam | null;
  winReason: string | null;
  hostCallout: string;
  lastGuessText: string | null;
  lastGuessTeam: FeudTeam | null;
  lastEvent: FeudEventKind;
  eventSeq: number;
}

export interface FeudPublicState {
  readonly mode: FeudMode;
  readonly team1Name: string;
  readonly team2Name: string;
  readonly team1Members: readonly FeudMember[];
  readonly team2Members: readonly FeudMember[];
  readonly phase: FeudPhase;
  readonly team1Score: number;
  readonly team2Score: number;
  readonly round: {
    readonly roundNumber: number;
    readonly multiplier: 1 | 2 | 3;
    readonly isSuddenDeath: boolean;
    readonly category: string;
    readonly prompt: string;
    readonly slots: readonly FeudPublicBoardSlot[];
    readonly roundPot: number;
    readonly strikes: number;
    readonly faceOffBuzzerTeam: FeudTeam | null;
    readonly faceOffFirstTeam: FeudTeam | null;
    readonly faceOffFirstRank: number | null;
    readonly faceOffFirstGuess: string | null;
    readonly faceOffSecondGuess: string | null;
    readonly faceOffAttempt: number;
    readonly faceOffWinnerTeam: FeudTeam | null;
    readonly controllingTeam: FeudTeam | null;
    readonly activeTeam: FeudTeam | null;
    readonly activePlayerUserId: string | null;
    readonly activePlayerUsername: string | null;
    readonly podiumTeam1: FeudMember | null;
    readonly podiumTeam2: FeudMember | null;
    readonly roundWinnerTeam: FeudTeam | null;
    readonly roundPointsAwarded: number;
  };
  readonly fastMoney: {
    readonly activePass: 1 | 2;
    readonly activeQuestionIndex: number;
    readonly prompts: readonly string[];
    readonly pass1Answers: readonly (FastMoneyEntry | null)[];
    readonly pass2Answers: readonly (FastMoneyEntry | null)[];
    readonly pass1Score: number;
    readonly pass2Score: number;
    readonly totalScore: number;
    readonly wonBonus: boolean;
    readonly lastDuplicateWarning: string | null;
    readonly passStartedAtMs: number;
  } | null;
  readonly winnerTeam: FeudTeam | null;
  readonly winReason: string | null;
  readonly hostCallout: string;
  readonly lastGuessText: string | null;
  readonly lastGuessTeam: FeudTeam | null;
  readonly lastEvent: FeudEventKind;
  readonly eventSeq: number;
}

export type FeudAction =
  | { readonly type: "buzz" }
  | { readonly type: "answer"; readonly text: string }
  | { readonly type: "play_or_pass"; readonly choice: "play" | "pass" }
  | { readonly type: "next_round" }
  | { readonly type: "start_fast_money" }
  | { readonly type: "skip_fast_money" }
  | { readonly type: "fast_money_answer"; readonly text: string }
  | { readonly type: "fast_money_pass" }
  | { readonly type: "fast_money_finish_pass" };

export function otherTeam(team: FeudTeam): FeudTeam {
  return team === "team1" ? "team2" : "team1";
}

export function getFeudBotProfileInfo(profile: FeudBotProfile): FeudBotProfileInfo {
  return FEUD_BOT_PROFILES[profile];
}

export function pickRandomFeudBotProfile(rng: () => number = Math.random): FeudBotProfile {
  const list: FeudBotProfile[] = ["beginner", "professional", "guru"];
  return list[Math.floor(rng() * list.length)]!;
}

export function getRoundMultiplier(roundNumber: number): 1 | 2 | 3 {
  if (roundNumber <= 2) return 1;
  if (roundNumber === 3) return 2;
  return 3; // Round 4 & Sudden Death
}

function getMainQuestionById(id: string): SurveyQuestion {
  return MAIN_SURVEY_QUESTIONS.find((q) => q.id === id) ?? MAIN_SURVEY_QUESTIONS[0]!;
}

function getFastMoneyQuestionById(id: string): SurveyQuestion {
  return FAST_MONEY_QUESTIONS.find((q) => q.id === id) ?? FAST_MONEY_QUESTIONS[0]!;
}

function shuffleArray<T>(arr: readonly T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Shuffles question IDs so ALL unseen questions come first in random order.
 * If players have already seen almost the entire bank, previously seen IDs
 * follow at the tail (oldest-seen prioritized before most-recently-seen) so
 * back-to-back repeats never occur!
 */
function shuffledFreshFirst<T extends { id: string }>(
  items: readonly T[],
  excludeIds: readonly string[] | undefined,
  rng: () => number,
): string[] {
  if (!excludeIds || excludeIds.length === 0) {
    return shuffleArray(
      items.map((x) => x.id),
      rng,
    );
  }
  const seenSet = new Set(excludeIds);
  const unseen: string[] = [];
  const seen: string[] = [];
  for (const item of items) {
    if (seenSet.has(item.id)) seen.push(item.id);
    else unseen.push(item.id);
  }
  // Keep recently played seen questions at the very end even when cycling
  const recentCutoff = Math.max(0, excludeIds.length - 12);
  const veryRecentSet = new Set(excludeIds.slice(recentCutoff));
  const olderSeen = seen.filter((id) => !veryRecentSet.has(id));
  const veryRecentSeen = seen.filter((id) => veryRecentSet.has(id));

  return [
    ...shuffleArray(unseen, rng),
    ...shuffleArray(olderSeen, rng),
    ...shuffleArray(veryRecentSeen, rng),
  ];
}

function buildRoundSnapshot(
  roundNumber: number,
  questionId: string,
  isSuddenDeath: boolean,
): FeudRoundSnapshot {
  const q = getMainQuestionById(questionId);
  const answers = isSuddenDeath ? [q.answers[0]!] : q.answers;
  return {
    roundNumber,
    multiplier: getRoundMultiplier(roundNumber),
    isSuddenDeath,
    questionId: q.id,
    category: q.category,
    prompt: q.prompt,
    slots: answers.map((a, idx) => ({
      id: a.id,
      rank: idx + 1,
      label: a.label,
      points: a.points,
      revealed: false,
      revealedByTeam: null,
    })),
    roundPot: 0,
    strikes: 0,
    faceOffBuzzerTeam: null,
    faceOffFirstTeam: null,
    faceOffFirstRank: null,
    faceOffFirstGuess: null,
    faceOffSecondGuess: null,
    faceOffAttempt: 0,
    faceOffWinnerTeam: null,
    controllingTeam: null,
    lineupCursor: { team1: 0, team2: 0 },
    roundWinnerTeam: null,
    roundPointsAwarded: 0,
  };
}

export function createInitialFeudState(params: {
  mode?: FeudMode;
  team1Name?: string;
  team2Name?: string;
  team1Members: readonly FeudMember[];
  team2Members: readonly FeudMember[];
  excludeMainQuestionIds?: readonly string[];
  excludeFastMoneyIds?: readonly string[];
  rng?: () => number;
}): FeudGameState {
  const rng = params.rng ?? Math.random;
  const deck = shuffledFreshFirst(MAIN_SURVEY_QUESTIONS, params.excludeMainQuestionIds, rng);
  const fmDeck = shuffledFreshFirst(FAST_MONEY_QUESTIONS, params.excludeFastMoneyIds, rng).slice(
    0,
    5,
  );
  const round = buildRoundSnapshot(1, deck[0]!, false);

  return {
    mode: params.mode ?? DEFAULT_FEUD_MODE,
    team1Name: params.team1Name?.trim() || "Team Blue",
    team2Name: params.team2Name?.trim() || "Team Gold",
    team1Members: params.team1Members,
    team2Members: params.team2Members,
    deckQuestionIds: deck,
    fastMoneyQuestionIds: fmDeck,
    phase: "face_off_buzz",
    team1Score: 0,
    team2Score: 0,
    round,
    fastMoney: null,
    winnerTeam: null,
    winReason: null,
    hostCallout: `Round 1 (1× Points) — Top ${round.slots.length} answers on the board! Step up to the podium & BUZZ IN!`,
    lastGuessText: null,
    lastGuessTeam: null,
    lastEvent: "round_start",
    eventSeq: 1,
  };
}

export function getPodiumMembers(state: FeudGameState): {
  team1: FeudMember | null;
  team2: FeudMember | null;
} {
  const offset = state.round.roundNumber - 1 + state.round.faceOffAttempt;
  const t1 =
    state.team1Members.length > 0 ? state.team1Members[offset % state.team1Members.length]! : null;
  const t2 =
    state.team2Members.length > 0 ? state.team2Members[offset % state.team2Members.length]! : null;
  return { team1: t1, team2: t2 };
}

export function getActiveTurnActor(state: FeudGameState): {
  team: FeudTeam | null;
  member: FeudMember | null;
} {
  const podium = getPodiumMembers(state);
  const r = state.round;
  switch (state.phase) {
    case "face_off_buzz":
      return { team: null, member: null }; // Both podium players race to buzz!
    case "face_off_answer": {
      const t = r.faceOffBuzzerTeam;
      if (!t) return { team: null, member: null };
      return { team: t, member: t === "team1" ? podium.team1 : podium.team2 };
    }
    case "face_off_challenge": {
      const t = r.faceOffFirstTeam ? otherTeam(r.faceOffFirstTeam) : null;
      if (!t) return { team: null, member: null };
      return { team: t, member: t === "team1" ? podium.team1 : podium.team2 };
    }
    case "play_or_pass": {
      const t = r.faceOffWinnerTeam;
      if (!t) return { team: null, member: null };
      const members = t === "team1" ? state.team1Members : state.team2Members;
      return { team: t, member: members[0] ?? null };
    }
    case "playing_board": {
      const t = r.controllingTeam;
      if (!t) return { team: null, member: null };
      const members = t === "team1" ? state.team1Members : state.team2Members;
      const idx = r.lineupCursor[t] % Math.max(1, members.length);
      return { team: t, member: members[idx] ?? null };
    }
    case "steal": {
      const t = r.controllingTeam ? otherTeam(r.controllingTeam) : null;
      if (!t) return { team: null, member: null };
      const members = t === "team1" ? state.team1Members : state.team2Members;
      return { team: t, member: members[0] ?? null }; // Team captain submits huddled steal guess!
    }
    case "fast_money_intro":
    case "fast_money_p1":
    case "fast_money_p2": {
      const t = state.winnerTeam;
      if (!t) return { team: null, member: null };
      const members = t === "team1" ? state.team1Members : state.team2Members;
      if (state.phase === "fast_money_p2" && members.length >= 2) {
        return { team: t, member: members[1]! };
      }
      return { team: t, member: members[0] ?? null };
    }
    default:
      return { team: null, member: null };
  }
}

function teamDisplayName(state: FeudGameState, team: FeudTeam): string {
  return team === "team1" ? state.team1Name : state.team2Name;
}

function addTeamScore(state: FeudGameState, team: FeudTeam, pts: number): void {
  if (team === "team1") state.team1Score += pts;
  else state.team2Score += pts;
}

function revealAllSlots(slots: FeudBoardSlot[]): void {
  for (const s of slots) {
    s.revealed = true;
  }
}

function cloneState(state: FeudGameState): FeudGameState {
  return structuredClone(state);
}

function nextUnansweredIndex(
  answers: readonly (FastMoneyEntry | null)[],
  startFrom: number,
): number {
  for (let offset = 0; offset < 5; offset++) {
    const idx = (startFrom + offset) % 5;
    if (answers[idx] === null) return idx;
  }
  return -1;
}

function finalizeMainGameIfReady(next: FeudGameState): void {
  const reached300 =
    next.mode === "tv_300" &&
    (next.team1Score >= FEUD_TARGET_SCORE || next.team2Score >= FEUD_TARGET_SCORE);
  const finished4 = next.round.roundNumber >= 4;

  if (!reached300 && !finished4) {
    // Advance to next regular round (2, 3, or 4)
    const nextRoundNum = next.round.roundNumber + 1;
    const qId =
      next.deckQuestionIds[(nextRoundNum - 1) % next.deckQuestionIds.length] ??
      MAIN_SURVEY_QUESTIONS[0]!.id;
    next.round = buildRoundSnapshot(nextRoundNum, qId, false);
    next.phase = "face_off_buzz";
    next.lastEvent = "round_start";
    next.lastGuessText = null;
    next.lastGuessTeam = null;
    const multLabel =
      next.round.multiplier === 3
        ? "3× TRIPLE POINTS"
        : next.round.multiplier === 2
          ? "2× DOUBLE POINTS"
          : "1× SINGLE POINTS";
    next.hostCallout = `Round ${nextRoundNum} (${multLabel}) — Top ${next.round.slots.length} answers on the board! BUZZ IN!`;
    return;
  }

  // Sudden Death if scores are tied (or tv_300 mode where neither reached 300 after Round 4)
  const needsSuddenDeath =
    next.team1Score === next.team2Score ||
    (next.mode === "tv_300" &&
      next.team1Score < FEUD_TARGET_SCORE &&
      next.team2Score < FEUD_TARGET_SCORE &&
      !next.round.isSuddenDeath);

  if (needsSuddenDeath) {
    const sdNum = next.round.roundNumber + 1;
    const qId =
      next.deckQuestionIds[(sdNum - 1) % next.deckQuestionIds.length] ??
      MAIN_SURVEY_QUESTIONS[0]!.id;
    next.round = buildRoundSnapshot(sdNum, qId, true);
    next.phase = "face_off_buzz";
    next.lastEvent = "sudden_death";
    next.lastGuessText = null;
    next.lastGuessTeam = null;
    next.hostCallout =
      "⚡ SUDDEN DEATH (3× TRIPLE POINTS)! Only the #1 TOP ANSWER is on the board — hit it to win the game!";
    return;
  }

  // Main game has a winner -> Advance to Fast Money Bonus Round!
  const winner: FeudTeam = next.team1Score > next.team2Score ? "team1" : "team2";
  next.winnerTeam = winner;
  next.winReason = next.round.isSuddenDeath ? "sudden_death" : "points_victory";
  const winnerMembers = winner === "team1" ? next.team1Members : next.team2Members;
  const winnerIsAllBots = winnerMembers.every((m) => m.isBot);

  if (winnerIsAllBots) {
    next.phase = "finished";
    next.lastEvent = "game_over";
    next.hostCallout = `🏆 ${teamDisplayName(next, winner)} wins ${next.team1Score}–${next.team2Score}!`;
    return;
  }

  next.phase = "fast_money_intro";
  next.lastEvent = "fast_money_start";
  next.hostCallout = `🏆 ${teamDisplayName(next, winner)} wins the main game (${next.team1Score}–${next.team2Score}) and advances to FAST MONEY! Score 200+ points in 2 rapid-fire passes!`;
}

export function applyFeudAction(
  state: FeudGameState,
  actorTeam: FeudTeam,
  actorUserId: string,
  action: FeudAction,
  nowMs: number = Date.now(),
): FeudGameState {
  const next = cloneState(state);
  const r = next.round;
  const q = getMainQuestionById(r.questionId);
  const podium = getPodiumMembers(next);

  const bump = () => {
    next.eventSeq += 1;
  };

  if (action.type === "buzz") {
    if (next.phase !== "face_off_buzz") {
      throw new Error("Buzzer is only active during Face-Off!");
    }
    const allowedPodium = actorTeam === "team1" ? podium.team1 : podium.team2;
    const teamMembers = actorTeam === "team1" ? next.team1Members : next.team2Members;
    if (allowedPodium && allowedPodium.userId !== actorUserId && teamMembers.length > 1) {
      throw new Error(`Wait for ${allowedPodium.username} at the podium to buzz!`);
    }
    r.faceOffBuzzerTeam = actorTeam;
    r.faceOffFirstTeam = actorTeam;
    next.phase = "face_off_answer";
    next.lastEvent = "buzz";
    next.lastGuessTeam = actorTeam;
    next.hostCallout = `🔔 ${teamDisplayName(next, actorTeam)} buzzed in first! Give us your top survey answer!`;
    bump();
    return next;
  }

  if (action.type === "answer") {
    const guess = action.text.trim();
    if (!guess) throw new Error("Enter an answer first!");

    // 1. FACE-OFF FIRST ANSWER
    if (next.phase === "face_off_answer") {
      if (r.faceOffBuzzerTeam !== actorTeam) {
        throw new Error("It is not your team's turn to answer the face-off");
      }
      next.lastGuessText = guess;
      next.lastGuessTeam = actorTeam;
      r.faceOffFirstGuess = guess;
      const matched = matchSurveyAnswer(q, guess);
      const slot = matched ? r.slots.find((s) => s.id === matched.answer.id && !s.revealed) : null;

      if (slot) {
        slot.revealed = true;
        slot.revealedByTeam = actorTeam;
        r.roundPot += slot.points * r.multiplier;
        r.faceOffFirstRank = slot.rank - 1;

        if (r.isSuddenDeath) {
          // Sudden Death: hitting the #1 answer wins immediately!
          r.roundWinnerTeam = actorTeam;
          r.roundPointsAwarded = r.roundPot;
          addTeamScore(next, actorTeam, r.roundPot);
          next.phase = "round_summary";
          next.lastEvent = "board_cleared";
          next.hostCallout = `⚡ SURVEY SAYS: ${slot.label.toUpperCase()} (${slot.points * r.multiplier} pts)! ${teamDisplayName(next, actorTeam)} wins SUDDEN DEATH!`;
          bump();
          return next;
        }

        if (slot.rank === 1) {
          // #1 Top Answer -> Automatic Face-Off Victory!
          r.faceOffWinnerTeam = actorTeam;
          next.phase = "play_or_pass";
          next.lastEvent = "control_won";
          next.hostCallout = `🔥 #1 TOP ANSWER! "${slot.label}" (${slot.points} pts)! ${teamDisplayName(next, actorTeam)} wins control — PLAY or PASS?`;
          bump();
          return next;
        }

        // Lower-ranked answer -> opposing podium player gets 1 chance to top it!
        next.phase = "face_off_challenge";
        next.lastEvent = "reveal";
        next.hostCallout = `✨ Survey says #${slot.rank}: "${slot.label}" (${slot.points} pts)! ${teamDisplayName(next, otherTeam(actorTeam))}, can you beat it?`;
        bump();
        return next;
      }

      // Missed the board on first face-off guess -> Strike flash & challenge!
      r.faceOffFirstRank = null;
      next.phase = "face_off_challenge";
      next.lastEvent = "strike";
      next.hostCallout = `❌ "${guess}" is NOT on the board! ${teamDisplayName(next, otherTeam(actorTeam))}, step up for a chance to take control!`;
      bump();
      return next;
    }

    // 2. FACE-OFF CHALLENGE (2nd podium player tries to beat 1st answer)
    if (next.phase === "face_off_challenge") {
      const challengerTeam = r.faceOffFirstTeam ? otherTeam(r.faceOffFirstTeam) : null;
      if (challengerTeam !== actorTeam || !r.faceOffFirstTeam) {
        throw new Error("Waiting for the opposing podium player to respond");
      }
      next.lastGuessText = guess;
      next.lastGuessTeam = actorTeam;
      r.faceOffSecondGuess = guess;
      const matched = matchSurveyAnswer(q, guess);
      const slot = matched ? r.slots.find((s) => s.id === matched.answer.id && !s.revealed) : null;

      if (slot) {
        slot.revealed = true;
        slot.revealedByTeam = actorTeam;
        r.roundPot += slot.points * r.multiplier;

        if (r.isSuddenDeath) {
          r.roundWinnerTeam = actorTeam;
          r.roundPointsAwarded = r.roundPot;
          addTeamScore(next, actorTeam, r.roundPot);
          next.phase = "round_summary";
          next.lastEvent = "board_cleared";
          next.hostCallout = `⚡ SURVEY SAYS: ${slot.label.toUpperCase()} (${slot.points * r.multiplier} pts)! ${teamDisplayName(next, actorTeam)} wins SUDDEN DEATH!`;
          bump();
          return next;
        }

        const firstRank = r.faceOffFirstRank;
        const beatFirst = firstRank === null || slot.rank - 1 < firstRank;
        const winner = beatFirst ? actorTeam : r.faceOffFirstTeam;
        r.faceOffWinnerTeam = winner;
        next.phase = "play_or_pass";
        next.lastEvent = "control_won";
        next.hostCallout = beatFirst
          ? `🔥 "${slot.label}" (#${slot.rank}, ${slot.points} pts) TOPS IT! ${teamDisplayName(next, winner)} wins the Face-Off — PLAY or PASS?`
          : `✨ "${slot.label}" (#${slot.rank}, ${slot.points} pts) is on the board, but ${teamDisplayName(next, winner)} holds the higher answer! PLAY or PASS?`;
        bump();
        return next;
      }

      // Challenger missed!
      if (r.faceOffFirstRank !== null) {
        // First team had an answer on the board -> First team wins control!
        r.faceOffWinnerTeam = r.faceOffFirstTeam;
        next.phase = "play_or_pass";
        next.lastEvent = "control_won";
        next.hostCallout = `❌ "${guess}" is not on the board! ${teamDisplayName(next, r.faceOffFirstTeam)} wins control — PLAY or PASS?`;
        bump();
        return next;
      }

      // BOTH missed -> move down the line to next face-off attempt!
      r.faceOffBuzzerTeam = null;
      r.faceOffFirstTeam = null;
      r.faceOffFirstRank = null;
      r.faceOffFirstGuess = null;
      r.faceOffSecondGuess = null;
      r.faceOffAttempt += 1;
      next.phase = "face_off_buzz";
      next.lastEvent = "strike";
      next.hostCallout =
        "❌ Strike! Neither player hit the board — next players step up & BUZZ IN!";
      bump();
      return next;
    }

    // 3. MAIN BOARD PLAY (Controlling team clearing answers before 3 strikes!)
    if (next.phase === "playing_board") {
      if (r.controllingTeam !== actorTeam) {
        throw new Error("The other team currently controls the board");
      }
      next.lastGuessText = guess;
      next.lastGuessTeam = actorTeam;
      const matched = matchSurveyAnswer(q, guess);
      const slot = matched ? r.slots.find((s) => s.id === matched.answer.id) : null;

      // Advance lineup cursor to next teammate
      r.lineupCursor[actorTeam] += 1;

      if (slot && !slot.revealed) {
        slot.revealed = true;
        slot.revealedByTeam = actorTeam;
        r.roundPot += slot.points * r.multiplier;

        const allCleared = r.slots.every((s) => s.revealed);
        if (allCleared) {
          r.roundWinnerTeam = actorTeam;
          r.roundPointsAwarded = r.roundPot;
          addTeamScore(next, actorTeam, r.roundPot);
          next.phase = "round_summary";
          next.lastEvent = "board_cleared";
          next.hostCallout = `🎉 BOARD CLEARED! "${slot.label}" (${slot.points}) completes the sweep — ${teamDisplayName(next, actorTeam)} banks ${r.roundPot} points!`;
          bump();
          return next;
        }

        next.lastEvent = "reveal";
        next.hostCallout = `✨ SURVEY SAYS: "${slot.label}" (${slot.points} pts)! Round Bank is now ${r.roundPot}!`;
        bump();
        return next;
      }

      // Wrong answer or already-revealed duplicate -> STRIKE!
      r.strikes += 1;
      const dupReason = slot?.revealed
        ? `"${slot.label}" was already revealed!`
        : `"${guess}" is not on the board!`;

      if (r.strikes >= 3) {
        next.phase = "steal";
        next.lastEvent = "steal_opportunity";
        next.hostCallout = `❌❌❌ THREE STRIKES! ${dupReason} ${teamDisplayName(next, otherTeam(actorTeam))}, huddle up — ONE answer to STEAL ${r.roundPot} points!`;
        bump();
        return next;
      }

      next.lastEvent = "strike";
      next.hostCallout = `${"❌".repeat(r.strikes)} STRIKE ${r.strikes}! ${dupReason} Keep going, ${teamDisplayName(next, actorTeam)}!`;
      bump();
      return next;
    }

    // 4. THE STEAL! (One decisive answer from the opposing team)
    if (next.phase === "steal") {
      const stealingTeam = r.controllingTeam ? otherTeam(r.controllingTeam) : null;
      if (!stealingTeam || stealingTeam !== actorTeam || !r.controllingTeam) {
        throw new Error("Only the stealing team can submit the steal answer");
      }
      next.lastGuessText = guess;
      next.lastGuessTeam = actorTeam;
      const matched = matchSurveyAnswer(q, guess);
      const slot = matched ? r.slots.find((s) => s.id === matched.answer.id && !s.revealed) : null;

      if (slot) {
        slot.revealed = true;
        slot.revealedByTeam = stealingTeam;
        r.roundPot += slot.points * r.multiplier;
        r.roundWinnerTeam = stealingTeam;
        r.roundPointsAwarded = r.roundPot;
        addTeamScore(next, stealingTeam, r.roundPot);
        revealAllSlots(r.slots);
        next.phase = "round_summary";
        next.lastEvent = "steal_success";
        next.hostCallout = `💥 STOLEN!! "${slot.label}" (${slot.points}) IS ON THE BOARD! ${teamDisplayName(next, stealingTeam)} steals ${r.roundPot} points!`;
        bump();
        return next;
      }

      // Steal failed -> Original controlling team keeps the pot!
      const originalTeam = r.controllingTeam;
      r.roundWinnerTeam = originalTeam;
      r.roundPointsAwarded = r.roundPot;
      addTeamScore(next, originalTeam, r.roundPot);
      revealAllSlots(r.slots);
      next.phase = "round_summary";
      next.lastEvent = "steal_fail";
      next.hostCallout = `❌ STEAL FAILED! "${guess}" wasn't there — ${teamDisplayName(next, originalTeam)} keeps the ${r.roundPot} points!`;
      bump();
      return next;
    }

    throw new Error("Answers cannot be submitted in this phase");
  }

  if (action.type === "play_or_pass") {
    if (next.phase !== "play_or_pass") {
      throw new Error("Play or Pass is only available right after winning the Face-Off");
    }
    if (r.faceOffWinnerTeam !== actorTeam) {
      throw new Error("Only the team that won the Face-Off can choose Play or Pass");
    }
    const chosenTeam = action.choice === "play" ? actorTeam : otherTeam(actorTeam);
    r.controllingTeam = chosenTeam;
    r.lineupCursor[chosenTeam] =
      (r.roundNumber + r.faceOffAttempt) %
      Math.max(1, (chosenTeam === "team1" ? next.team1Members : next.team2Members).length);
    next.phase = "playing_board";
    next.lastEvent = action.choice === "play" ? "play_choice" : "pass_choice";
    next.hostCallout =
      action.choice === "play"
        ? `🎙️ ${teamDisplayName(next, actorTeam)} chose to PLAY! Clear the board before 3 strikes!`
        : `🎙️ ${teamDisplayName(next, actorTeam)} chose to PASS! ${teamDisplayName(next, chosenTeam)}, the board is yours — don't get 3 strikes!`;
    bump();
    return next;
  }

  if (action.type === "next_round") {
    if (next.phase !== "round_summary") {
      throw new Error("Round is not finished yet");
    }
    finalizeMainGameIfReady(next);
    bump();
    return next;
  }

  if (action.type === "start_fast_money") {
    if (next.phase !== "fast_money_intro") {
      throw new Error("Fast Money can only be started from the Fast Money intro");
    }
    if (next.winnerTeam !== actorTeam) {
      throw new Error("Only the winning team plays Fast Money");
    }
    const winMembers = next.winnerTeam === "team1" ? next.team1Members : next.team2Members;
    next.fastMoney = {
      questionIds: next.fastMoneyQuestionIds,
      activePass: 1,
      activeQuestionIndex: 0,
      pass1PlayerId: winMembers[0]?.userId ?? actorUserId,
      pass2PlayerId: winMembers[1]?.userId ?? winMembers[0]?.userId ?? actorUserId,
      pass1Answers: [null, null, null, null, null],
      pass2Answers: [null, null, null, null, null],
      pass1Score: 0,
      pass2Score: 0,
      totalScore: 0,
      wonBonus: false,
      lastDuplicateWarning: null,
      passStartedAtMs: nowMs,
    };
    next.phase = "fast_money_p1";
    next.lastEvent = "fast_money_start";
    next.hostCallout =
      "⚡ FAST MONEY PASS 1 — 20 SECONDS on the clock! Answer 5 rapid-fire survey questions!";
    bump();
    return next;
  }

  if (action.type === "skip_fast_money") {
    if (next.phase !== "fast_money_intro") {
      throw new Error("Can only skip Fast Money from the intro screen");
    }
    next.phase = "finished";
    next.lastEvent = "game_over";
    next.hostCallout = `🏆 ${teamDisplayName(next, next.winnerTeam ?? "team1")} wins the game (${next.team1Score}–${next.team2Score})!`;
    bump();
    return next;
  }

  if (action.type === "fast_money_answer") {
    if ((next.phase !== "fast_money_p1" && next.phase !== "fast_money_p2") || !next.fastMoney) {
      throw new Error("Fast Money is not currently active");
    }
    if (next.winnerTeam !== actorTeam) {
      throw new Error("Only the winning team plays Fast Money");
    }
    const fm = next.fastMoney;
    const qIdx = fm.activeQuestionIndex;
    const fmQ = getFastMoneyQuestionById(fm.questionIds[qIdx]!);
    const guess = action.text.trim();
    if (!guess) throw new Error("Type a quick answer or click Pass!");

    if (next.phase === "fast_money_p1") {
      const matched = matchSurveyAnswer(fmQ, guess);
      const pts = matched ? matched.answer.points : 0;
      fm.pass1Answers[qIdx] = {
        questionIndex: qIdx,
        guess,
        matchedLabel: matched?.answer.label ?? null,
        matchedAnswerId: matched?.answer.id ?? null,
        points: pts,
      };
      const pass1Score = fm.pass1Answers.reduce((sum, e) => sum + (e?.points ?? 0), 0);
      const nextIdx = nextUnansweredIndex(fm.pass1Answers, qIdx + 1);
      if (nextIdx === -1) {
        // Pass 1 complete -> move to Pass 2 (25 seconds)!
        next.fastMoney = {
          ...fm,
          activePass: 2,
          activeQuestionIndex: 0,
          pass1Score,
          totalScore: pass1Score,
          lastDuplicateWarning: null,
          passStartedAtMs: nowMs,
        };
        next.phase = "fast_money_p2";
        next.lastEvent = "fast_money_answer";
        next.hostCallout = `⚡ Pass 1 scored ${pass1Score} pts! Now PASS 2 (25 SECONDS) — remember: NO DUPLICATE ANSWERS!`;
      } else {
        next.fastMoney = {
          ...fm,
          activeQuestionIndex: nextIdx,
          pass1Score,
          totalScore: pass1Score,
          lastDuplicateWarning: null,
        };
        next.lastEvent = "fast_money_answer";
        next.hostCallout =
          pts > 0 ? `✅ "${guess}" — ${pts} points!` : `📝 "${guess}" locked in! Next question!`;
      }
      bump();
      return next;
    }

    // PASS 2: Check duplicate against Pass 1!
    const p1Entry = fm.pass1Answers[qIdx];
    if (p1Entry && isFastMoneyDuplicate(fmQ, p1Entry.guess, p1Entry.matchedAnswerId, guess)) {
      next.fastMoney = {
        ...fm,
        lastDuplicateWarning: `UH-UH! "${p1Entry.matchedLabel ?? p1Entry.guess}" was already used in Pass 1 — give a DIFFERENT answer!`,
      };
      next.lastEvent = "fast_money_duplicate";
      next.hostCallout = `🚨 BUZZ! Duplicate answer! "${p1Entry.matchedLabel ?? p1Entry.guess}" was already said — try another!`;
      bump();
      return next;
    }

    const matched = matchSurveyAnswer(fmQ, guess);
    const pts = matched ? matched.answer.points : 0;
    fm.pass2Answers[qIdx] = {
      questionIndex: qIdx,
      guess,
      matchedLabel: matched?.answer.label ?? null,
      matchedAnswerId: matched?.answer.id ?? null,
      points: pts,
    };
    const pass2Score = fm.pass2Answers.reduce((sum, e) => sum + (e?.points ?? 0), 0);
    const totalScore = fm.pass1Score + pass2Score;
    const nextIdx = nextUnansweredIndex(fm.pass2Answers, qIdx + 1);

    if (nextIdx === -1 || totalScore >= FAST_MONEY_TARGET_SCORE) {
      const wonBonus = totalScore >= FAST_MONEY_TARGET_SCORE;
      next.fastMoney = {
        ...fm,
        pass2Score,
        totalScore,
        wonBonus,
        lastDuplicateWarning: null,
      };
      next.phase = "finished";
      next.lastEvent = "fast_money_complete";
      next.hostCallout = wonBonus
        ? `🎉🎉 FAST MONEY GRAND CHAMPION!! ${totalScore} POINTS (200+ TARGET SMASHED)!`
        : `👏 Fast Money finished with ${totalScore} / 200 points — ${teamDisplayName(next, next.winnerTeam ?? "team1")} still wins the show!`;
    } else {
      next.fastMoney = {
        ...fm,
        activeQuestionIndex: nextIdx,
        pass2Score,
        totalScore,
        lastDuplicateWarning: null,
      };
      next.lastEvent = "fast_money_answer";
      next.hostCallout =
        pts > 0
          ? `✅ "${guess}" — ${pts} pts! Total: ${totalScore} / 200!`
          : `📝 "${guess}" — 0 pts! Keep going (${totalScore} / 200)!`;
    }
    bump();
    return next;
  }

  if (action.type === "fast_money_pass") {
    if ((next.phase !== "fast_money_p1" && next.phase !== "fast_money_p2") || !next.fastMoney) {
      throw new Error("Fast Money is not currently active");
    }
    const fm = next.fastMoney;
    const list = next.phase === "fast_money_p1" ? fm.pass1Answers : fm.pass2Answers;
    const nextIdx = nextUnansweredIndex(list, fm.activeQuestionIndex + 1);
    next.fastMoney = {
      ...fm,
      activeQuestionIndex: nextIdx === -1 ? fm.activeQuestionIndex : nextIdx,
      lastDuplicateWarning: null,
    };
    next.hostCallout = "⏭️ Passed! We'll circle back if time remains!";
    bump();
    return next;
  }

  if (action.type === "fast_money_finish_pass") {
    if ((next.phase !== "fast_money_p1" && next.phase !== "fast_money_p2") || !next.fastMoney) {
      throw new Error("Fast Money is not currently active");
    }
    const fm = next.fastMoney;
    if (next.phase === "fast_money_p1") {
      // Fill any unanswered Pass 1 slots with "(No Answer)" 0 pts
      for (let i = 0; i < 5; i++) {
        if (fm.pass1Answers[i] === null) {
          fm.pass1Answers[i] = {
            questionIndex: i,
            guess: "—",
            matchedLabel: null,
            matchedAnswerId: null,
            points: 0,
          };
        }
      }
      const pass1Score = fm.pass1Answers.reduce((sum, e) => sum + (e?.points ?? 0), 0);
      next.fastMoney = {
        ...fm,
        activePass: 2,
        activeQuestionIndex: 0,
        pass1Score,
        totalScore: pass1Score,
        lastDuplicateWarning: null,
        passStartedAtMs: nowMs,
      };
      next.phase = "fast_money_p2";
      next.lastEvent = "fast_money_answer";
      next.hostCallout = `⏱️ TIME'S UP on Pass 1 (${pass1Score} pts)! Pass 2 begins — 25 seconds, NO duplicates!`;
      bump();
      return next;
    }

    for (let i = 0; i < 5; i++) {
      if (fm.pass2Answers[i] === null) {
        fm.pass2Answers[i] = {
          questionIndex: i,
          guess: "—",
          matchedLabel: null,
          matchedAnswerId: null,
          points: 0,
        };
      }
    }
    const pass2Score = fm.pass2Answers.reduce((sum, e) => sum + (e?.points ?? 0), 0);
    const totalScore = fm.pass1Score + pass2Score;
    const wonBonus = totalScore >= FAST_MONEY_TARGET_SCORE;
    next.fastMoney = {
      ...fm,
      pass2Score,
      totalScore,
      wonBonus,
      lastDuplicateWarning: null,
    };
    next.phase = "finished";
    next.lastEvent = "fast_money_complete";
    next.hostCallout = wonBonus
      ? `🎉🎉 FAST MONEY GRAND CHAMPION!! ${totalScore} POINTS!`
      : `⏱️ Time's up! Final Fast Money score: ${totalScore} / 200 points!`;
    bump();
    return next;
  }

  throw new Error("Unsupported Family Feud action");
}

/** Projects the authoritative state into a cheat-proof public view (unrevealed answers stay hidden!). */
export function getPublicFeudView(state: FeudGameState): FeudPublicState {
  const showAll = state.phase === "round_summary" || state.phase === "finished";
  const podium = getPodiumMembers(state);
  const active = getActiveTurnActor(state);

  return {
    mode: state.mode,
    team1Name: state.team1Name,
    team2Name: state.team2Name,
    team1Members: state.team1Members,
    team2Members: state.team2Members,
    phase: state.phase,
    team1Score: state.team1Score,
    team2Score: state.team2Score,
    round: {
      roundNumber: state.round.roundNumber,
      multiplier: state.round.multiplier,
      isSuddenDeath: state.round.isSuddenDeath,
      category: state.round.category,
      prompt: state.round.prompt,
      slots: state.round.slots.map((s) => ({
        id: s.id,
        rank: s.rank,
        label: s.revealed || showAll ? s.label : null,
        points: s.revealed || showAll ? s.points : null,
        revealed: s.revealed,
        revealedByTeam: s.revealedByTeam,
      })),
      roundPot: state.round.roundPot,
      strikes: state.round.strikes,
      faceOffBuzzerTeam: state.round.faceOffBuzzerTeam,
      faceOffFirstTeam: state.round.faceOffFirstTeam,
      faceOffFirstRank: state.round.faceOffFirstRank,
      faceOffFirstGuess: state.round.faceOffFirstGuess,
      faceOffSecondGuess: state.round.faceOffSecondGuess,
      faceOffAttempt: state.round.faceOffAttempt,
      faceOffWinnerTeam: state.round.faceOffWinnerTeam,
      controllingTeam: state.round.controllingTeam,
      activeTeam: active.team,
      activePlayerUserId: active.member?.userId ?? null,
      activePlayerUsername: active.member?.username ?? null,
      podiumTeam1: podium.team1,
      podiumTeam2: podium.team2,
      roundWinnerTeam: state.round.roundWinnerTeam,
      roundPointsAwarded: state.round.roundPointsAwarded,
    },
    fastMoney: state.fastMoney
      ? {
          activePass: state.fastMoney.activePass,
          activeQuestionIndex: state.fastMoney.activeQuestionIndex,
          prompts: state.fastMoney.questionIds.map((qid) => getFastMoneyQuestionById(qid).prompt),
          pass1Answers: state.fastMoney.pass1Answers,
          pass2Answers: state.fastMoney.pass2Answers,
          pass1Score: state.fastMoney.pass1Score,
          pass2Score: state.fastMoney.pass2Score,
          totalScore: state.fastMoney.totalScore,
          wonBonus: state.fastMoney.wonBonus,
          lastDuplicateWarning: state.fastMoney.lastDuplicateWarning,
          passStartedAtMs: state.fastMoney.passStartedAtMs,
        }
      : null,
    winnerTeam: state.winnerTeam,
    winReason: state.winReason,
    hostCallout: state.hostCallout,
    lastGuessText: state.lastGuessText,
    lastGuessTeam: state.lastGuessTeam,
    lastEvent: state.lastEvent,
    eventSeq: state.eventSeq,
  };
}

const BOT_WRONG_GUESSES = [
  "Unicorn",
  "Submarine",
  "Trampoline",
  "Cactus",
  "Rollercoaster",
  "Telescope",
  "Kangaroo",
  "Accordion",
  "Volcano",
  "Spaceship",
  "Pineapple Juice",
  "Skateboard",
  "Paperclip",
  "Snowman",
] as const;

/** Computes a realistic 3-tier AI Bot action for the current phase! */
export function computeFeudBotAction(
  state: FeudGameState,
  profile: FeudBotProfile,
  rng: () => number = Math.random,
): FeudAction | null {
  const r = state.round;
  if (state.phase === "face_off_buzz") {
    return { type: "buzz" };
  }

  if (state.phase === "play_or_pass") {
    // Guru passes occasionally on tricky late-round low hits; mostly plays!
    const passChance =
      profile === "guru" && r.slots.filter((s) => !s.revealed).length >= 5 ? 0.25 : 0.1;
    return { type: "play_or_pass", choice: rng() < passChance ? "pass" : "play" };
  }

  if (
    state.phase === "face_off_answer" ||
    state.phase === "face_off_challenge" ||
    state.phase === "playing_board" ||
    state.phase === "steal"
  ) {
    const unrevealed = r.slots.filter((s) => !s.revealed);
    if (unrevealed.length === 0) return null;

    // Hit accuracy scales smoothly with bot tier & how many answers remain
    const baseHitRate = profile === "guru" ? 0.78 : profile === "professional" ? 0.62 : 0.44;
    const difficultyPenalty =
      state.phase === "playing_board"
        ? (1 - unrevealed.length / Math.max(1, r.slots.length)) * 0.28
        : 0;
    const hitChance = Math.max(0.22, Math.min(0.88, baseHitRate - difficultyPenalty));

    if (rng() < hitChance) {
      // Weighted pick favoring top answers for higher tiers!
      const weights = unrevealed.map((s) => {
        const exp = profile === "guru" ? 1.5 : profile === "professional" ? 1.0 : 0.55;
        return Math.max(1, s.points) ** exp;
      });
      const totalW = weights.reduce((a, b) => a + b, 0);
      let roll = rng() * totalW;
      let chosen = unrevealed[0]!;
      for (let i = 0; i < unrevealed.length; i++) {
        roll -= weights[i]!;
        if (roll <= 0) {
          chosen = unrevealed[i]!;
          break;
        }
      }
      return { type: "answer", text: chosen.label };
    }

    const wrong = BOT_WRONG_GUESSES[Math.floor(rng() * BOT_WRONG_GUESSES.length)]!;
    return { type: "answer", text: wrong };
  }

  if (state.phase === "round_summary") {
    return { type: "next_round" };
  }

  return null;
}

export function calculateFeudEloUpdate(
  winnerElo: number,
  loserElo: number,
  kFactor = 32,
): { winnerNewElo: number; loserNewElo: number; delta: number } {
  const expected = 1 / (1 + 10 ** ((loserElo - winnerElo) / 400));
  const delta = Math.max(1, Math.round(kFactor * (1 - expected)));
  return {
    winnerNewElo: winnerElo + delta,
    loserNewElo: Math.max(100, loserElo - delta),
    delta,
  };
}

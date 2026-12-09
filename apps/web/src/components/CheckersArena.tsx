"use client";

import { useCasino } from "@/components/CasinoProvider";
import { GameNavigatorBar } from "@/components/GameNavigatorBar";
import { MatchChat } from "@/components/MatchChat";
import { QuickPlayLinkCard } from "@/components/QuickPlayLinkCard";
import {
  type CheckersMatchView,
  type CheckersOverviewResponse,
  checkersApi,
} from "@/lib/apiTransport";
import { checkersAudio } from "@casino/game-checkers/audio";
import {
  CHECKERS_ACHIEVEMENTS,
  CHECKERS_RANK_TIERS,
  type CheckersBotDifficulty,
  type CheckersColor,
  type CheckersGameState,
  type CheckersRuleSet,
  type CheckersStepMove,
  type CheckersTimeControl,
  type Coord,
  TIME_CONTROL_LABELS,
  applyCheckersMove,
  coordKey,
  countPieces,
  getLegalStepMoves,
  isDarkSquare,
  squareToNotation,
} from "@casino/game-checkers/logic";
import {
  CHECKERS_PUZZLES,
  type CheckersPuzzle,
  buildPuzzleState,
} from "@casino/game-checkers/puzzles";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type HubTab = "play" | "puzzles" | "live" | "leaderboard" | "profile";

interface FloatingReaction {
  readonly id: string;
  readonly username: string;
  readonly emoji: string;
}

const ALL_TIME_CONTROLS: readonly CheckersTimeControl[] = [
  "bullet",
  "blitz",
  "rapid",
  "classic",
  "unlimited",
];

const QUICK_EMOJIS = ["🔥", "👑", "👏", "😮", "😂", "⚡", "🤝", "💀"] as const;

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function buildShareUrl(matchId: string): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/join/checkers/${matchId}`;
  }
  return `https://rezis-games.vercel.app/join/checkers/${matchId}`;
}

// ── Interactive Tactile Checkers Board Component ────────────────────────────

interface CheckersBoardProps {
  readonly state: CheckersGameState;
  readonly legalMoves: readonly CheckersStepMove[];
  readonly interactive: boolean;
  readonly flipped: boolean;
  readonly selected: Coord | null;
  readonly onSelect: (coord: Coord | null) => void;
  readonly onMove: (from: Coord, to: Coord) => void;
}

function CheckersBoard({
  state,
  legalMoves,
  interactive,
  flipped,
  selected,
  onSelect,
  onMove,
}: CheckersBoardProps) {
  const size = state.boardSize;

  const mandatoryCapturePieces = useMemo(() => {
    const set = new Set<string>();
    const hasCapture = legalMoves.some((m) => m.captured !== null);
    if (!hasCapture || !interactive) return set;
    for (const m of legalMoves) {
      set.add(coordKey(m.from));
    }
    return set;
  }, [legalMoves, interactive]);

  const selectableSources = useMemo(() => {
    const set = new Set<string>();
    if (!interactive) return set;
    for (const m of legalMoves) set.add(coordKey(m.from));
    return set;
  }, [legalMoves, interactive]);

  const destinationsForSelected = useMemo(() => {
    const map = new Map<string, CheckersStepMove>();
    if (!selected || !interactive) return map;
    for (const m of legalMoves) {
      if (m.from.r === selected.r && m.from.c === selected.c) {
        map.set(coordKey(m.to), m);
      }
    }
    return map;
  }, [selected, legalMoves, interactive]);

  const pendingCapKeys = useMemo(
    () => new Set(state.pendingCaptures.map(coordKey)),
    [state.pendingCaptures],
  );

  const rowOrder = useMemo(
    () => Array.from({ length: size }, (_, i) => (flipped ? size - 1 - i : i)),
    [size, flipped],
  );
  const colOrder = useMemo(
    () => Array.from({ length: size }, (_, i) => (flipped ? size - 1 - i : i)),
    [size, flipped],
  );

  const handleCellClick = (r: number, c: number) => {
    if (!interactive) return;
    const key = `${r},${c}`;

    // 1. Clicking a highlighted legal destination executes the move!
    const destMove = destinationsForSelected.get(key);
    if (selected && destMove) {
      onMove(selected, { r, c });
      return;
    }

    // 2. Clicking a selectable piece selects (or deselects) it
    if (selectableSources.has(key)) {
      if (selected && selected.r === r && selected.c === c) {
        onSelect(null);
      } else {
        checkersAudio.playSelect();
        onSelect({ r, c });
      }
      return;
    }

    onSelect(null);
  };

  return (
    <div className="mx-auto w-full max-w-[560px] select-none rounded-2xl border-4 border-[#5c361e] bg-gradient-to-br from-[#3b2112] via-[#2b170d] to-[#1e1008] p-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.65)] sm:p-2.5">
      <div
        className="grid aspect-square w-full overflow-hidden rounded-xl border border-amber-500/30"
        style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}
      >
        {rowOrder.map((r) =>
          colOrder.map((c) => {
            const dark = isDarkSquare(r, c);
            const piece = state.board[r]?.[c] ?? null;
            const key = `${r},${c}`;
            const isSelected = Boolean(selected && selected.r === r && selected.c === c);
            const destMove = destinationsForSelected.get(key);
            const isMandatory = mandatoryCapturePieces.has(key);
            const isSelectable = selectableSources.has(key);
            const isPendingCap = pendingCapKeys.has(key);
            const isLastFrom =
              state.lastMove && state.lastMove.from.r === r && state.lastMove.from.c === c;
            const isLastTo =
              state.lastMove && state.lastMove.to.r === r && state.lastMove.to.c === c;

            return (
              <button
                key={`sq-${r}-${c}`}
                type="button"
                disabled={!dark || (!interactive && !piece)}
                onClick={() => handleCellClick(r, c)}
                className={`relative flex aspect-square items-center justify-center transition ${
                  dark
                    ? isSelected
                      ? "bg-[#1d4e4f] ring-2 ring-inset ring-cyan-300"
                      : isLastFrom || isLastTo
                        ? "bg-[#5a421e]"
                        : "bg-[#3d2517] hover:bg-[#492d1c]"
                    : "bg-[#e7d3b3]"
                } ${destMove ? "cursor-pointer" : isSelectable ? "cursor-pointer" : "cursor-default"}`}
              >
                {/* Subtle official draughts notation number on dark squares */}
                {dark && (
                  <span className="pointer-events-none absolute left-0.5 top-0.5 text-[8px] font-bold text-amber-200/30 sm:text-[9px]">
                    {squareToNotation(r, c, size)}
                  </span>
                )}

                {/* Legal Move Target Indicator */}
                {destMove && !piece && (
                  <span
                    className={`pointer-events-none flex items-center justify-center rounded-full ${
                      destMove.captured
                        ? "h-[58%] w-[58%] animate-pulse border-2 border-amber-300 bg-rose-500/45 shadow-[0_0_12px_rgba(251,191,36,0.75)]"
                        : "h-[34%] w-[34%] bg-emerald-400/85 shadow-[0_0_10px_rgba(52,211,153,0.85)]"
                    }`}
                  />
                )}

                {/* Tactile 3D-Styled Checker Disc */}
                {piece && (
                  <div
                    className={`relative flex h-[78%] w-[78%] items-center justify-center rounded-full border-2 transition-transform duration-150 ${
                      piece.color === "red"
                        ? "border-red-300/80 bg-gradient-to-br from-red-500 via-red-600 to-red-900 shadow-[0_4px_10px_rgba(0,0,0,0.6),inset_0_2px_4px_rgba(255,200,200,0.4)]"
                        : "border-slate-300 bg-gradient-to-br from-white via-slate-100 to-slate-400 shadow-[0_4px_10px_rgba(0,0,0,0.55),inset_0_2px_4px_rgba(255,255,255,0.9)]"
                    } ${
                      isSelected
                        ? "scale-110 ring-2 ring-cyan-300 ring-offset-1 ring-offset-[#1d4e4f]"
                        : isMandatory
                          ? "ring-2 ring-amber-300 animate-pulse"
                          : isSelectable
                            ? "hover:scale-105"
                            : ""
                    } ${isPendingCap ? "opacity-40 ring-2 ring-rose-500" : ""}`}
                  >
                    {/* Inner sculpted ridge */}
                    <div
                      className={`flex h-[68%] w-[68%] items-center justify-center rounded-full border ${
                        piece.color === "red"
                          ? "border-red-300/45 bg-red-700/40"
                          : "border-slate-400/50 bg-slate-200/50"
                      }`}
                    >
                      {piece.king && (
                        <span
                          className={`drop-shadow ${
                            size === 10 ? "text-[11px] sm:text-sm" : "text-sm sm:text-lg"
                          }`}
                          title="King"
                        >
                          👑
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </button>
            );
          }),
        )}
      </div>
    </div>
  );
}

// ── Main Checkers & Draughts Arena Component ────────────────────────────────

export function CheckersArena() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, muted, toggleMuted, loginAsGuest, subscribeRealtime } = useCasino();

  const [hubTab, setHubTab] = useState<HubTab>("play");
  const [lbScope, setLbScope] = useState<"global" | "weekly" | "friends">("global");
  const [overview, setOverview] = useState<CheckersOverviewResponse | null>(null);
  const [match, setMatch] = useState<CheckersMatchView | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Room Builder state
  const [ruleSet, setRuleSet] = useState<CheckersRuleSet>("american");
  const [boardSize, setBoardSize] = useState<8 | 10>(8);
  const [isRanked, setIsRanked] = useState<boolean>(true);
  const [timeControl, setTimeControl] = useState<CheckersTimeControl>("rapid");
  const [botDifficulty, setBotDifficulty] = useState<CheckersBotDifficulty>("medium");
  const [joinCodeInput, setJoinCodeInput] = useState("");

  // Active Match board state
  const [selected, setSelected] = useState<Coord | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [showChatMobile, setShowChatMobile] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [finishBannerExtras, setFinishBannerExtras] = useState<{
    eloDelta?: number;
    achievements: readonly string[];
  } | null>(null);

  // Puzzle Mode interactive state
  const [activePuzzle, setActivePuzzle] = useState<CheckersPuzzle>(CHECKERS_PUZZLES[0]!);
  const [puzzleState, setPuzzleState] = useState<CheckersGameState>(() =>
    buildPuzzleState(CHECKERS_PUZZLES[0]!),
  );
  const [puzzleStepIdx, setPuzzleStepIdx] = useState(0);
  const [puzzleReplyIdx, setPuzzleReplyIdx] = useState(0);
  const [puzzleSelected, setPuzzleSelected] = useState<Coord | null>(null);
  const [puzzleHintVisible, setPuzzleHintVisible] = useState(false);
  const [puzzleStatus, setPuzzleStatus] = useState<"solving" | "solved" | "wrong">("solving");

  const prevStatusRef = useRef<string | null>(null);
  const lastTickSecRef = useRef<number | null>(null);

  useEffect(() => {
    checkersAudio.muted = muted;
  }, [muted]);

  const showToastMsg = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2600);
  }, []);

  const ensureSignedIn = useCallback(async () => {
    if (user) return true;
    try {
      await loginAsGuest();
      return true;
    } catch {
      setError("Please sign in or tap Instant Play to enter Checkers Arena");
      return false;
    }
  }, [user, loginAsGuest]);

  const loadOverview = useCallback(
    async (scope: "global" | "weekly" | "friends" = lbScope) => {
      try {
        const res = await checkersApi.overview(scope);
        setOverview(res);
      } catch {
        // ignore transient errors
      }
    },
    [lbScope],
  );

  // URL query sync
  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam === "leaderboard") setHubTab("leaderboard");
    else if (tabParam === "puzzles") setHubTab("puzzles");
    else if (tabParam === "live") setHubTab("live");
    else if (tabParam === "profile") setHubTab("profile");

    const matchParam = searchParams.get("match");
    if (matchParam && match?.id !== matchParam) {
      setLoading(true);
      void checkersApi
        .getMatch(matchParam)
        .then((res) => {
          setMatch(res.match);
          setFlipped(res.match.myColor === "white");
          setClockOffsetMs(res.match.serverNowMs - Date.now());
        })
        .catch((err) => setError(err instanceof Error ? err.message : "Could not load room"))
        .finally(() => setLoading(false));
    }
  }, [searchParams, match?.id]);

  const viewerUid = user?.id ?? null;
  useEffect(() => {
    void viewerUid;
    void loadOverview(lbScope);
  }, [loadOverview, lbScope, viewerUid]);

  // Real-time WebSocket listener (`ck:update` & `ck:react`)
  useEffect(() => {
    return subscribeRealtime((event) => {
      if (event.type === "ck:update") {
        setMatch((cur) => {
          if (!cur) return cur;
          if (cur.id === event.match.id) {
            setClockOffsetMs(event.match.serverNowMs - Date.now());
            return event.match;
          }
          // Follow instant rematch automatically when opponent starts one!
          if (
            cur.status === "finished" &&
            event.match.myColor !== null &&
            event.match.createdAt > cur.createdAt
          ) {
            router.replace(`/checkers?match=${event.match.id}`);
            setFlipped(event.match.myColor === "white");
            setClockOffsetMs(event.match.serverNowMs - Date.now());
            return event.match;
          }
          return cur;
        });
      } else if (event.type === "ck:react") {
        if (!match || event.matchId !== match.id) return;
        checkersAudio.playEmojiPop();
        const item: FloatingReaction = {
          id: `${event.createdAt}-${event.userId}-${Math.random()}`,
          username: event.username,
          emoji: event.emoji,
        };
        setReactions((prev) => [...prev.slice(-4), item]);
        window.setTimeout(() => {
          setReactions((prev) => prev.filter((r) => r.id !== item.id));
        }, 2800);
      }
    });
  }, [subscribeRealtime, match, router]);

  // Auto-select piece if locked in a multi-capture chain!
  useEffect(() => {
    if (!match) return;
    if (match.state.mustContinueFrom && match.myColor === match.state.turn) {
      setSelected(match.state.mustContinueFrom);
    } else if (match.myColor !== match.state.turn) {
      setSelected(null);
    }
  }, [match]);

  // Victory/Defeat SFX when match transitions to finished
  useEffect(() => {
    if (!match) {
      prevStatusRef.current = null;
      return;
    }
    if (prevStatusRef.current === "playing" && match.status === "finished") {
      if (match.winnerColor === match.myColor) checkersAudio.playVictory();
      else if (match.winnerColor && match.winnerColor !== "draw") checkersAudio.playDefeat();
      void loadOverview(lbScope);
    }
    prevStatusRef.current = match.status;
  }, [match, loadOverview, lbScope]);

  // Live countdown ticker when clock is active
  useEffect(() => {
    if (!match || match.status !== "playing" || match.initialTimeMs <= 0) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [match]);

  const liveClocks = useMemo(() => {
    if (!match) return { red: 0, white: 0 };
    if (match.initialTimeMs <= 0) return { red: 0, white: 0 };
    if (match.status !== "playing") {
      return { red: match.state.redTimeMs, white: match.state.whiteTimeMs };
    }
    const elapsed = Math.max(0, nowMs + clockOffsetMs - match.state.lastMoveAtMs);
    return {
      red:
        match.state.turn === "red"
          ? Math.max(0, match.state.redTimeMs - elapsed)
          : match.state.redTimeMs,
      white:
        match.state.turn === "white"
          ? Math.max(0, match.state.whiteTimeMs - elapsed)
          : match.state.whiteTimeMs,
    };
  }, [match, nowMs, clockOffsetMs]);

  // Urgent tick audio in last 10s + poll server on timeout!
  useEffect(() => {
    if (!match || match.status !== "playing" || match.initialTimeMs <= 0) return;
    const activeMs = match.state.turn === "red" ? liveClocks.red : liveClocks.white;
    const sec = Math.ceil(activeMs / 1000);
    if (
      match.myColor === match.state.turn &&
      sec > 0 &&
      sec <= 10 &&
      lastTickSecRef.current !== sec
    ) {
      lastTickSecRef.current = sec;
      checkersAudio.playTick(sec <= 5);
    }
    if (activeMs <= 0) {
      void checkersApi
        .getMatch(match.id)
        .then((res) => setMatch(res.match))
        .catch(() => {});
    }
  }, [liveClocks, match]);

  // ── Match Navigation & Actions ───────────────────────────────────────────

  const enterMatch = useCallback(
    (m: CheckersMatchView) => {
      setMatch(m);
      setSelected(null);
      setFinishBannerExtras(null);
      setError(null);
      setFlipped(m.myColor === "white");
      setClockOffsetMs(m.serverNowMs - Date.now());
      router.replace(`/checkers?match=${m.id}`);
    },
    [router],
  );

  const handleLeaveMatch = () => {
    setMatch(null);
    setSelected(null);
    setFinishBannerExtras(null);
    router.replace("/checkers");
    void loadOverview(lbScope);
  };

  const handleStartBotOrRoom = async (opts: {
    vsBot: boolean;
    isPublic: boolean;
    mode?: "classic" | "international" | "ranked" | "casual" | "blitz" | "tournament";
  }) => {
    if (!(await ensureSignedIn())) return;
    setBusy("create");
    setError(null);
    try {
      const res = await checkersApi.createMatch({
        ruleSet,
        mode:
          opts.mode ??
          (ruleSet === "international" ? "international" : isRanked ? "ranked" : "casual"),
        boardSize,
        isRanked: opts.mode === "tournament" ? true : isRanked,
        timeControl: opts.mode === "blitz" ? "blitz" : timeControl,
        isPublic: opts.isPublic,
        vsBot: opts.vsBot,
        botDifficulty,
      });
      enterMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create Checkers match");
    } finally {
      setBusy(null);
    }
  };

  const handleQuickMatch = async () => {
    if (!(await ensureSignedIn())) return;
    setBusy("quick");
    setError(null);
    try {
      const res = await checkersApi.quickMatch({ ruleSet, isRanked, timeControl });
      enterMatch(res.match);
      showToastMsg(
        res.joinedExisting
          ? "⚡ Matched with an opponent — game on!"
          : "🏟️ Public room opened — waiting for challenger!",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Quick match failed");
    } finally {
      setBusy(null);
    }
  };

  const handleJoinCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim().toUpperCase();
    if (!cleaned) return;
    if (!(await ensureSignedIn())) return;
    setBusy("code");
    setError(null);
    try {
      const res = await checkersApi.joinCode(cleaned);
      setJoinCodeInput("");
      enterMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Room code not found");
    } finally {
      setBusy(null);
    }
  };

  const handleBoardMove = async (from: Coord, to: Coord) => {
    if (!match || busy) return;
    setBusy("move");
    setError(null);
    try {
      const res = await checkersApi.move(match.id, from, to);
      if (res.promoted) checkersAudio.playCrown();
      else if (res.captured) checkersAudio.playCapture(1);
      else checkersAudio.playSlide();

      setMatch(res.match);
      setClockOffsetMs(res.match.serverNowMs - Date.now());
      if (!res.chainContinues) setSelected(null);
      if (
        res.match.status === "finished" &&
        (res.match.eloDelta !== undefined || res.match.newlyUnlockedAchievements?.length)
      ) {
        setFinishBannerExtras({
          eloDelta: res.match.eloDelta,
          achievements: res.match.newlyUnlockedAchievements ?? [],
        });
      }
    } catch (err) {
      showToastMsg(err instanceof Error ? err.message : "Illegal move");
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async (text: string, kind: "code" | "link") => {
    try {
      await navigator.clipboard?.writeText(text);
      if (kind === "code") {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
      }
      showToastMsg(kind === "code" ? `Copied code ${text}` : "Invite link copied!");
    } catch {
      showToastMsg("Copy manually");
    }
  };

  // ── Puzzle Mode Handlers ─────────────────────────────────────────────────

  const loadPuzzle = (puz: CheckersPuzzle) => {
    setActivePuzzle(puz);
    setPuzzleState(buildPuzzleState(puz));
    setPuzzleStepIdx(0);
    setPuzzleReplyIdx(0);
    setPuzzleSelected(null);
    setPuzzleHintVisible(false);
    setPuzzleStatus("solving");
  };

  const handlePuzzleMove = async (from: Coord, to: Coord) => {
    if (puzzleStatus !== "solving") return;
    const expected = activePuzzle.solution[puzzleStepIdx];
    if (
      !expected ||
      expected.from.r !== from.r ||
      expected.from.c !== from.c ||
      expected.to.r !== to.r ||
      expected.to.c !== to.c
    ) {
      checkersAudio.playDefeat();
      setPuzzleStatus("wrong");
      showToastMsg("Not the winning tactic — try again or tap Hint!");
      window.setTimeout(() => setPuzzleStatus("solving"), 1100);
      return;
    }

    const res = applyCheckersMove(puzzleState, from, to);
    if (!res.ok) return;
    if (res.promoted) checkersAudio.playCrown();
    else if (res.captured) checkersAudio.playCapture(puzzleStepIdx + 1);
    else checkersAudio.playSlide();

    let nextSt = res.state;
    const nextStep = puzzleStepIdx + 1;
    let nextRepIdx = puzzleReplyIdx;

    // Auto-play forced opponent reply if puzzle continues to a second turn
    if (!res.chainContinues && nextSt.phase === "playing" && activePuzzle.replies?.[nextRepIdx]) {
      const rep = activePuzzle.replies[nextRepIdx]!;
      nextRepIdx++;
      const repRes = applyCheckersMove(nextSt, rep.from, rep.to);
      if (repRes.ok) nextSt = repRes.state;
    }

    setPuzzleState(nextSt);
    setPuzzleStepIdx(nextStep);
    setPuzzleReplyIdx(nextRepIdx);
    setPuzzleSelected(res.chainContinues ? to : null);

    if (nextStep >= activePuzzle.solution.length || nextSt.phase === "finished") {
      setPuzzleStatus("solved");
      checkersAudio.playVictory();
      const isDaily = activePuzzle.id === overview?.dailyPuzzleId;
      if (user) {
        try {
          const saved = await checkersApi.solvePuzzle(activePuzzle.id, isDaily);
          showToastMsg(
            saved.bonusPoints > 0
              ? `🎉 Puzzle Solved! +${saved.bonusPoints} Weekly Pts!`
              : "🎉 Brilliant Tactic Solved!",
          );
          void loadOverview(lbScope);
        } catch {
          showToastMsg("🎉 Brilliant Tactic Solved!");
        }
      } else {
        showToastMsg("🎉 Brilliant Tactic Solved!");
      }
    }
  };

  // ── RENDER: ACTIVE MATCH ROOM ────────────────────────────────────────────
  if (match) {
    const gs = match.state;
    const counts = countPieces(gs.board);
    const isMyTurn = match.status === "playing" && match.myColor === gs.turn;
    const topColor: CheckersColor = flipped ? "red" : "white";
    const bottomColor: CheckersColor = flipped ? "white" : "red";
    const topSeat = topColor === "red" ? match.red : match.white;
    const bottomSeat = bottomColor === "red" ? match.red : match.white;
    const topClock = topColor === "red" ? liveClocks.red : liveClocks.white;
    const bottomClock = bottomColor === "red" ? liveClocks.red : liveClocks.white;
    const topPieces = topColor === "red" ? counts.red : counts.white;
    const bottomPieces = bottomColor === "red" ? counts.red : counts.white;
    const hasMandatoryCap = isMyTurn && match.legalMoves.some((m) => m.captured !== null);

    const pendingDrawFromOpp =
      gs.drawOfferBy !== null && match.myColor !== null && gs.drawOfferBy !== match.myColor;
    const pendingUndoFromOpp =
      gs.undoRequestBy !== null && match.myColor !== null && gs.undoRequestBy !== match.myColor;

    return (
      <div className="mx-auto max-w-6xl space-y-3 px-2.5 pb-10 pt-2 sm:space-y-4 sm:px-4">
        <GameNavigatorBar mode="pvp" currentSlug="checkers" />

        {toast && (
          <div className="fixed left-1/2 top-20 z-50 -translate-x-1/2 animate-feud-pop rounded-full border border-amber-400/60 bg-slate-950/95 px-4 py-2 text-xs font-black text-amber-200 shadow-2xl sm:text-sm">
            {toast}
          </div>
        )}

        {reactions.length > 0 && (
          <div className="pointer-events-none fixed bottom-24 right-4 z-40 flex flex-col items-end gap-1.5">
            {reactions.map((r) => (
              <div
                key={r.id}
                className="animate-feud-pop flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-900/90 px-3 py-1 text-xs font-bold text-white shadow-xl"
              >
                <span className="text-lg">{r.emoji}</span>
                <span>{r.username}</span>
              </div>
            ))}
          </div>
        )}

        {/* Top Match Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/30 bg-gradient-to-r from-[#23120d] via-[#131727] to-[#0e1922] p-3 shadow-xl">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleLeaveMatch}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-white/10"
            >
              ← Hub
            </button>
            <span className="rounded-full border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-xs font-black text-amber-200">
              {match.ruleSet === "international"
                ? "🌍 International 10×10"
                : `♟️ American ${match.boardSize}×${match.boardSize}`}
            </span>
            <span
              className={`rounded-full border px-2 py-1 text-[11px] font-black ${
                match.isRanked
                  ? "border-red-400/45 bg-red-500/15 text-red-200"
                  : "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
              }`}
            >
              {match.isRanked ? "🏆 Ranked ELO" : "🎮 Casual"}
            </span>
            <span className="rounded-full bg-white/5 px-2 py-1 text-[11px] font-bold text-slate-300">
              {TIME_CONTROL_LABELS[match.timeControl].icon}{" "}
              {TIME_CONTROL_LABELS[match.timeControl].short}
            </span>
            {match.isSpectator && (
              <span className="rounded-full border border-purple-400/50 bg-purple-500/20 px-2.5 py-1 text-[11px] font-black text-purple-200">
                👁️ SPECTATING
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopy(match.roomCode, "code")}
              className="rounded-lg border border-white/15 bg-slate-900/75 px-2.5 py-1.5 font-mono text-xs font-black text-amber-300"
            >
              {copiedCode ? "✓ COPIED" : `CODE: ${match.roomCode}`}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy(buildShareUrl(match.id), "link")}
              className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-bold text-cyan-200"
            >
              {copiedLink ? "✓ Link" : "🔗 Invite"}
            </button>
            {match.spectatorCount > 0 && (
              <span className="rounded-lg bg-white/5 px-2 py-1.5 text-xs font-bold text-slate-300">
                👁️ {match.spectatorCount}
              </span>
            )}
            <button
              type="button"
              onClick={toggleMuted}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-slate-200"
            >
              {muted ? "🔇" : "🔊"}
            </button>
          </div>
        </div>

        {/* Tournament Bracket Strip */}
        {match.tournament && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/45 bg-gradient-to-r from-amber-500/15 via-yellow-500/10 to-red-500/15 px-4 py-2.5 text-xs">
            <span className="font-black text-amber-200">
              🏆 Knockout Tournament —{" "}
              {match.tournament.round === "champion"
                ? "👑 YOU ARE THE TOURNAMENT CHAMPION!"
                : match.tournament.round === "final"
                  ? "GRAND FINAL"
                  : "SEMIFINAL MATCH"}
            </span>
            <span className="text-slate-300">
              {match.tournament.round === "semifinal"
                ? `Finalist waiting: ${match.tournament.otherSemiWinner}`
                : "Winner takes the Championship Trophy!"}
            </span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200">
            {error}
          </div>
        )}

        {/* Waiting Lobby Banner when waiting for Player 2 */}
        {match.status === "lobby" && (
          <div className="rounded-2xl border border-cyan-400/40 bg-[#0d1629] p-5 text-center shadow-xl">
            <div className="text-3xl">⏳</div>
            <h2 className="mt-2 text-lg font-black text-white">Waiting for Opponent to Join…</h2>
            <p className="mt-1 text-xs text-slate-300">
              Share room code{" "}
              <span className="font-mono font-black text-amber-300">{match.roomCode}</span> or tap{" "}
              <strong>🔗 Invite</strong> to send a 1-click link!
            </p>
            {match.myColor === null && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={async () => {
                  if (!(await ensureSignedIn())) return;
                  setBusy("join");
                  try {
                    const res = await checkersApi.join(match.id);
                    enterMatch(res.match);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Could not join");
                  } finally {
                    setBusy(null);
                  }
                }}
                className="mt-4 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-6 py-2.5 text-xs font-black text-slate-950"
              >
                ⚔️ Take White Seat &amp; Start Game
              </button>
            )}
          </div>
        )}

        {/* Main 2-Column Playing Arena */}
        <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
          {/* Left: Top Player Strip + Board + Bottom Player Strip + Controls */}
          <div className="space-y-2.5">
            {/* Victory / Draw Result Card */}
            {match.status === "finished" && (
              <div className="rounded-2xl border border-amber-400/55 bg-gradient-to-br from-[#2b170c] via-[#13182a] to-[#0a211e] p-4 shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-black uppercase tracking-widest text-amber-300">
                      {match.winnerColor === "draw"
                        ? "🤝 Match Drawn"
                        : match.winnerColor === match.myColor
                          ? "🏆 Victory!"
                          : "Match Complete"}
                    </div>
                    <h3 className="mt-0.5 text-lg font-black text-white">
                      {match.winnerColor === "draw"
                        ? "Draw"
                        : `${match.winnerColor === "red" ? match.red.username : (match.white?.username ?? "White")} Wins!`}
                    </h3>
                    {match.winReason && <p className="text-xs text-slate-300">{match.winReason}</p>}
                    {finishBannerExtras && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {finishBannerExtras.eloDelta !== undefined &&
                          finishBannerExtras.eloDelta !== 0 && (
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-black ${
                                finishBannerExtras.eloDelta > 0
                                  ? "bg-emerald-400 text-slate-950"
                                  : "bg-rose-500/25 text-rose-200"
                              }`}
                            >
                              {finishBannerExtras.eloDelta > 0 ? "+" : ""}
                              {finishBannerExtras.eloDelta} ELO
                            </span>
                          )}
                        {finishBannerExtras.achievements.map((id) => {
                          const def = CHECKERS_ACHIEVEMENTS.find((a) => a.id === id);
                          return def ? (
                            <span
                              key={id}
                              className="rounded-full border border-amber-400/50 bg-amber-500/20 px-2.5 py-0.5 text-xs font-black text-amber-200"
                            >
                              {def.icon} {def.title}
                            </span>
                          ) : null;
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {match.myColor !== null && (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={async () => {
                          setBusy("rematch");
                          try {
                            const res = await checkersApi.rematch(match.id);
                            enterMatch(res.match);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Rematch failed");
                          } finally {
                            setBusy(null);
                          }
                        }}
                        className="rounded-xl bg-gradient-to-r from-amber-400 to-red-400 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg hover:brightness-110"
                      >
                        {match.tournament?.round === "semifinal" && match.winnerColor === "red"
                          ? "🏆 Play Grand Final →"
                          : "🔁 Rematch"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleLeaveMatch}
                      className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white"
                    >
                      Back to Hub
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Pending Draw / Undo Request Alerts */}
            {pendingDrawFromOpp && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2.5 text-xs">
                <span className="font-bold text-amber-100">🤝 Opponent offered a Draw!</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await checkersApi.draw(match.id, "accept");
                      setMatch(res.match);
                    }}
                    className="rounded-lg bg-emerald-400 px-3 py-1 font-black text-slate-950"
                  >
                    Accept Draw
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await checkersApi.draw(match.id, "decline");
                      setMatch(res.match);
                    }}
                    className="rounded-lg bg-white/10 px-3 py-1 font-bold text-slate-200"
                  >
                    Decline
                  </button>
                </div>
              </div>
            )}

            {pendingUndoFromOpp && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3.5 py-2.5 text-xs">
                <span className="font-bold text-cyan-100">↩ Opponent requested an Undo!</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await checkersApi.undo(match.id, "accept");
                      setMatch(res.match);
                    }}
                    className="rounded-lg bg-cyan-400 px-3 py-1 font-black text-slate-950"
                  >
                    Approve Undo
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await checkersApi.undo(match.id, "decline");
                      setMatch(res.match);
                    }}
                    className="rounded-lg bg-white/10 px-3 py-1 font-bold text-slate-200"
                  >
                    Decline
                  </button>
                </div>
              </div>
            )}

            {/* Top Seat Bar */}
            <div
              className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
                match.status === "playing" && gs.turn === topColor
                  ? "border-amber-400/70 bg-amber-500/10 shadow-[0_0_16px_rgba(251,191,36,0.18)]"
                  : "border-white/10 bg-[#0d1424]/95"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`h-5 w-5 rounded-full border-2 ${
                    topColor === "red" ? "border-red-300 bg-red-600" : "border-slate-300 bg-white"
                  }`}
                />
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-black text-white sm:text-sm">
                    <span>{topSeat ? topSeat.username : "Open Seat"}</span>
                    {topSeat && (
                      <span className="text-[11px] text-amber-300">
                        {topSeat.rank.icon} {topSeat.elo}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-bold text-slate-400">
                    {topColor.toUpperCase()} • {topPieces} pieces left
                  </div>
                </div>
              </div>
              {match.initialTimeMs > 0 && (
                <div
                  className={`rounded-lg px-3 py-1 font-mono text-sm font-black ${
                    gs.turn === topColor && topClock <= 15_000
                      ? "animate-pulse bg-rose-500/25 text-rose-300"
                      : gs.turn === topColor
                        ? "bg-amber-400 text-slate-950"
                        : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {formatClock(topClock)}
                </div>
              )}
            </div>

            {/* Mandatory Capture Alert Pill */}
            {hasMandatoryCap && (
              <div className="rounded-lg border border-amber-400/55 bg-amber-500/15 py-1.5 text-center text-xs font-black text-amber-200">
                {gs.mustContinueFrom
                  ? "⚡ MULTI-CAPTURE! Continue jumping with the highlighted piece!"
                  : match.ruleSet === "international"
                    ? "⚡ MANDATORY MAXIMUM CAPTURE! Jump the longest capture line!"
                    : "⚡ MANDATORY CAPTURE! Select a glowing piece to jump!"}
              </div>
            )}

            {/* The Interactive Checkers Board */}
            <CheckersBoard
              state={gs}
              legalMoves={match.legalMoves}
              interactive={isMyTurn && busy === null}
              flipped={flipped}
              selected={selected}
              onSelect={setSelected}
              onMove={(from, to) => void handleBoardMove(from, to)}
            />

            {/* Bottom Seat Bar */}
            <div
              className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
                match.status === "playing" && gs.turn === bottomColor
                  ? "border-emerald-400/70 bg-emerald-500/10 shadow-[0_0_16px_rgba(16,185,129,0.2)]"
                  : "border-white/10 bg-[#0d1424]/95"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`h-5 w-5 rounded-full border-2 ${
                    bottomColor === "red"
                      ? "border-red-300 bg-red-600"
                      : "border-slate-300 bg-white"
                  }`}
                />
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-black text-white sm:text-sm">
                    <span>{bottomSeat ? bottomSeat.username : "Open Seat"}</span>
                    {bottomSeat && (
                      <span className="text-[11px] text-amber-300">
                        {bottomSeat.rank.icon} {bottomSeat.elo}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-bold text-slate-400">
                    {bottomColor.toUpperCase()} • {bottomPieces} pieces left
                  </div>
                </div>
              </div>
              {match.initialTimeMs > 0 && (
                <div
                  className={`rounded-lg px-3 py-1 font-mono text-sm font-black ${
                    gs.turn === bottomColor && bottomClock <= 15_000
                      ? "animate-pulse bg-rose-500/25 text-rose-300"
                      : gs.turn === bottomColor
                        ? "bg-emerald-400 text-slate-950"
                        : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {formatClock(bottomClock)}
                </div>
              )}
            </div>

            {/* In-Game Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0d1424]/95 p-2.5">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10"
                >
                  🔄 Flip
                </button>
                {match.status === "playing" && match.myColor && !match.isRanked && (
                  <button
                    type="button"
                    disabled={gs.undoStack.length === 0 || busy !== null}
                    onClick={async () => {
                      setBusy("undo");
                      try {
                        const res = await checkersApi.undo(match.id, "request");
                        setMatch(res.match);
                        showToastMsg(
                          match.isBotMatch ? "↩ Move undone!" : "↩ Undo request sent to opponent!",
                        );
                      } catch (err) {
                        showToastMsg(err instanceof Error ? err.message : "Undo unavailable");
                      } finally {
                        setBusy(null);
                      }
                    }}
                    className="rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-bold text-cyan-200 disabled:opacity-40"
                  >
                    ↩ Undo
                  </button>
                )}
                {match.status === "playing" && match.myColor && (
                  <>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={async () => {
                        setBusy("draw");
                        try {
                          const res = await checkersApi.draw(match.id, "offer");
                          setMatch(res.match);
                          showToastMsg("🤝 Draw offer sent!");
                        } catch (err) {
                          showToastMsg(err instanceof Error ? err.message : "Draw declined");
                        } finally {
                          setBusy(null);
                        }
                      }}
                      className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-200"
                    >
                      🤝 Draw
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={async () => {
                        setBusy("resign");
                        try {
                          const res = await checkersApi.resign(match.id);
                          setMatch(res.match);
                        } catch (err) {
                          showToastMsg(err instanceof Error ? err.message : "Could not resign");
                        } finally {
                          setBusy(null);
                        }
                      }}
                      className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200"
                    >
                      🏳️ Resign
                    </button>
                  </>
                )}
              </div>
              <div className="text-[11px] font-bold text-slate-400">
                Moves: {gs.moveLog.length} • Captures: R {gs.redCaptured} / W {gs.whiteCaptured}
              </div>
            </div>
          </div>

          {/* Right Column: Move History + Emoji Bar + Chat */}
          <div className="space-y-3">
            {/* Move Notation History */}
            <div className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-3 sm:p-4">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                  📜 Move History ({gs.moveLog.length})
                </h3>
                <span className="text-[10px] font-bold text-slate-400">
                  {match.ruleSet === "international" ? "1–50 FMJD" : "1–32 Standard"}
                </span>
              </div>
              <div className="max-h-44 overflow-y-auto rounded-xl bg-slate-950/75 p-2">
                {gs.moveLog.length === 0 ? (
                  <div className="py-4 text-center text-xs text-slate-500">
                    Red moves first — tap any highlighted piece!
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1 font-mono text-xs">
                    {gs.moveLog.map((m) => (
                      <div
                        key={`ply-${m.ply}`}
                        className="flex items-center justify-between rounded bg-white/5 px-2 py-1"
                      >
                        <span className="text-slate-500">{m.ply}.</span>
                        <span
                          className={
                            m.color === "red"
                              ? "font-bold text-red-300"
                              : "font-bold text-slate-100"
                          }
                        >
                          {m.notation}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Quick Emoji Reactions */}
            <div className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-3">
              <div className="mb-1.5 text-[11px] font-black uppercase tracking-wider text-slate-400">
                Quick Reactions
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={async () => {
                      if (!(await ensureSignedIn())) return;
                      checkersAudio.playEmojiPop();
                      void checkersApi.react(match.id, emoji).catch(() => {});
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-lg transition hover:scale-110 hover:border-amber-400/50 active:scale-95"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            {/* Match Chat (Collapsible on mobile) */}
            <div className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-3">
              <button
                type="button"
                onClick={() => setShowChatMobile((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-black uppercase tracking-wider text-slate-200 lg:hidden"
              >
                <span>💬 Match Chat</span>
                <span>{showChatMobile ? "▲ Hide" : "▼ Open"}</span>
              </button>
              <div className={`${showChatMobile ? "mt-3 block" : "hidden"} lg:block`}>
                <MatchChat
                  game="checkers"
                  matchId={match.id}
                  opponentUsername={
                    match.myColor === "red"
                      ? (match.white?.username ?? `Room ${match.roomCode}`)
                      : match.red.username
                  }
                  opponentOnline
                  accent="amber"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── RENDER: MAIN CHECKERS HUB ────────────────────────────────────────────
  const profile = overview?.profile ?? null;
  const dailyPuzzle =
    CHECKERS_PUZZLES.find((p) => p.id === overview?.dailyPuzzleId) ?? CHECKERS_PUZZLES[0]!;
  const puzzleLegalMoves = getLegalStepMoves(puzzleState);

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-3 pb-12 pt-2 sm:px-4">
      <GameNavigatorBar mode="pvp" currentSlug="checkers" />

      {toast && (
        <div className="fixed left-1/2 top-20 z-50 -translate-x-1/2 animate-feud-pop rounded-full border border-amber-400/60 bg-slate-950/95 px-4 py-2 text-xs font-black text-amber-200 shadow-2xl sm:text-sm">
          {toast}
        </div>
      )}

      {/* Hero Header */}
      <div className="relative overflow-hidden rounded-3xl border border-red-400/35 bg-gradient-to-br from-[#2a0e0e] via-[#171322] to-[#0f1926] p-5 shadow-2xl sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full bg-red-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-14 left-12 h-44 w-44 rounded-full bg-amber-400/15 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/45 bg-amber-500/15 px-3 py-1 text-[11px] font-black uppercase tracking-widest text-amber-200">
              ♟️ American 8×8 • International 10×10 • Ranked ELO
            </div>
            <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-4xl">
              Checkers &amp;{" "}
              <span className="bg-gradient-to-r from-red-400 via-amber-300 to-yellow-200 bg-clip-text text-transparent">
                Draughts Arena
              </span>
            </h1>
            <p className="mt-1 max-w-xl text-xs text-slate-300 sm:text-sm">
              Compete in American Checkers or 10×10 International Draughts with Flying Kings &amp;
              majority captures. Play Ranked ELO, Casual with Undo, 3-tier AI, Knockout Tournaments,
              and Daily Tactical Puzzles!
            </p>
          </div>

          {profile && (
            <div className="min-w-[230px] rounded-2xl border border-white/15 bg-slate-950/75 p-3.5 backdrop-blur">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">{profile.rank.icon}</span>
                  <div>
                    <div className={`text-xs font-black ${profile.rank.colorClass}`}>
                      {profile.rank.name} Rank
                    </div>
                    <div className="font-mono text-sm font-black text-white">{profile.elo} ELO</div>
                  </div>
                </div>
                {profile.winStreak > 0 && (
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-black text-amber-300">
                    🔥 {profile.winStreak}
                  </span>
                )}
              </div>
              <div className="mt-2 flex justify-between text-[11px] font-bold text-slate-400">
                <span>
                  {profile.wins}W – {profile.losses}L – {profile.draws}D
                </span>
                <span className="text-emerald-300">{profile.winRate}% Win Rate</span>
              </div>
            </div>
          )}
        </div>

        {/* Hub Tabs */}
        <div className="relative mt-5 flex flex-wrap gap-2">
          {(
            [
              { id: "play", label: "♟️ Play & Create" },
              { id: "puzzles", label: "🧩 Daily & Puzzles" },
              {
                id: "live",
                label: `👁️ Live & Open (${(overview?.openRooms.length ?? 0) + (overview?.liveRooms.length ?? 0)})`,
              },
              { id: "leaderboard", label: "🏆 Leaderboard" },
              { id: "profile", label: "🎖️ Profile & History" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setHubTab(tab.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-black transition sm:text-sm ${
                hubTab === tab.id
                  ? "bg-gradient-to-r from-red-500 to-amber-400 text-slate-950 shadow-lg"
                  : "border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-200">
          {error}
        </div>
      )}

      {loading && (
        <div className="py-12 text-center text-sm font-bold text-slate-300">Loading match…</div>
      )}

      {/* ── TAB 1: PLAY & CREATE ─────────────────────────────────────────── */}
      {!loading && hubTab === "play" && (
        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4 sm:p-6">
            {/* Rule Set Comparison Cards */}
            <div>
              <div className="mb-2 text-xs font-black uppercase tracking-wider text-slate-400">
                1. Choose Rule Set
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setRuleSet("american");
                    setBoardSize(8);
                  }}
                  className={`rounded-2xl border p-3.5 text-left transition ${
                    ruleSet === "american"
                      ? "border-amber-400 bg-amber-500/15 shadow-[0_0_16px_rgba(251,191,36,0.2)]"
                      : "border-white/10 bg-slate-900/70 hover:border-white/25"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black text-white">🇺🇸 American Checkers</span>
                    <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                      8×8 • 12 pcs
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">
                    Classic 8×8 board with unlimited Flying Kings/Queens across diagonals, forward
                    man captures &amp; mandatory jumps.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRuleSet("international");
                    setBoardSize(10);
                  }}
                  className={`rounded-2xl border p-3.5 text-left transition ${
                    ruleSet === "international"
                      ? "border-cyan-400 bg-cyan-500/15 shadow-[0_0_16px_rgba(34,211,238,0.2)]"
                      : "border-white/10 bg-slate-900/70 hover:border-white/25"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black text-white">🌍 International Draughts</span>
                    <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                      10×10 • 20 pcs
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">
                    Flying Kings across diagonals, backward man captures, mandatory maximum-capture
                    rule!
                  </p>
                </button>
              </div>
            </div>

            {/* Time Control Selector */}
            <div>
              <div className="mb-2 text-xs font-black uppercase tracking-wider text-slate-400">
                2. Time Control
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {ALL_TIME_CONTROLS.map((tc) => {
                  const info = TIME_CONTROL_LABELS[tc];
                  return (
                    <button
                      key={tc}
                      type="button"
                      onClick={() => setTimeControl(tc)}
                      className={`rounded-xl border px-2 py-2 text-center transition ${
                        timeControl === tc
                          ? "border-red-400 bg-red-500/20 text-white"
                          : "border-white/10 bg-slate-900/70 text-slate-300"
                      }`}
                    >
                      <div className="text-sm">{info.icon}</div>
                      <div className="text-[11px] font-black">{info.name}</div>
                      <div className="text-[10px] text-slate-400">{info.short}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Match Type, Custom Board Size & AI Skill */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <div className="mb-1 text-[11px] font-black uppercase text-slate-400">
                  Match Type
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsRanked(true)}
                    className={`rounded-xl border py-2 text-xs font-black ${
                      isRanked
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-white/10 bg-slate-900 text-slate-400"
                    }`}
                  >
                    🏆 Ranked
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRanked(false)}
                    className={`rounded-xl border py-2 text-xs font-black ${
                      !isRanked
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                        : "border-white/10 bg-slate-900 text-slate-400"
                    }`}
                  >
                    🎮 Casual
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1 text-[11px] font-black uppercase text-slate-400">
                  Board Size
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {([8, 10] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setBoardSize(sz)}
                      className={`rounded-xl border py-2 text-xs font-black ${
                        boardSize === sz
                          ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                          : "border-white/10 bg-slate-900 text-slate-400"
                      }`}
                    >
                      {sz}×{sz}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 text-[11px] font-black uppercase text-slate-400">
                  AI Difficulty
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(["easy", "medium", "hard"] as const).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => setBotDifficulty(diff)}
                      className={`rounded-xl border py-2 text-[11px] font-black capitalize ${
                        botDifficulty === diff
                          ? "border-red-400 bg-red-500/20 text-red-200"
                          : "border-white/10 bg-slate-900 text-slate-400"
                      }`}
                    >
                      {diff}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Action Launch Buttons */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleStartBotOrRoom({ vsBot: true, isPublic: false })}
                className="rounded-2xl bg-gradient-to-r from-red-500 via-orange-400 to-amber-400 py-3.5 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110 sm:text-sm"
              >
                🤖 Play vs AI ({botDifficulty})
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleQuickMatch()}
                className="rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 py-3.5 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110 sm:text-sm"
              >
                🌐 Quick Match ({isRanked ? "Ranked" : "Casual"})
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleStartBotOrRoom({ vsBot: false, isPublic: false })}
                className="rounded-2xl border border-amber-400/50 bg-amber-500/15 py-3 text-xs font-black uppercase tracking-wider text-amber-200 hover:bg-amber-500/25"
              >
                🔒 Create Private Room
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void handleStartBotOrRoom({ vsBot: true, isPublic: false, mode: "tournament" })
                }
                className="rounded-2xl border border-purple-400/50 bg-purple-500/15 py-3 text-xs font-black uppercase tracking-wider text-purple-200 hover:bg-purple-500/25"
              >
                🏆 Knockout Tournament (4P)
              </button>
            </div>
          </div>

          {/* Right Column: Daily Puzzle Teaser + Join Code + Instant Play Link */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-amber-400/40 bg-gradient-to-br from-[#291709] via-[#131829] to-[#0a1c24] p-4 shadow-xl">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-black uppercase tracking-widest text-amber-300">
                    🧩 Daily Checkers Challenge
                  </div>
                  <h3 className="text-base font-black text-white">{dailyPuzzle.title}</h3>
                </div>
                <span className="text-2xl">{profile?.dailySolvedToday ? "✅" : "👑"}</span>
              </div>
              <p className="mt-1 text-xs text-slate-300">{dailyPuzzle.description}</p>
              <button
                type="button"
                onClick={() => {
                  loadPuzzle(dailyPuzzle);
                  setHubTab("puzzles");
                }}
                className="mt-3 w-full rounded-xl bg-amber-400 py-2.5 text-xs font-black text-slate-950 hover:brightness-110"
              >
                {profile?.dailySolvedToday ? "Replay Today's Puzzle" : "Solve Daily Puzzle →"}
              </button>
            </div>

            <form
              onSubmit={handleJoinCode}
              className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4"
            >
              <div className="text-xs font-black uppercase tracking-wider text-cyan-300">
                🔑 Join Private Room by Code
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="Enter 6-char room code"
                  maxLength={8}
                  className="flex-1 rounded-xl border border-white/15 bg-slate-950 px-3 py-2.5 font-mono text-base font-black uppercase tracking-widest text-white placeholder:text-xs placeholder:tracking-normal placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={!joinCodeInput.trim() || busy !== null}
                  className="rounded-xl bg-cyan-400 px-4 py-2.5 text-xs font-black text-slate-950 disabled:opacity-40"
                >
                  Join
                </button>
              </div>
            </form>

            <QuickPlayLinkCard fixedGame="checkers" variant={ruleSet} wager={0} compact />
          </div>
        </div>
      )}

      {/* ── TAB 2: DAILY CHALLENGE & PUZZLE MODE ────────────────────────── */}
      {!loading && hubTab === "puzzles" && (
        <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
          <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-black uppercase tracking-widest text-amber-300">
                  {activePuzzle.id === overview?.dailyPuzzleId
                    ? "📅 DAILY CHALLENGE"
                    : "🧩 TACTICAL PUZZLE"}{" "}
                  • {activePuzzle.ruleSet === "international" ? "10×10 Intl" : "8×8 American"}
                </div>
                <h2 className="text-lg font-black text-white">{activePuzzle.title}</h2>
                <p className="text-xs text-slate-300">{activePuzzle.description}</p>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setPuzzleHintVisible((v) => !v)}
                  className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200"
                >
                  💡 Hint
                </button>
                <button
                  type="button"
                  onClick={() => loadPuzzle(activePuzzle)}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200"
                >
                  ↻ Reset
                </button>
              </div>
            </div>

            {puzzleHintVisible && (
              <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
                💡 <strong>Hint:</strong> {activePuzzle.hint}
              </div>
            )}

            {puzzleStatus === "solved" && (
              <div className="rounded-xl border border-emerald-400/55 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-black text-emerald-200">
                🎉 Solved! Pick another puzzle from the list to sharpen your tactics!
              </div>
            )}

            <CheckersBoard
              state={puzzleState}
              legalMoves={puzzleLegalMoves}
              interactive={puzzleStatus === "solving"}
              flipped={false}
              selected={puzzleSelected}
              onSelect={setPuzzleSelected}
              onMove={(from, to) => void handlePuzzleMove(from, to)}
            />
          </div>

          <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-cyan-300">
              Select a Tactical Puzzle ({profile?.puzzlesSolved.length ?? 0}/
              {CHECKERS_PUZZLES.length} Solved)
            </h3>
            {CHECKERS_PUZZLES.map((puz) => {
              const solved = profile?.puzzlesSolved.includes(puz.id);
              const isDaily = puz.id === overview?.dailyPuzzleId;
              const isCurrent = activePuzzle.id === puz.id;
              return (
                <button
                  key={puz.id}
                  type="button"
                  onClick={() => loadPuzzle(puz)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border p-3 text-left transition ${
                    isCurrent
                      ? "border-amber-400 bg-amber-500/15"
                      : "border-white/10 bg-slate-950/70 hover:border-white/25"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-black text-white">
                      <span>{puz.title}</span>
                      {isDaily && (
                        <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] text-slate-950">
                          DAILY
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] capitalize text-slate-400">
                      {puz.difficulty} • {puz.ruleSet} {puz.boardSize}×{puz.boardSize} •{" "}
                      {puz.solution.length} move{puz.solution.length > 1 ? "s" : ""}
                    </div>
                  </div>
                  <span className="text-sm">{solved ? "✅" : "→"}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ── TAB 3: LIVE & OPEN ROOMS (MULTIPLAYER + SPECTATOR MODE) ─────── */}
      {!loading && hubTab === "live" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-wider text-emerald-300">
                🏟️ Open Challenges
              </h2>
              <button
                type="button"
                onClick={() => void loadOverview(lbScope)}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-300"
              >
                ↻ Refresh
              </button>
            </div>
            {overview?.openRooms.length ? (
              <div className="space-y-2">
                {overview.openRooms.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/75 p-3"
                  >
                    <div>
                      <div className="text-sm font-black text-white">
                        {r.hostUsername}{" "}
                        <span className="font-mono text-xs text-amber-300">{r.roomCode}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {r.ruleSet === "international" ? "International" : "American"} {r.boardSize}
                        ×{r.boardSize} • {r.isRanked ? "Ranked" : "Casual"} •{" "}
                        {TIME_CONTROL_LABELS[r.timeControl]?.name}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!(await ensureSignedIn())) return;
                        const res = await checkersApi.join(r.id);
                        enterMatch(res.match);
                      }}
                      className="rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-black text-slate-950"
                    >
                      Accept Match
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/15 py-8 text-center text-xs text-slate-400">
                No open lobbies right now — tap Quick Match to start one!
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-purple-400/30 bg-[#0d1424]/95 p-4 sm:p-5">
            <h2 className="mb-3 text-sm font-black uppercase tracking-wider text-purple-300">
              👁️ Spectator Mode — Live Matches
            </h2>
            {overview?.liveRooms.length ? (
              <div className="space-y-2">
                {overview.liveRooms.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-400/25 bg-slate-950/75 p-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-sm font-black text-white">
                        <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                        <span>{r.hostUsername}&apos;s Table</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {r.ruleSet} {r.boardSize}×{r.boardSize} • Move {r.moveCount} • 👁️{" "}
                        {r.spectatorCount} watching
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!(await ensureSignedIn())) return;
                        const res = await checkersApi.spectate(r.id);
                        enterMatch(res.match);
                      }}
                      className="rounded-xl border border-purple-400/60 bg-purple-500/20 px-3.5 py-2 text-xs font-black text-purple-200"
                    >
                      👁️ Watch Live
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/15 py-8 text-center text-xs text-slate-400">
                No public live Checkers games running right now.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 4: LEADERBOARD (GLOBAL / WEEKLY / FRIENDS) ──────────────── */}
      {!loading && hubTab === "leaderboard" && (
        <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-white sm:text-lg">
                🏆 Checkers ELO Rankings
              </h2>
              <div className="mt-1 flex flex-wrap gap-2 text-[10px] font-bold text-slate-400">
                {CHECKERS_RANK_TIERS.map((tier) => (
                  <span key={tier.id}>
                    {tier.icon} {tier.name} ({tier.minElo}
                    {tier.maxElo ? `–${tier.maxElo}` : "+"})
                  </span>
                ))}
              </div>
            </div>
            <div className="flex gap-1.5">
              {(
                [
                  { id: "global", label: "🌍 Global" },
                  { id: "weekly", label: "📅 Weekly" },
                  { id: "friends", label: "👥 Friends" },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setLbScope(s.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-black ${
                    lbScope === s.id
                      ? "bg-amber-400 text-slate-950"
                      : "border border-white/15 bg-white/5 text-slate-300"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {overview?.leaderboard.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Player</th>
                    <th className="py-2 pr-3">Rank</th>
                    <th className="py-2 pr-3">ELO</th>
                    <th className="py-2 pr-3">
                      {lbScope === "weekly" ? "Weekly Pts" : "Win Rate"}
                    </th>
                    <th className="py-2 pr-3">W / L / D</th>
                    <th className="py-2">Streak</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {overview.leaderboard.map((row, idx) => (
                    <tr
                      key={row.userId}
                      className={row.userId === user?.id ? "bg-amber-500/10" : ""}
                    >
                      <td className="py-2.5 pr-3 font-mono font-black text-amber-300">
                        {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}
                      </td>
                      <td className="py-2.5 pr-3 font-bold text-white">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              row.online ? "bg-emerald-400" : "bg-slate-600"
                            }`}
                          />
                          {row.username}
                        </span>
                      </td>
                      <td className={`py-2.5 pr-3 font-bold ${row.rank.colorClass}`}>
                        {row.rank.icon} {row.rank.name}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-black text-cyan-300">{row.elo}</td>
                      <td className="py-2.5 pr-3 font-mono font-bold text-emerald-300">
                        {lbScope === "weekly" ? row.weeklyPoints : `${row.winRate}%`}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-slate-300">
                        {row.wins} / {row.losses} / {row.draws}
                      </td>
                      <td className="py-2.5 font-mono text-amber-300">🔥 {row.bestStreak}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-slate-400">
              Finish a Checkers match to enter the rankings!
            </div>
          )}
        </div>
      )}

      {/* ── TAB 5: PROFILE, ACHIEVEMENTS & GAME HISTORY ─────────────────── */}
      {!loading && hubTab === "profile" && (
        <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
          <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4 sm:p-6">
            <h2 className="text-base font-black text-white">🎖️ Player Profile &amp; Achievements</h2>
            {profile ? (
              <>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    { label: "ELO Rating", val: String(profile.elo), color: "text-cyan-300" },
                    { label: "Win Rate", val: `${profile.winRate}%`, color: "text-emerald-300" },
                    {
                      label: "Record",
                      val: `${profile.wins}W-${profile.losses}L-${profile.draws}D`,
                      color: "text-white",
                    },
                    {
                      label: "Best Streak",
                      val: `🔥 ${profile.bestStreak}`,
                      color: "text-amber-300",
                    },
                    {
                      label: "Captured",
                      val: String(profile.piecesCaptured),
                      color: "text-red-300",
                    },
                    {
                      label: "Kings Crowned",
                      val: `👑 ${profile.kingsCrowned}`,
                      color: "text-amber-300",
                    },
                    {
                      label: "Multi-Jumps",
                      val: String(profile.multiCaptures),
                      color: "text-cyan-300",
                    },
                    {
                      label: "Tournaments",
                      val: `🏆 ${profile.tournamentsWon}`,
                      color: "text-yellow-300",
                    },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-xl border border-white/10 bg-slate-950/70 p-2.5"
                    >
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        {stat.label}
                      </div>
                      <div className={`mt-0.5 font-mono text-sm font-black ${stat.color}`}>
                        {stat.val}
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  <div className="mb-2 text-xs font-black uppercase tracking-wider text-amber-300">
                    Achievements ({profile.achievements.length}/{CHECKERS_ACHIEVEMENTS.length})
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {CHECKERS_ACHIEVEMENTS.map((ach) => {
                      const unlocked = profile.achievements.includes(ach.id);
                      return (
                        <div
                          key={ach.id}
                          className={`flex items-start gap-2.5 rounded-xl border p-2.5 ${
                            unlocked
                              ? "border-amber-400/50 bg-amber-500/10"
                              : "border-white/10 bg-slate-950/60 opacity-55"
                          }`}
                        >
                          <span className="text-xl">{ach.icon}</span>
                          <div>
                            <div className="text-xs font-black text-white">
                              {ach.title} {unlocked && <span className="text-emerald-300">✓</span>}
                            </div>
                            <div className="text-[11px] text-slate-400">{ach.description}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="py-8 text-center text-xs text-slate-400">
                Sign in or start a Checkers match to track your ELO, Rank &amp; Achievements!
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4 sm:p-6">
            <h2 className="mb-3 text-base font-black text-white">📜 Game History</h2>
            {overview?.matchHistory.length ? (
              <div className="space-y-2">
                {overview.matchHistory.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await checkersApi.getMatch(item.id);
                        enterMatch(res.match);
                      } catch {
                        // ignore
                      }
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/70 p-3 text-left transition hover:border-amber-400/40"
                  >
                    <div>
                      <div className="text-xs font-black text-white">
                        {item.ruleSet === "international"
                          ? "🌍 International 10×10"
                          : `♟️ American ${item.boardSize}×${item.boardSize}`}{" "}
                        <span className="text-[10px] text-slate-400">
                          • {item.isRanked ? "Ranked" : "Casual"}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {item.moveCount} moves • {item.winReason ?? item.status}
                      </div>
                    </div>
                    <div
                      className={`text-xs font-black ${
                        item.result === "active"
                          ? "text-cyan-300"
                          : item.result === "win"
                            ? "text-emerald-300"
                            : item.result === "draw"
                              ? "text-amber-300"
                              : "text-rose-300"
                      }`}
                    >
                      {item.result === "active" ? "RESUME →" : item.result.toUpperCase()}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-slate-400">
                Your Checkers matches &amp; move logs will appear here for review!
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

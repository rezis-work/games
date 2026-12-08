"use client";

import {
  type BackgammonLeaderboardEntry,
  type BackgammonMatchView,
  type FriendProfile,
  type SearchPlayerProfile,
  backgammonApi,
  friendsApi,
} from "@/lib/apiTransport";
import { formatTemplate, useI18n } from "@/lib/i18n";
import type { BackgammonUndoAnimation } from "@casino/game-backgammon";
import {
  type BackgammonBoardState,
  type BackgammonBotProfile,
  type BackgammonColor,
  type BackgammonMove,
  type BackgammonReplayStep,
  applyStagedBackgammonMove,
  computePipCounts,
  isBackgammonTurnComplete,
} from "@casino/game-backgammon/logic";
import { formatMoney, toMinorUnits } from "@casino/game-sdk";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";
import { GameNavigatorBar } from "./GameNavigatorBar";
import { MatchChat } from "./MatchChat";
import { QuickPlayLinkCard, WaitingShareLinkBar } from "./QuickPlayLinkCard";
import { FullscreenButton, useFullscreenMode } from "./useFullscreenMode";

const BackgammonBoardCanvas = dynamic(
  () => import("./BackgammonBoardCanvas").then((m) => m.BackgammonBoardCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[340px] w-full items-center justify-center rounded-2xl border border-slate-800 bg-[#0b101d] font-mono text-xs text-slate-400 sm:h-[440px] lg:h-[500px]">
        Loading Backgammon Table...
      </div>
    ),
  },
);

type ArenaTab = "play" | "friends" | "leaderboard";

const STAKE_PRESETS = [10, 25, 50, 100, 250] as const;

interface OpponentPreviewState {
  readonly matchId: string;
  readonly baseSeq: number;
  readonly actor: BackgammonColor;
  readonly boardState: BackgammonBoardState;
}

function boardsMatchPosition(a: BackgammonBoardState, b: BackgammonBoardState): boolean {
  if (
    a.bar.white !== b.bar.white ||
    a.bar.black !== b.bar.black ||
    a.borneOff.white !== b.borneOff.white ||
    a.borneOff.black !== b.borneOff.black ||
    a.points.length !== b.points.length
  ) {
    return false;
  }
  for (let i = 0; i < a.points.length; i++) {
    if (a.points[i] !== b.points[i]) return false;
  }
  return true;
}

export function BackgammonArena() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const {
    user,
    balance,
    muted,
    loginAsGuest,
    setAuthModalOpen,
    setBalance,
    refreshUser,
    subscribeRealtime,
    sendRealtime,
    refreshPendingCounts,
  } = useCasino();

  const initialTab = (searchParams.get("tab") as ArenaTab | null) ?? "play";
  const initialMatchId = searchParams.get("match");

  const [tab, setTab] = useState<ArenaTab>(
    initialTab === "friends" || initialTab === "leaderboard" ? initialTab : "play",
  );
  const [activeMatch, setActiveMatch] = useState<BackgammonMatchView | null>(null);
  const [matches, setMatches] = useState<BackgammonMatchView[]>([]);
  const [friends, setFriends] = useState<FriendProfile[]>([]);
  const [incomingReqs, setIncomingReqs] = useState<FriendProfile[]>([]);
  const [outgoingReqs, setOutgoingReqs] = useState<FriendProfile[]>([]);
  const [leaderboard, setLeaderboard] = useState<BackgammonLeaderboardEntry[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchPlayerProfile[]>([]);
  const [directUsername, setDirectUsername] = useState("");
  const [customStakeDollars, setCustomStakeDollars] = useState("50");
  const [selectedBotProfile, setSelectedBotProfile] = useState<BackgammonBotProfile | "random">(
    "random",
  );
  const [copiedName, setCopiedName] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [playbackBoard, setPlaybackBoard] = useState<BackgammonBoardState | null>(null);
  const [draftMoves, setDraftMoves] = useState<BackgammonMove[]>([]);
  const [draftSnapshots, setDraftSnapshots] = useState<BackgammonBoardState[]>([]);
  const [draftBoard, setDraftBoard] = useState<BackgammonBoardState | null>(null);
  const [opponentPreview, setOpponentPreview] = useState<OpponentPreviewState | null>(null);
  const [undoEvent, setUndoEvent] = useState<BackgammonUndoAnimation | null>(null);
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreenMode();

  const activeMatchIdRef = useRef<string | null>(initialMatchId);
  const opponentPreviewRef = useRef<OpponentPreviewState | null>(null);
  const seenBgSeqRef = useRef<{ matchId: string; seq: number }>({ matchId: "", seq: -1 });
  const prevStableBoardRef = useRef<BackgammonBoardState | null>(null);
  const playbackTimersRef = useRef<number[]>([]);
  const undoSeqRef = useRef(0);

  const clearDraft = useCallback(() => {
    setDraftMoves([]);
    setDraftSnapshots([]);
    setDraftBoard(null);
  }, []);

  const clearOpponentPreview = useCallback(() => {
    opponentPreviewRef.current = null;
    setOpponentPreview(null);
  }, []);

  const clearPlayback = useCallback(() => {
    for (const id of playbackTimersRef.current) {
      window.clearTimeout(id);
    }
    playbackTimersRef.current = [];
    setPlaybackBoard(null);
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  const loadHubData = useCallback(async () => {
    try {
      const lbRes = await backgammonApi.leaderboard();
      setLeaderboard(lbRes.leaderboard);
    } catch {
      // ignore
    }

    if (!user) return;

    try {
      const [frRes, mRes] = await Promise.all([friendsApi.list(), backgammonApi.listMatches()]);
      setFriends(frRes.friends);
      setIncomingReqs(frRes.incoming);
      setOutgoingReqs(frRes.outgoing);
      setMatches(mRes.matches);

      const wantedId = activeMatchIdRef.current;
      if (wantedId) {
        const found = mRes.matches.find((m) => m.id === wantedId);
        if (found) {
          setActiveMatch(found);
          setCustomStakeDollars((found.wager / 100).toFixed(0));
        }
      }
    } catch {
      // ignore
    }
  }, [user]);

  const loadPlayersSearch = useCallback(
    async (q: string) => {
      if (!user) return;
      try {
        const res = await friendsApi.search(q);
        setSearchResults(res.players);
      } catch {
        // ignore
      }
    },
    [user],
  );

  // Sync URL query params
  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "play" || t === "friends" || t === "leaderboard") {
      setTab(t);
    }
    const mid = searchParams.get("match");
    activeMatchIdRef.current = mid;
    if (mid && user) {
      void backgammonApi
        .getMatch(mid)
        .then((res) => {
          setActiveMatch(res.match);
          setCustomStakeDollars((res.match.wager / 100).toFixed(0));
        })
        .catch(() => {});
    } else if (!mid) {
      setActiveMatch(null);
    }
  }, [searchParams, user]);

  useEffect(() => {
    void loadHubData();
  }, [loadHubData]);

  useEffect(() => {
    if (tab === "friends" && user) {
      void loadPlayersSearch(searchQuery);
    }
  }, [tab, searchQuery, user, loadPlayersSearch]);

  // Real-time WebSocket subscriptions for instant friend/match/presence/leaderboard sync
  useEffect(() => {
    return subscribeRealtime((event) => {
      if (event.type === "bg:match" || event.type === "bg:invite") {
        const m = event.match;
        setMatches((prev) => {
          const exists = prev.some((x) => x.id === m.id);
          return exists ? prev.map((x) => (x.id === m.id ? m : x)) : [m, ...prev];
        });
        if (activeMatchIdRef.current === m.id) {
          if (m.isBotMatch) {
            return;
          }
          setActiveMatch((prev) => {
            if (
              prev &&
              prev.status === m.status &&
              (prev.boardState?.stepSeq ?? prev.boardState?.moveCount) ===
                (m.boardState?.stepSeq ?? m.boardState?.moveCount) &&
              prev.updatedAt === m.updatedAt
            ) {
              return prev;
            }
            return m;
          });
          setCustomStakeDollars((m.wager / 100).toFixed(0));
          if (m.status === "finished") {
            void refreshUser();
            void backgammonApi.leaderboard().then((r) => setLeaderboard(r.leaderboard));
          }
          if (m.status === "closed") {
            showNotice("Match series finished.");
          }
        }
      } else if (event.type === "bg:preview") {
        if (activeMatchIdRef.current !== event.matchId) return;
        if (event.action === "undo" && event.undoneMove) {
          undoSeqRef.current += 1;
          setUndoEvent({
            seq: undoSeqRef.current,
            move: event.undoneMove,
            color: event.actor,
          });
        }
        if (event.boardState === null) {
          clearOpponentPreview();
        } else {
          const nextPreview: OpponentPreviewState = {
            matchId: event.matchId,
            baseSeq: event.baseSeq,
            actor: event.actor,
            boardState: event.boardState,
          };
          opponentPreviewRef.current = nextPreview;
          setOpponentPreview(nextPreview);
        }
      } else if (event.type === "playlink:joined" && event.game === "backgammon") {
        void backgammonApi
          .getMatch(event.matchId)
          .then((r) => {
            if (activeMatchIdRef.current === r.match.id) {
              setActiveMatch(r.match);
            }
            void loadHubData();
          })
          .catch(() => {});
      } else if (
        event.type === "friend:updated" ||
        event.type === "friend:request" ||
        event.type === "presence:update"
      ) {
        void loadHubData();
        if (tab === "friends") {
          void loadPlayersSearch(searchQuery);
        }
      }
    });
  }, [
    subscribeRealtime,
    loadHubData,
    loadPlayersSearch,
    tab,
    searchQuery,
    showNotice,
    refreshUser,
    clearOpponentPreview,
  ]);

  // Light fallback polling while inside a live human PvP room (keeps state synced even across flaky networks)
  useEffect(() => {
    const mid = activeMatch?.id;
    if (!mid || !user || activeMatch.isBotMatch) return;
    if (activeMatch.status === "closed" || activeMatch.status === "declined") return;

    const timer = window.setInterval(() => {
      void backgammonApi
        .getMatch(mid)
        .then((res) =>
          setActiveMatch((prev) => {
            if (
              prev &&
              prev.status === res.match.status &&
              (prev.boardState?.stepSeq ?? prev.boardState?.moveCount) ===
                (res.match.boardState?.stepSeq ?? res.match.boardState?.moveCount) &&
              prev.updatedAt === res.match.updatedAt
            ) {
              return prev;
            }
            return res.match;
          }),
        )
        .catch(() => {});
    }, 3500);
    return () => window.clearInterval(timer);
  }, [activeMatch?.id, activeMatch?.status, activeMatch?.isBotMatch, user]);

  // Smooth Sequential Playback Director for Backgammon (paces Bot dice rolls & checker moves cleanly!)
  const bgMatchId = activeMatch?.id ?? "";
  const bgBoard = activeMatch?.boardState ?? null;
  const bgSeq = bgBoard?.stepSeq ?? bgBoard?.moveCount ?? -1;
  const bgStatus = activeMatch?.status ?? "";
  const bgMyColor: BackgammonColor =
    activeMatch && user && activeMatch.white.id === user.id ? "white" : "black";

  const previewMatchesIncoming =
    bgBoard !== null &&
    opponentPreviewRef.current !== null &&
    opponentPreviewRef.current.matchId === bgMatchId &&
    opponentPreviewRef.current.baseSeq === seenBgSeqRef.current.seq &&
    boardsMatchPosition(opponentPreviewRef.current.boardState, bgBoard);

  const pendingBgPlayback =
    bgBoard !== null &&
    !previewMatchesIncoming &&
    playbackBoard === null &&
    seenBgSeqRef.current.matchId === bgMatchId &&
    bgSeq > seenBgSeqRef.current.seq &&
    (bgBoard.recentSteps ?? []).filter((s) => s.seq > seenBgSeqRef.current.seq).length > 1;

  if (bgBoard && !pendingBgPlayback) {
    prevStableBoardRef.current = bgBoard;
  } else if (!bgBoard) {
    prevStableBoardRef.current = null;
  }

  useEffect(() => {
    if (!bgMatchId || !bgBoard || (bgStatus !== "playing" && bgStatus !== "finished")) {
      seenBgSeqRef.current = { matchId: "", seq: -1 };
      clearOpponentPreview();
      clearPlayback();
      return;
    }

    if (seenBgSeqRef.current.matchId !== bgMatchId || bgSeq < seenBgSeqRef.current.seq) {
      seenBgSeqRef.current = { matchId: bgMatchId, seq: bgSeq };
      clearOpponentPreview();
      clearPlayback();
      return;
    }

    const prevSeq = seenBgSeqRef.current.seq;
    if (bgSeq <= prevSeq) return;
    seenBgSeqRef.current.seq = bgSeq;

    // If we already watched the opponent's staged moves LIVE via bg:preview and the final
    // committed board matches what is already on screen, skip the redundant replay completely!
    const livePreview = opponentPreviewRef.current;
    const alreadyWatchedLive =
      livePreview !== null &&
      livePreview.matchId === bgMatchId &&
      livePreview.baseSeq === prevSeq &&
      boardsMatchPosition(livePreview.boardState, bgBoard);
    clearOpponentPreview();
    if (alreadyWatchedLive) {
      return;
    }

    const steps: BackgammonReplayStep[] = (bgBoard.recentSteps ?? []).filter(
      (s) => s.seq > prevSeq,
    );
    if (steps.length <= 1) {
      // Single move/roll: renderer animates directly without extra queue delay
      return;
    }

    for (const id of playbackTimersRef.current) {
      window.clearTimeout(id);
    }
    playbackTimersRef.current = [];

    let offsetMs = 0;
    const scheduleAt = (ms: number, fn: () => void) => {
      const id = window.setTimeout(fn, ms);
      playbackTimersRef.current.push(id);
    };

    for (let i = 0; i < steps.length; i++) {
      const s = steps[i]!;
      const frameBoard: BackgammonBoardState = {
        ...bgBoard,
        points: s.points,
        bar: s.bar,
        borneOff: s.borneOff,
        turn: s.turn,
        phase: s.phase,
        dice: s.dice,
        remainingDice: s.remainingDice,
        lastMove: s.lastMove,
        moveCount: s.moveCount,
        stepSeq: s.seq,
        turnNotice: s.turnNotice,
        winner: i === steps.length - 1 ? bgBoard.winner : null,
        winType: i === steps.length - 1 ? bgBoard.winType : null,
      };
      scheduleAt(offsetMs, () => setPlaybackBoard(frameBoard));
      if (s.kind === "roll") {
        offsetMs += s.actor === bgMyColor ? 620 : 840;
      } else {
        offsetMs += s.actor === bgMyColor ? 460 : 580;
      }
    }

    scheduleAt(offsetMs + 180, () => {
      setPlaybackBoard(null);
    });
  }, [bgMatchId, bgSeq, bgStatus, bgBoard, bgMyColor, clearPlayback, clearOpponentPreview]);

  // Clear local draft moves whenever the server advances the turn/sequence or match changes
  useEffect(() => {
    void bgMatchId;
    void bgSeq;
    void bgStatus;
    clearDraft();
  }, [bgMatchId, bgSeq, bgStatus, clearDraft]);

  useEffect(() => clearPlayback, [clearPlayback]);

  const openMatchRoom = (match: BackgammonMatchView) => {
    clearPlayback();
    clearDraft();
    clearOpponentPreview();
    activeMatchIdRef.current = match.id;
    setActiveMatch(match);
    setCustomStakeDollars((match.wager / 100).toFixed(0));
    setError(null);
    router.replace(`/backgammon?match=${match.id}`, { scroll: false });
  };

  const leaveRoomView = () => {
    clearPlayback();
    clearDraft();
    clearOpponentPreview();
    exitFullscreen();
    activeMatchIdRef.current = null;
    setActiveMatch(null);
    setError(null);
    router.replace("/backgammon", { scroll: false });
    void loadHubData();
  };

  const handlePlayVsBot = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await backgammonApi.createBotMatch(selectedBotProfile);
      openMatchRoom(res.match);
      void loadHubData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start bot match");
    } finally {
      setBusy(false);
    }
  };

  // Friend actions
  const handleSendFriendRequest = async (username: string) => {
    if (!username.trim() || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await friendsApi.sendRequest(username.trim());
      setDirectUsername("");
      showNotice(
        res.autoAccepted
          ? `You and ${username.trim()} are now friends!`
          : `Friend request sent to ${username.trim()}!`,
      );
      await loadHubData();
      await loadPlayersSearch(searchQuery);
      void refreshPendingCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send friend request");
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptFriend = async (friendshipId: string) => {
    setError(null);
    setBusy(true);
    try {
      await friendsApi.accept(friendshipId);
      showNotice("Friend request accepted!");
      await loadHubData();
      await loadPlayersSearch(searchQuery);
      void refreshPendingCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to accept friend");
    } finally {
      setBusy(false);
    }
  };

  const handleDeclineFriend = async (friendshipId: string) => {
    setError(null);
    setBusy(true);
    try {
      await friendsApi.decline(friendshipId);
      await loadHubData();
      await loadPlayersSearch(searchQuery);
      void refreshPendingCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to decline request");
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveFriend = async (friendshipId: string) => {
    setError(null);
    setBusy(true);
    try {
      await friendsApi.remove(friendshipId);
      showNotice("Friend removed");
      await loadHubData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove friend");
    } finally {
      setBusy(false);
    }
  };

  // Match actions
  const handleChallengeFriend = async (friendUserId: string, wager = 5000) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await backgammonApi.challenge(friendUserId, wager);
      showNotice(`Challenge sent (${formatMoney(wager)} stake)!`);
      openMatchRoom(res.match);
      void loadHubData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send challenge");
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptInvite = async (matchId: string) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await backgammonApi.accept(matchId);
      openMatchRoom(res.match);
      void refreshPendingCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to accept challenge");
    } finally {
      setBusy(false);
    }
  };

  const handleDeclineInvite = async (matchId: string) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await backgammonApi.decline(matchId);
      if (activeMatch?.id === matchId) {
        leaveRoomView();
      } else {
        await loadHubData();
      }
      void refreshPendingCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to decline challenge");
    } finally {
      setBusy(false);
    }
  };

  const handleProposeStake = async (wagerMinor: number) => {
    if (!activeMatch || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await backgammonApi.setStake(activeMatch.id, wagerMinor);
      setActiveMatch(res.match);
      setCustomStakeDollars((res.match.wager / 100).toFixed(0));
      showNotice(`Proposed stake updated to ${formatMoney(wagerMinor)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update stake");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleReady = async (nextReady: boolean) => {
    if (!activeMatch || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await backgammonApi.setReady(activeMatch.id, nextReady);
      setActiveMatch(res.match);
      if (res.balance !== undefined) setBalance(res.balance);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update ready state");
    } finally {
      setBusy(false);
    }
  };

  const handleRollDice = async () => {
    if (!activeMatch || busy) return;
    setError(null);
    clearDraft();
    setBusy(true);
    try {
      const res = await backgammonApi.roll(activeMatch.id);
      setActiveMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Roll failed");
    } finally {
      setBusy(false);
    }
  };

  const commitStagedTurn = useCallback(
    async (movesToCommit: BackgammonMove[], finalDraftBoard: BackgammonBoardState | null) => {
      if (!activeMatch || busy || movesToCommit.length === 0) return;
      setError(null);
      setBusy(true);
      try {
        const prevSeq = seenBgSeqRef.current.seq;
        const res = await backgammonApi.commitTurn(
          activeMatch.id,
          movesToCommit.map((m) => ({ from: m.from, to: m.to, die: m.die })),
        );

        // Advance seenBgSeqRef past our own already-animated moves so the Playback Director
        // plays ONLY the opponent/bot's reply without replaying our local staged moves!
        const serverBoard = res.match.boardState;
        if (serverBoard && res.match.id === activeMatch.id) {
          const newSteps = (serverBoard.recentSteps ?? []).filter((s) => s.seq > prevSeq);
          let lastMyStep: BackgammonReplayStep | null = null;
          for (const s of newSteps) {
            if (s.actor === bgMyColor && s.kind === "move") {
              lastMyStep = s;
            } else {
              break;
            }
          }
          if (lastMyStep) {
            seenBgSeqRef.current = { matchId: res.match.id, seq: lastMyStep.seq };
            prevStableBoardRef.current = finalDraftBoard ?? {
              ...serverBoard,
              points: lastMyStep.points,
              bar: lastMyStep.bar,
              borneOff: lastMyStep.borneOff,
              turn: lastMyStep.turn,
              phase: lastMyStep.phase,
              dice: lastMyStep.dice,
              remainingDice: lastMyStep.remainingDice,
              lastMove: lastMyStep.lastMove,
              moveCount: lastMyStep.moveCount,
              stepSeq: lastMyStep.seq,
              turnNotice: lastMyStep.turnNotice,
              winner: null,
              winType: null,
            };
          }
        }

        clearDraft();
        setActiveMatch(res.match);
        if (res.balance !== undefined) setBalance(res.balance);
        if (res.match.status === "finished") {
          void refreshUser();
          void backgammonApi.leaderboard().then((r) => setLeaderboard(r.leaderboard));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Move failed");
      } finally {
        setBusy(false);
      }
    },
    [activeMatch, busy, bgMyColor, clearDraft, setBalance, refreshUser],
  );

  const broadcastDraftPreview = useCallback(
    (
      action: "move" | "undo" | "clear",
      moves: readonly BackgammonMove[],
      undoneMove?: BackgammonMove,
    ) => {
      if (!activeMatch || activeMatch.isBotMatch || !activeMatch.boardState) return;
      const baseSeq = activeMatch.boardState.stepSeq ?? activeMatch.boardState.moveCount;
      const slimMoves = moves.map((m) => ({ from: m.from, to: m.to, die: m.die }));
      const slimUndone = undoneMove
        ? { from: undoneMove.from, to: undoneMove.to, die: undoneMove.die }
        : undefined;
      const sentViaWs = sendRealtime({
        type: "bg:preview",
        matchId: activeMatch.id,
        baseSeq,
        action,
        moves: slimMoves,
        ...(slimUndone ? { undoneMove: slimUndone } : {}),
      });
      if (!sentViaWs) {
        void backgammonApi
          .preview(activeMatch.id, {
            baseSeq,
            action,
            moves: slimMoves,
            ...(slimUndone ? { undoneMove: slimUndone } : {}),
          })
          .catch(() => {});
      }
    },
    [activeMatch, sendRealtime],
  );

  const handleMakeMove = (move: BackgammonMove) => {
    if (!activeMatch || busy || playbackBoard || pendingBgPlayback) return;
    const currentBoard = draftBoard ?? activeMatch.boardState;
    if (!currentBoard || currentBoard.turn !== bgMyColor || currentBoard.phase !== "moving") {
      return;
    }
    setError(null);
    try {
      const nextBoard = applyStagedBackgammonMove(currentBoard, move);
      const nextMoves = [...draftMoves, move];
      const nextSnapshots = [...draftSnapshots, currentBoard];
      setDraftSnapshots(nextSnapshots);
      setDraftMoves(nextMoves);
      setDraftBoard(nextBoard);

      // Winning move? Commit immediately so victory triggers without an extra Confirm click!
      if (nextBoard.phase === "finished") {
        void commitStagedTurn(nextMoves, nextBoard);
      } else {
        // Stream staged move live to the opponent immediately so they watch every move in real time!
        broadcastDraftPreview("move", nextMoves);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Illegal move");
    }
  };

  const handleUndoMove = useCallback(() => {
    if (busy || draftMoves.length === 0 || draftSnapshots.length === 0) return;
    setError(null);
    const lastMove = draftMoves[draftMoves.length - 1]!;
    const prevBoard = draftSnapshots[draftSnapshots.length - 1]!;
    const nextMoves = draftMoves.slice(0, -1);
    const nextSnapshots = draftSnapshots.slice(0, -1);
    undoSeqRef.current += 1;
    setUndoEvent({ seq: undoSeqRef.current, move: lastMove, color: bgMyColor });
    setDraftMoves(nextMoves);
    setDraftSnapshots(nextSnapshots);
    setDraftBoard(nextMoves.length > 0 ? prevBoard : null);
    broadcastDraftPreview("undo", nextMoves, lastMove);
  }, [busy, draftMoves, draftSnapshots, bgMyColor, broadcastDraftPreview]);

  const handleConfirmTurn = useCallback(() => {
    if (busy || draftMoves.length === 0 || !draftBoard) return;
    if (!isBackgammonTurnComplete(draftBoard)) return;
    void commitStagedTurn(draftMoves, draftBoard);
  }, [busy, draftMoves, draftBoard, commitStagedTurn]);

  // Desktop keyboard shortcuts: Ctrl/Cmd+Z to Undo, Enter to Confirm Turn
  useEffect(() => {
    if (!activeMatch || activeMatch.status !== "playing") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        if (draftMoves.length > 0 && !busy) {
          e.preventDefault();
          handleUndoMove();
        }
      } else if (e.key === "Enter" && draftBoard && isBackgammonTurnComplete(draftBoard) && !busy) {
        e.preventDefault();
        handleConfirmTurn();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeMatch, draftMoves.length, draftBoard, busy, handleUndoMove, handleConfirmTurn]);

  const handleForfeit = async () => {
    if (!activeMatch || busy) return;
    setError(null);
    clearPlayback();
    clearDraft();
    setBusy(true);
    try {
      const res = await backgammonApi.forfeit(activeMatch.id);
      setActiveMatch(res.match);
      void refreshUser();
      void backgammonApi.leaderboard().then((r) => setLeaderboard(r.leaderboard));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resign match");
    } finally {
      setBusy(false);
    }
  };

  const handleRematch = async () => {
    if (!activeMatch || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await backgammonApi.rematch(activeMatch.id);
      setActiveMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to request rematch");
    } finally {
      setBusy(false);
    }
  };

  const handleFinishSeries = async () => {
    if (!activeMatch || busy) return;
    setError(null);
    setBusy(true);
    try {
      await backgammonApi.finish(activeMatch.id);
      showNotice("Series finished — check the leaderboard!");
      leaveRoomView();
      setTab("leaderboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to finish series");
    } finally {
      setBusy(false);
    }
  };

  const incomingInvites = matches.filter((m) => m.status === "invited" && m.black.id === user?.id);
  const activeRooms = matches.filter(
    (m) =>
      m.status === "negotiating" ||
      m.status === "playing" ||
      m.status === "finished" ||
      (m.status === "invited" && m.white.id === user?.id),
  );

  // ==========================
  // RENDER: LIVE MATCH ROOM
  // ==========================
  if (activeMatch && user) {
    const isWhite = activeMatch.white.id === user.id;
    const myColor: BackgammonColor = isWhite ? "white" : "black";
    const myReady = isWhite ? activeMatch.whiteReady : activeMatch.blackReady;
    const oppReady = isWhite ? activeMatch.blackReady : activeMatch.whiteReady;
    const opp = isWhite ? activeMatch.black : activeMatch.white;
    const myRematch = isWhite ? activeMatch.whiteRematch : activeMatch.blackRematch;
    const oppRematch = isWhite ? activeMatch.blackRematch : activeMatch.whiteRematch;
    const isPlaybackActive = Boolean(playbackBoard || pendingBgPlayback);
    const baseBoard =
      playbackBoard ??
      (pendingBgPlayback && prevStableBoardRef.current
        ? prevStableBoardRef.current
        : activeMatch.boardState);
    const activeOpponentPreview =
      !isPlaybackActive &&
      opponentPreview !== null &&
      opponentPreview.matchId === bgMatchId &&
      opponentPreview.baseSeq === bgSeq
        ? opponentPreview.boardState
        : null;
    const board =
      !isPlaybackActive && draftBoard ? draftBoard : (activeOpponentPreview ?? baseBoard);
    const livePips = board
      ? computePipCounts(board)
      : (activeMatch.pipCounts ?? { white: 167, black: 167 });
    const isMyTurn =
      activeMatch.status === "playing" && !isPlaybackActive && board?.turn === myColor;
    const canRoll = isMyTurn && board?.phase === "rolling";
    const canUndoMove = isMyTurn && !busy && draftMoves.length > 0 && board?.phase === "moving";
    const canConfirmTurn =
      isMyTurn &&
      !busy &&
      draftMoves.length > 0 &&
      board !== null &&
      board.phase === "moving" &&
      isBackgammonTurnComplete(board);
    const winnerColor = board?.winner ?? null;
    const winnerName =
      winnerColor === "white"
        ? activeMatch.white.username
        : winnerColor === "black"
          ? activeMatch.black.username
          : activeMatch.winnerUserId === activeMatch.white.id
            ? activeMatch.white.username
            : activeMatch.black.username;
    const iWon =
      activeMatch.status === "finished" &&
      (winnerColor ? winnerColor === myColor : activeMatch.winnerUserId === user.id);

    const isLiveBoardFullscreen =
      isFullscreen && (activeMatch.status === "playing" || activeMatch.status === "finished");

    return (
      <div
        className={
          isLiveBoardFullscreen
            ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col gap-2 overflow-hidden bg-[#060b14] p-2 sm:gap-3 sm:p-4"
            : "mx-auto max-w-7xl space-y-3.5 px-3 py-4 pb-20 sm:space-y-5 sm:px-6 sm:py-6 lg:pb-6"
        }
      >
        {/* Room Top Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-[#0d1424] px-3 py-2 sm:px-5 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={leaveRoomView}
              className="min-h-[34px] shrink-0 cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white sm:px-3"
            >
              {t.pvp.arenaBack}
            </button>
            <GameIcon slug="backgammon" className="hidden h-8 w-8 shrink-0 sm:block" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="truncate text-xs font-black text-white sm:text-sm">
                  {t.backgammon.roomTitle}
                </h1>
                <span className="shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-300 sm:px-2 sm:text-[10px]">
                  {activeMatch.status}
                </span>
              </div>
              <div className="truncate text-[11px] text-slate-400 sm:text-xs">
                <span className="font-mono font-bold text-white">
                  {activeMatch.white.username} {activeMatch.whiteScore}–{activeMatch.blackScore}{" "}
                  {activeMatch.black.username}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {(activeMatch.status === "playing" || activeMatch.status === "finished") && (
              <FullscreenButton
                isFullscreen={isFullscreen}
                onToggle={toggleFullscreen}
                enterLabel={t.common.fullscreen}
                exitLabel={t.common.exitFullscreen}
                compact
              />
            )}
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-1 text-right sm:px-3.5 sm:py-1.5">
              <div className="text-[8px] font-bold uppercase tracking-widest text-emerald-400 sm:text-[9px]">
                {t.pvp.matchPot}
              </div>
              <div className="font-mono text-xs font-black text-white sm:text-sm">
                {formatMoney(activeMatch.wager * 2)}
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="shrink-0 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-xs font-semibold text-rose-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="shrink-0 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-2 text-xs font-semibold text-emerald-300">
            {notice}
          </div>
        )}

        {/* Main 2-Column Desktop / Single-Column Mobile Workspace + Live Match Chat */}
        <div
          className={
            isLiveBoardFullscreen
              ? "flex min-h-0 flex-1 flex-col"
              : activeMatch.isBotMatch
                ? "mx-auto max-w-4xl"
                : "grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start"
          }
        >
          <div
            className={
              isLiveBoardFullscreen ? "flex min-h-0 flex-1 flex-col gap-2" : "min-w-0 space-y-4"
            }
          >
            {/* PRE-GAME STAKE AGREEMENT LOBBY */}
            {(activeMatch.status === "invited" || activeMatch.status === "negotiating") && (
              <div className="space-y-6 rounded-3xl border border-amber-500/30 bg-gradient-to-br from-[#121a2f] via-[#0d1424] to-[#1a120d] p-5 shadow-2xl sm:p-8">
                <div className="text-center">
                  <div className="text-[11px] font-black uppercase tracking-widest text-amber-400">
                    {activeMatch.status === "invited"
                      ? t.backgammon.waitingFriendAccept
                      : t.backgammon.bothInRoomAgree}
                  </div>
                  <h2 className="mt-1 text-2xl font-black text-white">
                    {activeMatch.white.username} <span className="text-amber-400">vs</span>{" "}
                    {activeMatch.black.username}
                  </h2>
                </div>

                {/* Versus Player Cards */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {[
                    {
                      player: activeMatch.white,
                      colorLabel: t.backgammon.whiteLabel,
                      ready: activeMatch.whiteReady,
                      score: activeMatch.whiteScore,
                      dot: "bg-amber-200 border-amber-500",
                    },
                    {
                      player: activeMatch.black,
                      colorLabel: t.backgammon.blackLabel,
                      ready: activeMatch.blackReady,
                      score: activeMatch.blackScore,
                      dot: "bg-slate-800 border-rose-500",
                    },
                  ].map((side) => (
                    <div
                      key={side.player.id}
                      className={`flex items-center justify-between rounded-2xl border p-4 ${
                        side.ready
                          ? "border-emerald-500/60 bg-emerald-950/25"
                          : "border-slate-800 bg-slate-900/70"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className={`h-8 w-8 rounded-full border-2 ${side.dot}`} />
                        <div>
                          <div className="flex items-center gap-2 text-sm font-black text-white">
                            <span>{side.player.username}</span>
                            {side.player.id === user.id && (
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-emerald-300">
                                {t.common.you}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {side.colorLabel} • {t.pvp.elo}{" "}
                            <span className="font-mono text-amber-300">{side.player.elo}</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div
                          className={`rounded-lg px-2.5 py-1 text-xs font-black ${
                            side.ready
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {side.ready ? t.backgammon.agreedReady : t.backgammon.choosingStake}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Stake Negotiation Panel (Default $50) */}
                <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-black uppercase tracking-wider text-slate-300">
                        {t.backgammon.agreedStakeTitle}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {formatTemplate(t.backgammon.agreedStakeSub, {
                          pot: formatMoney(activeMatch.wager * 2),
                        })}
                      </div>
                    </div>
                    <div className="font-mono text-2xl font-black text-amber-300">
                      {formatMoney(activeMatch.wager)}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {STAKE_PRESETS.map((amt) => {
                      const minor = amt * 100;
                      const active = activeMatch.wager === minor;
                      return (
                        <button
                          key={amt}
                          type="button"
                          disabled={busy}
                          onClick={() => void handleProposeStake(minor)}
                          className={`cursor-pointer rounded-xl px-4 py-2 font-mono text-xs font-black transition disabled:opacity-40 ${
                            active
                              ? "bg-amber-400 text-slate-950 ring-2 ring-amber-200"
                              : "border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                          }`}
                        >
                          ${amt}
                        </button>
                      );
                    })}

                    <div className="flex items-center gap-1.5 sm:ml-auto">
                      <span className="text-xs font-bold text-slate-400">$</span>
                      <input
                        type="number"
                        min="1"
                        max="10000"
                        step="5"
                        value={customStakeDollars}
                        onChange={(e) => setCustomStakeDollars(e.target.value)}
                        className="w-24 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleProposeStake(
                            toMinorUnits(Math.max(1, Number.parseFloat(customStakeDollars) || 50)),
                          )
                        }
                        className="cursor-pointer rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                      >
                        Set Custom
                      </button>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {activeMatch.status === "invited" && !isWhite ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAcceptInvite(activeMatch.id)}
                        className="cursor-pointer rounded-xl bg-emerald-500 px-8 py-3.5 text-sm font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-emerald-500/25 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        Accept Challenge & Enter Room
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeclineInvite(activeMatch.id)}
                        className="cursor-pointer rounded-xl border border-rose-500/40 bg-rose-950/30 px-6 py-3.5 text-sm font-bold text-rose-300 hover:bg-rose-950/50"
                      >
                        Decline
                      </button>
                    </>
                  ) : activeMatch.status === "invited" && isWhite ? (
                    <div className="flex w-full flex-col gap-3">
                      {activeMatch.black.id === "open" && (
                        <WaitingShareLinkBar game="backgammon" matchId={activeMatch.id} />
                      )}
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="rounded-xl border border-amber-400/30 bg-amber-950/20 px-5 py-3 text-xs font-bold text-amber-200">
                          ⏳ Invite sent to {activeMatch.black.username} — waiting for them to
                          join...
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeclineInvite(activeMatch.id)}
                          className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-bold text-slate-400 hover:text-white"
                        >
                          Cancel Invite
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busy || balance < activeMatch.wager}
                        onClick={() => void handleToggleReady(!myReady)}
                        className={`cursor-pointer rounded-xl px-6 py-3.5 text-sm font-black uppercase tracking-wider transition disabled:opacity-50 sm:px-8 ${
                          myReady
                            ? "border border-emerald-400/50 bg-emerald-950/50 text-emerald-300 hover:bg-emerald-950"
                            : "bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25 hover:bg-emerald-400"
                        }`}
                      >
                        {myReady
                          ? oppReady
                            ? t.common.loading
                            : `${t.pvp.readyWaiting} ${opp.username}...`
                          : `${t.pvp.agreeReadyPrefix} ${formatMoney(activeMatch.wager)} ${t.pvp.agreeReadySuffix}`}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleFinishSeries()}
                        className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-5 py-3.5 text-xs font-bold text-slate-300 hover:bg-slate-800"
                      >
                        {t.pvp.leaveRoom}
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* LIVE BACKGAMMON BOARD & POST-GAME OVERLAY */}
            {(activeMatch.status === "playing" || activeMatch.status === "finished") && (
              <div
                className={
                  isLiveBoardFullscreen ? "flex min-h-0 flex-1 flex-col gap-2" : "space-y-4"
                }
              >
                {/* Live Player & Pip HUD (Compact on Mobile, fixed height) */}
                <div className="grid shrink-0 grid-cols-2 gap-2 md:grid-cols-3 md:gap-3">
                  <div
                    className={`flex items-center justify-between rounded-2xl border px-3 py-2.5 sm:px-4 sm:py-3 ${
                      board?.turn === "white" && activeMatch.status === "playing"
                        ? "border-amber-400 bg-amber-950/30 ring-1 ring-amber-400/40"
                        : "border-slate-800 bg-[#0d1424]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="h-5 w-5 shrink-0 rounded-full border-2 border-amber-500 bg-amber-100 sm:h-6 sm:w-6" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-black text-white">
                          {activeMatch.white.username}{" "}
                          {isWhite && <span className="text-emerald-400">(You)</span>}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {t.backgammon.pips} {livePips.white} • {board?.borneOff.white ?? 0}/15
                        </div>
                      </div>
                    </div>
                    <span className="pl-1 font-mono text-base font-black text-amber-300 sm:text-lg">
                      {activeMatch.whiteScore}
                    </span>
                  </div>

                  <div className="col-span-2 order-first flex h-[56px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1424] px-3 py-1.5 text-center md:order-none md:col-span-1">
                    {activeMatch.status === "finished" ? (
                      <div className="w-full truncate text-xs font-black uppercase tracking-wider text-amber-300">
                        🏆 {winnerName}
                        {!activeMatch.isBotMatch && activeMatch.wager > 0
                          ? ` • ${formatMoney(activeMatch.wager * 2)}`
                          : ""}
                      </div>
                    ) : isMyTurn ? (
                      <div className="w-full truncate text-xs font-black uppercase tracking-wider text-emerald-400">
                        {canRoll
                          ? t.backgammon.yourTurnRoll
                          : canConfirmTurn
                            ? t.backgammon.yourTurnConfirm
                            : `${t.backgammon.yourTurnMove} (${board?.remainingDice.join(", ")})`}
                      </div>
                    ) : (
                      <div className="w-full truncate text-xs font-bold uppercase tracking-wider text-slate-400">
                        {t.backgammon.waitingForTurn} {opp.username}...
                      </div>
                    )}
                    <div className="mt-0.5 w-full truncate text-[11px] text-amber-200/90">
                      {board?.turnNotice || "\u00A0"}
                    </div>
                  </div>

                  <div
                    className={`flex items-center justify-between rounded-2xl border px-3 py-2.5 sm:px-4 sm:py-3 ${
                      board?.turn === "black" && activeMatch.status === "playing"
                        ? "border-rose-400 bg-rose-950/30 ring-1 ring-rose-400/40"
                        : "border-slate-800 bg-[#0d1424]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="h-5 w-5 shrink-0 rounded-full border-2 border-rose-500 bg-slate-900 sm:h-6 sm:w-6" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-black text-white">
                          {activeMatch.black.username}{" "}
                          {!isWhite && <span className="text-emerald-400">(You)</span>}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {t.backgammon.pips} {livePips.black} • {board?.borneOff.black ?? 0}/15
                        </div>
                      </div>
                    </div>
                    <span className="pl-1 font-mono text-base font-black text-rose-300 sm:text-lg">
                      {activeMatch.blackScore}
                    </span>
                  </div>
                </div>

                {/* Interactive PixiJS v8 Backgammon Board */}
                <div className={isLiveBoardFullscreen ? "relative min-h-0 flex-1" : "relative"}>
                  <BackgammonBoardCanvas
                    board={board}
                    myColor={myColor}
                    canAct={isMyTurn && !busy}
                    canUndo={canUndoMove}
                    canConfirm={canConfirmTurn}
                    undoEvent={undoEvent}
                    muted={muted}
                    fullscreen={isLiveBoardFullscreen}
                    onRoll={() => void handleRollDice()}
                    onMove={handleMakeMove}
                    onUndo={handleUndoMove}
                    onConfirm={handleConfirmTurn}
                  />

                  {/* Post-Game Victory / Retry or Finish Overlay (waits until final glide finishes!) */}
                  {activeMatch.status === "finished" && !isPlaybackActive && (
                    <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-slate-950/75 p-4 backdrop-blur-sm">
                      <div className="w-full max-w-md space-y-5 rounded-3xl border border-amber-400/50 bg-[#0f172a] p-6 text-center shadow-2xl">
                        <div className="text-4xl">{iWon ? "🏆" : "🎲"}</div>
                        <div>
                          <div className="text-[11px] font-black uppercase tracking-widest text-amber-400">
                            Game #{activeMatch.gamesPlayed} Complete
                            {activeMatch.winType && activeMatch.winType !== "normal"
                              ? ` • ${activeMatch.winType.toUpperCase()}`
                              : ""}
                          </div>
                          <h3 className="mt-1 text-2xl font-black text-white">
                            {iWon
                              ? t.backgammon.youWon
                              : formatTemplate(t.backgammon.opponentWon, { name: winnerName })}
                          </h3>
                          {!activeMatch.isBotMatch && activeMatch.wager > 0 && (
                            <p className="mt-1 font-mono text-sm font-bold text-emerald-400">
                              {iWon
                                ? formatTemplate(t.backgammon.potCredited, {
                                    pot: formatMoney(activeMatch.wager * 2),
                                  })
                                : formatTemplate(t.backgammon.lostStake, {
                                    stake: formatMoney(activeMatch.wager),
                                  })}
                            </p>
                          )}
                        </div>

                        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-3 font-mono text-sm font-black text-white">
                          {activeMatch.white.username} {activeMatch.whiteScore} –{" "}
                          {activeMatch.blackScore} {activeMatch.black.username}
                        </div>

                        {!activeMatch.isBotMatch && oppRematch && !myRematch && (
                          <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs font-bold text-emerald-300">
                            {formatTemplate(t.backgammon.wantsRematch, { name: opp.username })}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                          <button
                            type="button"
                            disabled={busy || myRematch}
                            onClick={() => void handleRematch()}
                            className="cursor-pointer rounded-xl bg-emerald-500 py-3 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60 sm:text-sm"
                          >
                            {myRematch ? t.pvp.waitingBadge : t.pvp.retryRematch}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleFinishSeries()}
                            className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 py-3 text-xs font-black uppercase tracking-wider text-white transition hover:bg-slate-700 disabled:opacity-50 sm:text-sm"
                          >
                            {t.pvp.finishShort}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Controls (Fixed-height single row -> zero board jump on Roll / Undo / Confirm!) */}
                {activeMatch.status === "playing" && (
                  <div
                    className={`flex shrink-0 flex-nowrap items-center justify-between gap-2 overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1424] px-3 sm:px-5 ${
                      isLiveBoardFullscreen ? "h-[60px] py-1.5" : "h-[64px] py-2"
                    }`}
                  >
                    <div className="min-w-0 truncate text-xs text-slate-300">
                      {canRoll
                        ? t.backgammon.tapToRoll
                        : canConfirmTurn
                          ? t.backgammon.tapConfirmHint
                          : isMyTurn
                            ? t.backgammon.tapToMove
                            : formatTemplate(t.backgammon.watchingLive, { name: opp.username })}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                      {canRoll && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRollDice()}
                          className="min-h-[40px] shrink-0 cursor-pointer whitespace-nowrap rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-50 sm:px-4"
                        >
                          {t.backgammon.rollDice}
                        </button>
                      )}
                      {canUndoMove && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleUndoMove}
                          className="min-h-[40px] shrink-0 cursor-pointer whitespace-nowrap rounded-xl border border-amber-400/50 bg-amber-950/40 px-3 py-2 text-xs font-black text-amber-200 transition hover:bg-amber-900/50 active:scale-[0.98] disabled:opacity-40 sm:px-3.5"
                        >
                          {t.backgammon.undoMove}
                        </button>
                      )}
                      {canConfirmTurn && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleConfirmTurn}
                          className="min-h-[40px] shrink-0 cursor-pointer whitespace-nowrap rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black uppercase tracking-wider text-slate-950 shadow-md shadow-emerald-500/25 transition hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-50 sm:px-4"
                        >
                          {t.backgammon.confirmTurn}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleForfeit()}
                        className="min-h-[40px] shrink-0 cursor-pointer whitespace-nowrap rounded-xl border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-950/50 disabled:opacity-40 sm:px-3.5"
                      >
                        {t.pvp.resign}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {(activeMatch.status === "closed" || activeMatch.status === "declined") && (
              <div className="rounded-3xl border border-slate-800 bg-[#0d1424] p-8 text-center">
                <h3 className="text-xl font-black text-white">
                  {activeMatch.status === "declined"
                    ? t.backgammon.challengeDeclined
                    : t.backgammon.seriesFinished}
                </h3>
                <p className="mt-2 text-xs text-slate-400">
                  {activeMatch.white.username} {activeMatch.whiteScore} – {activeMatch.blackScore}{" "}
                  {activeMatch.black.username}
                </p>
                <button
                  type="button"
                  onClick={leaveRoomView}
                  className="mt-5 cursor-pointer rounded-xl bg-emerald-500 px-6 py-2.5 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400"
                >
                  {t.backgammon.backToArena}
                </button>
              </div>
            )}
          </div>

          {/* Live Match Chat Room (human PvP only, hidden in fullscreen) */}
          {!activeMatch.isBotMatch && !isLiveBoardFullscreen && (
            <MatchChat
              game="backgammon"
              matchId={activeMatch.id}
              opponentUsername={opp.username}
              opponentOnline={opp.online}
              accent="amber"
            />
          )}
        </div>
      </div>
    );
  }

  // ==========================
  // RENDER: ARENA HUB (Play / Friends / Leaderboard)
  // ==========================
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:space-y-6 sm:px-6 sm:py-7">
      <GameNavigatorBar mode="pvp" currentSlug="backgammon" />

      {/* Arena Hero Header */}
      <div className="relative overflow-hidden rounded-3xl border border-cyan-400/30 bg-gradient-to-br from-[#1b1510] via-[#0f172a] to-[#071f1a] p-6 shadow-2xl sm:p-8">
        <div className="nv-aurora pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-cyan-500/15 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="nv-float flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/35 bg-slate-950/80 p-1.5 shadow-xl">
              <GameIcon slug="backgammon" className="h-13 w-13" />
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                {t.backgammon.eyebrow}
              </div>
              <h1 className="text-2xl font-black text-white sm:text-3xl">{t.backgammon.title}</h1>
              <p className="mt-0.5 text-xs text-slate-300">{t.backgammon.subtitle}</p>
            </div>
          </div>

          {user ? (
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(user.username);
                setCopiedName(true);
                window.setTimeout(() => setCopiedName(false), 1800);
              }}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-left transition hover:border-emerald-500/50"
            >
              <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
                {copiedName ? t.pvp.copiedFriendTag : t.pvp.copyFriendTag}
              </div>
              <div className="font-mono text-sm font-black text-emerald-300">{user.username}</div>
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void loginAsGuest()}
                className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
              >
                {t.account.guestBtn}
              </button>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                {t.common.signIn}
              </button>
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 flex flex-wrap gap-2">
          {(
            [
              {
                id: "play",
                label: t.pvp.tabPlay,
                badge: incomingInvites.length,
              },
              {
                id: "friends",
                label: `${t.pvp.tabFriends} (${friends.length})`,
                badge: incomingReqs.length,
              },
              {
                id: "leaderboard",
                label: t.pvp.tabLeaderboard,
                badge: 0,
              },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
                  active
                    ? "bg-amber-400 text-slate-950"
                    : "border border-slate-700/80 bg-slate-900/80 text-slate-300 hover:text-white"
                }`}
              >
                <span>{item.label}</span>
                {item.badge > 0 && (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 font-mono text-[10px] font-black text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs font-semibold text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-xs font-semibold text-emerald-300">
          {notice}
        </div>
      )}

      {/* TAB 1: PLAY & CHALLENGES */}
      {tab === "play" && (
        <div className="space-y-6">
          <QuickPlayLinkCard fixedGame="backgammon" compact />

          {!user ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-8 text-center">
              <h2 className="text-lg font-black text-white">{t.backgammon.signInTitle}</h2>
              <p className="mt-1 text-xs text-slate-400">{t.backgammon.signInSub}</p>
              <button
                type="button"
                onClick={() => void loginAsGuest()}
                className="mt-4 cursor-pointer rounded-xl bg-emerald-500 px-6 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
              >
                {t.account.guestBtn}
              </button>
            </div>
          ) : (
            <>
              {/* Incoming Invites */}
              {incomingInvites.length > 0 && (
                <div className="space-y-3 rounded-2xl border border-amber-400/40 bg-amber-950/20 p-5">
                  <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                    {t.backgammon.incomingChallenges} ({incomingInvites.length})
                  </div>
                  <div className="space-y-2">
                    {incomingInvites.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-slate-900/90 px-4 py-3"
                      >
                        <div>
                          <div className="text-sm font-black text-white">
                            {m.white.username}{" "}
                            <span className="font-mono text-xs text-amber-300">
                              ({t.pvp.elo} {m.white.elo})
                            </span>
                          </div>
                          <div className="text-xs text-slate-400">
                            {t.toast.proposedStake}{" "}
                            <span className="font-mono font-bold text-emerald-300">
                              {formatMoney(m.wager)}
                            </span>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleAcceptInvite(m.id)}
                            className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400"
                          >
                            {t.pvp.acceptEnterRoom}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeclineInvite(m.id)}
                            className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700"
                          >
                            {t.common.decline}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Active Matches */}
              {activeRooms.length > 0 && (
                <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                  <div className="text-xs font-black uppercase tracking-wider text-slate-300">
                    {t.pvp.activeRooms}
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {activeRooms.map((m) => {
                      const opp = m.white.id === user.id ? m.black : m.white;
                      return (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-4"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-sm font-black text-white">
                              <span className="truncate">vs {opp.username}</span>
                              <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] uppercase text-emerald-300">
                                {m.status}
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono text-xs text-slate-400">
                              {formatMoney(m.wager)} • {m.whiteScore}–{m.blackScore}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openMatchRoom(m)}
                            className="shrink-0 cursor-pointer rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
                          >
                            {t.pvp.enterRoom}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Instant Practice vs NPC Bot (Beginner, Professional, Guru or Random!) */}
              <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#23150e] via-[#10182b] to-[#0a1d19] p-5 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-black text-white">
                      {t.backgammon.npcSectionTitle}
                    </h2>
                    <p className="text-xs text-slate-400">{t.backgammon.npcSectionSub}</p>
                  </div>
                  <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 font-mono text-[11px] font-black text-emerald-300">
                    {t.backgammon.practiceFreeBadge}
                  </span>
                </div>

                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          {
                            id: "random",
                            label: t.backgammon.npcRandom,
                            desc: t.backgammon.npcRandomDesc,
                          },
                          {
                            id: "beginner",
                            label: t.backgammon.npcBeginner,
                            desc: t.backgammon.npcBeginnerDesc,
                          },
                          {
                            id: "professional",
                            label: t.backgammon.npcProfessional,
                            desc: t.backgammon.npcProfessionalDesc,
                          },
                          {
                            id: "guru",
                            label: t.backgammon.npcGuru,
                            desc: t.backgammon.npcGuruDesc,
                          },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSelectedBotProfile(opt.id)}
                          className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                            selectedBotProfile === opt.id
                              ? "border-amber-400 bg-amber-500/25 text-white"
                              : "border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-400/50"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {selectedBotProfile === "random"
                        ? t.backgammon.npcRandomDesc
                        : selectedBotProfile === "beginner"
                          ? t.backgammon.npcBeginnerDesc
                          : selectedBotProfile === "professional"
                            ? t.backgammon.npcProfessionalDesc
                            : t.backgammon.npcGuruDesc}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePlayVsBot()}
                    className="shrink-0 cursor-pointer rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-emerald-400 px-5 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110 disabled:opacity-50"
                  >
                    {t.backgammon.playVsBotBtn}
                  </button>
                </div>
              </div>

              {/* Challenge a Friend Quick Panel */}
              <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-white">
                      {t.backgammon.challengeFriendTitle}
                    </div>
                    <div className="text-xs text-slate-400">{t.backgammon.challengeFriendSub}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("friends")}
                    className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-emerald-300 hover:bg-slate-800"
                  >
                    {t.pvp.addFriendsBtn}
                  </button>
                </div>

                {friends.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
                    {t.pvp.noFriendsCtaPrefix}{" "}
                    <button
                      type="button"
                      onClick={() => setTab("friends")}
                      className="cursor-pointer font-bold text-emerald-400 underline"
                    >
                      {t.pvp.noFriendsCtaLink}
                    </button>{" "}
                    {t.pvp.noFriendsCtaSuffix}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {friends.map((f) => (
                      <div
                        key={f.friendshipId}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-black text-white">
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                f.online ? "bg-emerald-400" : "bg-slate-600"
                              }`}
                            />
                            <span className="truncate">{f.username}</span>
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                            {t.pvp.elo} {f.elo} • {f.wins}W–{f.losses}L
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleChallengeFriend(f.userId, 5000)}
                          className="cursor-pointer rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
                        >
                          {t.pvp.challenge50}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: FRIENDS */}
      {tab === "friends" && (
        <div className="space-y-6">
          {!user ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-8 text-center text-xs text-slate-400">
              {t.backgammon.signInTitle}
            </div>
          ) : (
            <>
              {/* Direct Add + Search */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                  <div className="text-xs font-black uppercase tracking-wider text-white">
                    {t.pvp.addFriend}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSendFriendRequest(directUsername);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      value={directUsername}
                      onChange={(e) => setDirectUsername(e.target.value)}
                      placeholder="guest_a1b2c3d4"
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-base text-white outline-none focus:border-emerald-400 sm:text-xs"
                    />
                    <button
                      type="submit"
                      disabled={busy || !directUsername.trim()}
                      className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {t.pvp.addFriend}
                    </button>
                  </form>
                </div>

                <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                  <div className="text-xs font-black uppercase tracking-wider text-white">
                    {t.pvp.findAddFriends}
                  </div>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.pvp.searchUserPlaceholder}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base text-white outline-none focus:border-emerald-400 sm:text-xs"
                  />
                  <div className="max-h-48 space-y-1.5 overflow-y-auto">
                    {searchResults.map((p) => (
                      <div
                        key={p.userId}
                        className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-900/70 px-3 py-2"
                      >
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              p.online ? "bg-emerald-400" : "bg-slate-600"
                            }`}
                          />
                          <span className="font-bold text-white">{p.username}</span>
                          <span className="font-mono text-[10px] text-amber-300">
                            {t.pvp.elo} {p.elo}
                          </span>
                        </div>
                        {p.relation === "friends" ? (
                          <button
                            type="button"
                            onClick={() => void handleChallengeFriend(p.userId, 5000)}
                            className="cursor-pointer rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-black text-slate-950 hover:bg-amber-300"
                          >
                            {t.pvp.challenge50}
                          </button>
                        ) : p.relation === "incoming" && p.friendshipId ? (
                          <button
                            type="button"
                            onClick={() => void handleAcceptFriend(p.friendshipId!)}
                            className="cursor-pointer rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-black text-slate-950"
                          >
                            {t.common.accept}
                          </button>
                        ) : p.relation === "outgoing" ? (
                          <span className="font-mono text-[10px] text-slate-400">
                            {t.pvp.requestSent}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSendFriendRequest(p.username)}
                            className="cursor-pointer rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                          >
                            + {t.pvp.addFriend}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Pending Requests */}
              {(incomingReqs.length > 0 || outgoingReqs.length > 0) && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {incomingReqs.length > 0 && (
                    <div className="space-y-2 rounded-2xl border border-emerald-500/30 bg-emerald-950/15 p-4">
                      <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
                        {t.pvp.incomingFriendReqs} ({incomingReqs.length})
                      </div>
                      {incomingReqs.map((r) => (
                        <div
                          key={r.friendshipId}
                          className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/80 px-3.5 py-2.5"
                        >
                          <span className="text-xs font-bold text-white">{r.username}</span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleAcceptFriend(r.friendshipId)}
                              className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1 text-xs font-black text-slate-950"
                            >
                              {t.common.accept}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeclineFriend(r.friendshipId)}
                              className="cursor-pointer rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-400 hover:text-white"
                            >
                              {t.common.decline}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {outgoingReqs.length > 0 && (
                    <div className="space-y-2 rounded-2xl border border-slate-800 bg-[#0d1424] p-4">
                      <div className="text-xs font-black uppercase tracking-wider text-slate-400">
                        {t.pvp.sentRequests} ({outgoingReqs.length})
                      </div>
                      {outgoingReqs.map((r) => (
                        <div
                          key={r.friendshipId}
                          className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/80 px-3.5 py-2.5"
                        >
                          <span className="text-xs font-bold text-slate-200">{r.username}</span>
                          <button
                            type="button"
                            onClick={() => void handleDeclineFriend(r.friendshipId)}
                            className="cursor-pointer rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-400 hover:text-white"
                          >
                            {t.common.remove}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Friends List */}
              <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                <div className="text-xs font-black uppercase tracking-wider text-white">
                  {t.pvp.yourFriends} ({friends.length})
                </div>
                {friends.length === 0 ? (
                  <p className="text-xs text-slate-400">{t.pvp.noFriendsYet}</p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {friends.map((f) => (
                      <div
                        key={f.friendshipId}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-sm font-black text-white">
                            <span
                              className={`h-2.5 w-2.5 rounded-full ${
                                f.online ? "bg-emerald-400" : "bg-slate-600"
                              }`}
                            />
                            <span>{f.username}</span>
                            <span className="text-[10px] font-semibold text-slate-400">
                              {f.online ? t.common.online : t.common.offline}
                            </span>
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                            {t.pvp.elo} {f.elo} • {f.wins}W – {f.losses}L
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleChallengeFriend(f.userId, 5000)}
                            className="cursor-pointer rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
                          >
                            {t.pvp.challenge50}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemoveFriend(f.friendshipId)}
                            className="cursor-pointer rounded-xl border border-slate-700 px-2.5 py-2 text-xs text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: LEADERBOARD */}
      {tab === "leaderboard" && (
        <div className="space-y-6">
          {/* Top 3 Podium */}
          {leaderboard.length > 0 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {leaderboard.slice(0, 3).map((entry, idx) => {
                const medals = [
                  {
                    icon: "🥇",
                    border: "border-amber-400/60 bg-amber-950/20",
                    text: "text-amber-300",
                  },
                  {
                    icon: "🥈",
                    border: "border-slate-400/50 bg-slate-900/70",
                    text: "text-slate-200",
                  },
                  {
                    icon: "🥉",
                    border: "border-orange-500/50 bg-orange-950/20",
                    text: "text-orange-300",
                  },
                ][idx]!;
                return (
                  <div
                    key={entry.userId}
                    className={`rounded-2xl border p-5 text-center ${medals.border}`}
                  >
                    <div className="text-3xl">{medals.icon}</div>
                    <div className="mt-2 flex items-center justify-center gap-1.5 text-base font-black text-white">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          entry.online ? "bg-emerald-400" : "bg-slate-600"
                        }`}
                      />
                      <span>{entry.username}</span>
                    </div>
                    <div className={`mt-1 font-mono text-2xl font-black ${medals.text}`}>
                      {entry.elo} ELO
                    </div>
                    <div className="mt-2 font-mono text-xs text-slate-400">
                      {entry.wins}W – {entry.losses}L ({entry.winRate}%) •{" "}
                      <span className={entry.netProfit >= 0 ? "text-emerald-400" : "text-rose-400"}>
                        {entry.netProfit >= 0 ? "+" : "-"}
                        {formatMoney(Math.abs(entry.netProfit))}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Full Ranked Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1424]">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <div className="text-xs font-black uppercase tracking-wider text-white">
                {t.backgammon.rankingsTitle}
              </div>
              <button
                type="button"
                onClick={() => void loadHubData()}
                className="cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-[11px] font-bold text-slate-300 hover:text-white"
              >
                {t.common.refresh}
              </button>
            </div>

            {leaderboard.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">{t.pvp.noRankedGames}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800/80 bg-slate-950/60 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3">{t.pvp.rank}</th>
                      <th className="px-4 py-3">{t.pvp.player}</th>
                      <th className="px-4 py-3 text-right">{t.pvp.elo}</th>
                      <th className="px-4 py-3 text-right">{t.pvp.record}</th>
                      <th className="px-4 py-3 text-right">{t.pvp.winPct}</th>
                      <th className="px-4 py-3 text-right">{t.pvp.streak}</th>
                      <th className="px-4 py-3 text-right">{t.pvp.netProfit}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {leaderboard.map((row) => {
                      const isMe = row.userId === user?.id;
                      return (
                        <tr
                          key={row.userId}
                          className={
                            isMe
                              ? "bg-emerald-950/30 text-white"
                              : "text-slate-300 hover:bg-slate-900/40"
                          }
                        >
                          <td className="px-4 py-3 font-black text-amber-300">#{row.rank}</td>
                          <td className="px-4 py-3 font-sans font-bold text-white">
                            <span className="inline-flex items-center gap-2">
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  row.online ? "bg-emerald-400" : "bg-slate-600"
                                }`}
                              />
                              <span>{row.username}</span>
                              {isMe && (
                                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                                  {t.common.you}
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-black text-amber-300">
                            {row.elo}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {row.wins} – {row.losses}
                          </td>
                          <td className="px-4 py-3 text-right text-cyan-300">{row.winRate}%</td>
                          <td className="px-4 py-3 text-right">
                            {row.winStreak > 0 ? `🔥 ${row.winStreak}` : "—"}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-bold ${
                              row.netProfit >= 0 ? "text-emerald-400" : "text-rose-400"
                            }`}
                          >
                            {row.netProfit >= 0 ? "+" : "-"}
                            {formatMoney(Math.abs(row.netProfit))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

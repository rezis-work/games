"use client";

import {
  type ChessLeaderboardEntry,
  type ChessMatchView,
  type FriendProfile,
  type SearchPlayerProfile,
  chessApi,
  friendsApi,
} from "@/lib/apiTransport";
import { formatTemplate, useI18n } from "@/lib/i18n";
import {
  type ChessBoardState,
  type ChessBotProfile,
  type ChessColor,
  type ChessPieceType,
  type ChessPromotionPiece,
  type ChessWinReason,
  applyChessMove,
  computeMaterial,
} from "@casino/game-chess/logic";
import { formatMoney, toMinorUnits } from "@casino/game-sdk";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";
import { GameNavigatorBar } from "./GameNavigatorBar";
import { MatchChat } from "./MatchChat";
import { QuickPlayLinkCard, WaitingShareLinkBar } from "./QuickPlayLinkCard";
import { FullscreenButton, useFullscreenMode } from "./useFullscreenMode";

const ChessBoardCanvas = dynamic(
  () => import("./ChessBoardCanvas").then((m) => m.ChessBoardCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex aspect-square max-h-[600px] w-full items-center justify-center rounded-2xl border border-amber-500/30 bg-[#120d0a] font-mono text-xs text-slate-400">
        Loading Chessboard...
      </div>
    ),
  },
);

type ArenaTab = "play" | "friends" | "leaderboard";

const STAKE_PRESETS = [10, 25, 50, 100, 250] as const;

const PIECE_GLYPH_WHITE: Record<ChessPieceType, string> = {
  q: "♕",
  r: "♖",
  b: "♗",
  n: "♘",
  p: "♙",
  k: "♔",
};

const PIECE_GLYPH_BLACK: Record<ChessPieceType, string> = {
  q: "♛",
  r: "♜",
  b: "♝",
  n: "♞",
  p: "♟",
  k: "♚",
};

const PIECE_SORT_ORDER: Record<ChessPieceType, number> = {
  q: 5,
  r: 4,
  b: 3,
  n: 2,
  p: 1,
  k: 0,
};

const PROMOTION_OPTIONS: readonly ChessPromotionPiece[] = ["q", "r", "b", "n"];

function sortCaptured(list: readonly ChessPieceType[]): ChessPieceType[] {
  return [...list].sort((a, b) => PIECE_SORT_ORDER[b] - PIECE_SORT_ORDER[a]);
}

function getWinReasonText(
  reason: ChessWinReason | null,
  t: ReturnType<typeof useI18n>["t"],
): string {
  switch (reason) {
    case "checkmate":
      return t.chess.checkmateLabel;
    case "stalemate":
      return t.chess.stalemateLabel;
    case "insufficient_material":
      return t.chess.drawInsufficientLabel;
    case "threefold_repetition":
      return t.chess.drawRepetitionLabel;
    case "fifty_move_rule":
      return t.chess.drawFiftyLabel;
    case "forfeit":
      return t.chess.resignedLabel;
    default:
      return "";
  }
}

export function ChessArena() {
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
    refreshPendingCounts,
  } = useCasino();

  const initialTab = (searchParams.get("tab") as ArenaTab | null) ?? "play";
  const initialMatchId = searchParams.get("match");

  const [tab, setTab] = useState<ArenaTab>(
    initialTab === "friends" || initialTab === "leaderboard" ? initialTab : "play",
  );
  const [activeMatch, setActiveMatch] = useState<ChessMatchView | null>(null);
  const [optimisticBoard, setOptimisticBoard] = useState<ChessBoardState | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: number; to: number } | null>(
    null,
  );
  const [matches, setMatches] = useState<ChessMatchView[]>([]);
  const [friends, setFriends] = useState<FriendProfile[]>([]);
  const [incomingReqs, setIncomingReqs] = useState<FriendProfile[]>([]);
  const [outgoingReqs, setOutgoingReqs] = useState<FriendProfile[]>([]);
  const [leaderboard, setLeaderboard] = useState<ChessLeaderboardEntry[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchPlayerProfile[]>([]);
  const [directUsername, setDirectUsername] = useState("");
  const [customStakeDollars, setCustomStakeDollars] = useState("50");
  const [selectedBotProfile, setSelectedBotProfile] = useState<ChessBotProfile | "random">(
    "random",
  );
  const [selectedPlayAs, setSelectedPlayAs] = useState<"white" | "black" | "random">("white");
  const [copiedName, setCopiedName] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreenMode();

  const activeMatchIdRef = useRef<string | null>(initialMatchId);
  const botPaceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moveListContainerRef = useRef<HTMLDivElement | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (botPaceTimerRef.current) clearTimeout(botPaceTimerRef.current);
    };
  }, []);

  const loadHubData = useCallback(async () => {
    try {
      const lbRes = await chessApi.leaderboard();
      setLeaderboard(lbRes.leaderboard);
    } catch {
      // ignore
    }

    if (!user) return;

    try {
      const [frRes, mRes] = await Promise.all([friendsApi.list(), chessApi.listMatches()]);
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
    const qTab = searchParams.get("tab");
    if (qTab === "play" || qTab === "friends" || qTab === "leaderboard") {
      setTab(qTab);
    }
    const mid = searchParams.get("match");
    activeMatchIdRef.current = mid;
    if (mid && user) {
      void chessApi
        .getMatch(mid)
        .then((res) => {
          setActiveMatch(res.match);
          setOptimisticBoard(null);
          setPendingPromotion(null);
          setCustomStakeDollars((res.match.wager / 100).toFixed(0));
        })
        .catch(() => {});
    } else if (!mid) {
      setActiveMatch(null);
      setOptimisticBoard(null);
      setPendingPromotion(null);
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

  // Real-time WebSocket updates
  useEffect(() => {
    return subscribeRealtime((event) => {
      if (event.type === "chess:match" || event.type === "chess:invite") {
        const m = event.match;
        setMatches((prev) => {
          const exists = prev.some((x) => x.id === m.id);
          return exists ? prev.map((x) => (x.id === m.id ? m : x)) : [m, ...prev];
        });
        if (activeMatchIdRef.current === m.id) {
          // For bot matches, HTTP response paces the player's move -> NPC reply cleanly; ignore WS echoes mid-move!
          if (m.isBotMatch) {
            return;
          }
          setActiveMatch((prev) => {
            if (
              prev &&
              prev.status === m.status &&
              prev.boardState?.history.length === m.boardState?.history.length &&
              prev.updatedAt === m.updatedAt
            ) {
              return prev;
            }
            return m;
          });
          setOptimisticBoard(null);
          setCustomStakeDollars((m.wager / 100).toFixed(0));
          if (m.status === "finished") {
            void refreshUser();
            void chessApi.leaderboard().then((r) => setLeaderboard(r.leaderboard));
          }
          if (m.status === "closed") {
            showNotice("Match closed.");
          }
        }
      } else if (event.type === "playlink:joined" && event.game === "chess") {
        void chessApi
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
  ]);

  // Fallback polling for human PvP rooms
  useEffect(() => {
    const mid = activeMatch?.id;
    if (!mid || !user || activeMatch.isBotMatch) return;
    if (activeMatch.status === "closed" || activeMatch.status === "declined") return;

    const timer = window.setInterval(() => {
      void chessApi
        .getMatch(mid)
        .then((res) =>
          setActiveMatch((prev) => {
            if (
              prev &&
              prev.status === res.match.status &&
              prev.boardState?.history.length === res.match.boardState?.history.length &&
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

  // Auto-scroll move history ONLY inside its own scroll container (NEVER scroll the page/window on mobile!)
  const moveCount = (optimisticBoard ?? activeMatch?.boardState)?.history.length ?? 0;
  useEffect(() => {
    if (moveCount > 0 && moveListContainerRef.current) {
      moveListContainerRef.current.scrollTop = moveListContainerRef.current.scrollHeight;
    }
  }, [moveCount]);

  const openMatchRoom = (match: ChessMatchView) => {
    activeMatchIdRef.current = match.id;
    setOptimisticBoard(null);
    setPendingPromotion(null);
    setActiveMatch(match);
    setCustomStakeDollars((match.wager / 100).toFixed(0));
    setError(null);
    router.replace(`/chess?match=${match.id}`, { scroll: false });
  };

  const leaveRoomView = () => {
    exitFullscreen();
    if (botPaceTimerRef.current) clearTimeout(botPaceTimerRef.current);
    activeMatchIdRef.current = null;
    setOptimisticBoard(null);
    setPendingPromotion(null);
    setActiveMatch(null);
    setError(null);
    router.replace("/chess", { scroll: false });
    void loadHubData();
  };

  const handlePlayVsBot = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await chessApi.createBotMatch(selectedBotProfile, selectedPlayAs);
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
      const res = await chessApi.challenge(friendUserId, wager);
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
      const res = await chessApi.accept(matchId);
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
      await chessApi.decline(matchId);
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
      const res = await chessApi.setStake(activeMatch.id, wagerMinor);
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
      const res = await chessApi.setReady(activeMatch.id, nextReady);
      setActiveMatch(res.match);
      if (res.balance !== undefined) setBalance(res.balance);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update ready state");
    } finally {
      setBusy(false);
    }
  };

  const submitMoveToServer = useCallback(
    async (from: number, to: number, promotion?: ChessPromotionPiece) => {
      if (!activeMatch || busy) return;
      const baseBoard = activeMatch.boardState;
      setError(null);
      setPendingPromotion(null);
      setBusy(true);

      // 0ms optimistic preview so the player's dragged/tapped piece lands instantly
      let showedOptimistic = false;
      if (baseBoard) {
        try {
          const preview = applyChessMove(baseBoard, { from, to, promotion });
          setOptimisticBoard(preview);
          showedOptimistic = true;
        } catch {
          // let server validate
        }
      }

      try {
        const res = await chessApi.move(activeMatch.id, { from, to, promotion });
        const botReplied =
          Boolean(res.match.isBotMatch) &&
          showedOptimistic &&
          baseBoard &&
          res.match.boardState &&
          res.match.boardState.history.length >= baseBoard.history.length + 2;

        if (botReplied) {
          // Give the user a smooth 520ms beat to see their piece land before the NPC glides its reply!
          if (botPaceTimerRef.current) clearTimeout(botPaceTimerRef.current);
          botPaceTimerRef.current = setTimeout(() => {
            setOptimisticBoard(null);
            setActiveMatch(res.match);
            setBusy(false);
          }, 520);
        } else {
          setOptimisticBoard(null);
          setActiveMatch(res.match);
          if (res.match.status === "finished") {
            void refreshUser();
            void chessApi.leaderboard().then((r) => setLeaderboard(r.leaderboard));
          }
          setBusy(false);
        }
      } catch (err) {
        setOptimisticBoard(null);
        setError(err instanceof Error ? err.message : "Invalid move");
        setBusy(false);
      }
    },
    [activeMatch, busy, refreshUser],
  );

  const handleBoardMove = useCallback(
    (move: { from: number; to: number; needsPromotion: boolean }) => {
      if (busy || !activeMatch) return;
      if (move.needsPromotion) {
        setPendingPromotion({ from: move.from, to: move.to });
        return;
      }
      void submitMoveToServer(move.from, move.to);
    },
    [busy, activeMatch, submitMoveToServer],
  );

  const handleForfeit = async () => {
    if (!activeMatch || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await chessApi.forfeit(activeMatch.id);
      setOptimisticBoard(null);
      setActiveMatch(res.match);
      void refreshUser();
      void chessApi.leaderboard().then((r) => setLeaderboard(r.leaderboard));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resign");
    } finally {
      setBusy(false);
    }
  };

  const handleRematch = async () => {
    if (!activeMatch || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await chessApi.rematch(activeMatch.id);
      setOptimisticBoard(null);
      setPendingPromotion(null);
      setActiveMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start rematch");
    } finally {
      setBusy(false);
    }
  };

  const handleFinishMatch = async () => {
    if (!activeMatch || busy) return;
    setError(null);
    setBusy(true);
    try {
      await chessApi.finish(activeMatch.id);
      leaveRoomView();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to close match");
    } finally {
      setBusy(false);
    }
  };

  const displayedBoard = optimisticBoard ?? activeMatch?.boardState ?? null;

  const movePairs = useMemo(() => {
    const history = displayedBoard?.history ?? [];
    const rows: Array<{ num: number; white: string; black: string | null }> = [];
    for (let i = 0; i < history.length; i += 2) {
      rows.push({
        num: Math.floor(i / 2) + 1,
        white: history[i]?.san ?? "",
        black: history[i + 1]?.san ?? null,
      });
    }
    return rows;
  }, [displayedBoard?.history]);

  const material = useMemo(() => {
    if (!displayedBoard) return { white: 0, black: 0 };
    return computeMaterial(displayedBoard.board);
  }, [displayedBoard]);

  const copyMyUsername = () => {
    if (!user) return;
    void navigator.clipboard?.writeText(user.username);
    setCopiedName(true);
    window.setTimeout(() => setCopiedName(false), 2000);
  };

  // =========================================================================
  // RENDER: ACTIVE MATCH ROOM
  // =========================================================================
  if (activeMatch && user) {
    const myColor: ChessColor = activeMatch.white.id === user.id ? "white" : "black";
    const opponentColor: ChessColor = myColor === "white" ? "black" : "white";
    const me = myColor === "white" ? activeMatch.white : activeMatch.black;
    const opp = myColor === "white" ? activeMatch.black : activeMatch.white;
    const myReady = myColor === "white" ? activeMatch.whiteReady : activeMatch.blackReady;
    const oppReady = myColor === "white" ? activeMatch.blackReady : activeMatch.whiteReady;
    const myRematch = myColor === "white" ? activeMatch.whiteRematch : activeMatch.blackRematch;
    const oppRematch = myColor === "white" ? activeMatch.blackRematch : activeMatch.whiteRematch;
    const myScore = myColor === "white" ? activeMatch.whiteScore : activeMatch.blackScore;
    const oppScore = myColor === "white" ? activeMatch.blackScore : activeMatch.whiteScore;

    const isMyTurn =
      activeMatch.status === "playing" && displayedBoard?.turn === myColor && !optimisticBoard;
    const canAct = isMyTurn && !busy && !pendingPromotion;
    const isPlayingOrFinished =
      activeMatch.status === "playing" || activeMatch.status === "finished";
    const fullscreenActive = isFullscreen && isPlayingOrFinished;

    const myCaptured = sortCaptured(
      myColor === "white"
        ? (displayedBoard?.capturedByWhite ?? [])
        : (displayedBoard?.capturedByBlack ?? []),
    );
    const oppCaptured = sortCaptured(
      opponentColor === "white"
        ? (displayedBoard?.capturedByWhite ?? [])
        : (displayedBoard?.capturedByBlack ?? []),
    );
    const myMaterialAdv =
      myColor === "white" ? material.white - material.black : material.black - material.white;
    const oppMaterialAdv = -myMaterialAdv;

    const isDraw =
      activeMatch.status === "finished" &&
      (displayedBoard
        ? Boolean(displayedBoard.isDraw)
        : activeMatch.winnerUserId === null &&
          activeMatch.winReason !== "forfeit" &&
          activeMatch.winReason !== "checkmate");
    const iWon =
      activeMatch.status === "finished" &&
      !isDraw &&
      (displayedBoard?.winner
        ? displayedBoard.winner === myColor
        : activeMatch.winnerUserId === user.id);
    const winReasonLabel = getWinReasonText(activeMatch.winReason, t);

    const statusText = (() => {
      if (activeMatch.status === "finished") {
        if (isDraw) return `🤝 ${winReasonLabel || t.chess.stalemateLabel}`;
        return iWon
          ? `🏆 ${t.durak.victory} • ${winReasonLabel}`
          : `♟️ ${opp.username} • ${winReasonLabel}`;
      }
      if (!displayedBoard) return t.common.loading;
      if (isMyTurn) {
        return displayedBoard.inCheck ? `⚠️ ${t.chess.yourTurnCheck}` : `♟️ ${t.chess.yourTurn}`;
      }
      return displayedBoard.inCheck
        ? `⚡ ${formatTemplate(t.chess.opponentCheck, { name: opp.username })}`
        : `⏳ ${formatTemplate(t.chess.waitingFor, { name: opp.username })}`;
    })();

    const statusBarTone =
      activeMatch.status === "finished"
        ? isDraw
          ? "border-slate-600/70 bg-slate-900/90 text-slate-100"
          : iWon
            ? "border-emerald-500/50 bg-emerald-950/70 text-emerald-200"
            : "border-rose-500/50 bg-rose-950/70 text-rose-200"
        : displayedBoard?.inCheck
          ? "border-rose-500/70 bg-rose-950/80 text-rose-200"
          : isMyTurn
            ? "border-amber-400/60 bg-amber-950/50 text-amber-100"
            : "border-slate-800 bg-[#0d1424] text-slate-300";

    const renderPlayerStrip = (side: "me" | "opp") => {
      const player = side === "me" ? me : opp;
      const color = side === "me" ? myColor : opponentColor;
      const score = side === "me" ? myScore : oppScore;
      const captured = side === "me" ? myCaptured : oppCaptured;
      const adv = side === "me" ? myMaterialAdv : oppMaterialAdv;
      const activeTurn = activeMatch.status === "playing" && displayedBoard?.turn === color;
      const capturedGlyphs = color === "white" ? PIECE_GLYPH_BLACK : PIECE_GLYPH_WHITE;

      return (
        <div
          className={`flex h-11 shrink-0 items-center justify-between gap-2 rounded-xl border px-3 transition-colors ${
            activeTurn ? "border-amber-400/70 bg-[#1c1610]" : "border-slate-800/90 bg-[#0d1424]/95"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-base leading-none ${
                color === "white"
                  ? "border-amber-200/50 bg-amber-50 text-slate-900"
                  : "border-slate-600 bg-slate-900 text-amber-200"
              }`}
            >
              {color === "white" ? "♔" : "♚"}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-xs font-black text-white sm:text-sm">
                  {player.username}
                </span>
                {side === "me" && (
                  <span className="shrink-0 rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-black uppercase text-emerald-300">
                    {t.common.you}
                  </span>
                )}
                <span className="hidden shrink-0 font-mono text-[10px] text-slate-400 sm:inline">
                  {player.elo}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="flex max-w-[140px] items-center overflow-hidden text-xs tracking-tight text-slate-300 sm:max-w-[200px]">
              <span className="truncate">{captured.map((p) => capturedGlyphs[p]).join("")}</span>
              {adv > 0 && (
                <span className="ml-1 shrink-0 rounded bg-emerald-500/20 px-1 font-mono text-[10px] font-bold text-emerald-300">
                  +{adv}
                </span>
              )}
            </div>
            <span className="rounded-lg border border-slate-700/80 bg-slate-950/80 px-2 py-0.5 font-mono text-xs font-black text-amber-300">
              {score}
            </span>
          </div>
        </div>
      );
    };

    return (
      <div
        className={
          fullscreenActive
            ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col gap-2 overflow-hidden bg-[#0c0907] p-2 sm:p-3"
            : "mx-auto max-w-6xl space-y-3 px-3 py-4 sm:px-6 sm:py-6"
        }
      >
        {/* Top Room Header (single-row shrink-0 so it never wraps/jumps on mobile!) */}
        <div className="flex shrink-0 flex-nowrap items-center justify-between gap-2 rounded-2xl border border-slate-800/90 bg-[#0d1424]/95 px-3 py-2 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={leaveRoomView}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:text-white"
            >
              {t.pvp.arenaBack}
            </button>
            <div className="flex min-w-0 items-center gap-2">
              <GameIcon slug="chess" className="h-7 w-7 shrink-0" />
              <div className="min-w-0">
                <div className="truncate text-xs font-black text-white sm:text-sm">
                  {t.chess.roomTitle}
                </div>
                <div className="truncate font-mono text-[10px] text-slate-400">
                  {activeMatch.white.username} ({activeMatch.whiteScore}) vs{" "}
                  {activeMatch.black.username} ({activeMatch.blackScore})
                  {activeMatch.draws > 0 ? ` • ${activeMatch.draws}D` : ""}
                </div>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {activeMatch.isBotMatch ? (
              <span className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-wider text-amber-300">
                {t.chess.practiceFreeBadge}
              </span>
            ) : (
              <span className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs font-black text-emerald-300">
                {t.pvp.matchPot}: {formatMoney(activeMatch.wager * 2)}
              </span>
            )}
            {isPlayingOrFinished && (
              <FullscreenButton
                isFullscreen={isFullscreen}
                onToggle={toggleFullscreen}
                enterLabel={t.common.fullscreen}
                exitLabel={t.common.exitFullscreen}
              />
            )}
          </div>
        </div>

        {/* Inline Error / Notice */}
        {(error || notice) && !fullscreenActive && (
          <div className="space-y-2">
            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-2 text-xs font-semibold text-rose-200">
                {error}
              </div>
            )}
            {notice && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-4 py-2 text-xs font-semibold text-emerald-200">
                {notice}
              </div>
            )}
          </div>
        )}

        {/* INVITED STATE */}
        {activeMatch.status === "invited" && (
          <div className="rounded-3xl border border-amber-500/35 bg-[#0d1424] p-6 text-center shadow-xl">
            <GameIcon slug="chess" className="mx-auto h-14 w-14" />
            <h2 className="mt-3 text-xl font-black text-white">
              {myColor === "white"
                ? `Waiting for ${opp.username} to accept your Chess challenge...`
                : `${opp.username} challenged you to 1v1 Chess!`}
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              {t.toast.proposedStake}{" "}
              <span className="font-mono font-bold text-emerald-400">
                {formatMoney(activeMatch.wager)}
              </span>
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {myColor === "black" ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAcceptInvite(activeMatch.id)}
                    className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-black text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {t.pvp.acceptEnterRoom}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeclineInvite(activeMatch.id)}
                    className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-5 py-2.5 text-sm font-bold text-slate-200 hover:bg-slate-700"
                  >
                    {t.common.decline}
                  </button>
                </>
              ) : (
                <div className="flex w-full max-w-xl flex-col items-center gap-3">
                  {opp.id === "open" && (
                    <WaitingShareLinkBar game="chess" matchId={activeMatch.id} />
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeclineInvite(activeMatch.id)}
                    className="cursor-pointer rounded-xl border border-rose-500/40 bg-rose-950/50 px-5 py-2.5 text-xs font-bold text-rose-200 hover:bg-rose-900/50"
                  >
                    {t.pvp.cancelChallenge}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* NEGOTIATING STAKE STATE */}
        {activeMatch.status === "negotiating" && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-4 rounded-3xl border border-amber-500/35 bg-[#0d1424] p-6 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-black uppercase tracking-widest text-amber-400">
                    {t.pvp.stakePerPlayer}
                  </div>
                  <h2 className="mt-1 text-2xl font-black text-white">
                    {formatMoney(activeMatch.wager)}{" "}
                    <span className="text-sm font-semibold text-slate-400">
                      ({t.pvp.eachZeroRake})
                    </span>
                  </h2>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-right">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    {t.pvp.yourBalance}
                  </div>
                  <div className="font-mono text-sm font-black text-emerald-400">
                    {formatMoney(balance)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {STAKE_PRESETS.map((dollars) => {
                  const minor = toMinorUnits(dollars);
                  const active = activeMatch.wager === minor;
                  return (
                    <button
                      key={dollars}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleProposeStake(minor)}
                      className={`cursor-pointer rounded-xl px-4 py-2 font-mono text-xs font-black transition ${
                        active
                          ? "bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/20"
                          : "border border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400/50"
                      }`}
                    >
                      ${dollars}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={customStakeDollars}
                  onChange={(e) => setCustomStakeDollars(e.target.value)}
                  className="w-32 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm font-bold text-white outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const parsed = Number.parseFloat(customStakeDollars);
                    if (Number.isFinite(parsed) && parsed >= 1) {
                      void handleProposeStake(toMinorUnits(parsed));
                    }
                  }}
                  className="cursor-pointer rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs font-black text-amber-200 hover:bg-amber-500/25"
                >
                  {t.pvp.proposeAmount}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    ♔ {t.chess.whiteLabel}
                  </div>
                  <div className="mt-1 truncate text-sm font-black text-white">
                    {activeMatch.white.username}
                  </div>
                  <div className="mt-1 text-xs font-bold text-emerald-400">
                    {activeMatch.whiteReady ? t.pvp.readyBadge : t.pvp.waitingBadge}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    ♚ {t.chess.blackLabel}
                  </div>
                  <div className="mt-1 truncate text-sm font-black text-white">
                    {activeMatch.black.username}
                  </div>
                  <div className="mt-1 text-xs font-bold text-emerald-400">
                    {activeMatch.blackReady ? t.pvp.readyBadge : t.pvp.waitingBadge}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggleReady(!myReady)}
                  className={`flex-1 cursor-pointer rounded-xl px-5 py-3 text-sm font-black transition disabled:opacity-50 ${
                    myReady
                      ? "border border-emerald-400/50 bg-emerald-950/70 text-emerald-200"
                      : "bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25 hover:bg-emerald-400"
                  }`}
                >
                  {myReady
                    ? `${t.pvp.readyWaiting} ${opp.username}...`
                    : `${t.pvp.agreeReadyPrefix} ${formatMoney(activeMatch.wager)} ${t.pvp.agreeReadySuffix}`}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleFinishMatch()}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-bold text-slate-300 hover:bg-slate-800"
                >
                  {t.pvp.leaveRoom}
                </button>
              </div>
              {oppReady && !myReady && (
                <div className="text-xs font-semibold text-emerald-300">
                  ✓ {opp.username} {t.pvp.readyBadge}
                </div>
              )}
            </div>

            {!activeMatch.isBotMatch && (
              <div className="rounded-3xl border border-slate-800 bg-[#0d1424] p-3">
                <MatchChat
                  game="chess"
                  matchId={activeMatch.id}
                  opponentUsername={opp.username}
                  opponentOnline={opp.online}
                />
              </div>
            )}
          </div>
        )}

        {/* PLAYING & FINISHED STAGE */}
        {isPlayingOrFinished && (
          <div
            className={
              fullscreenActive
                ? "flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 overflow-hidden"
                : "grid grid-cols-1 items-start gap-4 lg:grid-cols-12"
            }
          >
            {/* Board Column */}
            <div
              className={
                fullscreenActive
                  ? "flex h-full min-h-0 w-full max-w-[min(100vw-16px,calc(100dvh-160px))] flex-col gap-1.5"
                  : "space-y-2 lg:col-span-8"
              }
            >
              {/* Fixed-height Status Strip (NEVER mounts/unmounts — zero vertical board jump) */}
              <div
                className={`flex h-10 shrink-0 items-center justify-between gap-2 rounded-xl border px-3 text-xs font-black transition-colors ${statusBarTone}`}
              >
                <span className="truncate">{statusText}</span>
                {activeMatch.status === "playing" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleForfeit()}
                    className="shrink-0 cursor-pointer rounded-lg border border-rose-500/40 bg-rose-950/60 px-2.5 py-1 text-[11px] font-bold text-rose-200 transition hover:bg-rose-900/70 disabled:opacity-40"
                  >
                    {t.chess.resignBtn}
                  </button>
                )}
              </div>

              {/* Opponent HUD Strip */}
              {renderPlayerStrip("opp")}

              {/* Interactive PixiJS 8x8 Chessboard + Promotion & Game-Over Overlays */}
              <div
                className={
                  fullscreenActive
                    ? "relative min-h-0 flex-1 overflow-hidden"
                    : "relative mx-auto w-full max-w-[600px]"
                }
              >
                <ChessBoardCanvas
                  board={displayedBoard}
                  myColor={myColor}
                  canAct={canAct}
                  muted={muted}
                  fullscreen={fullscreenActive}
                  onMove={handleBoardMove}
                />

                {/* Pawn Promotion Picker Modal */}
                {pendingPromotion && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-slate-950/80 p-4 backdrop-blur-sm">
                    <div className="w-full max-w-xs rounded-2xl border border-amber-400/50 bg-[#121826] p-5 text-center shadow-2xl">
                      <div className="text-xs font-black uppercase tracking-widest text-amber-300">
                        {t.chess.promoteTitle}
                      </div>
                      <p className="mt-1 text-xs text-slate-300">{t.chess.promoteSub}</p>
                      <div className="mt-4 grid grid-cols-2 gap-2.5">
                        {PROMOTION_OPTIONS.map((piece) => {
                          const glyph =
                            myColor === "white"
                              ? PIECE_GLYPH_WHITE[piece]
                              : PIECE_GLYPH_BLACK[piece];
                          const label =
                            piece === "q"
                              ? t.chess.pieceQueen
                              : piece === "r"
                                ? t.chess.pieceRook
                                : piece === "b"
                                  ? t.chess.pieceBishop
                                  : t.chess.pieceKnight;
                          return (
                            <button
                              key={piece}
                              type="button"
                              onClick={() =>
                                void submitMoveToServer(
                                  pendingPromotion.from,
                                  pendingPromotion.to,
                                  piece,
                                )
                              }
                              className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-amber-400/40 bg-slate-900/90 py-3 transition hover:border-amber-300 hover:bg-amber-500/20"
                            >
                              <span className="text-3xl leading-none text-amber-100">{glyph}</span>
                              <span className="text-xs font-bold text-white">{label}</span>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingPromotion(null)}
                        className="mt-3 cursor-pointer text-xs font-semibold text-slate-400 hover:text-white"
                      >
                        {t.joker.cancel}
                      </button>
                    </div>
                  </div>
                )}

                {/* Post-Game Result Overlay */}
                {activeMatch.status === "finished" && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-slate-950/75 p-4 backdrop-blur-[2px]">
                    <div className="w-full max-w-sm rounded-3xl border border-amber-400/50 bg-[#0e1526]/95 p-6 text-center shadow-2xl">
                      <div className="text-4xl">
                        {isDraw
                          ? "🤝"
                          : iWon
                            ? "🏆"
                            : activeMatch.winReason === "forfeit"
                              ? "🏳️"
                              : "♟️"}
                      </div>
                      <h3 className="mt-2 text-2xl font-black text-white">
                        {isDraw
                          ? t.durak.draw
                          : iWon
                            ? t.durak.victory
                            : formatTemplate(t.backgammon.opponentWon, { name: opp.username })}
                      </h3>
                      <p className="mt-1 text-xs font-semibold text-amber-300">{winReasonLabel}</p>
                      {!activeMatch.isBotMatch && activeMatch.wager > 0 && (
                        <p className="mt-2 font-mono text-xs text-slate-300">
                          {isDraw
                            ? t.chess.drawRefundNote
                            : iWon
                              ? `+${formatMoney(activeMatch.wager)} (${formatMoney(activeMatch.wager * 2)} pot)`
                              : `${formatMoney(activeMatch.wager * 2)} pot → ${opp.username}`}
                        </p>
                      )}
                      <div className="mt-5 flex flex-col gap-2">
                        <button
                          type="button"
                          disabled={busy || (myRematch && !activeMatch.isBotMatch)}
                          onClick={() => void handleRematch()}
                          className="cursor-pointer rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
                        >
                          {myRematch && !activeMatch.isBotMatch
                            ? t.chess.waitingRematch
                            : oppRematch
                              ? t.pvp.acceptRetry
                              : t.chess.rematchBtn}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleFinishMatch()}
                          className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
                        >
                          {t.chess.finishBtn}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Player HUD Strip */}
              {renderPlayerStrip("me")}

              {!fullscreenActive && (
                <div className="text-center text-[11px] text-slate-400">{t.chess.tipControls}</div>
              )}
            </div>

            {/* Right Sidebar: Algebraic Move History + Match Chat (hidden in fullscreen) */}
            {!fullscreenActive && (
              <div className="space-y-4 lg:col-span-4">
                <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                      📜 {t.chess.moveHistoryTitle}
                    </h3>
                    <span className="font-mono text-[11px] text-slate-400">
                      {displayedBoard?.history.length ?? 0} ply
                    </span>
                  </div>
                  <div
                    ref={moveListContainerRef}
                    className="mt-3 max-h-64 overflow-y-auto overscroll-contain rounded-xl border border-slate-800/80 bg-slate-950/70 p-2.5 font-mono text-xs"
                  >
                    {movePairs.length === 0 ? (
                      <div className="py-4 text-center font-sans text-xs text-slate-500">
                        {t.chess.noMovesYet}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {movePairs.map((row) => (
                          <div
                            key={row.num}
                            className="grid grid-cols-[2.2rem_1fr_1fr] items-center rounded px-1.5 py-0.5 odd:bg-slate-900/50"
                          >
                            <span className="text-slate-500">{row.num}.</span>
                            <span className="font-bold text-amber-100">{row.white}</span>
                            <span className="font-bold text-slate-300">{row.black ?? ""}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {!activeMatch.isBotMatch && (
                  <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-3">
                    <MatchChat
                      game="chess"
                      matchId={activeMatch.id}
                      opponentUsername={opp.username}
                      opponentOnline={opp.online}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // RENDER: ARENA LOBBY (PLAY / FRIENDS / LEADERBOARD)
  // =========================================================================
  const incomingChallenges = matches.filter(
    (m) => m.status === "invited" && user && m.black.id === user.id,
  );
  const activeRooms = matches.filter(
    (m) => m.status === "playing" || m.status === "negotiating" || m.status === "finished",
  );

  const botOptions: Array<{
    id: ChessBotProfile | "random";
    title: string;
    desc: string;
    accent: string;
  }> = [
    {
      id: "random",
      title: t.chess.npcRandom,
      desc: t.chess.npcRandomDesc,
      accent: "border-cyan-400/50 bg-cyan-500/10 text-cyan-200",
    },
    {
      id: "beginner",
      title: t.chess.npcBeginner,
      desc: t.chess.npcBeginnerDesc,
      accent: "border-emerald-400/50 bg-emerald-500/10 text-emerald-200",
    },
    {
      id: "professional",
      title: t.chess.npcProfessional,
      desc: t.chess.npcProfessionalDesc,
      accent: "border-amber-400/50 bg-amber-500/10 text-amber-200",
    },
    {
      id: "guru",
      title: t.chess.npcGuru,
      desc: t.chess.npcGuruDesc,
      accent: "border-fuchsia-400/50 bg-fuchsia-500/10 text-fuchsia-200",
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:space-y-6 sm:px-6 sm:py-7">
      <GameNavigatorBar mode="pvp" currentSlug="chess" />

      {/* Arena Header Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-500/35 bg-gradient-to-br from-[#1d140c] via-[#121828] to-[#0b1520] p-6 shadow-2xl sm:p-8">
        <div className="nv-aurora pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-amber-500/20 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <div className="nv-float flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-slate-950/80 p-1.5 shadow-xl">
              <GameIcon slug="chess" className="h-14 w-14" />
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-widest text-amber-300">
                {t.chess.eyebrow}
              </div>
              <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-4xl">
                {t.chess.title}
              </h1>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                {t.chess.subtitle}
              </p>
            </div>
          </div>

          {user && (
            <button
              type="button"
              onClick={copyMyUsername}
              className="shrink-0 cursor-pointer rounded-2xl border border-slate-700/90 bg-slate-950/75 px-4 py-3 text-left transition hover:border-amber-400/50"
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {copiedName ? t.pvp.copiedFriendTag : t.pvp.copyFriendTag}
              </div>
              <div className="mt-0.5 font-mono text-sm font-black text-amber-300">
                @{user.username}
              </div>
            </button>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="relative mt-6 flex flex-wrap gap-2">
          {(["play", "friends", "leaderboard"] as const).map((key) => {
            const label =
              key === "play"
                ? t.pvp.tabPlay
                : key === "friends"
                  ? `${t.pvp.tabFriends} (${friends.length})`
                  : t.pvp.tabLeaderboard;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-black transition ${
                  tab === key
                    ? "bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/20"
                    : "border border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-amber-400/40 hover:text-white"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-xs font-semibold text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-4 py-3 text-xs font-semibold text-emerald-200">
          {notice}
        </div>
      )}

      {/* Guest / Signed-out Callout */}
      {!user && tab !== "leaderboard" && (
        <section className="rounded-3xl border border-slate-800 bg-[#0d1424] p-8 text-center">
          <GameIcon slug="chess" className="mx-auto h-14 w-14" />
          <h2 className="mt-3 text-xl font-black text-white">{t.chess.signInTitle}</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">{t.chess.signInSub}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void loginAsGuest()}
              className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-3 text-sm font-black text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400"
            >
              {t.common.instantPlay}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 text-sm font-bold text-white hover:bg-slate-800"
            >
              {t.common.signInRegister}
            </button>
          </div>
        </section>
      )}

      {/* TAB: PLAY & CHALLENGES */}
      {user && tab === "play" && (
        <div className="space-y-6">
          <QuickPlayLinkCard fixedGame="chess" compact />

          {/* Play vs NPC Bot Card */}
          <section className="rounded-3xl border border-amber-500/35 bg-gradient-to-br from-[#19130d] via-[#101626] to-[#0c1420] p-6 shadow-xl">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-lg font-black text-white sm:text-xl">
                  {t.chess.npcSectionTitle}
                </h2>
                <p className="mt-1 text-xs text-slate-300">{t.chess.npcSectionSub}</p>
              </div>

              {/* Color Selector */}
              <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/75 p-1">
                <span className="px-2 text-[10px] font-bold uppercase text-slate-400">
                  {t.chess.playAsLabel}:
                </span>
                {(
                  [
                    { id: "white", label: t.chess.playAsWhite },
                    { id: "black", label: t.chess.playAsBlack },
                    { id: "random", label: t.chess.playAsRandom },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedPlayAs(opt.id)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                      selectedPlayAs === opt.id
                        ? "bg-amber-400 text-slate-950"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {botOptions.map((opt) => {
                const selected = selectedBotProfile === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedBotProfile(opt.id)}
                    className={`cursor-pointer rounded-2xl border p-4 text-left transition ${
                      selected
                        ? `${opt.accent} ring-2 ring-amber-400/70`
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="text-sm font-black text-white">{opt.title}</div>
                    <div className="mt-1 text-[11px] leading-relaxed text-slate-300">
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePlayVsBot()}
                className="cursor-pointer rounded-xl bg-amber-400 px-6 py-3 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300 disabled:opacity-50"
              >
                ♟️ {t.chess.playVsBotBtn}
              </button>
            </div>
          </section>

          {/* Incoming Challenges */}
          {incomingChallenges.length > 0 && (
            <section className="space-y-3 rounded-3xl border border-emerald-500/35 bg-[#0d1424] p-5">
              <h2 className="text-sm font-black uppercase tracking-wider text-emerald-300">
                {t.chess.incomingChallenges} ({incomingChallenges.length})
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {incomingChallenges.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4"
                  >
                    <div>
                      <div className="text-sm font-black text-white">{m.white.username}</div>
                      <div className="font-mono text-xs text-emerald-400">
                        {formatMoney(m.wager)}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAcceptInvite(m.id)}
                        className="cursor-pointer rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400"
                      >
                        {t.common.accept}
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
            </section>
          )}

          {/* Challenge a Friend + Active Rooms */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="space-y-4 rounded-3xl border border-slate-800 bg-[#0d1424] p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-black text-white">
                    {t.chess.challengeFriendTitle}
                  </h2>
                  <p className="text-xs text-slate-400">{t.chess.challengeFriendSub}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("friends")}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-amber-300 hover:border-amber-400/50"
                >
                  {t.pvp.addFriendsBtn}
                </button>
              </div>

              {friends.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center text-xs text-slate-400">
                  {t.pvp.noFriendsCtaPrefix}{" "}
                  <button
                    type="button"
                    onClick={() => setTab("friends")}
                    className="cursor-pointer font-bold text-amber-300 underline"
                  >
                    {t.pvp.noFriendsCtaLink}
                  </button>{" "}
                  {t.pvp.noFriendsCtaSuffix}
                </div>
              ) : (
                <div className="space-y-2">
                  {friends.map((f) => (
                    <div
                      key={f.friendshipId}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/60 px-4 py-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${f.online ? "bg-emerald-400" : "bg-slate-600"}`}
                        />
                        <div>
                          <div className="text-sm font-bold text-white">{f.username}</div>
                          <div className="text-[11px] text-slate-400">
                            {f.online ? t.common.online : t.common.offline}
                          </div>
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
            </section>

            <section className="space-y-4 rounded-3xl border border-slate-800 bg-[#0d1424] p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-black text-white">{t.chess.activeRoomsTitle}</h2>
                <button
                  type="button"
                  onClick={() => void loadHubData()}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
                >
                  {t.common.refresh}
                </button>
              </div>

              {activeRooms.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center text-xs text-slate-400">
                  {t.chess.noRoomsYet}
                </div>
              ) : (
                <div className="space-y-2">
                  {activeRooms.slice(0, 8).map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/60 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-white">
                          ♔ {m.white.username} vs ♚ {m.black.username}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-slate-400">
                          <span className="uppercase text-amber-300">{m.status}</span>
                          <span>•</span>
                          <span>{m.isBotMatch ? "$0 NPC" : `${formatMoney(m.wager)} stake`}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openMatchRoom(m)}
                        className="shrink-0 cursor-pointer rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-black text-amber-200 hover:bg-amber-500/25"
                      >
                        {t.pvp.enterRoom}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB: FRIENDS */}
      {user && tab === "friends" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="space-y-4 rounded-3xl border border-slate-800 bg-[#0d1424] p-5">
            <div>
              <h2 className="text-base font-black text-white">{t.pvp.findAddFriends}</h2>
              <p className="text-xs text-slate-400">{t.pvp.findFriendsSub}</p>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={directUsername}
                onChange={(e) => setDirectUsername(e.target.value)}
                placeholder={t.auth.username}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
              <button
                type="button"
                disabled={busy || !directUsername.trim()}
                onClick={() => void handleSendFriendRequest(directUsername)}
                className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                {t.pvp.addFriend}
              </button>
            </div>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.pvp.searchUserPlaceholder}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
            />
            <div className="space-y-2">
              {searchResults.map((p) => (
                <div
                  key={p.userId}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5"
                >
                  <div className="text-xs font-bold text-white">{p.username}</div>
                  {p.relation === "friends" ? (
                    <span className="text-[11px] font-bold text-emerald-400">
                      {t.pvp.alreadyFriends}
                    </span>
                  ) : p.relation === "outgoing" ? (
                    <span className="text-[11px] text-slate-400">{t.pvp.requestSent}</span>
                  ) : p.relation === "incoming" && p.friendshipId ? (
                    <button
                      type="button"
                      onClick={() => void handleAcceptFriend(p.friendshipId!)}
                      className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1 text-xs font-black text-slate-950"
                    >
                      {t.pvp.acceptFriend}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSendFriendRequest(p.username)}
                      className="cursor-pointer rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-200"
                    >
                      {t.pvp.addFriend}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-4 rounded-3xl border border-slate-800 bg-[#0d1424] p-5">
            {incomingReqs.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-emerald-300">
                  {t.pvp.incomingFriendReqs}
                </h3>
                {incomingReqs.map((r) => (
                  <div
                    key={r.friendshipId}
                    className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-3 py-2.5"
                  >
                    <span className="text-xs font-bold text-white">{r.username}</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleAcceptFriend(r.friendshipId)}
                        className="cursor-pointer rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-black text-slate-950"
                      >
                        {t.common.accept}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeclineFriend(r.friendshipId)}
                        className="cursor-pointer rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-300"
                      >
                        {t.common.decline}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {outgoingReqs.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
                  {t.pvp.sentRequests}
                </h3>
                {outgoingReqs.map((r) => (
                  <div
                    key={r.friendshipId}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-2"
                  >
                    <span className="text-xs font-bold text-slate-200">{r.username}</span>
                    <span className="text-[11px] text-slate-500">{t.pvp.pendingAcceptance}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                {t.pvp.yourFriends} ({friends.length})
              </h3>
              {friends.length === 0 ? (
                <div className="py-4 text-xs text-slate-400">{t.pvp.noFriendsYet}</div>
              ) : (
                friends.map((f) => (
                  <div
                    key={f.friendshipId}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5"
                  >
                    <span className="text-xs font-bold text-white">{f.username}</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleChallengeFriend(f.userId, 5000)}
                        className="cursor-pointer rounded-lg bg-amber-400 px-3 py-1 text-xs font-black text-slate-950"
                      >
                        {t.pvp.challenge50}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveFriend(f.friendshipId)}
                        className="cursor-pointer rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-400 hover:text-rose-300"
                      >
                        {t.common.remove}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB: LEADERBOARD */}
      {tab === "leaderboard" && (
        <section className="overflow-hidden rounded-3xl border border-slate-800 bg-[#0d1424]">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
            <h2 className="text-base font-black text-white">🏆 {t.chess.rankingsTitle}</h2>
            <button
              type="button"
              onClick={() => void loadHubData()}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
            >
              {t.common.refresh}
            </button>
          </div>
          {leaderboard.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">{t.pvp.noRankedGames}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/60 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">{t.pvp.rank}</th>
                    <th className="px-4 py-3">{t.pvp.player}</th>
                    <th className="px-4 py-3 text-right">{t.pvp.elo}</th>
                    <th className="px-4 py-3 text-right">{t.pvp.recordDraws}</th>
                    <th className="px-4 py-3 text-right">{t.pvp.winPct}</th>
                    <th className="px-4 py-3 text-right">{t.pvp.streak}</th>
                    <th className="px-4 py-3 text-right">{t.pvp.netProfit}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {leaderboard.map((row) => (
                    <tr key={row.userId} className="hover:bg-slate-900/40">
                      <td className="px-4 py-3 font-mono font-black text-amber-300">#{row.rank}</td>
                      <td className="px-4 py-3 font-bold text-white">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${row.online ? "bg-emerald-400" : "bg-slate-600"}`}
                          />
                          {row.username}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-black text-amber-300">
                        {row.elo}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300">
                        {row.wins}–{row.losses}–{row.draws}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-300">
                        {row.winRate}%
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300">
                        {row.winStreak}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-bold ${
                          row.netProfit >= 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {row.netProfit >= 0 ? "+" : ""}
                        {formatMoney(row.netProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

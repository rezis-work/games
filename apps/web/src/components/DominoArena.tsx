"use client";

import {
  type DominoLeaderboardEntry,
  type DominoMatchView,
  type FriendProfile,
  type SearchPlayerProfile,
  dominoApi,
  friendsApi,
} from "@/lib/apiTransport";
import { formatTemplate, useI18n } from "@/lib/i18n";
import type { DominoPlaybackOverlay } from "@casino/game-domino";
import {
  DEFAULT_DOMINO_WAGER,
  DOMINO_BOT_PROFILES,
  type DominoAction,
  type DominoBotProfile,
  type DominoChainTile,
  type DominoPlayerView,
  type DominoRoundEndKind,
  type DominoRoundSummary,
  type DominoTargetScore,
  type DominoTile,
  type DominoVariant,
  getDominoBotProfileInfo,
} from "@casino/game-domino/logic";
import { formatMoney } from "@casino/game-sdk";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { DominoBoardCanvas } from "./DominoBoardCanvas";
import { GameIcon } from "./GameIcon";
import { GameNavigatorBar } from "./GameNavigatorBar";
import { MatchChat } from "./MatchChat";
import { QuickPlayLinkCard, WaitingShareLinkBar } from "./QuickPlayLinkCard";
import { FullscreenButton, useFullscreenMode } from "./useFullscreenMode";

type ArenaTab = "play" | "friends" | "leaderboard";

const STAKE_PRESETS = [1_000, 2_500, 5_000, 10_000, 25_000, 50_000] as const;

const BOT_ELO: Record<DominoBotProfile, number> = {
  beginner: 900,
  professional: 1350,
  guru: 1850,
};

function MiniTileBadge({ tile }: { tile: DominoTile }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-[#faf6eb] px-1.5 py-0.5 font-mono text-[11px] font-black text-slate-900 shadow-sm">
      <span>{tile.a}</span>
      <span className="text-amber-600">|</span>
      <span>{tile.b}</span>
    </span>
  );
}

/** Simulates appending one played tile onto a chain snapshot for smooth step-by-step replay */
function applyReplayPlayToChain(
  chain: readonly DominoChainTile[],
  anchorIndex: number,
  tile: DominoTile,
  end: "left" | "right",
  seat: "p1" | "p2",
): { chain: DominoChainTile[]; anchorIndex: number } {
  if (chain.length === 0) {
    return {
      chain: [
        { id: tile.id, left: tile.a, right: tile.b, isDouble: tile.isDouble, playedBy: seat },
      ],
      anchorIndex: 0,
    };
  }
  if (end === "left") {
    const openLeft = chain[0]!.left;
    const placedLeft = tile.b === openLeft ? tile.a : tile.b;
    return {
      chain: [
        { id: tile.id, left: placedLeft, right: openLeft, isDouble: tile.isDouble, playedBy: seat },
        ...chain,
      ],
      anchorIndex: anchorIndex + 1,
    };
  }
  const openRight = chain[chain.length - 1]!.right;
  const placedRight = tile.a === openRight ? tile.b : tile.a;
  return {
    chain: [
      ...chain,
      { id: tile.id, left: openRight, right: placedRight, isDouble: tile.isDouble, playedBy: seat },
    ],
    anchorIndex,
  };
}

export function DominoArena() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { locale, t } = useI18n();
  const {
    user,
    balance,
    loadingAuth,
    muted,
    setAuthModalOpen,
    loginAsGuest,
    subscribeRealtime,
    refreshPendingCounts,
    refreshUser,
  } = useCasino();

  const initialTab = (searchParams.get("tab") as ArenaTab | null) ?? "play";
  const initialMatchId = searchParams.get("match");

  const [tab, setTab] = useState<ArenaTab>(
    initialTab === "friends" || initialTab === "leaderboard" ? initialTab : "play",
  );
  const [friendsData, setFriendsData] = useState<{
    friends: FriendProfile[];
    incoming: FriendProfile[];
    outgoing: FriendProfile[];
  }>({
    friends: [],
    incoming: [],
    outgoing: [],
  });
  const [matches, setMatches] = useState<DominoMatchView[]>([]);
  const [leaderboard, setLeaderboard] = useState<DominoLeaderboardEntry[]>([]);
  const [activeMatch, setActiveMatch] = useState<DominoMatchView | null>(null);

  const [selectedBotTier, setSelectedBotTier] = useState<DominoBotProfile | "random">("random");
  const [selectedVariant, setSelectedVariant] = useState<DominoVariant>("draw");
  const [selectedTarget, setSelectedTarget] = useState<DominoTargetScore>(100);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchPlayerProfile[]>([]);
  const [searching, setSearching] = useState(false);

  const [customStakeInput, setCustomStakeInput] = useState("50");
  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const { isFullscreen, toggleFullscreen } = useFullscreenMode();

  // Playback director state — smooth bot/opponent move replay + Round Complete pause modal
  const [playback, setPlayback] = useState<DominoPlaybackOverlay | null>(null);
  const [displayView, setDisplayView] = useState<DominoPlayerView | null>(null);
  const [activeRoundSummary, setActiveRoundSummary] = useState<DominoRoundSummary | null>(null);

  const seenTurnRef = useRef<{ matchId: string | null; turn: number }>({
    matchId: null,
    turn: -1,
  });
  const shownRoundSummaryRef = useRef<{ matchId: string | null; round: number }>({
    matchId: null,
    round: -1,
  });
  const prevStableViewRef = useRef<DominoPlayerView | null>(null);
  const liveViewRef = useRef<DominoPlayerView | null>(null);
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const playbackRunIdRef = useRef(0);
  const playbackTimersRef = useRef<number[]>([]);
  const holdingForSummaryRef = useRef(false);

  const clearPlaybackTimers = useCallback(() => {
    for (const id of playbackTimersRef.current) {
      window.clearTimeout(id);
    }
    playbackTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearPlaybackTimers();
    };
  }, [clearPlaybackTimers]);

  const flashError = useCallback((err: unknown) => {
    const msg = err instanceof Error ? err.message : "Action failed";
    setErrorMsg(msg);
    window.setTimeout(() => setErrorMsg((cur) => (cur === msg ? null : cur)), 4500);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const lbRes = await dominoApi.leaderboard();
      setLeaderboard(lbRes.leaderboard);
    } catch {
      // ignore
    }
    if (!user) return;
    try {
      const [frRes, matchRes] = await Promise.all([friendsApi.list(), dominoApi.listMatches()]);
      setFriendsData(frRes);
      setMatches(matchRes.matches);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!user || !initialMatchId) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await dominoApi.getMatch(initialMatchId);
        if (!cancelled) {
          setActiveMatch(res.match);
          setCustomStakeInput(String(Math.round(res.match.wager / 100)));
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, initialMatchId]);

  // Real-time WebSocket updates (with echo deduplication!)
  useEffect(() => {
    const unsub = subscribeRealtime((event) => {
      if (event.type === "domino:invite" || event.type === "domino:update") {
        const updated = event.match;
        setMatches((prev) => {
          const idx = prev.findIndex((m) => m.id === updated.id);
          if (idx === -1) return [updated, ...prev];
          const copy = [...prev];
          copy[idx] = updated;
          return copy;
        });
        setActiveMatch((cur) => {
          if (cur && cur.id === updated.id) {
            if (cur.wager !== updated.wager) {
              setCustomStakeInput(String(Math.round(updated.wager / 100)));
            }
            if (
              cur.status === updated.status &&
              cur.wager === updated.wager &&
              cur.variant === updated.variant &&
              cur.targetScore === updated.targetScore &&
              cur.p1.ready === updated.p1.ready &&
              cur.p2.ready === updated.p2.ready &&
              cur.p1.rematch === updated.p1.rematch &&
              cur.p2.rematch === updated.p2.rematch &&
              cur.view?.turnNumber === updated.view?.turnNumber &&
              cur.view?.roundNumber === updated.view?.roundNumber &&
              cur.view?.phase === updated.view?.phase
            ) {
              return cur;
            }
            return updated;
          }
          return cur;
        });
        if (updated.status === "game_over" || updated.status === "finished") {
          void refreshUser();
          void dominoApi
            .leaderboard()
            .then((r) => setLeaderboard(r.leaderboard))
            .catch(() => {});
        }
      } else if (event.type === "playlink:joined" && event.game === "domino") {
        void dominoApi
          .getMatch(event.matchId)
          .then((r) => {
            setActiveMatch((cur) => (cur && cur.id === r.match.id ? r.match : cur));
            void loadAll();
          })
          .catch(() => {});
      } else if (
        event.type === "friend:request" ||
        event.type === "friend:updated" ||
        event.type === "presence:update"
      ) {
        void loadAll();
      }
    });
    return unsub;
  }, [subscribeRealtime, loadAll, refreshUser]);

  const activeMatchId = activeMatch?.id ?? null;
  const activeMatchStatus = activeMatch?.status ?? null;
  const liveViewLatest = activeMatch?.view ?? null;
  const liveTurnNumber = liveViewLatest?.turnNumber ?? -1;
  const liveRoundNumber = liveViewLatest?.roundNumber ?? -1;
  liveViewRef.current = liveViewLatest;

  const handleContinueNextRound = useCallback(() => {
    holdingForSummaryRef.current = false;
    setActiveRoundSummary(null);
    setPlayback(null);
    const latest = liveViewRef.current;
    if (latest) {
      setDisplayView(latest);
      prevStableViewRef.current = latest;
    }
  }, []);

  // Sequential playback director: replays each tile play, boneyard draw, knock, and round end smoothly!
  useEffect(() => {
    void liveTurnNumber;
    void liveRoundNumber;
    const liveView = liveViewRef.current;
    const matchId = activeMatchId;
    const loc = localeRef.current;

    if (
      !matchId ||
      !liveView ||
      (activeMatchStatus !== "playing" &&
        activeMatchStatus !== "game_over" &&
        activeMatchStatus !== "finished")
    ) {
      playbackRunIdRef.current += 1;
      clearPlaybackTimers();
      holdingForSummaryRef.current = false;
      setPlayback(null);
      setDisplayView(liveView);
      setActiveRoundSummary(null);
      seenTurnRef.current = { matchId, turn: -1 };
      shownRoundSummaryRef.current = { matchId, round: -1 };
      prevStableViewRef.current = liveView;
      return;
    }

    const isFreshMatch = seenTurnRef.current.matchId !== matchId;
    const isRematchReset =
      !isFreshMatch &&
      seenTurnRef.current.turn >= 0 &&
      liveView.turnNumber < seenTurnRef.current.turn;

    if (isFreshMatch || isRematchReset) {
      playbackRunIdRef.current += 1;
      clearPlaybackTimers();
      holdingForSummaryRef.current = false;
      setPlayback(null);
      setActiveRoundSummary(null);
      seenTurnRef.current = { matchId, turn: liveView.turnNumber };
      shownRoundSummaryRef.current = {
        matchId,
        round: liveView.lastRoundSummary?.roundNumber ?? -1,
      };
      setDisplayView(liveView);
      prevStableViewRef.current = liveView;
      return;
    }

    const prevTurn = seenTurnRef.current.turn;
    if (liveView.turnNumber === prevTurn) return;

    const newEvents = (liveView.recentActions ?? []).filter((e) => e.turnNumber > prevTurn);
    seenTurnRef.current = { matchId, turn: liveView.turnNumber };

    if (newEvents.length === 0) {
      if (!holdingForSummaryRef.current) {
        setDisplayView(liveView);
        prevStableViewRef.current = liveView;
      }
      return;
    }

    const baseView = prevStableViewRef.current ?? liveView;
    const mySeat = liveView.mySeat;

    // Only animate multi-event bot/turn beats, opponent knocks/draws, or round_end!
    const needsReplay =
      newEvents.length > 1 ||
      newEvents.some(
        (e) =>
          e.kind === "round_end" || e.kind === "pass" || (e.kind === "draw" && e.seat !== mySeat),
      );

    if (!needsReplay) {
      if (!holdingForSummaryRef.current) {
        setDisplayView(liveView);
        prevStableViewRef.current = liveView;
      }
      return;
    }

    playbackRunIdRef.current += 1;
    const runId = playbackRunIdRef.current;
    clearPlaybackTimers();

    // Reconstruct progressive table state across each replay beat
    let simChain: DominoChainTile[] = [...baseView.chain];
    let simAnchor = baseView.anchorIndex;
    let simMyHand: DominoTile[] = [...baseView.myHand];
    let simOppCount = baseView.opponentTileCount;
    let simBoneyard = baseView.boneyardCount;

    type Step = { overlay: DominoPlaybackOverlay; delayMs: number };
    const steps: Step[] = [];
    let roundEndedSummary: DominoRoundSummary | null = null;

    for (const ev of newEvents) {
      if (roundEndedSummary) break;
      if (ev.kind === "play") {
        const applied = applyReplayPlayToChain(simChain, simAnchor, ev.tile, ev.end, ev.seat);
        simChain = applied.chain;
        simAnchor = applied.anchorIndex;
        if (ev.seat === mySeat) {
          simMyHand = simMyHand.filter((t) => t.id !== ev.tile.id);
        } else {
          simOppCount = Math.max(0, simOppCount - 1);
        }
        steps.push({
          overlay: {
            chain: [...simChain],
            anchorIndex: simAnchor,
            highlightTileId: ev.tile.id,
            myHand: [...simMyHand],
            oppTileCount: simOppCount,
            boneyardCount: simBoneyard,
            bannerText: null,
            holdHands: true,
          },
          delayMs: ev.seat === mySeat ? 520 : 760,
        });
      } else if (ev.kind === "draw") {
        simBoneyard = ev.boneyardAfter;
        if (ev.seat !== mySeat) {
          simOppCount += ev.count;
        }
        steps.push({
          overlay: {
            chain: [...simChain],
            anchorIndex: simAnchor,
            myHand: [...simMyHand],
            oppTileCount: simOppCount,
            boneyardCount: simBoneyard,
            bannerText:
              ev.seat === mySeat
                ? loc === "ka"
                  ? "ბაზრიდან აიღე ქვა"
                  : "DREW FROM BONEYARD"
                : loc === "ka"
                  ? "მეტოქემ ბაზრიდან აიღო"
                  : "OPPONENT DREW A TILE",
            bannerTone: "info",
            holdHands: true,
          },
          delayMs: 520,
        });
      } else if (ev.kind === "pass") {
        steps.push({
          overlay: {
            chain: [...simChain],
            anchorIndex: simAnchor,
            myHand: [...simMyHand],
            oppTileCount: simOppCount,
            boneyardCount: simBoneyard,
            bannerText:
              ev.seat === mySeat
                ? loc === "ka"
                  ? "✊ პასი (დაკაკუნება)"
                  : "✊ YOU KNOCKED (PASS)"
                : loc === "ka"
                  ? "✊ მეტოქემ დააკაკუნა (პასი)"
                  : "✊ OPPONENT KNOCKED (PASS)",
            bannerTone: "knock",
            holdHands: true,
          },
          delayMs: 920,
        });
      } else if (ev.kind === "round_end") {
        roundEndedSummary = ev.summary;
        const isWin = ev.summary.winner === mySeat;
        const isDraw = ev.summary.winner === null;
        const txt =
          ev.summary.kind === "domino"
            ? loc === "ka"
              ? `★ დომინო! (+${ev.summary.pointsAwarded} ქულა)`
              : `★ DOMINO! (+${ev.summary.pointsAwarded} pts)`
            : ev.summary.kind === "blocked_draw"
              ? loc === "ka"
                ? "🤝 ფრედ ჩაიკეტა!"
                : "🤝 BLOCKED TIE!"
              : loc === "ka"
                ? `🔒 ჩაიკეტა! (+${ev.summary.pointsAwarded} ქულა)`
                : `🔒 BLOCKED! (+${ev.summary.pointsAwarded} pts)`;
        steps.push({
          overlay: {
            chain: [...simChain],
            anchorIndex: simAnchor,
            myHand: [...simMyHand],
            oppTileCount: simOppCount,
            boneyardCount: simBoneyard,
            bannerText: txt,
            bannerTone:
              ev.summary.kind === "domino" ? "domino" : isDraw ? "info" : isWin ? "win" : "loss",
            holdHands: true,
          },
          delayMs: 1150,
        });
      }
    }

    if (steps.length === 0) {
      if (!holdingForSummaryRef.current) {
        setDisplayView(liveView);
        prevStableViewRef.current = liveView;
      }
      return;
    }

    setDisplayView(baseView);
    setPlayback(steps[0]!.overlay);

    let elapsed = steps[0]!.delayMs;
    for (let i = 1; i < steps.length; i++) {
      const step = steps[i]!;
      const startAt = elapsed;
      const timerId = window.setTimeout(() => {
        if (playbackRunIdRef.current !== runId) return;
        setPlayback(step.overlay);
      }, startAt);
      playbackTimersRef.current.push(timerId);
      elapsed += step.delayMs;
    }

    const doneTimer = window.setTimeout(() => {
      if (playbackRunIdRef.current !== runId) return;
      const latest = liveViewRef.current ?? liveView;
      if (
        roundEndedSummary &&
        activeMatchStatus !== "game_over" &&
        activeMatchStatus !== "finished"
      ) {
        holdingForSummaryRef.current = true;
        shownRoundSummaryRef.current = {
          matchId,
          round: roundEndedSummary.roundNumber,
        };
        setPlayback(null);
        setActiveRoundSummary(roundEndedSummary);
      } else {
        setPlayback(null);
        setDisplayView(latest);
        prevStableViewRef.current = latest;
      }
    }, elapsed);
    playbackTimersRef.current.push(doneTimer);
  }, [activeMatchId, activeMatchStatus, liveTurnNumber, liveRoundNumber, clearPlaybackTimers]);

  // Friend search debounce
  useEffect(() => {
    const q = searchQuery.trim();
    if (!user || q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await friendsApi.search(q);
        setSearchResults(res.players);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery, user]);

  // ── Actions ──

  const handleStartBotMatch = async () => {
    if (!user || busyAction) return;
    setBusyAction(true);
    try {
      const res = await dominoApi.createBotMatch(selectedBotTier, selectedVariant, selectedTarget);
      setActiveMatch(res.match);
      setCustomStakeInput("0");
      router.replace(`/domino?match=${res.match.id}`);
      void loadAll();
    } catch (err) {
      flashError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleChallenge = async (friend: FriendProfile) => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const res = await dominoApi.challenge(
        friend.userId,
        DEFAULT_DOMINO_WAGER,
        selectedVariant,
        selectedTarget,
      );
      setActiveMatch(res.match);
      setCustomStakeInput(String(Math.round(res.match.wager / 100)));
      router.replace(`/domino?match=${res.match.id}`);
      void loadAll();
    } catch (err) {
      flashError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleAcceptInvite = async (matchId: string) => {
    setBusyAction(true);
    try {
      const res = await dominoApi.accept(matchId);
      setActiveMatch(res.match);
      setCustomStakeInput(String(Math.round(res.match.wager / 100)));
      router.replace(`/domino?match=${res.match.id}`);
      void refreshPendingCounts();
      void loadAll();
    } catch (err) {
      flashError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeclineInvite = async (matchId: string) => {
    setBusyAction(true);
    try {
      await dominoApi.decline(matchId);
      if (activeMatch?.id === matchId) {
        setActiveMatch(null);
        router.replace("/domino");
      }
      void refreshPendingCounts();
      void loadAll();
    } catch (err) {
      flashError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateConfig = async (payload: {
    wager?: number;
    variant?: DominoVariant;
    targetScore?: DominoTargetScore;
  }) => {
    if (!activeMatch || busyAction) return;
    setBusyAction(true);
    try {
      const res = await dominoApi.setConfig(activeMatch.id, payload);
      setActiveMatch(res.match);
      setCustomStakeInput(String(Math.round(res.match.wager / 100)));
    } catch (err) {
      flashError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleReady = async () => {
    if (!activeMatch || busyAction) return;
    setBusyAction(true);
    try {
      const res = await dominoApi.ready(activeMatch.id);
      setActiveMatch(res.match);
      void refreshUser();
    } catch (err) {
      flashError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleGameAction = useCallback(
    async (action: DominoAction) => {
      if (!activeMatch || busyAction || playback) return;
      setBusyAction(true);
      try {
        const res = await dominoApi.action(activeMatch.id, action);
        setActiveMatch(res.match);
        if (res.match.status === "game_over" || res.match.status === "finished") {
          void refreshUser();
          void dominoApi
            .leaderboard()
            .then((r) => setLeaderboard(r.leaderboard))
            .catch(() => {});
        }
      } catch (err) {
        flashError(err);
      } finally {
        setBusyAction(false);
      }
    },
    [activeMatch, busyAction, playback, flashError, refreshUser],
  );

  const handleForfeit = async () => {
    if (!activeMatch || busyAction) return;
    setBusyAction(true);
    try {
      playbackRunIdRef.current += 1;
      clearPlaybackTimers();
      holdingForSummaryRef.current = false;
      setPlayback(null);
      setActiveRoundSummary(null);
      const res = await dominoApi.forfeit(activeMatch.id);
      setActiveMatch(res.match);
      if (res.match.view) {
        setDisplayView(res.match.view);
        prevStableViewRef.current = res.match.view;
      }
      void refreshUser();
      void dominoApi
        .leaderboard()
        .then((r) => setLeaderboard(r.leaderboard))
        .catch(() => {});
    } catch (err) {
      flashError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleRematch = async () => {
    if (!activeMatch || busyAction) return;
    setBusyAction(true);
    try {
      playbackRunIdRef.current += 1;
      clearPlaybackTimers();
      holdingForSummaryRef.current = false;
      setPlayback(null);
      setActiveRoundSummary(null);
      seenTurnRef.current = { matchId: activeMatch.id, turn: -1 };
      shownRoundSummaryRef.current = { matchId: activeMatch.id, round: -1 };
      const res = await dominoApi.rematch(activeMatch.id);
      setActiveMatch(res.match);
      void refreshUser();
    } catch (err) {
      flashError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleFinishRoom = async () => {
    if (!activeMatch || busyAction) return;
    setBusyAction(true);
    try {
      await dominoApi.finish(activeMatch.id);
      setActiveMatch(null);
      router.replace("/domino");
      void loadAll();
    } catch (err) {
      flashError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopyFriendTag = () => {
    if (!user) return;
    void navigator.clipboard?.writeText(user.username);
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  const handleSendFriendRequest = async (username: string) => {
    try {
      await friendsApi.sendRequest(username);
      setSearchResults((prev) =>
        prev.map((u) => (u.username === username ? { ...u, relation: "outgoing" } : u)),
      );
      void loadAll();
    } catch (err) {
      flashError(err);
    }
  };

  const handleAcceptFriend = async (friendshipId: string) => {
    try {
      await friendsApi.accept(friendshipId);
      void loadAll();
      void refreshPendingCounts();
    } catch (err) {
      flashError(err);
    }
  };

  const handleRemoveFriend = async (friendshipId: string) => {
    try {
      await friendsApi.remove(friendshipId);
      void loadAll();
      void refreshPendingCounts();
    } catch (err) {
      flashError(err);
    }
  };

  const incomingInvites = useMemo(
    () => matches.filter((m) => m.status === "pending_invite" && m.p2.userId === user?.id),
    [matches, user?.id],
  );

  const activeRooms = useMemo(
    () =>
      matches.filter(
        (m) =>
          m.status === "playing" ||
          m.status === "negotiating" ||
          m.status === "game_over" ||
          (m.status === "pending_invite" && m.p1.userId === user?.id),
      ),
    [matches, user?.id],
  );

  const recentFinished = useMemo(
    () =>
      matches
        .filter(
          (m) => m.status === "finished" || m.status === "declined" || m.status === "cancelled",
        )
        .slice(0, 6),
    [matches],
  );

  if (!loadingAuth && !user) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <GameNavigatorBar mode="pvp" currentSlug="domino" />
        <div className="mx-auto max-w-2xl rounded-3xl border border-emerald-500/30 bg-[#081915]/90 p-8 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-2xl border border-emerald-400/40 bg-slate-950/80 shadow-lg">
            <GameIcon slug="domino" className="h-16 w-16" />
          </div>
          <h1 className="text-2xl font-black text-white">{t.domino.signInTitle}</h1>
          <p className="mt-2 text-sm text-slate-300">{t.domino.signInSub}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void loginAsGuest()}
              className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 px-6 py-3 text-sm font-black text-slate-950 shadow-lg transition hover:brightness-110"
            >
              {t.common.instantPlay}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 text-sm font-bold text-slate-200 transition hover:bg-slate-800"
            >
              {t.common.signInRegister}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // ACTIVE MATCH ROOM VIEW
  // ═════════════════════════════════════════════════════════════════════════
  if (activeMatch && user) {
    const isP1 = activeMatch.p1.userId === user.id;
    const me = isP1 ? activeMatch.p1 : activeMatch.p2;
    const opp = isP1 ? activeMatch.p2 : activeMatch.p1;
    const mySeat = isP1 ? "p1" : "p2";
    const liveView = activeMatch.view;
    const isPlaying = activeMatch.status === "playing";
    const isGameOver = activeMatch.status === "game_over";
    const isFinished = isGameOver || activeMatch.status === "finished";
    const pendingPlayback = Boolean(
      liveView &&
        (isPlaying || isFinished) &&
        seenTurnRef.current.matchId === activeMatch.id &&
        seenTurnRef.current.turn >= 0 &&
        liveView.turnNumber > seenTurnRef.current.turn,
    );
    const isAnimating = Boolean(playback) || pendingPlayback;
    const boardView = displayView ?? liveView;
    const hudView = activeRoundSummary || isAnimating ? (boardView ?? liveView) : liveView;
    const isBotMatch = activeMatch.isBotMatch;
    const botInfo = activeMatch.botProfile ? getDominoBotProfileInfo(activeMatch.botProfile) : null;

    const myMatchPts = liveView ? liveView.matchScore[mySeat] : 0;
    const oppMatchPts = liveView ? liveView.matchScore[mySeat === "p1" ? "p2" : "p1"] : 0;
    const targetPts = activeMatch.targetScore;

    const legal = activeRoundSummary ? undefined : liveView?.legalActions;
    const canActOnCanvas =
      isPlaying &&
      !busyAction &&
      !isAnimating &&
      !activeRoundSummary &&
      Boolean(legal?.isMyTurn && (legal.plays.length > 0 || legal.canDraw));

    const roundEndReasonLabel = (kind: DominoRoundEndKind): string => {
      if (kind === "domino") return t.domino.reasonDomino;
      if (kind === "blocked") return t.domino.reasonBlocked;
      if (kind === "blocked_draw") return t.domino.reasonBlockedDraw;
      if (kind === "forfeit") return t.pvp.resign;
      return kind;
    };

    const statusLine = (() => {
      if (!isPlaying || !liveView) return null;
      if (!legal?.isMyTurn) return formatTemplate(t.domino.waitingOpponent, { name: opp.username });
      if (legal.plays.length > 0) return t.domino.yourTurnPlay;
      if (legal.canDraw) return t.domino.yourTurnDraw;
      if (legal.canPass) return t.domino.yourTurnPass;
      return null;
    })();

    return (
      <div className="mx-auto max-w-7xl space-y-4 px-3 py-4 pb-20 sm:px-6 sm:py-6 lg:pb-6">
        {/* Top Breadcrumb Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveMatch(null);
              router.replace("/domino");
              void loadAll();
            }}
            className="cursor-pointer rounded-xl border border-slate-700/80 bg-slate-900/80 px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:bg-slate-800"
          >
            {t.pvp.arenaBack}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-200">
              <span>
                {activeMatch.variant === "draw" ? t.domino.variantDraw : t.domino.variantBlock}
              </span>
              <span className="text-slate-400">•</span>
              <span className="font-mono">
                {t.domino.targetShort} {targetPts}
              </span>
            </span>
            {isBotMatch && botInfo ? (
              <span className="rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 py-1.5 text-xs font-black text-amber-200">
                {botInfo.icon}{" "}
                {botInfo.id === "beginner"
                  ? t.domino.npcBeginner
                  : botInfo.id === "professional"
                    ? t.domino.npcPro
                    : t.domino.npcGuru}{" "}
                • $0
              </span>
            ) : (
              <span className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-1.5 font-mono text-xs font-bold text-emerald-300">
                {t.pvp.potNoRake}: {formatMoney(activeMatch.wager * 2)}
              </span>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-200">
            ⚠️ {errorMsg}
          </div>
        )}

        {/* PENDING INVITE VIEW */}
        {activeMatch.status === "pending_invite" && (
          <div className="rounded-3xl border border-emerald-500/35 bg-[#091c17]/90 p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-400/40 bg-slate-950/80">
              <GameIcon slug="domino" className="h-14 w-14" />
            </div>
            {isP1 ? (
              <>
                <h2 className="text-lg font-black text-white">
                  {formatTemplate(t.domino.waitingAccept, { name: opp.username })}
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  {t.toast.proposedStake}{" "}
                  <span className="font-mono font-bold text-emerald-400">
                    {formatMoney(activeMatch.wager)}
                  </span>{" "}
                  • {activeMatch.variant === "draw" ? "Draw" : "Block"} • {targetPts}{" "}
                  {t.domino.pointsShort}
                </p>
                {opp.userId === "open" && (
                  <WaitingShareLinkBar game="domino" matchId={activeMatch.id} />
                )}
                <div className="mt-5 flex justify-center">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleDeclineInvite(activeMatch.id)}
                    className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700"
                  >
                    {t.pvp.cancelChallenge}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 className="text-lg font-black text-white">
                  {formatTemplate(t.domino.challengedYouTitle, { name: opp.username })}
                </h2>
                <p className="mt-1 text-xs text-slate-300">
                  {t.toast.proposedStake}{" "}
                  <span className="font-mono font-bold text-emerald-400">
                    {formatMoney(activeMatch.wager)}
                  </span>{" "}
                  • {activeMatch.variant === "draw" ? "Draw" : "Block"} • {targetPts}{" "}
                  {t.domino.pointsShort}
                </p>
                <div className="mt-5 flex justify-center gap-3">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleAcceptInvite(activeMatch.id)}
                    className="cursor-pointer rounded-xl bg-emerald-400 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-300"
                  >
                    {t.pvp.acceptEnterRoom}
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleDeclineInvite(activeMatch.id)}
                    className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-700"
                  >
                    {t.common.decline}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* NEGOTIATING VIEW */}
        {activeMatch.status === "negotiating" && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-4 rounded-3xl border border-emerald-500/35 bg-[#091c17]/95 p-6 shadow-2xl lg:col-span-2">
              <div>
                <div className="text-[11px] font-black uppercase tracking-widest text-emerald-400">
                  {t.domino.stepAgree}
                </div>
                <h2 className="mt-1 text-xl font-black text-white">{t.domino.setStakeTitle}</h2>
                <p className="mt-1 text-xs text-slate-300">{t.domino.setStakeSub}</p>
              </div>

              {/* Variant Toggle (Draw vs Block) */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-300">{t.domino.variantLabel}</div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(["draw", "block"] as const).map((v) => {
                    const selected = activeMatch.variant === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleUpdateConfig({ variant: v })}
                        className={`cursor-pointer rounded-2xl border p-3 text-left transition ${
                          selected
                            ? "border-emerald-400 bg-emerald-500/20 text-emerald-100 shadow-lg"
                            : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700"
                        }`}
                      >
                        <div className="text-sm font-black">
                          {v === "draw" ? t.domino.variantDraw : t.domino.variantBlock}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {v === "draw" ? t.domino.variantDrawDesc : t.domino.variantBlockDesc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Target Score Toggle (100 vs 150) */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-300">{t.domino.targetScoreLabel}</div>
                <div className="grid grid-cols-2 gap-2.5">
                  {([100, 150] as const).map((pts) => (
                    <button
                      key={pts}
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleUpdateConfig({ targetScore: pts })}
                      className={`cursor-pointer rounded-2xl border p-3 text-left transition ${
                        activeMatch.targetScore === pts
                          ? "border-amber-400 bg-amber-500/20 text-amber-100"
                          : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <div className="text-sm font-black">
                        {pts === 100 ? t.domino.target100 : t.domino.target150}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Stake Selector */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-300">{t.pvp.stakePerPlayer}</span>
                  <span className="text-slate-400">
                    {t.pvp.yourBalance}{" "}
                    <span className="font-mono font-bold text-emerald-400">
                      {formatMoney(balance)}
                    </span>
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {STAKE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleUpdateConfig({ wager: preset })}
                      className={`cursor-pointer rounded-xl px-3 py-1.5 font-mono text-xs font-bold transition ${
                        activeMatch.wager === preset
                          ? "bg-emerald-400 text-slate-950 shadow-md"
                          : "border border-slate-700 bg-slate-900 text-slate-200 hover:border-emerald-400/50"
                      }`}
                    >
                      {formatMoney(preset)}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={customStakeInput}
                    onChange={(e) => setCustomStakeInput(e.target.value)}
                    className="w-32 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs font-bold text-white"
                  />
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => {
                      const dollars = Number(customStakeInput);
                      if (Number.isFinite(dollars) && dollars >= 1) {
                        void handleUpdateConfig({ wager: Math.round(dollars * 100) });
                      }
                    }}
                    className="cursor-pointer rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    {t.pvp.proposeAmount}
                  </button>
                </div>
              </div>

              {/* Readiness */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                {[activeMatch.p1, activeMatch.p2].map((seat) => (
                  <div
                    key={seat.userId}
                    className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-950/75 px-4 py-3"
                  >
                    <div>
                      <div className="text-sm font-black text-white">
                        {seat.username} {seat.userId === user.id ? `(${t.common.you})` : ""}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">ELO {seat.elo}</div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${
                        seat.ready
                          ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {seat.ready ? t.pvp.readyBadge : t.pvp.waitingBadge}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  disabled={busyAction || me.ready}
                  onClick={() => void handleReady()}
                  className="flex-1 cursor-pointer rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-5 py-3 text-sm font-black text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-60"
                >
                  {me.ready
                    ? `${t.pvp.readyWaiting} ${opp.username}...`
                    : `${t.pvp.agreeReadyPrefix} ${formatMoney(activeMatch.wager)} ${t.pvp.agreeReadySuffix}`}
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleFinishRoom()}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-bold text-slate-300 hover:bg-slate-800"
                >
                  {t.pvp.leaveRoom}
                </button>
              </div>
            </div>

            {!isBotMatch && (
              <MatchChat
                game="domino"
                matchId={activeMatch.id}
                opponentUsername={opp.username}
                opponentOnline={opp.online}
                accent="amber"
              />
            )}
          </div>
        )}

        {/* DECLINED / CANCELLED FALLBACK */}
        {(activeMatch.status === "declined" || activeMatch.status === "cancelled") && (
          <div className="rounded-3xl border border-slate-800 bg-[#091c17]/90 p-6 text-center shadow-2xl">
            <div className="text-sm font-black uppercase tracking-wider text-slate-300">
              {activeMatch.status}
            </div>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => {
                  setActiveMatch(null);
                  router.replace("/domino");
                  void loadAll();
                }}
                className="cursor-pointer rounded-xl bg-emerald-400 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-300"
              >
                {t.pvp.arenaBack}
              </button>
            </div>
          </div>
        )}

        {/* LIVE PLAYING / GAME OVER / FINISHED VIEW */}
        {(isPlaying || isFinished) && (
          <div
            className={`grid grid-cols-1 gap-4 ${isBotMatch ? "lg:grid-cols-1" : "lg:grid-cols-4"}`}
          >
            <div
              className={`flex flex-col ${
                isFullscreen
                  ? "fixed inset-0 z-50 h-[100dvh] w-screen gap-1.5 overflow-hidden bg-[#061310] p-1.5 sm:gap-2.5 sm:p-3"
                  : isBotMatch
                    ? "gap-3"
                    : "gap-3 lg:col-span-3"
              }`}
            >
              {/* Fixed-Height Match Scoreboard HUD (single-row on mobile so board never jumps!) */}
              <div
                className={`flex shrink-0 flex-nowrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/30 bg-[#0a211c]/95 shadow-lg ${
                  isFullscreen
                    ? "px-2.5 py-1.5 sm:px-3.5 sm:py-2"
                    : "px-2.5 py-2 sm:px-3.5 sm:py-2.5"
                }`}
              >
                {/* Left: My Score */}
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex h-8 min-w-[2.25rem] shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-1.5 font-mono text-xs font-black text-emerald-300 sm:h-9 sm:min-w-[2.5rem] sm:px-2 sm:text-sm">
                    {myMatchPts}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-xs font-black text-white">
                      <span className="max-w-[78px] truncate sm:max-w-none">{me.username}</span>
                      {!isFullscreen && (
                        <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] text-emerald-300">
                          {t.common.you}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      {myMatchPts}/{targetPts}
                      {hudView && (
                        <span className="ml-1.5 text-emerald-300/90">
                          • {hudView.myHand.length}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Center: Round & Boneyard */}
                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                  {hudView && (
                    <>
                      <span className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-2 py-1 font-mono text-[11px] font-black text-amber-200 sm:px-3 sm:py-1.5 sm:text-xs">
                        #{hudView.roundNumber}
                      </span>
                      <span className="hidden rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-200 sm:inline-flex">
                        {t.domino.boneyardLabel}: {hudView.boneyardCount}
                      </span>
                    </>
                  )}
                </div>

                {/* Right: Opponent Score + Fullscreen */}
                <div className="flex min-w-0 items-center gap-2">
                  <div className="min-w-0 text-right">
                    <div className="max-w-[78px] truncate text-xs font-black text-white sm:max-w-none">
                      {opp.username}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      {oppMatchPts}/{targetPts}
                      {hudView && (
                        <span className="ml-1.5 text-rose-300/90">
                          • {hudView.opponentTileCount}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex h-8 min-w-[2.25rem] shrink-0 items-center justify-center rounded-xl border border-rose-400/40 bg-rose-500/15 px-1.5 font-mono text-xs font-black text-rose-300 sm:h-9 sm:min-w-[2.5rem] sm:px-2 sm:text-sm">
                    {oppMatchPts}
                  </div>
                  <FullscreenButton
                    isFullscreen={isFullscreen}
                    onToggle={toggleFullscreen}
                    enterLabel={t.common.fullscreen}
                    exitLabel={t.common.exitFullscreen}
                  />
                </div>
              </div>

              {/* PixiJS Domino Board */}
              <div className={`relative ${isFullscreen ? "flex-1 min-h-0" : ""}`}>
                <DominoBoardCanvas
                  view={boardView}
                  canAct={canActOnCanvas}
                  locale={locale}
                  muted={muted}
                  fullscreen={isFullscreen}
                  playback={playback}
                  onAction={(action) => void handleGameAction(action)}
                />

                {/* Full-Viewport Scrollable Round Complete Modal */}
                {activeRoundSummary && !isFinished && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/75 p-4 backdrop-blur-sm">
                    <div className="my-auto max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-emerald-400/60 bg-[#0a201b]/95 p-5 shadow-2xl">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-emerald-300">
                          {formatTemplate(t.domino.roundSummaryTitle, {
                            round: String(activeRoundSummary.roundNumber),
                          })}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-black ${
                            activeRoundSummary.winner === mySeat
                              ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40"
                              : activeRoundSummary.winner === null
                                ? "bg-slate-800 text-amber-200"
                                : "bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/40"
                          }`}
                        >
                          {activeRoundSummary.winner === mySeat
                            ? `+${activeRoundSummary.pointsAwarded} ${t.domino.pointsShort}`
                            : activeRoundSummary.winner === null
                              ? `0 ${t.domino.pointsShort}`
                              : `${opp.username} +${activeRoundSummary.pointsAwarded}`}
                        </span>
                      </div>

                      <h3
                        className={`mt-2.5 text-xl font-black ${
                          activeRoundSummary.winner === mySeat
                            ? "text-emerald-300"
                            : activeRoundSummary.winner === null
                              ? "text-amber-200"
                              : "text-rose-300"
                        }`}
                      >
                        {activeRoundSummary.winner === mySeat
                          ? formatTemplate(t.domino.roundWonHeading, {
                              round: String(activeRoundSummary.roundNumber),
                            })
                          : activeRoundSummary.winner === null
                            ? formatTemplate(t.domino.roundDrawHeading, {
                                round: String(activeRoundSummary.roundNumber),
                              })
                            : formatTemplate(t.domino.roundLostHeading, {
                                name: opp.username,
                                round: String(activeRoundSummary.roundNumber),
                              })}
                      </h3>
                      <div className="mt-1 text-xs font-bold text-amber-200/90">
                        {roundEndReasonLabel(activeRoundSummary.kind)}
                      </div>

                      {/* Remaining Hands & Pip Counts */}
                      <div className="mt-3 grid grid-cols-2 gap-2.5">
                        <div className="rounded-2xl border border-emerald-500/30 bg-slate-950/80 p-3">
                          <div className="text-[10px] font-bold uppercase text-slate-400">
                            {t.domino.yourRemaining}
                          </div>
                          <div className="mt-0.5 font-mono text-xl font-black text-emerald-300">
                            {mySeat === "p1"
                              ? activeRoundSummary.p1PipsLeft
                              : activeRoundSummary.p2PipsLeft}{" "}
                            <span className="text-xs font-bold text-slate-400">
                              {t.domino.pointsShort}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {(mySeat === "p1"
                              ? activeRoundSummary.p1RemainingTiles
                              : activeRoundSummary.p2RemainingTiles
                            ).map((tile) => (
                              <MiniTileBadge key={tile.id} tile={tile} />
                            ))}
                          </div>
                        </div>

                        <div className="rounded-2xl border border-rose-500/30 bg-slate-950/80 p-3">
                          <div className="text-[10px] font-bold uppercase text-slate-400">
                            {formatTemplate(t.domino.oppRemaining, { name: opp.username })}
                          </div>
                          <div className="mt-0.5 font-mono text-xl font-black text-rose-300">
                            {mySeat === "p1"
                              ? activeRoundSummary.p2PipsLeft
                              : activeRoundSummary.p1PipsLeft}{" "}
                            <span className="text-xs font-bold text-slate-400">
                              {t.domino.pointsShort}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {(mySeat === "p1"
                              ? activeRoundSummary.p2RemainingTiles
                              : activeRoundSummary.p1RemainingTiles
                            ).map((tile) => (
                              <MiniTileBadge key={tile.id} tile={tile} />
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Match Score Progress Bar */}
                      <div className="mt-3.5 rounded-2xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          <span>
                            {formatTemplate(t.domino.matchScoreProgress, {
                              target: String(targetPts),
                            })}
                          </span>
                          <span className="font-mono text-xs font-black text-amber-200">
                            {activeRoundSummary.matchScoreAfter[mySeat]} –{" "}
                            {activeRoundSummary.matchScoreAfter[mySeat === "p1" ? "p2" : "p1"]}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <div>
                            <div className="mb-1 flex justify-between text-[10px] font-bold text-emerald-300">
                              <span>{me.username}</span>
                              <span>
                                {activeRoundSummary.matchScoreAfter[mySeat]}/{targetPts}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                              <div
                                className="h-full rounded-full bg-emerald-400 transition-all"
                                style={{
                                  width: `${Math.min(100, (activeRoundSummary.matchScoreAfter[mySeat] / targetPts) * 100)}%`,
                                }}
                              />
                            </div>
                          </div>
                          <div>
                            <div className="mb-1 flex justify-between text-[10px] font-bold text-rose-300">
                              <span>{opp.username}</span>
                              <span>
                                {activeRoundSummary.matchScoreAfter[mySeat === "p1" ? "p2" : "p1"]}/
                                {targetPts}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                              <div
                                className="h-full rounded-full bg-rose-400 transition-all"
                                style={{
                                  width: `${Math.min(100, (activeRoundSummary.matchScoreAfter[mySeat === "p1" ? "p2" : "p1"] / targetPts) * 100)}%`,
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4">
                        <button
                          type="button"
                          onClick={handleContinueNextRound}
                          className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 px-5 py-2.5 text-xs font-black text-slate-950 shadow-lg transition hover:brightness-110"
                        >
                          ▶{" "}
                          {formatTemplate(t.domino.nextRoundContinue, {
                            next: String(activeRoundSummary.roundNumber + 1),
                          })}{" "}
                          →
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Full-Viewport Scrollable Match Finished Overlay */}
                {isFinished && !isAnimating && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4 backdrop-blur-sm">
                    <div className="my-auto max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-emerald-400/55 bg-[#091c17]/95 p-6 text-center shadow-2xl">
                      <div className="text-4xl">
                        {activeMatch.winnerUserId === user.id ? "🏆" : "🁣"}
                      </div>
                      <h3
                        className={`mt-2 text-2xl font-black ${
                          activeMatch.winnerUserId === user.id
                            ? "text-emerald-300"
                            : "text-rose-300"
                        }`}
                      >
                        {activeMatch.winnerUserId === user.id
                          ? t.domino.matchWonTitle
                          : t.domino.matchLostTitle}
                      </h3>
                      <p className="mt-1.5 text-xs text-slate-300">
                        {activeMatch.winnerUserId === user.id
                          ? isBotMatch
                            ? formatTemplate(t.domino.matchWonBotDesc, {
                                name: opp.username,
                                score: `${myMatchPts}–${oppMatchPts}`,
                              })
                            : formatTemplate(t.domino.matchWonDesc, {
                                target: String(targetPts),
                                pot: formatMoney(activeMatch.wager * 2),
                              })
                          : formatTemplate(t.domino.matchLostDesc, {
                              name: opp.username,
                              score: `${oppMatchPts}–${myMatchPts}`,
                            })}
                      </p>

                      {liveView?.lastRoundSummary && (
                        <div className="mt-3.5 space-y-2 rounded-2xl border border-slate-800 bg-slate-950/75 p-3 text-left">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-emerald-300">
                              {formatTemplate(t.domino.roundSummaryTitle, {
                                round: String(liveView.lastRoundSummary.roundNumber),
                              })}
                            </span>
                            <span className="text-slate-300">
                              {roundEndReasonLabel(liveView.lastRoundSummary.kind)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between font-mono text-xs font-black">
                            <span className="text-emerald-300">
                              {me.username}: {myMatchPts} {t.domino.pointsShort}
                            </span>
                            <span className="text-rose-300">
                              {opp.username}: {oppMatchPts} {t.domino.pointsShort}
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                        {isGameOver && (
                          <button
                            type="button"
                            disabled={busyAction || me.rematch}
                            onClick={() => void handleRematch()}
                            className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 px-5 py-2.5 text-xs font-black text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-60"
                          >
                            {me.rematch
                              ? `${t.pvp.readyWaiting} ${opp.username}...`
                              : opp.rematch
                                ? t.pvp.acceptRetry
                                : t.pvp.retryRematch}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => {
                            if (isGameOver) {
                              void handleFinishRoom();
                            } else {
                              setActiveMatch(null);
                              router.replace("/domino");
                              void loadAll();
                            }
                          }}
                          className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-800"
                        >
                          {isGameOver ? t.pvp.finishMatch : t.pvp.arenaBack}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Fixed-Height Action Dock (Zero Board Jump / Zero Mobile Resize!) */}
              <div
                className={`shrink-0 rounded-2xl border border-emerald-500/25 bg-[#091c17]/95 shadow-lg ${
                  isFullscreen
                    ? "flex h-[74px] flex-col justify-center overflow-hidden px-2.5 py-1.5 sm:h-[78px] sm:px-3.5 sm:py-2"
                    : "min-h-[78px] px-3.5 py-2.5"
                }`}
              >
                <div className="flex flex-col gap-1.5">
                  <div
                    className={`flex items-center justify-between gap-2 ${
                      isFullscreen ? "flex-nowrap" : "flex-wrap"
                    }`}
                  >
                    <div className="min-w-0 truncate text-xs font-bold text-emerald-100/95">
                      {statusLine ?? t.domino.tipControls}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                      {isPlaying && legal?.canDraw && !isAnimating && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleGameAction({ type: "draw" })}
                          className="shrink-0 animate-pulse cursor-pointer rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 px-3 py-1.5 text-xs font-black text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-50 sm:px-4 sm:py-2"
                        >
                          🁣{" "}
                          {formatTemplate(t.domino.drawBtn, {
                            left: String(liveView?.boneyardDrawableCount ?? 0),
                          })}
                        </button>
                      )}

                      {isPlaying && legal?.canPass && !isAnimating && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleGameAction({ type: "pass" })}
                          className="shrink-0 animate-pulse cursor-pointer rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950 shadow-lg hover:bg-amber-300 disabled:opacity-50 sm:px-4 sm:py-2"
                        >
                          ✊ {t.domino.passBtn}
                        </button>
                      )}

                      {isPlaying && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleForfeit()}
                          className="shrink-0 cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-300 transition hover:border-rose-500/50 hover:text-rose-200 sm:px-3 sm:py-2"
                        >
                          {t.pvp.resign}
                        </button>
                      )}
                    </div>
                  </div>

                  {!isFullscreen && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-1.5 text-[11px] text-slate-400">
                      <span>{t.domino.tipControls}</span>
                      <span className="font-mono text-[10px] text-emerald-300/80">
                        {t.domino.rulesQuickNote}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {!isBotMatch && (
              <MatchChat
                game="domino"
                matchId={activeMatch.id}
                opponentUsername={opp.username}
                opponentOnline={opp.online}
                accent="amber"
              />
            )}
          </div>
        )}
      </div>
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // ARENA LOBBY VIEW (Play / Friends / Leaderboard)
  // ═════════════════════════════════════════════════════════════════════════
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:space-y-6 sm:px-6 sm:py-7">
      <GameNavigatorBar mode="pvp" currentSlug="domino" />

      {/* Arena Header */}
      <div className="relative overflow-hidden rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-[#0a261f] via-[#0c1921] to-[#0a101d] p-6 shadow-2xl">
        <div className="nv-aurora pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <div className="nv-float flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/40 bg-slate-950/80 p-1.5 shadow-lg">
              <GameIcon slug="domino" className="h-14 w-14" />
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-widest text-emerald-300">
                {t.domino.eyebrow}
              </div>
              <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
                {t.domino.title}
              </h1>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-300">
                {t.domino.subtitle}
              </p>
            </div>
          </div>

          {user && (
            <button
              type="button"
              onClick={handleCopyFriendTag}
              className="shrink-0 cursor-pointer rounded-2xl border border-emerald-400/35 bg-slate-950/75 px-4 py-2.5 text-left transition hover:border-emerald-400/60"
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {copiedId ? t.pvp.copiedFriendTag : t.pvp.copyFriendTag}
              </div>
              <div className="mt-0.5 font-mono text-sm font-black text-emerald-200">
                {user.username}
              </div>
            </button>
          )}
        </div>

        {/* Sub-navigation Tabs */}
        <div className="relative mt-5 flex flex-wrap gap-2">
          {(
            [
              { id: "play", label: t.pvp.tabPlay, badge: incomingInvites.length },
              { id: "friends", label: t.pvp.tabFriends, badge: friendsData.incoming.length },
              { id: "leaderboard", label: t.pvp.tabLeaderboard, badge: 0 },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
                tab === item.id
                  ? "bg-emerald-400 text-slate-950 shadow-lg"
                  : "border border-slate-700/80 bg-slate-900/80 text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <span>{item.label}</span>
              {item.badge > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-black text-white">
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-200">
          ⚠️ {errorMsg}
        </div>
      )}

      {/* TAB 1: PLAY & CHALLENGES */}
      {tab === "play" && (
        <div className="space-y-6">
          {/* Instant Shareable Play Link */}
          <QuickPlayLinkCard
            fixedGame="domino"
            variant={selectedVariant}
            targetScore={selectedTarget}
            compact
          />

          {/* Instant Free NPC Bot Match Card */}
          <div className="rounded-3xl border border-emerald-400/35 bg-gradient-to-br from-[#0b231d] via-[#0f1726] to-[#0a131f] p-6 shadow-xl">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-emerald-300">
                  {t.domino.npcBadge}
                </span>
                <h2 className="mt-2 text-lg font-black text-white">{t.domino.npcTitle}</h2>
                <p className="mt-1 max-w-2xl text-xs text-slate-300">{t.domino.npcSubtitle}</p>
              </div>

              {/* Mode (Draw / Block) + Target (100 / 150) */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/75 p-1">
                  {(["draw", "block"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setSelectedVariant(v)}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-black transition ${
                        selectedVariant === v
                          ? "bg-emerald-400 text-slate-950"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {v === "draw" ? t.domino.variantDraw : t.domino.variantBlock}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/75 p-1">
                  {([100, 150] as const).map((pts) => (
                    <button
                      key={pts}
                      type="button"
                      onClick={() => setSelectedTarget(pts)}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-black transition ${
                        selectedTarget === pts
                          ? "bg-amber-400 text-slate-950"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {pts === 100 ? t.domino.target100 : t.domino.target150}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                onClick={() => setSelectedBotTier("random")}
                className={`cursor-pointer rounded-2xl border p-3.5 text-left transition ${
                  selectedBotTier === "random"
                    ? "border-emerald-400 bg-emerald-500/15 shadow-lg"
                    : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                }`}
              >
                <div className="text-sm font-black text-white">🎲 {t.domino.npcRandom}</div>
                <div className="mt-1 text-[11px] text-slate-400">
                  {t.domino.npcBeginner} / {t.domino.npcPro} / {t.domino.npcGuru}
                </div>
              </button>

              {DOMINO_BOT_PROFILES.map((bp) => {
                const selected = selectedBotTier === bp.id;
                const label =
                  bp.id === "beginner"
                    ? t.domino.npcBeginner
                    : bp.id === "professional"
                      ? t.domino.npcPro
                      : t.domino.npcGuru;
                const desc =
                  bp.id === "beginner"
                    ? t.domino.npcBeginnerDesc
                    : bp.id === "professional"
                      ? t.domino.npcProDesc
                      : t.domino.npcGuruDesc;
                return (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => setSelectedBotTier(bp.id)}
                    className={`cursor-pointer rounded-2xl border p-3.5 text-left transition ${
                      selected
                        ? "border-emerald-400 bg-emerald-500/15 shadow-lg"
                        : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-black text-white">
                        {bp.icon} {label}
                      </span>
                      <span className="font-mono text-[10px] font-bold text-emerald-300">
                        {BOT_ELO[bp.id]}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">{desc}</div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="font-mono text-[11px] text-emerald-200/80">
                {t.domino.rulesQuickNote}
              </div>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleStartBotMatch()}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 px-5 py-2.5 text-xs font-black text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-50"
              >
                {t.domino.npcStartBtn} →
              </button>
            </div>
          </div>

          {/* Incoming Friend Challenges */}
          {incomingInvites.length > 0 && (
            <div className="space-y-3 rounded-3xl border border-emerald-400/45 bg-emerald-500/10 p-5">
              <h3 className="text-sm font-black uppercase tracking-wider text-emerald-300">
                {t.domino.incomingChallenges} ({incomingInvites.length})
              </h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {incomingInvites.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/30 bg-slate-950/80 p-4"
                  >
                    <div>
                      <div className="text-sm font-black text-white">{m.p1.username}</div>
                      <div className="font-mono text-xs text-emerald-400">
                        {formatMoney(m.wager)} • {m.variant === "draw" ? "Draw" : "Block"} •{" "}
                        {m.targetScore} {t.domino.pointsShort}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleAcceptInvite(m.id)}
                        className="cursor-pointer rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-emerald-300"
                      >
                        {t.common.accept}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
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

          {/* Challenge Friend + Active Rooms */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-3xl border border-slate-800/90 bg-slate-950/60 p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-white">
                    {t.domino.challengeFriendTitle}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">{t.domino.challengeFriendSub}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("friends")}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800"
                >
                  {t.pvp.addFriendsBtn}
                </button>
              </div>

              {friendsData.friends.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-400">
                  {t.pvp.noFriendsCtaPrefix}{" "}
                  <button
                    type="button"
                    onClick={() => setTab("friends")}
                    className="cursor-pointer font-bold text-emerald-300 underline"
                  >
                    {t.pvp.noFriendsCtaLink}
                  </button>{" "}
                  {t.pvp.noFriendsCtaSuffix}
                </div>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {friendsData.friends.map((fr) => (
                    <div
                      key={fr.userId}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/60 px-4 py-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            fr.online ? "bg-emerald-400" : "bg-slate-600"
                          }`}
                        />
                        <div>
                          <div className="text-sm font-bold text-white">{fr.username}</div>
                          <div className="text-[11px] text-slate-400">
                            {fr.online ? t.common.online : t.common.offline}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleChallenge(fr)}
                        className="cursor-pointer rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-black text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
                      >
                        {t.pvp.challenge50}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-slate-800/90 bg-slate-950/60 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-white">{t.domino.activeRoomsTitle}</h3>
                <button
                  type="button"
                  onClick={() => void loadAll()}
                  className="cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:bg-slate-800"
                >
                  {t.common.refresh}
                </button>
              </div>

              {activeRooms.length === 0 && recentFinished.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-400">
                  {t.domino.noRoomsYet}
                </div>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {[...activeRooms, ...recentFinished].map((m) => {
                    const oppName = m.p1.userId === user?.id ? m.p2.username : m.p1.username;
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/60 px-4 py-3"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-sm font-black text-white">
                            <span>vs {oppName}</span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                              {m.status}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {m.isBotMatch ? "$0 NPC" : formatMoney(m.wager)} •{" "}
                            {m.variant === "draw" ? "Draw" : "Block"} • {m.targetScore}{" "}
                            {t.domino.pointsShort}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMatch(m);
                            setCustomStakeInput(String(Math.round(m.wager / 100)));
                            router.replace(`/domino?match=${m.id}`);
                          }}
                          className="cursor-pointer rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-black text-emerald-200 hover:bg-emerald-500/25"
                        >
                          {t.pvp.enterRoom}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: FRIENDS */}
      {tab === "friends" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-3xl border border-slate-800 bg-slate-950/60 p-5">
            <h3 className="text-base font-black text-white">{t.pvp.findAddFriends}</h3>
            <p className="mt-1 text-xs text-slate-400">{t.pvp.findFriendsSub}</p>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.pvp.searchUserPlaceholder}
              className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
            />
            {searching && (
              <div className="mt-2 text-xs text-slate-400">{t.pvp.searchingPlayers}</div>
            )}
            <div className="mt-3 space-y-2">
              {searchResults.map((u) => (
                <div
                  key={u.userId}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5"
                >
                  <div className="text-sm font-bold text-white">{u.username}</div>
                  {u.relation === "friends" ? (
                    <span className="text-xs font-bold text-emerald-400">
                      {t.pvp.alreadyFriends}
                    </span>
                  ) : u.relation === "outgoing" ? (
                    <span className="text-xs text-slate-400">{t.pvp.requestSent}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSendFriendRequest(u.username)}
                      className="cursor-pointer rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-300"
                    >
                      {t.pvp.addFriend}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4 rounded-3xl border border-slate-800 bg-slate-950/60 p-5">
            {friendsData.incoming.length > 0 && (
              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-emerald-400">
                  {t.pvp.incomingFriendReqs}
                </h4>
                <div className="mt-2 space-y-2">
                  {friendsData.incoming.map((req) => (
                    <div
                      key={req.friendshipId}
                      className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5"
                    >
                      <span className="text-sm font-bold text-white">{req.username}</span>
                      <button
                        type="button"
                        onClick={() => void handleAcceptFriend(req.friendshipId)}
                        className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-slate-950"
                      >
                        {t.pvp.acceptFriend}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h4 className="text-base font-black text-white">
                {t.pvp.yourFriends} ({friendsData.friends.length})
              </h4>
              {friendsData.friends.length === 0 ? (
                <p className="mt-2 text-xs text-slate-400">{t.pvp.noFriendsYet}</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {friendsData.friends.map((fr) => (
                    <div
                      key={fr.userId}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            fr.online ? "bg-emerald-400" : "bg-slate-600"
                          }`}
                        />
                        <span className="text-sm font-bold text-white">{fr.username}</span>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleChallenge(fr)}
                          className="cursor-pointer rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-black text-slate-950"
                        >
                          {t.pvp.challenge50}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveFriend(fr.friendshipId)}
                          className="cursor-pointer rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-400 hover:text-rose-300"
                        >
                          {t.common.remove}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: LEADERBOARD */}
      {tab === "leaderboard" && (
        <div className="overflow-hidden rounded-3xl border border-slate-800 bg-slate-950/70 shadow-xl">
          <div className="border-b border-slate-800 px-5 py-4">
            <h3 className="text-base font-black text-white">🏆 {t.domino.rankingsTitle}</h3>
          </div>
          {leaderboard.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">{t.pvp.noRankedGames}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-900/80 text-[10px] font-black uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">{t.pvp.rank}</th>
                    <th className="px-4 py-3">{t.pvp.player}</th>
                    <th className="px-4 py-3">{t.pvp.elo}</th>
                    <th className="px-4 py-3">{t.pvp.record}</th>
                    <th className="px-4 py-3">{t.pvp.winPct}</th>
                    <th className="px-4 py-3">{t.domino.colDominos}</th>
                    <th className="px-4 py-3">{t.pvp.streak}</th>
                    <th className="px-4 py-3 text-right">{t.pvp.netProfit}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {leaderboard.map((row) => (
                    <tr key={row.userId} className="hover:bg-slate-900/50">
                      <td className="px-4 py-3 font-mono font-black text-emerald-300">
                        #{row.rank}
                      </td>
                      <td className="px-4 py-3 font-bold text-white">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              row.online ? "bg-emerald-400" : "bg-slate-600"
                            }`}
                          />
                          {row.username}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-black text-amber-200">{row.elo}</td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {row.wins}–{row.losses}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">{row.winRate}%</td>
                      <td className="px-4 py-3 font-mono font-bold text-emerald-300">
                        🁣 {row.dominosHit}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">{row.winStreak}</td>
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
        </div>
      )}
    </div>
  );
}

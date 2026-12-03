"use client";

import {
  type BuraLeaderboardEntry,
  type BuraMatchView,
  type FriendProfile,
  type SearchPlayerProfile,
  buraApi,
  friendsApi,
} from "@/lib/apiTransport";
import { formatTemplate, useI18n } from "@/lib/i18n";
import type { BuraPlaybackOverlay } from "@casino/game-bura";
import {
  BURA_BOT_PROFILES,
  BURA_RAISE_INFO,
  BURA_SUIT_SYMBOL,
  type BuraAction,
  type BuraBotProfile,
  type BuraCard,
  type BuraPlayerView,
  type BuraRaiseLevel,
  type BuraRoundEndKind,
  type BuraRoundSummary,
  type BuraSuit,
  type BuraTargetScore,
  DEFAULT_BURA_WAGER,
  getBuraBotProfileInfo,
} from "@casino/game-bura/logic";
import { formatMoney } from "@casino/game-sdk";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BuraBoardCanvas } from "./BuraBoardCanvas";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";
import { GameNavigatorBar } from "./GameNavigatorBar";
import { MatchChat } from "./MatchChat";
import { QuickPlayLinkCard, WaitingShareLinkBar } from "./QuickPlayLinkCard";
import { FullscreenButton, useFullscreenMode } from "./useFullscreenMode";

type ArenaTab = "play" | "friends" | "leaderboard";

const STAKE_PRESETS = [1_000, 2_500, 5_000, 10_000, 25_000, 50_000] as const;

const BOT_ELO: Record<BuraBotProfile, number> = {
  beginner: 900,
  professional: 1350,
  guru: 1850,
};

function isRedSuit(suit: BuraSuit): boolean {
  return suit === "hearts" || suit === "diamonds";
}

function MiniCardBadge({ card, trumpSuit }: { card: BuraCard; trumpSuit: BuraSuit }) {
  const red = isRedSuit(card.suit);
  const isTrump = card.suit === trumpSuit;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-black shadow-sm ${
        isTrump
          ? "border-amber-400/70 bg-amber-100 text-slate-950"
          : "border-slate-300 bg-white text-slate-950"
      }`}
    >
      <span className={red ? "text-red-600" : "text-slate-900"}>
        {card.rank}
        {BURA_SUIT_SYMBOL[card.suit]}
      </span>
      {card.points > 0 && (
        <span className="ml-0.5 text-[9px] font-bold text-amber-700">({card.points})</span>
      )}
    </span>
  );
}

export function BuraArena() {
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
  const [matches, setMatches] = useState<BuraMatchView[]>([]);
  const [leaderboard, setLeaderboard] = useState<BuraLeaderboardEntry[]>([]);
  const [activeMatch, setActiveMatch] = useState<BuraMatchView | null>(null);

  const [selectedBotTier, setSelectedBotTier] = useState<BuraBotProfile | "random">("random");
  const [selectedTarget, setSelectedTarget] = useState<BuraTargetScore>(11);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchPlayerProfile[]>([]);
  const [searching, setSearching] = useState(false);

  const [customStakeInput, setCustomStakeInput] = useState("50");
  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const { isFullscreen, toggleFullscreen } = useFullscreenMode();

  // Playback director state — smooth trick-end hold + sweep + round point reveal modal
  const [playback, setPlayback] = useState<BuraPlaybackOverlay | null>(null);
  const [displayView, setDisplayView] = useState<BuraPlayerView | null>(null);
  const [activeRoundSummary, setActiveRoundSummary] = useState<BuraRoundSummary | null>(null);

  const seenTurnRef = useRef<{ matchId: string | null; turn: number }>({
    matchId: null,
    turn: -1,
  });
  const shownRoundSummaryRef = useRef<{ matchId: string | null; round: number }>({
    matchId: null,
    round: -1,
  });
  const prevStableViewRef = useRef<BuraPlayerView | null>(null);
  const liveViewRef = useRef<BuraPlayerView | null>(null);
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

  const flashError = useCallback((err: unknown) => {
    const msg = err instanceof Error ? err.message : "Action failed";
    setErrorMsg(msg);
    window.setTimeout(() => setErrorMsg((cur) => (cur === msg ? null : cur)), 4500);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const lbRes = await buraApi.leaderboard();
      setLeaderboard(lbRes.leaderboard);
    } catch {
      // ignore
    }
    if (!user) return;
    try {
      const [frRes, matchRes] = await Promise.all([friendsApi.list(), buraApi.listMatches()]);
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
        const res = await buraApi.getMatch(initialMatchId);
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

  // Real-time WebSocket updates
  useEffect(() => {
    const unsub = subscribeRealtime((event) => {
      if (event.type === "bura:invite" || event.type === "bura:update") {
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
            // Deduplicate identical WS echoes so active playback animations & timers are never interrupted!
            if (
              cur.status === updated.status &&
              cur.wager === updated.wager &&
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
          void buraApi
            .leaderboard()
            .then((r) => setLeaderboard(r.leaderboard))
            .catch(() => {});
        }
      } else if (event.type === "playlink:joined" && event.game === "bura") {
        void buraApi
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

  // Unmount-only timer cleanup (prevents WS echoes or re-renders from cancelling active playback!)
  useEffect(() => {
    return () => {
      clearPlaybackTimers();
    };
  }, [clearPlaybackTimers]);

  // Dismiss Round Complete Modal and smoothly reveal/deal the next round's cards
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

  // Sequential playback director for smooth trick hold (1.4s), face-down sloughing, sweep (440ms), and Round Complete modal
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
    if (liveView.turnNumber === prevTurn) {
      return;
    }

    const newEvents = (liveView.recentActions ?? []).filter((e) => e.turnNumber > prevTurn);
    seenTurnRef.current = { matchId, turn: liveView.turnNumber };

    if (newEvents.length === 0) {
      if (!holdingForSummaryRef.current) {
        setDisplayView(liveView);
        prevStableViewRef.current = liveView;
      }
      return;
    }

    // Check if there are meaningful visual beats to replay (defend trick resolution, combo, raise, or round end)
    const hasAnimatedEvent = newEvents.some(
      (e) =>
        e.kind === "defend" ||
        e.kind === "round_end" ||
        e.kind === "raise" ||
        e.kind === "accept_raise" ||
        (e.kind === "attack" && Boolean(e.combo)) ||
        (e.kind === "attack" && e.seat !== liveView.mySeat && newEvents.length > 1),
    );

    if (!hasAnimatedEvent) {
      if (!holdingForSummaryRef.current) {
        setDisplayView(liveView);
        prevStableViewRef.current = liveView;
      }
      return;
    }

    playbackRunIdRef.current += 1;
    const runId = playbackRunIdRef.current;
    clearPlaybackTimers();

    const mySeat = liveView.mySeat;
    const baseView = prevStableViewRef.current ?? liveView;
    const raiseLabel = (lvl: BuraRaiseLevel) =>
      loc === "ka" ? BURA_RAISE_INFO[lvl].ka : BURA_RAISE_INFO[lvl].en;

    const roundBannerText = (summary: BuraRoundSummary): string => {
      if (summary.kind === "bura") return loc === "ka" ? "★ ბურა! (3 კოზირი)" : "★ BURA!";
      if (summary.kind === "counter_bura")
        return loc === "ka" ? "★ კონტრ-ბურა!" : "★ COUNTER-BURA!";
      if (summary.kind === "declared_31") return loc === "ka" ? "31+ ქულა!" : "31+ POINTS!";
      if (summary.kind === "false_31") return loc === "ka" ? "ცრუ 31! (<31)" : "FALSE 31!";
      if (summary.kind === "fold") return loc === "ka" ? "დანებდა!" : "FOLDED!";
      if (summary.kind === "draw") return loc === "ka" ? "ყაიმი (60–60)" : "DRAW (60–60)";
      return loc === "ka" ? "დასტა დასრულდა" : "SHOWDOWN";
    };

    type Step = {
      overlay: BuraPlaybackOverlay;
      delayMs: number;
      showSummary?: BuraRoundSummary;
    };

    let roundEndedSummary: BuraRoundSummary | null = null;
    const steps: Step[] = [];
    for (const ev of newEvents) {
      if (ev.kind === "attack") {
        // Skip opponent's brand-new Round N+1 opening attack until user dismisses Round N summary!
        if (roundEndedSummary) break;
        const comboText =
          ev.combo === "moscow"
            ? loc === "ka"
              ? "★ მოსკოვი! (3 ტუზი)"
              : "★ MOSCOW! (3 Aces)"
            : ev.combo === "malutka"
              ? loc === "ka"
                ? "★ მალუტკა!"
                : "★ MALUTKA!"
              : null;
        steps.push({
          overlay: {
            attackCards: ev.cards,
            attackSeat: ev.seat,
            bannerText: comboText,
            bannerTone: ev.combo ? "bura" : "info",
            holdHands: true,
          },
          delayMs: ev.combo ? 920 : 560,
        });
      } else if (ev.kind === "defend") {
        if (roundEndedSummary) break;
        const winnerSide: "me" | "opp" = ev.trickWinner === mySeat ? "me" : "opp";
        const defCount = ev.defenseCount ?? ev.defenseCards.length;
        const isFaceDown = Boolean(ev.faceDown);
        const bannerText = isFaceDown
          ? winnerSide === "me"
            ? loc === "ka"
              ? "🂠 დაფარულად გატანება • შენი ხელია!"
              : "🂠 GIVEN FACE-DOWN • YOUR TRICK!"
            : loc === "ka"
              ? "🂠 დაფარულად გატანება"
              : "🂠 GIVEN FACE-DOWN"
          : winnerSide === "me"
            ? loc === "ka"
              ? "✓ ხელი შენია!"
              : "✓ YOUR TRICK!"
            : loc === "ka"
              ? "მეტოქემ აიღო"
              : "OPPONENT WINS TRICK";
        steps.push({
          overlay: {
            attackCards: ev.attackCards,
            defenseCards: ev.defenseCards,
            defenseCount: defCount,
            defenseFaceDown: isFaceDown,
            attackSeat: ev.seat === "p1" ? "p2" : "p1",
            trickWinner: winnerSide,
            bannerText,
            bannerTone: winnerSide === "me" ? "win" : "loss",
            holdHands: true,
          },
          delayMs: 1350,
        });
        steps.push({
          overlay: {
            attackCards: ev.attackCards,
            defenseCards: ev.defenseCards,
            defenseCount: defCount,
            defenseFaceDown: isFaceDown,
            attackSeat: ev.seat === "p1" ? "p2" : "p1",
            trickWinner: winnerSide,
            sweepTo: winnerSide,
            bannerText: null,
            holdHands: true,
          },
          delayMs: 440,
        });
      } else if (ev.kind === "raise") {
        if (roundEndedSummary) break;
        const who =
          ev.seat === mySeat ? (loc === "ka" ? "შენ:" : "YOU:") : loc === "ka" ? "მეტოქე:" : "OPP:";
        steps.push({
          overlay: {
            attackCards: [],
            bannerText: `${who} ${raiseLabel(ev.nextLevel).toUpperCase()}!`,
            bannerTone: "raise",
            holdHands: true,
          },
          delayMs: 880,
        });
      } else if (ev.kind === "accept_raise") {
        if (roundEndedSummary) break;
        steps.push({
          overlay: {
            attackCards: [],
            bannerText:
              loc === "ka"
                ? `✓ მიღებულია — ${raiseLabel(ev.stakeLevel)}`
                : `✓ ACCEPTED — ${raiseLabel(ev.stakeLevel)}`,
            bannerTone: "raise",
            holdHands: true,
          },
          delayMs: 720,
        });
      } else if (ev.kind === "round_end") {
        roundEndedSummary = ev.summary;
        const isWin = ev.summary.winner === mySeat;
        const isDraw = ev.summary.winner === null;
        steps.push({
          overlay: {
            attackCards: ev.summary.revealedBuraHand ?? [],
            bannerText: roundBannerText(ev.summary),
            bannerTone:
              ev.summary.kind === "bura" || ev.summary.kind === "counter_bura"
                ? "bura"
                : isDraw
                  ? "info"
                  : isWin
                    ? "win"
                    : "loss",
            holdHands: true,
          },
          delayMs: 1050,
          showSummary: ev.summary,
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

    // Hold previous hand visuals while replaying trick steps to prevent 1-frame flash
    setDisplayView(baseView);
    // Start step 0 synchronously so Match Finished modal never flashes for 1 frame before playback starts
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
        // Pause smoothly on Round Complete Modal so the user clearly sees points & match score before dealing the next round!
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
      const res = await buraApi.createBotMatch(selectedBotTier, selectedTarget);
      setActiveMatch(res.match);
      setCustomStakeInput("0");
      router.replace(`/bura?match=${res.match.id}`);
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
      const res = await buraApi.challenge(friend.userId, DEFAULT_BURA_WAGER, selectedTarget);
      setActiveMatch(res.match);
      setCustomStakeInput(String(Math.round(res.match.wager / 100)));
      router.replace(`/bura?match=${res.match.id}`);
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
      const res = await buraApi.accept(matchId);
      setActiveMatch(res.match);
      setCustomStakeInput(String(Math.round(res.match.wager / 100)));
      router.replace(`/bura?match=${res.match.id}`);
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
      await buraApi.decline(matchId);
      if (activeMatch?.id === matchId) {
        setActiveMatch(null);
        router.replace("/bura");
      }
      void refreshPendingCounts();
      void loadAll();
    } catch (err) {
      flashError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateConfig = async (payload: { wager?: number; targetScore?: BuraTargetScore }) => {
    if (!activeMatch || busyAction) return;
    setBusyAction(true);
    try {
      const res = await buraApi.setConfig(activeMatch.id, payload);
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
      const res = await buraApi.ready(activeMatch.id);
      setActiveMatch(res.match);
      void refreshUser();
    } catch (err) {
      flashError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleGameAction = useCallback(
    async (action: BuraAction) => {
      if (!activeMatch || busyAction || playback) return;
      setBusyAction(true);
      try {
        const res = await buraApi.action(activeMatch.id, action);
        setActiveMatch(res.match);
        if (res.match.status === "game_over" || res.match.status === "finished") {
          void refreshUser();
          void buraApi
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
      const res = await buraApi.forfeit(activeMatch.id);
      setActiveMatch(res.match);
      if (res.match.view) {
        setDisplayView(res.match.view);
        prevStableViewRef.current = res.match.view;
      }
      void refreshUser();
      void buraApi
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
      const res = await buraApi.rematch(activeMatch.id);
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
      await buraApi.finish(activeMatch.id);
      setActiveMatch(null);
      router.replace("/bura");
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

  // Guard: signed out
  if (!loadingAuth && !user) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <GameNavigatorBar mode="pvp" currentSlug="bura" />
        <div className="mx-auto max-w-2xl rounded-3xl border border-amber-500/30 bg-[#140a0e]/90 p-8 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-2xl border border-amber-400/40 bg-slate-950/80 shadow-lg">
            <GameIcon slug="bura" className="h-16 w-16" />
          </div>
          <h1 className="text-2xl font-black text-white">{t.bura.signInTitle}</h1>
          <p className="mt-2 text-sm text-slate-300">{t.bura.signInSub}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void loginAsGuest()}
              className="cursor-pointer rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 px-6 py-3 text-sm font-black text-slate-950 shadow-lg transition hover:brightness-110"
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
    // Synchronous guard: prevents 1-frame flash of old hand/canAct=true between setActiveMatch and playback useEffect!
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
    const botInfo = activeMatch.botProfile ? getBuraBotProfileInfo(activeMatch.botProfile) : null;

    const myMatchPts = liveView ? liveView.matchScore[mySeat] : 0;
    const oppMatchPts = liveView ? liveView.matchScore[mySeat === "p1" ? "p2" : "p1"] : 0;
    const targetPts = activeMatch.targetScore;

    const legal = activeRoundSummary ? undefined : liveView?.legalActions;
    const canActOnCanvas =
      isPlaying &&
      !busyAction &&
      !isAnimating &&
      !activeRoundSummary &&
      Boolean(legal?.canAttack || legal?.canDefend);

    const isPendingRaiseForMe =
      isPlaying &&
      !isAnimating &&
      !activeRoundSummary &&
      Boolean(legal?.canRespondRaise && liveView?.pendingRaise);

    const nextRaiseLevel = legal?.nextRaiseLevel ?? null;
    const currentStakeInfo = hudView ? BURA_RAISE_INFO[hudView.stakeLevel] : BURA_RAISE_INFO[1];

    const roundEndReasonLabel = (kind: BuraRoundEndKind): string => {
      switch (kind) {
        case "declared_31":
          return t.bura.reasonDeclared31;
        case "false_31":
          return t.bura.reasonFalse31;
        case "bura":
          return t.bura.reasonBura;
        case "counter_bura":
          return t.bura.reasonCounterBura;
        case "fold":
          return t.bura.reasonFold;
        case "showdown":
          return t.bura.reasonShowdown;
        case "draw":
          return t.bura.reasonDraw;
        case "forfeit":
          return t.pvp.resign;
        default:
          return kind;
      }
    };

    const statusLine = (() => {
      if (!isPlaying || !liveView) return null;
      if (isPendingRaiseForMe && liveView.pendingRaise) {
        const lvl = BURA_RAISE_INFO[liveView.pendingRaise.nextLevel];
        return formatTemplate(t.bura.raiseIncomingTitle, {
          name: opp.username,
          level: locale === "ka" ? lvl.ka : lvl.en,
          value: String(lvl.points),
        });
      }
      if (legal?.canAttack) return t.bura.yourLead;
      if (legal?.canDefend) {
        return formatTemplate(t.bura.yourDefense, {
          count: String(legal.requiredDefenseCount),
        });
      }
      return formatTemplate(t.bura.waitingOpponent, { name: opp.username });
    })();

    return (
      <div className="mx-auto max-w-7xl space-y-4 px-3 py-4 pb-20 sm:px-6 sm:py-6 lg:pb-6">
        {/* Top Breadcrumb Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveMatch(null);
              router.replace("/bura");
              void loadAll();
            }}
            className="cursor-pointer rounded-xl border border-slate-700/80 bg-slate-900/80 px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:bg-slate-800"
          >
            {t.pvp.arenaBack}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-200">
              <span>{t.bura.roomTitle}</span>
              <span className="text-slate-400">•</span>
              <span className="font-mono">
                {t.bura.targetShort} {targetPts}
              </span>
            </span>
            {isBotMatch && botInfo ? (
              <span className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-black text-emerald-300">
                {botInfo.icon}{" "}
                {botInfo.id === "beginner"
                  ? t.bura.npcBeginner
                  : botInfo.id === "professional"
                    ? t.bura.npcPro
                    : t.bura.npcGuru}{" "}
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
          <div className="rounded-3xl border border-amber-500/35 bg-[#160b10]/90 p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/40 bg-slate-950/80">
              <GameIcon slug="bura" className="h-14 w-14" />
            </div>
            {isP1 ? (
              <>
                <h2 className="text-lg font-black text-white">
                  {formatTemplate(t.bura.waitingAccept, { name: opp.username })}
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  {t.toast.proposedStake}{" "}
                  <span className="font-mono font-bold text-emerald-400">
                    {formatMoney(activeMatch.wager)}
                  </span>{" "}
                  • {targetPts} {t.bura.pointsShort}
                </p>
                {opp.userId === "open" && (
                  <WaitingShareLinkBar game="bura" matchId={activeMatch.id} />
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
                  {formatTemplate(t.bura.challengedYouTitle, { name: opp.username })}
                </h2>
                <p className="mt-1 text-xs text-slate-300">
                  {t.toast.proposedStake}{" "}
                  <span className="font-mono font-bold text-emerald-400">
                    {formatMoney(activeMatch.wager)}
                  </span>{" "}
                  • {targetPts} {t.bura.pointsShort}
                </p>
                <div className="mt-5 flex justify-center gap-3">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleAcceptInvite(activeMatch.id)}
                    className="cursor-pointer rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300"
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
            <div className="space-y-4 rounded-3xl border border-amber-500/35 bg-[#160b10]/95 p-6 shadow-2xl lg:col-span-2">
              <div>
                <div className="text-[11px] font-black uppercase tracking-widest text-amber-400">
                  {t.bura.stepAgree}
                </div>
                <h2 className="mt-1 text-xl font-black text-white">{t.bura.setStakeTitle}</h2>
                <p className="mt-1 text-xs text-slate-300">{t.bura.setStakeSub}</p>
              </div>

              {/* Match Target Toggle */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-300">{t.bura.targetScoreLabel}</div>
                <div className="grid grid-cols-2 gap-2.5">
                  {([11, 21] as const).map((pts) => {
                    const selected = activeMatch.targetScore === pts;
                    return (
                      <button
                        key={pts}
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleUpdateConfig({ targetScore: pts })}
                        className={`cursor-pointer rounded-2xl border p-3 text-left transition ${
                          selected
                            ? "border-amber-400 bg-amber-500/20 text-amber-100 shadow-lg shadow-amber-500/10"
                            : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700"
                        }`}
                      >
                        <div className="text-sm font-black">
                          {pts === 11 ? t.bura.target11 : t.bura.target21}
                        </div>
                      </button>
                    );
                  })}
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
                          ? "bg-amber-400 text-slate-950 shadow-md"
                          : "border border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400/50"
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
                    className="cursor-pointer rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                  >
                    {t.pvp.proposeAmount}
                  </button>
                </div>
              </div>

              {/* Players Readiness */}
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
                game="bura"
                matchId={activeMatch.id}
                opponentUsername={opp.username}
                opponentOnline={opp.online}
                accent="rose"
              />
            )}
          </div>
        )}

        {/* DECLINED / CANCELLED FALLBACK */}
        {(activeMatch.status === "declined" || activeMatch.status === "cancelled") && (
          <div className="rounded-3xl border border-slate-800 bg-[#160b10]/90 p-6 text-center shadow-2xl">
            <div className="text-sm font-black uppercase tracking-wider text-slate-300">
              {activeMatch.status}
            </div>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => {
                  setActiveMatch(null);
                  router.replace("/bura");
                  void loadAll();
                }}
                className="cursor-pointer rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300"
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
            {/* Fullscreen-capable Board + HUD Stage */}
            <div
              className={`flex flex-col ${
                isFullscreen
                  ? "fixed inset-0 z-50 h-[100dvh] w-screen gap-1.5 overflow-hidden bg-[#0c0609] p-1.5 sm:gap-2.5 sm:p-3"
                  : isBotMatch
                    ? "gap-3"
                    : "gap-3 lg:col-span-3"
              }`}
            >
              {/* Fixed-Height Match Scoreboard + Doubling Cube HUD (single-row on mobile so board never jumps!) */}
              <div
                className={`flex shrink-0 flex-nowrap items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-[#1a0b11]/95 shadow-lg ${
                  isFullscreen
                    ? "px-2.5 py-1.5 sm:px-3.5 sm:py-2"
                    : "px-2.5 py-2 sm:px-3.5 sm:py-2.5"
                }`}
              >
                {/* Left: My Score */}
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 font-mono text-xs font-black text-emerald-300 sm:h-9 sm:w-9 sm:text-sm">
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
                        <span className="ml-1.5 text-amber-300/90">• {hudView.myWonCount}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Center: Doubling Cube & Round */}
                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                  {hudView && (
                    <>
                      <div className="flex items-center gap-1 rounded-xl border border-amber-400/50 bg-gradient-to-b from-amber-500/20 to-red-950/60 px-2 py-1 shadow-inner sm:gap-1.5 sm:px-3 sm:py-1.5">
                        {!isFullscreen && (
                          <span className="hidden text-[10px] font-bold uppercase tracking-wider text-amber-300/80 sm:inline">
                            {t.bura.cubeLabel}
                          </span>
                        )}
                        <span className="font-mono text-[11px] font-black text-amber-200 sm:text-xs">
                          {locale === "ka" ? currentStakeInfo.ka : currentStakeInfo.en}
                        </span>
                        {hudView.cubeOwner && !isFullscreen && (
                          <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                            {hudView.cubeOwner === mySeat ? t.common.you : opp.username}
                          </span>
                        )}
                      </div>
                      <span className="hidden rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-200 sm:inline-flex">
                        {t.bura.roundLabel} #{hudView.roundNumber} •{" "}
                        <span
                          className={`ml-1 ${
                            isRedSuit(hudView.trumpSuit) ? "text-rose-400" : "text-slate-100"
                          }`}
                        >
                          {BURA_SUIT_SYMBOL[hudView.trumpSuit]}
                        </span>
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
                        <span className="ml-1.5 text-rose-300/90">• {hudView.oppWonCount}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-rose-400/40 bg-rose-500/15 font-mono text-xs font-black text-rose-300 sm:h-9 sm:w-9 sm:text-sm">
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

              {/* Relative Board Container (with Round Point Reveal & Match Finished overlays) */}
              <div className={`relative ${isFullscreen ? "flex-1 min-h-0" : ""}`}>
                <BuraBoardCanvas
                  view={boardView}
                  canAct={canActOnCanvas}
                  locale={locale}
                  muted={muted}
                  fullscreen={isFullscreen}
                  playback={playback}
                  onAction={(action) => void handleGameAction(action)}
                />

                {/* Round Complete Point Reveal Modal (holds next round until user clicks Start Round #N!) */}
                {activeRoundSummary && !isFinished && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/75 p-4 backdrop-blur-sm">
                    <div className="my-auto max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-amber-400/60 bg-[#1a0b12]/95 p-5 shadow-2xl">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-amber-300">
                          {formatTemplate(t.bura.roundSummaryTitle, {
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
                            ? `+${activeRoundSummary.matchPointsAwarded} ${t.bura.pointsShort}`
                            : activeRoundSummary.winner === null
                              ? `0 ${t.bura.pointsShort}`
                              : `${opp.username} +${activeRoundSummary.matchPointsAwarded}`}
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
                          ? formatTemplate(t.bura.roundWonHeading, {
                              round: String(activeRoundSummary.roundNumber),
                            })
                          : activeRoundSummary.winner === null
                            ? formatTemplate(t.bura.roundDrawHeading, {
                                round: String(activeRoundSummary.roundNumber),
                              })
                            : formatTemplate(t.bura.roundLostHeading, {
                                name: opp.username,
                                round: String(activeRoundSummary.roundNumber),
                              })}
                      </h3>
                      <div className="mt-1 text-xs font-bold text-amber-200/90">
                        {roundEndReasonLabel(activeRoundSummary.kind)}
                      </div>

                      {/* Exact Revealed Point Totals */}
                      <div className="mt-3 grid grid-cols-2 gap-2.5">
                        <div className="rounded-2xl border border-emerald-500/30 bg-slate-950/80 p-3">
                          <div className="text-[10px] font-bold uppercase text-slate-400">
                            {t.bura.yourCaptured}
                          </div>
                          <div className="mt-0.5 font-mono text-xl font-black text-emerald-300">
                            {mySeat === "p1"
                              ? activeRoundSummary.p1CardPoints
                              : activeRoundSummary.p2CardPoints}{" "}
                            <span className="text-xs font-bold text-slate-400">
                              {t.bura.pointsShort}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {(mySeat === "p1"
                              ? activeRoundSummary.p1WonCards
                              : activeRoundSummary.p2WonCards
                            )
                              .filter((c) => c.points > 0)
                              .slice(0, 8)
                              .map((c) => (
                                <MiniCardBadge
                                  key={c.id}
                                  card={c}
                                  trumpSuit={
                                    boardView?.trumpSuit ?? liveView?.trumpSuit ?? "spades"
                                  }
                                />
                              ))}
                          </div>
                        </div>

                        <div className="rounded-2xl border border-rose-500/30 bg-slate-950/80 p-3">
                          <div className="text-[10px] font-bold uppercase text-slate-400">
                            {formatTemplate(t.bura.oppCaptured, { name: opp.username })}
                          </div>
                          <div className="mt-0.5 font-mono text-xl font-black text-rose-300">
                            {mySeat === "p1"
                              ? activeRoundSummary.p2CardPoints
                              : activeRoundSummary.p1CardPoints}{" "}
                            <span className="text-xs font-bold text-slate-400">
                              {t.bura.pointsShort}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {(mySeat === "p1"
                              ? activeRoundSummary.p2WonCards
                              : activeRoundSummary.p1WonCards
                            )
                              .filter((c) => c.points > 0)
                              .slice(0, 8)
                              .map((c) => (
                                <MiniCardBadge
                                  key={c.id}
                                  card={c}
                                  trumpSuit={
                                    boardView?.trumpSuit ?? liveView?.trumpSuit ?? "spades"
                                  }
                                />
                              ))}
                          </div>
                        </div>
                      </div>

                      {/* Revealed Bura Hand if applicable */}
                      {activeRoundSummary.revealedBuraHand &&
                        activeRoundSummary.revealedBuraHand.length > 0 && (
                          <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-center">
                            <div className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-amber-300">
                              ★ BURA HAND
                            </div>
                            <div className="flex justify-center gap-1.5">
                              {activeRoundSummary.revealedBuraHand.map((c) => (
                                <MiniCardBadge
                                  key={c.id}
                                  card={c}
                                  trumpSuit={
                                    boardView?.trumpSuit ?? liveView?.trumpSuit ?? "spades"
                                  }
                                />
                              ))}
                            </div>
                          </div>
                        )}

                      {/* Match Score Progress Bar */}
                      <div className="mt-3.5 rounded-2xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          <span>
                            {formatTemplate(t.bura.matchScoreProgress, {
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

                      <div className="mt-4 flex justify-end">
                        <button
                          type="button"
                          onClick={handleContinueNextRound}
                          className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 px-5 py-2.5 text-xs font-black text-slate-950 shadow-lg transition hover:brightness-110"
                        >
                          ▶{" "}
                          {formatTemplate(t.bura.nextRoundContinue, {
                            next: String(activeRoundSummary.roundNumber + 1),
                          })}{" "}
                          →
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Match Finished Overlay */}
                {isFinished && !isAnimating && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4 backdrop-blur-sm">
                    <div className="my-auto max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-amber-400/55 bg-[#180a10]/95 p-6 text-center shadow-2xl">
                      <div className="text-4xl">
                        {activeMatch.winnerUserId === user.id ? "🏆" : "🎴"}
                      </div>
                      <h3
                        className={`mt-2 text-2xl font-black ${
                          activeMatch.winnerUserId === user.id
                            ? "text-emerald-300"
                            : "text-rose-300"
                        }`}
                      >
                        {activeMatch.winnerUserId === user.id
                          ? t.bura.matchWonTitle
                          : t.bura.matchLostTitle}
                      </h3>
                      <p className="mt-1.5 text-xs text-slate-300">
                        {activeMatch.winnerUserId === user.id
                          ? isBotMatch
                            ? formatTemplate(t.bura.matchWonBotDesc, {
                                name: opp.username,
                                score: `${myMatchPts}–${oppMatchPts}`,
                              })
                            : formatTemplate(t.bura.matchWonDesc, {
                                target: String(targetPts),
                                pot: formatMoney(activeMatch.wager * 2),
                              })
                          : formatTemplate(t.bura.matchLostDesc, {
                              name: opp.username,
                              score: `${oppMatchPts}–${myMatchPts}`,
                            })}
                      </p>

                      {liveView?.lastRoundSummary && (
                        <div className="mt-3.5 space-y-2 rounded-2xl border border-slate-800 bg-slate-950/75 p-3 text-left">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-amber-300">
                              {formatTemplate(t.bura.roundSummaryTitle, {
                                round: String(liveView.lastRoundSummary.roundNumber),
                              })}
                            </span>
                            <span className="text-slate-300">
                              {roundEndReasonLabel(liveView.lastRoundSummary.kind)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between font-mono text-xs font-black">
                            <span className="text-emerald-300">
                              {me.username}:{" "}
                              {mySeat === "p1"
                                ? liveView.lastRoundSummary.p1CardPoints
                                : liveView.lastRoundSummary.p2CardPoints}{" "}
                              {t.bura.pointsShort}
                            </span>
                            <span className="text-rose-300">
                              {opp.username}:{" "}
                              {mySeat === "p1"
                                ? liveView.lastRoundSummary.p2CardPoints
                                : liveView.lastRoundSummary.p1CardPoints}{" "}
                              {t.bura.pointsShort}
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
                            className="cursor-pointer rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 px-5 py-2.5 text-xs font-black text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-60"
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
                              router.replace("/bura");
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

              {/* Fixed-Height Tactical Action Dock (Zero Board Jump / Zero Mobile Resize!) */}
              <div
                className={`shrink-0 rounded-2xl border border-amber-500/25 bg-[#160a0f]/95 shadow-lg ${
                  isFullscreen
                    ? "flex h-[82px] flex-col justify-center overflow-hidden px-2.5 py-1.5 sm:h-[86px] sm:px-3.5 sm:py-2"
                    : "min-h-[82px] px-3.5 py-2.5"
                }`}
              >
                {/* Incoming Raise Prompt (Accept or Fold) */}
                {isPendingRaiseForMe && liveView?.pendingRaise ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-black text-amber-300">
                        🔥{" "}
                        {formatTemplate(t.bura.raiseIncomingTitle, {
                          name: opp.username,
                          level:
                            locale === "ka"
                              ? BURA_RAISE_INFO[liveView.pendingRaise.nextLevel].ka
                              : BURA_RAISE_INFO[liveView.pendingRaise.nextLevel].en,
                          value: String(BURA_RAISE_INFO[liveView.pendingRaise.nextLevel].points),
                        })}
                      </div>
                      <div className="truncate text-[11px] text-slate-300">
                        {formatTemplate(t.bura.raiseIncomingSub, {
                          value: String(BURA_RAISE_INFO[liveView.pendingRaise.nextLevel].points),
                          fold: String(liveView.stakeLevel),
                        })}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleGameAction({ type: "accept_raise" })}
                        className="cursor-pointer rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-black text-slate-950 shadow-lg hover:bg-emerald-400 disabled:opacity-50 sm:px-4 sm:py-2"
                      >
                        {formatTemplate(t.bura.acceptRaiseBtn, {
                          value: String(BURA_RAISE_INFO[liveView.pendingRaise.nextLevel].points),
                        })}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleGameAction({ type: "fold_raise" })}
                        className="cursor-pointer rounded-xl border border-rose-500/50 bg-rose-500/20 px-3 py-1.5 text-xs font-black text-rose-200 hover:bg-rose-500/30 disabled:opacity-50 sm:px-4 sm:py-2"
                      >
                        {formatTemplate(t.bura.foldRaiseBtn, {
                          fold: String(liveView.stakeLevel),
                        })}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <div
                      className={`flex items-center justify-between gap-2 ${
                        isFullscreen
                          ? "flex-col items-stretch sm:flex-row sm:items-center"
                          : "flex-wrap"
                      }`}
                    >
                      <div className="truncate text-xs font-bold text-amber-100/95">
                        {statusLine ?? t.bura.memoryHint}
                      </div>

                      <div
                        className={`flex items-center gap-1.5 sm:gap-2 ${
                          isFullscreen ? "no-scrollbar flex-nowrap overflow-x-auto" : "flex-wrap"
                        }`}
                      >
                        {/* Special Combos: Bura / Moscow / Malutka */}
                        {legal?.canDeclareBura && isPlaying && !isAnimating && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleGameAction({ type: "declare_bura" })}
                            className="shrink-0 animate-pulse cursor-pointer rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 px-3 py-1.5 text-xs font-black text-slate-950 shadow-lg shadow-amber-500/30 hover:brightness-110 sm:px-3.5 sm:py-2"
                          >
                            {t.bura.declareBuraBtn}
                          </button>
                        )}
                        {legal?.canDeclareMoscow && isPlaying && !isAnimating && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleGameAction({ type: "declare_moscow" })}
                            className="shrink-0 cursor-pointer rounded-xl bg-gradient-to-r from-purple-500 to-fuchsia-500 px-3 py-1.5 text-xs font-black text-white shadow-lg hover:brightness-110 sm:px-3.5 sm:py-2"
                          >
                            {t.bura.declareMoscowBtn}
                          </button>
                        )}
                        {legal?.canDeclareMalutka && isPlaying && !isAnimating && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleGameAction({ type: "declare_malutka" })}
                            className="shrink-0 cursor-pointer rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-3 py-1.5 text-xs font-black text-slate-950 shadow-lg hover:brightness-110 sm:px-3.5 sm:py-2"
                          >
                            {t.bura.declareMalutkaBtn}
                          </button>
                        )}

                        {/* Doubling Cube Raise (Davi / Se / Chari / Panj / Shash) */}
                        {legal?.canRaise && nextRaiseLevel && isPlaying && !isAnimating && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleGameAction({ type: "raise" })}
                            className="shrink-0 cursor-pointer rounded-xl border border-amber-400/60 bg-amber-500/20 px-3 py-1.5 text-xs font-black text-amber-200 transition hover:bg-amber-500/30 disabled:opacity-50 sm:px-3.5 sm:py-2"
                          >
                            🎲 {t.bura.raiseBtnPrefix}{" "}
                            {locale === "ka"
                              ? BURA_RAISE_INFO[nextRaiseLevel].ka
                              : BURA_RAISE_INFO[nextRaiseLevel].en}
                          </button>
                        )}

                        {/* Declare 31 (Strictly memory-based!) */}
                        {isPlaying && (
                          <button
                            type="button"
                            disabled={busyAction || isAnimating || !legal?.canDeclare31}
                            title={t.bura.declare31Hint}
                            onClick={() => void handleGameAction({ type: "declare_31" })}
                            className="shrink-0 cursor-pointer rounded-xl border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-black text-emerald-200 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3.5 sm:py-2"
                          >
                            ✋ {t.bura.declare31Btn}
                          </button>
                        )}

                        {/* Resign */}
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
                        <span>{t.bura.tipControls}</span>
                        <span className="font-mono text-[10px] text-amber-300/80">
                          {t.bura.rulesQuickPoints}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Live Match Chat (PvP only) */}
            {!isBotMatch && (
              <MatchChat
                game="bura"
                matchId={activeMatch.id}
                opponentUsername={opp.username}
                opponentOnline={opp.online}
                accent="rose"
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
      <GameNavigatorBar mode="pvp" currentSlug="bura" />

      {/* Arena Header */}
      <div className="relative overflow-hidden rounded-3xl border border-amber-500/35 bg-gradient-to-br from-[#2a0b15] via-[#150d17] to-[#0c111e] p-6 shadow-2xl">
        <div className="nv-aurora pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-amber-500/20 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <div className="nv-float flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-slate-950/80 p-1.5 shadow-lg">
              <GameIcon slug="bura" className="h-14 w-14" />
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-widest text-amber-300">
                {t.bura.eyebrow}
              </div>
              <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
                {t.bura.title}
              </h1>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-300">
                {t.bura.subtitle}
              </p>
            </div>
          </div>

          {user && (
            <button
              type="button"
              onClick={handleCopyFriendTag}
              className="shrink-0 cursor-pointer rounded-2xl border border-amber-400/35 bg-slate-950/75 px-4 py-2.5 text-left transition hover:border-amber-400/60"
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {copiedId ? t.pvp.copiedFriendTag : t.pvp.copyFriendTag}
              </div>
              <div className="mt-0.5 font-mono text-sm font-black text-amber-200">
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
                  ? "bg-amber-400 text-slate-950 shadow-lg"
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
          <QuickPlayLinkCard fixedGame="bura" targetScore={selectedTarget} compact />

          {/* Instant Free NPC Bot Match Card */}
          <div className="rounded-3xl border border-amber-400/35 bg-gradient-to-br from-[#200c14] via-[#131424] to-[#0d1522] p-6 shadow-xl">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-emerald-300">
                  {t.bura.npcBadge}
                </span>
                <h2 className="mt-2 text-lg font-black text-white">{t.bura.npcTitle}</h2>
                <p className="mt-1 max-w-2xl text-xs text-slate-300">{t.bura.npcSubtitle}</p>
              </div>

              {/* Match Target Selector (11 or 21) */}
              <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/75 p-1">
                {([11, 21] as const).map((pts) => (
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
                    {pts === 11 ? t.bura.target11 : t.bura.target21}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                onClick={() => setSelectedBotTier("random")}
                className={`cursor-pointer rounded-2xl border p-3.5 text-left transition ${
                  selectedBotTier === "random"
                    ? "border-amber-400 bg-amber-500/15 shadow-lg"
                    : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                }`}
              >
                <div className="text-sm font-black text-white">🎲 {t.bura.npcRandom}</div>
                <div className="mt-1 text-[11px] text-slate-400">
                  {t.bura.npcBeginner} / {t.bura.npcPro} / {t.bura.npcGuru}
                </div>
              </button>

              {BURA_BOT_PROFILES.map((bp) => {
                const selected = selectedBotTier === bp.id;
                const label =
                  bp.id === "beginner"
                    ? t.bura.npcBeginner
                    : bp.id === "professional"
                      ? t.bura.npcPro
                      : t.bura.npcGuru;
                const desc =
                  bp.id === "beginner"
                    ? t.bura.npcBeginnerDesc
                    : bp.id === "professional"
                      ? t.bura.npcProDesc
                      : t.bura.npcGuruDesc;
                return (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => setSelectedBotTier(bp.id)}
                    className={`cursor-pointer rounded-2xl border p-3.5 text-left transition ${
                      selected
                        ? "border-amber-400 bg-amber-500/15 shadow-lg"
                        : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-black text-white">
                        {bp.icon} {label}
                      </span>
                      <span className="font-mono text-[10px] font-bold text-amber-300">
                        {BOT_ELO[bp.id]}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">{desc}</div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="font-mono text-[11px] text-amber-200/80">
                {t.bura.rulesQuickTitle}: {t.bura.rulesQuickPoints}
              </div>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleStartBotMatch()}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 px-5 py-2.5 text-xs font-black text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-50"
              >
                {t.bura.npcStartBtn} →
              </button>
            </div>
          </div>

          {/* Incoming Friend Challenges */}
          {incomingInvites.length > 0 && (
            <div className="space-y-3 rounded-3xl border border-amber-400/45 bg-amber-500/10 p-5">
              <h3 className="text-sm font-black uppercase tracking-wider text-amber-300">
                {t.bura.incomingChallenges} ({incomingInvites.length})
              </h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {incomingInvites.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-slate-950/80 p-4"
                  >
                    <div>
                      <div className="text-sm font-black text-white">{m.p1.username}</div>
                      <div className="font-mono text-xs text-emerald-400">
                        {formatMoney(m.wager)} • {m.targetScore} {t.bura.pointsShort}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleAcceptInvite(m.id)}
                        className="cursor-pointer rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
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

          {/* Challenge a Friend + Active Rooms Grid */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Challenge Friend */}
            <div className="rounded-3xl border border-slate-800/90 bg-slate-950/60 p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-white">{t.bura.challengeFriendTitle}</h3>
                  <p className="mt-0.5 text-xs text-slate-400">{t.bura.challengeFriendSub}</p>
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
                    className="cursor-pointer font-bold text-amber-300 underline"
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
                        className="cursor-pointer rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
                      >
                        {t.pvp.challenge50}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Active & Recent Rooms */}
            <div className="rounded-3xl border border-slate-800/90 bg-slate-950/60 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-white">{t.bura.activeRoomsTitle}</h3>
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
                  {t.bura.noRoomsYet}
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
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                              {m.status}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {m.isBotMatch ? "$0 NPC" : formatMoney(m.wager)} • {m.targetScore}{" "}
                            {t.bura.pointsShort}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMatch(m);
                            setCustomStakeInput(String(Math.round(m.wager / 100)));
                            router.replace(`/bura?match=${m.id}`);
                          }}
                          className="cursor-pointer rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-black text-amber-200 hover:bg-amber-500/25"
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
                      className="cursor-pointer rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-300"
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
                          className="cursor-pointer rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950"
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
            <h3 className="text-base font-black text-white">🏆 {t.bura.rankingsTitle}</h3>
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
                    <th className="px-4 py-3">{t.bura.colBuras}</th>
                    <th className="px-4 py-3">{t.pvp.streak}</th>
                    <th className="px-4 py-3 text-right">{t.pvp.netProfit}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {leaderboard.map((row) => (
                    <tr key={row.userId} className="hover:bg-slate-900/50">
                      <td className="px-4 py-3 font-mono font-black text-amber-300">#{row.rank}</td>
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
                      <td className="px-4 py-3 font-mono font-bold text-amber-300">
                        ★ {row.burasHit}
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

"use client";

import {
  type DurakLeaderboardEntry,
  type DurakMatchView,
  type FriendProfile,
  type SearchPlayerProfile,
  durakApi,
  friendsApi,
} from "@/lib/apiTransport";
import { formatTemplate, useI18n } from "@/lib/i18n";
import type { DurakPlaybackOverlay } from "@casino/game-durak";
import {
  DEFAULT_DURAK_WAGER,
  type DurakAction,
  type DurakBotProfile,
  type DurakPlayerView,
  type DurakReplayEvent,
  type DurakVariant,
  SUIT_SYMBOL,
} from "@casino/game-durak/logic";
import { formatMoney } from "@casino/game-sdk";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { DurakBoardCanvas } from "./DurakBoardCanvas";
import { GameIcon } from "./GameIcon";
import { GameNavigatorBar } from "./GameNavigatorBar";
import { MatchChat } from "./MatchChat";
import { QuickPlayLinkCard, WaitingShareLinkBar } from "./QuickPlayLinkCard";
import { FullscreenButton, useFullscreenMode } from "./useFullscreenMode";

type ArenaTab = "play" | "friends" | "leaderboard";

const STAKE_PRESETS = [1000, 2500, 5000, 10_000, 25_000, 50_000]; // $10 .. $500

export function DurakArena() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { locale, t } = useI18n();
  const {
    user,
    balance,
    muted,
    loginAsGuest,
    setAuthModalOpen,
    subscribeRealtime,
    refreshPendingCounts,
    refreshUser,
  } = useCasino();

  const initialTab = (searchParams.get("tab") as ArenaTab | null) ?? "play";
  const initialMatchId = searchParams.get("match");

  const [tab, setTab] = useState<ArenaTab>(
    initialTab === "friends" || initialTab === "leaderboard" ? initialTab : "play",
  );
  const [friends, setFriends] = useState<FriendProfile[]>([]);
  const [incomingFriends, setIncomingFriends] = useState<FriendProfile[]>([]);
  const [outgoingFriends, setOutgoingFriends] = useState<FriendProfile[]>([]);
  const [matches, setMatches] = useState<DurakMatchView[]>([]);
  const [leaderboard, setLeaderboard] = useState<DurakLeaderboardEntry[]>([]);
  const [activeMatch, setActiveMatch] = useState<DurakMatchView | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchPlayerProfile[]>([]);
  const [searching, setSearching] = useState(false);

  const [customStakeDollars, setCustomStakeDollars] = useState("50");
  const [selectedBotProfile, setSelectedBotProfile] = useState<DurakBotProfile | "random">(
    "random",
  );
  const [selectedBotVariant, setSelectedBotVariant] = useState<DurakVariant>("podkidnoy");
  const [copiedTag, setCopiedTag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [playbackOverlay, setPlaybackOverlay] = useState<DurakPlaybackOverlay | null>(null);
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreenMode();

  const activeMatchIdRef = useRef<string | null>(null);
  activeMatchIdRef.current = activeMatch?.id ?? null;
  const seenTurnRef = useRef<{ matchId: string; turn: number }>({ matchId: "", turn: -1 });
  const prevStableViewRef = useRef<DurakPlayerView | null>(null);
  const lastOptimisticCardRef = useRef<string | null>(null);
  const playbackTimersRef = useRef<number[]>([]);

  const clearPlayback = useCallback(() => {
    for (const id of playbackTimersRef.current) {
      window.clearTimeout(id);
    }
    playbackTimersRef.current = [];
    setPlaybackOverlay(null);
  }, []);

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  const loadLeaderboard = useCallback(async () => {
    try {
      const res = await durakApi.leaderboard();
      setLeaderboard(res.leaderboard);
    } catch {
      // ignore
    }
  }, []);

  const loadSocialAndMatches = useCallback(async () => {
    if (!user) return;
    try {
      const [fr, mk] = await Promise.all([friendsApi.list(), durakApi.listMatches()]);
      setFriends(fr.friends);
      setIncomingFriends(fr.incoming);
      setOutgoingFriends(fr.outgoing);
      setMatches(mk.matches);

      if (activeMatchIdRef.current) {
        const updated = mk.matches.find((m) => m.id === activeMatchIdRef.current);
        if (updated) {
          setActiveMatch(updated);
          setCustomStakeDollars(String(updated.wager / 100));
        }
      }
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  useEffect(() => {
    const paramTab = searchParams.get("tab");
    if (paramTab === "leaderboard" || paramTab === "friends" || paramTab === "play") {
      setTab(paramTab);
    }
  }, [searchParams]);

  useEffect(() => {
    if (user) {
      void loadSocialAndMatches();
    } else {
      setFriends([]);
      setIncomingFriends([]);
      setOutgoingFriends([]);
      setMatches([]);
      setActiveMatch(null);
    }
  }, [user, loadSocialAndMatches]);

  // Open match from URL query param (?match=...)
  useEffect(() => {
    if (!user || !initialMatchId) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await durakApi.getMatch(initialMatchId);
        if (!cancelled) {
          setActiveMatch(res.match);
          setCustomStakeDollars(String(res.match.wager / 100));
        }
      } catch {
        // ignore invalid match param
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, initialMatchId]);

  // Live WebSocket subscription
  useEffect(() => {
    return subscribeRealtime((event) => {
      if (event.type === "durak:invite" || event.type === "durak:update") {
        const incoming = event.match;
        setMatches((prev) => {
          const rest = prev.filter((m) => m.id !== incoming.id);
          return [incoming, ...rest];
        });
        if (activeMatchIdRef.current === incoming.id) {
          setActiveMatch((prev) => {
            if (
              prev &&
              prev.status === incoming.status &&
              prev.view?.turnNumber === incoming.view?.turnNumber &&
              prev.updatedAt === incoming.updatedAt
            ) {
              return prev;
            }
            if (
              prev?.view &&
              incoming.view &&
              prev.status === "playing" &&
              incoming.status === "playing" &&
              prev.gamesPlayed === incoming.gamesPlayed &&
              incoming.view.boutNumber >= prev.view.boutNumber &&
              incoming.view.turnNumber < prev.view.turnNumber
            ) {
              return prev;
            }
            return incoming;
          });
          setCustomStakeDollars(String(incoming.wager / 100));
        }
        if (incoming.status === "game_over" || incoming.status === "finished") {
          void loadLeaderboard();
          void refreshUser();
        }
      } else if (event.type === "playlink:joined" && event.game === "durak") {
        void durakApi
          .getMatch(event.matchId)
          .then((r) => {
            if (activeMatchIdRef.current === r.match.id) {
              setActiveMatch(r.match);
            }
            void loadSocialAndMatches();
          })
          .catch(() => {});
      } else if (
        event.type === "friend:request" ||
        event.type === "friend:updated" ||
        event.type === "presence:update"
      ) {
        void loadSocialAndMatches();
        void loadLeaderboard();
      }
    });
  }, [subscribeRealtime, loadSocialAndMatches, loadLeaderboard, refreshUser]);

  // Resilient sync fallback while inside an active human PvP match (prevents stale state if mobile Safari sleeps WS)
  const liveMatchId =
    activeMatch &&
    !activeMatch.isBotMatch &&
    (activeMatch.status === "playing" || activeMatch.status === "negotiating")
      ? activeMatch.id
      : null;
  useEffect(() => {
    if (!user || !liveMatchId) return;
    let cancelled = false;
    const syncNow = async () => {
      try {
        const res = await durakApi.getMatch(liveMatchId);
        if (!cancelled && activeMatchIdRef.current === liveMatchId) {
          setActiveMatch((prev) => {
            if (
              prev &&
              prev.status === res.match.status &&
              prev.view?.turnNumber === res.match.view?.turnNumber &&
              prev.updatedAt === res.match.updatedAt
            ) {
              return prev;
            }
            return res.match;
          });
        }
      } catch {
        // ignore transient network glitches
      }
    };
    const interval = window.setInterval(() => void syncNow(), 3500);
    const onVis = () => {
      if (document.visibilityState === "visible") void syncNow();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [user, liveMatchId]);

  // Live friend search debounce
  useEffect(() => {
    if (!user || searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await friendsApi.search(searchQuery.trim());
        setSearchResults(res.players);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [user, searchQuery]);

  // Sequential Animated Playback Director for Durak:
  // Gives players a clear 1.4s round-end ("Bita / Cut" or "Picked Up") hold + smooth sweep off the table
  // before dealing fresh cards from the Talon, and paces multi-step Bot plays so nothing feels instant or like a refresh!
  const activeMatchId = activeMatch?.id ?? "";
  const activeView = activeMatch?.view ?? null;
  const activeTurnNumber = activeView?.turnNumber ?? -1;
  const activeBoutNumber = activeView?.boutNumber ?? -1;
  const activeStatus = activeMatch?.status ?? "";
  const activeMySeat = activeView?.mySeat ?? "p1";

  const pendingPlaybackStart =
    activeView !== null &&
    playbackOverlay === null &&
    seenTurnRef.current.matchId === activeMatchId &&
    activeTurnNumber > seenTurnRef.current.turn &&
    (activeView.recentActions ?? []).some(
      (e) =>
        e.turnNumber > seenTurnRef.current.turn &&
        (e.kind === "bita" ||
          e.kind === "take" ||
          ((e.kind === "attack" || e.kind === "defend" || e.kind === "transfer") &&
            e.seat !== activeMySeat)),
    );

  if (activeView && !pendingPlaybackStart) {
    prevStableViewRef.current = activeView;
  } else if (!activeView) {
    prevStableViewRef.current = null;
  }

  useEffect(() => {
    if (
      !activeMatchId ||
      !activeView ||
      (activeStatus !== "playing" && activeStatus !== "game_over")
    ) {
      seenTurnRef.current = { matchId: "", turn: -1 };
      clearPlayback();
      return;
    }

    if (
      seenTurnRef.current.matchId !== activeMatchId ||
      activeTurnNumber < seenTurnRef.current.turn
    ) {
      seenTurnRef.current = { matchId: activeMatchId, turn: activeTurnNumber };
      clearPlayback();
      return;
    }

    const prevTurn = seenTurnRef.current.turn;
    if (activeTurnNumber <= prevTurn) return;
    seenTurnRef.current.turn = activeTurnNumber;

    const events: DurakReplayEvent[] = (activeView.recentActions ?? []).filter(
      (ev) => ev.turnNumber > prevTurn,
    );
    if (events.length === 0) {
      return;
    }

    const optimisticId = lastOptimisticCardRef.current;
    lastOptimisticCardRef.current = null;

    const hasBoutEnd = events.some((e) => e.kind === "bita" || e.kind === "take");
    const hasOppPlay = events.some(
      (e) =>
        (e.kind === "attack" || e.kind === "defend" || e.kind === "transfer") &&
        e.seat !== activeMySeat,
    );
    if (!hasBoutEnd && !hasOppPlay && events.length === 1) {
      // Single human card drop already landed smoothly at 0ms — no extra overlay needed!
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

    const isKa = locale === "ka";
    let boutClearedYet = false;

    for (let idx = 0; idx < events.length; idx++) {
      const ev = events[idx]!;
      const nextEv = events[idx + 1];
      const belongsToPriorBout = ev.boutNumber < activeBoutNumber;

      if (ev.kind === "attack" || ev.kind === "defend" || ev.kind === "transfer") {
        const isMyOptimisticCard =
          idx === 0 && ev.seat === activeMySeat && ev.card.id === optimisticId;
        const holdHands = belongsToPriorBout && !boutClearedYet;
        const evAttacker =
          ev.kind === "attack" || ev.kind === "transfer" ? ev.seat : ev.seat === "p1" ? "p2" : "p1";

        scheduleAt(offsetMs, () => {
          setPlaybackOverlay({
            table: ev.tableAfter,
            sweepTo: null,
            bannerText: null,
            holdHands,
            attackerSeat: evAttacker,
          });
        });

        const followedByEnd = nextEv && (nextEv.kind === "bita" || nextEv.kind === "take");
        if (isMyOptimisticCard) {
          offsetMs += followedByEnd ? 280 : 320;
        } else {
          offsetMs += followedByEnd ? 460 : 660;
        }
      } else if (ev.kind === "bita" || ev.kind === "take") {
        const isBita = ev.kind === "bita";
        const sweepTarget: "bita" | "me" | "opp" = isBita
          ? "bita"
          : ev.takerSeat === activeMySeat
            ? "me"
            : "opp";
        const bannerText = isBita
          ? isKa
            ? "✓ ბიტა — გაიჭრა!"
            : "✓ BITA — CUT!"
          : ev.takerSeat === activeMySeat
            ? isKa
              ? "📥 აიღე კარტები!"
              : "📥 YOU PICKED UP!"
            : isKa
              ? "📥 მეტოქემ აიღო!"
              : "📥 OPPONENT PICKED UP!";

        // Stage 1: Hold completed bout on table for 1.4s so players clearly see the final cut/take!
        scheduleAt(offsetMs, () => {
          setPlaybackOverlay({
            table: ev.tableSnapshot,
            sweepTo: null,
            bannerText,
            bannerTone: isBita ? "bita" : "take",
            holdHands: true,
          });
        });
        offsetMs += 1400;

        // Stage 2: Smoothly sweep all cards off the table (to Bita pile or Taker's hand)!
        scheduleAt(offsetMs, () => {
          setPlaybackOverlay({
            table: ev.tableSnapshot,
            sweepTo: sweepTarget,
            bannerText: null,
            holdHands: true,
          });
        });
        offsetMs += 460;

        // Stage 3: Clean empty table beat -> release held hands so fresh cards deal cleanly from Talon!
        scheduleAt(offsetMs, () => {
          setPlaybackOverlay({
            table: [],
            sweepTo: null,
            bannerText: null,
            holdHands: false,
          });
        });
        boutClearedYet = true;
        offsetMs += idx < events.length - 1 ? 620 : 280;
      }
    }

    scheduleAt(offsetMs, () => {
      setPlaybackOverlay(null);
    });
  }, [
    activeMatchId,
    activeTurnNumber,
    activeBoutNumber,
    activeStatus,
    activeMySeat,
    activeView,
    locale,
    clearPlayback,
  ]);

  useEffect(() => clearPlayback, [clearPlayback]);

  const openMatchRoom = (match: DurakMatchView) => {
    clearPlayback();
    setError(null);
    setActiveMatch(match);
    setCustomStakeDollars(String(match.wager / 100));
    router.replace(`/durak?match=${match.id}`, { scroll: false });
  };

  const leaveMatchRoom = () => {
    clearPlayback();
    exitFullscreen();
    setActiveMatch(null);
    setError(null);
    router.replace("/durak", { scroll: false });
    void loadSocialAndMatches();
    void loadLeaderboard();
  };

  const handlePlayVsBot = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await durakApi.createBotMatch(selectedBotProfile, selectedBotVariant);
      openMatchRoom(res.match);
      void loadSocialAndMatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start bot match");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyTag = async () => {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(user.username);
      setCopiedTag(true);
      window.setTimeout(() => setCopiedTag(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSendFriendRequest = async (username: string) => {
    setError(null);
    setBusy(true);
    try {
      const res = await friendsApi.sendRequest(username);
      flashNotice(
        res.autoAccepted
          ? `You and ${username} are now friends!`
          : `Friend request sent to ${username}`,
      );
      setSearchQuery("");
      setSearchResults([]);
      await loadSocialAndMatches();
      await refreshPendingCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send friend request");
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptFriend = async (friendshipId: string, username: string) => {
    setError(null);
    setBusy(true);
    try {
      await friendsApi.accept(friendshipId);
      flashNotice(`You and ${username} are now friends!`);
      await loadSocialAndMatches();
      await refreshPendingCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept request");
    } finally {
      setBusy(false);
    }
  };

  const handleDeclineOrRemoveFriend = async (friendshipId: string, isPending: boolean) => {
    setError(null);
    setBusy(true);
    try {
      if (isPending) {
        await friendsApi.decline(friendshipId);
      } else {
        await friendsApi.remove(friendshipId);
      }
      await loadSocialAndMatches();
      await refreshPendingCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  const handleChallengeFriend = async (
    friendUserId: string,
    wager = DEFAULT_DURAK_WAGER,
    variant: DurakVariant = "podkidnoy",
  ) => {
    setError(null);
    setBusy(true);
    try {
      const res = await durakApi.challenge(friendUserId, wager, variant);
      openMatchRoom(res.match);
      await loadSocialAndMatches();
      flashNotice(`Durak challenge sent (${formatMoney(wager)} default stake)!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not challenge friend");
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptInvite = async (matchId: string) => {
    setError(null);
    setBusy(true);
    try {
      const res = await durakApi.accept(matchId);
      openMatchRoom(res.match);
      await refreshPendingCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept invite");
    } finally {
      setBusy(false);
    }
  };

  const handleDeclineInvite = async (matchId: string) => {
    setError(null);
    setBusy(true);
    try {
      await durakApi.decline(matchId);
      if (activeMatch?.id === matchId) {
        leaveMatchRoom();
      }
      await loadSocialAndMatches();
      await refreshPendingCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not decline invite");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateConfig = async (payload: { wager?: number; variant?: DurakVariant }) => {
    if (!activeMatch || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await durakApi.setConfig(activeMatch.id, payload);
      setActiveMatch(res.match);
      setCustomStakeDollars(String(res.match.wager / 100));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update match settings");
    } finally {
      setBusy(false);
    }
  };

  const handleReady = async () => {
    if (!activeMatch || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await durakApi.ready(activeMatch.id);
      setActiveMatch(res.match);
      if (res.match.status === "playing") {
        void refreshUser();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not ready up");
    } finally {
      setBusy(false);
    }
  };

  const handleDurakAction = useCallback(
    async (action: DurakAction) => {
      if (!activeMatchIdRef.current) return;
      setError(null);
      setBusy(true);

      // Instant 0ms optimistic card drop so tapping or dragging feels zero-lag!
      let rollbackMatch: DurakMatchView | null = null;
      if (action.type === "attack" || action.type === "defend" || action.type === "transfer") {
        lastOptimisticCardRef.current = action.cardId;
        setActiveMatch((prev) => {
          if (!prev?.view) return prev;
          rollbackMatch = prev;
          const v = prev.view;
          const card = v.myHand.find((c) => c.id === action.cardId);
          if (!card) return prev;
          const nextHand = v.myHand.filter((c) => c.id !== action.cardId);
          const nextTable = v.table.map((p) => ({ ...p }));
          if (action.type === "attack" || action.type === "transfer") {
            nextTable.push({ attack: card, defense: null });
          } else if (action.type === "defend" && nextTable[action.attackIndex]) {
            nextTable[action.attackIndex] = {
              attack: nextTable[action.attackIndex]!.attack,
              defense: card,
            };
          }
          return {
            ...prev,
            view: {
              ...v,
              myHand: nextHand,
              table: nextTable,
              legalActions: {
                canAttackCardIds: [],
                canDefendPairs: [],
                canTransferCardIds: [],
                canPass: false,
                canTake: false,
              },
            },
          };
        });
      }

      try {
        const res = await durakApi.action(activeMatchIdRef.current, action);
        setActiveMatch((prev) => {
          if (
            prev &&
            prev.status === res.match.status &&
            prev.view?.turnNumber === res.match.view?.turnNumber &&
            prev.updatedAt === res.match.updatedAt
          ) {
            return prev;
          }
          return res.match;
        });
        if (res.match.status === "game_over") {
          void refreshUser();
          void loadLeaderboard();
        }
      } catch (err) {
        if (rollbackMatch) {
          setActiveMatch(rollbackMatch);
        }
        setError(err instanceof Error ? err.message : "Move rejected");
      } finally {
        setBusy(false);
      }
    },
    [refreshUser, loadLeaderboard],
  );

  const handleForfeit = async () => {
    if (!activeMatch || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await durakApi.forfeit(activeMatch.id);
      setActiveMatch(res.match);
      void refreshUser();
      void loadLeaderboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resign");
    } finally {
      setBusy(false);
    }
  };

  const handleRematch = async () => {
    if (!activeMatch || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await durakApi.rematch(activeMatch.id);
      if (res.match.status === "playing") {
        clearPlayback();
        seenTurnRef.current = {
          matchId: res.match.id,
          turn: res.match.view?.turnNumber ?? 0,
        };
        prevStableViewRef.current = res.match.view ?? null;
      }
      setActiveMatch(res.match);
      flashNotice(
        res.match.status === "negotiating"
          ? "Both players voted Retry — agree on stakes for the next game!"
          : res.match.status === "playing"
            ? "New rematch started!"
            : "Rematch requested — waiting for opponent...",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request rematch");
    } finally {
      setBusy(false);
    }
  };

  const handleFinishSeries = async () => {
    if (!activeMatch || busy) return;
    setError(null);
    setBusy(true);
    try {
      await durakApi.finish(activeMatch.id);
      flashNotice("Match series finished — ELO rankings updated!");
      leaveMatchRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finish match");
    } finally {
      setBusy(false);
    }
  };

  // =========================================================================
  // MATCH ROOM VIEW
  // =========================================================================
  if (activeMatch && user) {
    const isP1 = activeMatch.p1.userId === user.id;
    const me = isP1 ? activeMatch.p1 : activeMatch.p2;
    const opp = isP1 ? activeMatch.p2 : activeMatch.p1;
    const mySeat = isP1 ? "p1" : "p2";
    const view = activeMatch.view;
    const pot = activeMatch.wager * 2;

    const myTurnCanAct =
      activeMatch.status === "playing" &&
      view !== null &&
      !busy &&
      !playbackOverlay &&
      !pendingPlaybackStart &&
      (view.legalActions.canAttackCardIds.length > 0 ||
        view.legalActions.canDefendPairs.length > 0 ||
        view.legalActions.canTransferCardIds.length > 0 ||
        view.legalActions.canPass ||
        view.legalActions.canTake);

    const isDraw =
      activeMatch.status === "game_over" &&
      (view
        ? Boolean(view.isDraw)
        : activeMatch.winnerUserId === null && activeMatch.winReason !== "forfeit");
    const iWon =
      activeMatch.status === "game_over" &&
      !isDraw &&
      (view?.winnerSeat ? view.winnerSeat === mySeat : activeMatch.winnerUserId === user.id);

    const isLiveBoardFullscreen =
      isFullscreen && (activeMatch.status === "playing" || activeMatch.status === "game_over");

    return (
      <div
        className={
          isLiveBoardFullscreen
            ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col gap-2 overflow-hidden bg-[#060d14] p-2 sm:gap-3 sm:p-4"
            : "mx-auto max-w-7xl space-y-3.5 px-3 py-4 pb-20 sm:space-y-5 sm:px-6 sm:py-6 lg:pb-6"
        }
      >
        {/* Top Match Bar */}
        <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-[#0d1424] px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={leaveMatchRoom}
              className="min-h-[34px] shrink-0 cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white sm:px-3"
            >
              {t.pvp.arenaBack}
            </button>
            <GameIcon slug="durak" className="hidden h-8 w-8 shrink-0 sm:block" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="truncate text-xs font-black text-white sm:text-sm">
                  {t.durak.roomTitle}
                </h1>
                <span className="shrink-0 rounded-md bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-rose-300 sm:px-2 sm:text-[10px]">
                  {activeMatch.variant === "perevodnoy"
                    ? t.durak.perevodnoyTitle.split(" ")[0]
                    : t.durak.podkidnoyTitle.split(" ")[0]}
                </span>
              </div>
              <div className="truncate font-mono text-[10px] text-slate-400 sm:text-[11px]">
                <span className="font-bold text-white">
                  {activeMatch.p1.username} {activeMatch.p1.score}–{activeMatch.p2.score}{" "}
                  {activeMatch.p2.username}
                </span>
                {activeMatch.draws > 0 && (
                  <span className="text-slate-500"> ({activeMatch.draws}D)</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {(activeMatch.status === "playing" || activeMatch.status === "game_over") && (
              <FullscreenButton
                isFullscreen={isFullscreen}
                onToggle={toggleFullscreen}
                enterLabel={t.common.fullscreen}
                exitLabel={t.common.exitFullscreen}
                compact
              />
            )}
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-1 text-right sm:px-3 sm:py-1.5">
              <div className="text-[8px] font-bold uppercase tracking-widest text-emerald-300/80 sm:text-[9px]">
                {t.pvp.potNoRake}
              </div>
              <div className="font-mono text-xs font-black text-emerald-400 sm:text-sm">
                {formatMoney(pot)}
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="shrink-0 rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-2 text-xs font-semibold text-rose-200">
            {error}
          </div>
        )}
        {notice && (
          <div className="shrink-0 rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-4 py-2 text-xs font-semibold text-emerald-200">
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
              isLiveBoardFullscreen
                ? "flex min-h-0 flex-1 flex-col gap-2"
                : "min-w-0 space-y-3 sm:space-y-3.5"
            }
          >
            {/* Players Strip (Fixed single-line non-wrapping height so roles swapping NEVER jumps the board!) */}
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:gap-3">
              {[
                {
                  seat: activeMatch.p1,
                  isMe: isP1,
                  role: view?.attacker === "p1" ? "ATTACKER" : view ? "DEFENDER" : null,
                },
                {
                  seat: activeMatch.p2,
                  isMe: !isP1,
                  role: view?.attacker === "p2" ? "ATTACKER" : view ? "DEFENDER" : null,
                },
              ].map(({ seat, isMe, role }) => (
                <div
                  key={seat.userId}
                  className={`flex items-center justify-between gap-1.5 rounded-2xl border px-2.5 py-2 sm:px-4 sm:py-2.5 ${
                    role === "ATTACKER"
                      ? "border-amber-400/50 bg-amber-950/20"
                      : "border-slate-800 bg-[#0d1424]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full sm:h-2.5 sm:w-2.5 ${
                        seat.online ? "bg-emerald-400" : "bg-slate-600"
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-nowrap items-center gap-1 sm:gap-1.5">
                        <span className="truncate text-xs font-black text-white sm:text-sm">
                          {seat.username}
                        </span>
                        {isMe && (
                          <span className="hidden shrink-0 rounded bg-emerald-500/20 px-1 py-0.5 text-[8px] font-black text-emerald-300 sm:inline sm:px-1.5 sm:text-[9px]">
                            {t.common.you}
                          </span>
                        )}
                        {role && (
                          <span
                            className={`shrink-0 whitespace-nowrap rounded px-1 py-0.5 text-[8px] font-black uppercase sm:px-1.5 sm:text-[9px] ${
                              role === "ATTACKER"
                                ? "bg-amber-400/20 text-amber-300"
                                : "bg-sky-400/20 text-sky-300"
                            }`}
                          >
                            {role === "ATTACKER" ? t.durak.attacker : t.durak.defender}
                          </span>
                        )}
                      </div>
                      <div className="truncate font-mono text-[10px] text-slate-400 sm:text-[11px]">
                        {seat.elo} {t.pvp.elo} • {seat.score}W
                      </div>
                    </div>
                  </div>

                  {activeMatch.status === "negotiating" && (
                    <span
                      className={`self-start rounded-lg px-2 py-0.5 text-[10px] font-black sm:self-auto sm:px-2.5 sm:py-1 sm:text-[11px] ${
                        seat.ready
                          ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {seat.ready ? t.pvp.readyBadge : t.pvp.waitingBadge}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* PHASE 1: PENDING INVITE */}
            {activeMatch.status === "pending_invite" && (
              <div className="rounded-3xl border border-rose-500/30 bg-[#0d1424] p-8 text-center">
                <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/15">
                  <GameIcon slug="durak" className="h-12 w-12" />
                </div>
                {isP1 ? (
                  <>
                    <h2 className="text-xl font-black text-white">
                      {formatTemplate(t.durak.waitingAccept, { name: opp.username })}
                    </h2>
                    <p className="mt-2 text-xs text-slate-400">
                      {t.toast.proposedStake}{" "}
                      <span className="font-mono font-bold text-emerald-400">
                        {formatMoney(activeMatch.wager)}
                      </span>{" "}
                      •{" "}
                      <span className="font-bold text-rose-300">
                        {activeMatch.variant === "perevodnoy"
                          ? t.durak.perevodnoyTitle
                          : t.durak.podkidnoyTitle}
                      </span>
                    </p>
                    <div className="mx-auto mt-5 flex max-w-xl flex-col items-center gap-3">
                      {opp.userId === "open" && (
                        <WaitingShareLinkBar game="durak" matchId={activeMatch.id} />
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeclineInvite(activeMatch.id)}
                        className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
                      >
                        {t.pvp.cancelChallenge}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="text-xl font-black text-white">
                      {formatTemplate(t.durak.challengedYouTitle, { name: opp.username })}
                    </h2>
                    <p className="mt-2 text-xs text-slate-300">
                      {t.toast.proposedStake}{" "}
                      <span className="font-mono font-bold text-emerald-400">
                        {formatMoney(activeMatch.wager)}
                      </span>{" "}
                      •{" "}
                      <span className="font-bold text-rose-300">
                        {activeMatch.variant === "perevodnoy"
                          ? t.durak.perevodnoyTitle
                          : t.durak.podkidnoyTitle}
                      </span>
                    </p>
                    <div className="mt-5 flex justify-center gap-3">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAcceptInvite(activeMatch.id)}
                        className="cursor-pointer rounded-xl bg-rose-500 px-6 py-2.5 text-xs font-black text-white shadow-lg hover:bg-rose-400"
                      >
                        {t.pvp.acceptEnterRoom}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeclineInvite(activeMatch.id)}
                        className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800"
                      >
                        {t.common.decline}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* PHASE 2: STAKE & RULES NEGOTIATION */}
            {activeMatch.status === "negotiating" && (
              <div className="rounded-3xl border border-rose-500/30 bg-gradient-to-br from-[#161020] via-[#0d1424] to-[#0a1b1b] p-5 shadow-2xl sm:p-8">
                <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-5 sm:flex-row sm:items-center">
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-widest text-rose-400">
                      {t.durak.stepAgree}
                    </div>
                    <h2 className="mt-1 text-xl font-black text-white sm:text-2xl">
                      {t.durak.setStakeTitle}
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">{t.durak.setStakeSub}</p>
                  </div>
                  <div className="rounded-2xl border border-emerald-500/30 bg-slate-950/80 px-5 py-3 text-center">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {t.pvp.winnerTakesAll}
                    </div>
                    <div className="font-mono text-2xl font-black text-emerald-400">
                      {formatMoney(pot)}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {formatMoney(activeMatch.wager)} {t.pvp.eachZeroRake}
                    </div>
                  </div>
                </div>

                {/* Variant Selector */}
                <div className="mt-5">
                  <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {t.durak.rulesVariant}
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {(
                      [
                        {
                          id: "podkidnoy",
                          title: t.durak.podkidnoyTitle,
                          desc: t.durak.podkidnoyDesc,
                        },
                        {
                          id: "perevodnoy",
                          title: t.durak.perevodnoyTitle,
                          desc: t.durak.perevodnoyDesc,
                        },
                      ] as const
                    ).map((opt) => {
                      const selected = activeMatch.variant === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUpdateConfig({ variant: opt.id })}
                          className={`cursor-pointer rounded-2xl border p-3.5 text-left transition ${
                            selected
                              ? "border-rose-400 bg-rose-500/15 shadow-lg shadow-rose-500/10"
                              : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-white">{opt.title}</span>
                            {selected && (
                              <span className="rounded bg-rose-500 px-1.5 py-0.5 text-[9px] font-black text-white">
                                {t.durak.activeBadge}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-400">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Stake Presets + Custom Input */}
                <div className="mt-5 space-y-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {t.pvp.stakePerPlayer}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {STAKE_PRESETS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        disabled={busy}
                        onClick={() => void handleUpdateConfig({ wager: amt })}
                        className={`cursor-pointer rounded-xl px-4 py-2 font-mono text-xs font-black transition ${
                          activeMatch.wager === amt
                            ? "bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/20"
                            : "border border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400/50"
                        }`}
                      >
                        {formatMoney(amt)}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <div className="flex items-center overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
                      <span className="px-3 font-mono text-xs font-bold text-slate-400">$</span>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        step={1}
                        value={customStakeDollars}
                        onChange={(e) => setCustomStakeDollars(e.target.value)}
                        className="w-28 bg-transparent py-2 pr-3 font-mono text-base font-bold text-white outline-none sm:text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const cents = Math.round(Number(customStakeDollars) * 100);
                        if (Number.isFinite(cents) && cents >= 100) {
                          void handleUpdateConfig({ wager: cents });
                        }
                      }}
                      className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-700"
                    >
                      {t.pvp.proposeAmount}
                    </button>
                    <span className="text-[11px] text-slate-400">
                      {t.pvp.yourBalance}{" "}
                      <span className="font-mono font-bold text-emerald-400">
                        {formatMoney(balance)}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Ready / Cancel Footer */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleFinishSeries()}
                    className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    {t.pvp.leaveFinish}
                  </button>

                  <button
                    type="button"
                    disabled={busy || me.ready}
                    onClick={() => void handleReady()}
                    className={`cursor-pointer rounded-xl px-6 py-3 text-sm font-black shadow-lg transition ${
                      me.ready
                        ? "bg-emerald-900/60 text-emerald-300 ring-1 ring-emerald-500/40"
                        : "bg-emerald-500 text-slate-950 shadow-emerald-500/25 hover:bg-emerald-400"
                    }`}
                  >
                    {me.ready
                      ? `${t.pvp.readyWaiting} ${opp.username}...`
                      : `${t.pvp.agreeReadyPrefix} ${formatMoney(activeMatch.wager)} ${t.pvp.agreeReadySuffix}`}
                  </button>
                </div>
              </div>
            )}

            {/* PHASE 3 & 4: LIVE DURAK TABLE + GAME OVER OVERLAY (ZERO VERTICAL JUMP!) */}
            {(activeMatch.status === "playing" || activeMatch.status === "game_over") && view && (
              <div
                className={
                  isLiveBoardFullscreen
                    ? "relative flex min-h-0 flex-1 flex-col gap-2"
                    : "relative space-y-3"
                }
              >
                {/* PixiJS 60fps Durak Card Table — NEVER shifts vertically when phases change! */}
                <div className={isLiveBoardFullscreen ? "relative min-h-0 flex-1" : "relative"}>
                  <DurakBoardCanvas
                    view={
                      pendingPlaybackStart && prevStableViewRef.current
                        ? prevStableViewRef.current
                        : view
                    }
                    canAct={myTurnCanAct}
                    locale={locale}
                    muted={muted}
                    fullscreen={isLiveBoardFullscreen}
                    playback={playbackOverlay}
                    onAction={(act) => void handleDurakAction(act)}
                  />

                  {/* Post-Game Retry / Finish Overlay (waits until final round playback finishes!) */}
                  {activeMatch.status === "game_over" &&
                    !playbackOverlay &&
                    !pendingPlaybackStart && (
                      <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-slate-950/80 p-4 backdrop-blur-sm">
                        <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-[#0d1424] p-6 text-center shadow-2xl">
                          <div className="text-xs font-black uppercase tracking-widest text-amber-400">
                            GAME #{activeMatch.gamesPlayed} COMPLETE •{" "}
                            {activeMatch.winReason === "forfeit"
                              ? t.pvp.resign.toUpperCase()
                              : (activeMatch.winReason ?? "emptied").toUpperCase()}
                          </div>
                          <h2
                            className={`mt-2 text-3xl font-black ${
                              isDraw ? "text-sky-300" : iWon ? "text-emerald-400" : "text-rose-400"
                            }`}
                          >
                            {isDraw ? t.durak.draw : iWon ? t.durak.victory : t.durak.durakLost}
                          </h2>
                          {!activeMatch.isBotMatch && (
                            <p className="mt-1.5 text-xs text-slate-300">
                              {isDraw
                                ? formatTemplate(t.durak.drawDesc, {
                                    stake: formatMoney(activeMatch.wager),
                                  })
                                : iWon
                                  ? formatTemplate(t.durak.winDesc, {
                                      pot: formatMoney(pot),
                                      profit: formatMoney(activeMatch.wager),
                                    })
                                  : formatTemplate(t.durak.lossDesc, {
                                      name: opp.username,
                                      pot: formatMoney(pot),
                                    })}
                            </p>
                          )}

                          <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3 font-mono text-sm font-black text-white">
                            {activeMatch.p1.username} {activeMatch.p1.score} –{" "}
                            {activeMatch.p2.score} {activeMatch.p2.username}
                          </div>

                          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                            <button
                              type="button"
                              disabled={busy || me.rematch}
                              onClick={() => void handleRematch()}
                              className="flex-1 cursor-pointer rounded-xl bg-emerald-500 px-4 py-3 text-xs font-black text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:opacity-60"
                            >
                              {me.rematch
                                ? `${t.pvp.readyWaiting} ${opp.username}...`
                                : activeMatch.isBotMatch
                                  ? t.pvp.retryRematch
                                  : opp.rematch
                                    ? t.pvp.acceptRetry
                                    : t.pvp.retryRematch}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleFinishSeries()}
                              className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-bold text-slate-200 transition hover:bg-slate-800"
                            >
                              {t.pvp.finishMatch}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                </div>

                {/* Live Action Controls & Event Ticker (Fixed-height dock -> 0px layout shift & full mobile status readability!) */}
                <div
                  className={`flex shrink-0 flex-col justify-center gap-1.5 overflow-hidden rounded-2xl border px-3 transition-colors sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between sm:gap-2 sm:px-4 ${
                    isLiveBoardFullscreen
                      ? "h-[82px] py-1.5 sm:h-[60px]"
                      : "h-[88px] py-2 sm:h-[64px]"
                  } ${
                    activeMatch.status === "playing" && view.legalActions.canPass
                      ? "border-emerald-400/60 bg-emerald-950/45 shadow-lg shadow-emerald-500/10"
                      : activeMatch.status === "playing" && view.legalActions.canTake
                        ? "border-amber-400/50 bg-amber-950/30"
                        : "border-slate-800 bg-[#0d1424]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded-lg border border-amber-500/30 bg-amber-950/40 px-2 py-0.5 font-mono text-[11px] font-black text-amber-300 sm:py-1 sm:text-xs">
                      {t.durak.trump} {SUIT_SYMBOL[view.trumpSuit]}
                    </span>
                    <span className="truncate text-xs font-semibold text-slate-200">
                      {activeMatch.status === "playing" &&
                      view.phase === "taking" &&
                      view.legalActions.canPass
                        ? formatTemplate(t.durak.takingBannerAttacker, { name: opp.username })
                        : activeMatch.status === "playing" &&
                            view.phase === "bout" &&
                            view.legalActions.canPass
                          ? formatTemplate(t.durak.bitaBannerAttacker, { name: opp.username })
                          : view.lastEvent}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center justify-end gap-2">
                    {activeMatch.status === "playing" && view.legalActions.canPass && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDurakAction({ type: "pass" })}
                        className="min-h-[34px] cursor-pointer rounded-xl bg-emerald-400 px-3.5 py-1.5 text-xs font-black text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-300 active:scale-[0.98] disabled:opacity-50 sm:min-h-[40px] sm:py-2"
                      >
                        {view.phase === "taking" ? t.durak.doneThrowingIn : t.durak.endBoutBita}
                      </button>
                    )}

                    {activeMatch.status === "playing" && view.legalActions.canTake && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDurakAction({ type: "take" })}
                        className="min-h-[34px] cursor-pointer rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-black text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300 active:scale-[0.98] disabled:opacity-50 sm:min-h-[40px] sm:py-2"
                      >
                        {t.durak.takeCards}
                      </button>
                    )}

                    {activeMatch.status === "playing" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleForfeit()}
                        className="min-h-[34px] cursor-pointer rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-1.5 text-xs font-bold text-rose-300 transition hover:bg-rose-900/50 sm:min-h-[40px] sm:py-2"
                      >
                        {t.pvp.resign}
                      </button>
                    )}
                  </div>
                </div>

                {/* Subtle quick rules bar (hidden in fullscreen to maximize table area) */}
                {!isLiveBoardFullscreen && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/70 bg-slate-950/60 px-3.5 py-2 text-[11px] text-slate-400 sm:px-4">
                    <span>
                      <strong className="text-slate-200">{t.durak.tipLabel}</strong>{" "}
                      {view.attacker === mySeat ? t.durak.tipAttack : t.durak.tipDefend}
                    </span>
                    <span className="font-mono text-slate-500">
                      {view.deckCount} {t.durak.talon} • {view.discardCount} {t.durak.bita}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Match Chat Room (only for human vs human PvP outside fullscreen) */}
          {!activeMatch.isBotMatch && !isLiveBoardFullscreen && (
            <MatchChat
              game="durak"
              matchId={activeMatch.id}
              opponentUsername={opp.username}
              opponentOnline={opp.online}
              accent="rose"
            />
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // ARENA LOBBY VIEW (PLAY & CHALLENGES | FRIENDS | ELO LEADERBOARD)
  // =========================================================================
  const incomingChallenges = matches.filter(
    (m) => m.status === "pending_invite" && m.p2.userId === user?.id,
  );
  const activeRooms = matches.filter((m) =>
    ["pending_invite", "negotiating", "playing", "game_over"].includes(m.status),
  );
  const pastMatches = matches.filter((m) =>
    ["finished", "declined", "cancelled"].includes(m.status),
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:space-y-6 sm:px-6 sm:py-7">
      <GameNavigatorBar mode="pvp" currentSlug="durak" />

      {/* Arena Header */}
      <section className="relative overflow-hidden rounded-3xl border border-rose-500/35 bg-gradient-to-br from-[#230c17] via-[#10182b] to-[#0a1d19] p-6 shadow-2xl sm:p-8">
        <div className="nv-aurora pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-rose-500/20 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <div className="nv-float flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-rose-400/35 bg-slate-950/80 p-1.5 shadow-lg">
              <GameIcon slug="durak" className="h-14 w-14" />
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-widest text-rose-400">
                {t.durak.eyebrow}
              </div>
              <h1 className="mt-0.5 text-2xl font-black tracking-tight text-white sm:text-3xl">
                {t.durak.title}
              </h1>
              <p className="mt-1 max-w-xl text-xs text-slate-300 sm:text-sm">{t.durak.subtitle}</p>
            </div>
          </div>

          {user ? (
            <button
              type="button"
              onClick={() => void handleCopyTag()}
              className="cursor-pointer rounded-2xl border border-slate-700/80 bg-slate-950/75 px-4 py-3 text-left transition hover:border-rose-400/50"
            >
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                {copiedTag ? t.pvp.copiedFriendTag : t.pvp.copyFriendTag}
              </div>
              <div className="mt-0.5 font-mono text-sm font-black text-emerald-400">
                {user.username}
              </div>
            </button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void loginAsGuest()}
                className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
              >
                {t.common.instantPlay}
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
        <div className="relative mt-6 flex flex-wrap gap-2">
          {(
            [
              {
                id: "play",
                label: t.pvp.tabPlay,
                badge: incomingChallenges.length,
              },
              {
                id: "friends",
                label: `${t.pvp.tabFriends} (${friends.length})`,
                badge: incomingFriends.length,
              },
              {
                id: "leaderboard",
                label: t.pvp.tabLeaderboard,
                badge: 0,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                router.replace(item.id === "play" ? "/durak" : `/durak?tab=${item.id}`, {
                  scroll: false,
                });
              }}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
                tab === item.id
                  ? "bg-rose-500 text-white shadow-lg shadow-rose-500/20"
                  : "border border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:text-white"
              }`}
            >
              <span>{item.label}</span>
              {item.badge > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[10px] font-black text-slate-950">
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-2.5 text-xs font-semibold text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-4 py-2.5 text-xs font-semibold text-emerald-200">
          {notice}
        </div>
      )}

      {/* TAB 1: PLAY & CHALLENGES */}
      {tab === "play" && (
        <div className="space-y-6">
          <QuickPlayLinkCard fixedGame="durak" compact />

          {!user ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-8 text-center">
              <h2 className="text-lg font-black text-white">{t.durak.signInTitle}</h2>
              <p className="mt-1 text-xs text-slate-400">{t.durak.signInSub}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void loginAsGuest()}
                  className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
                >
                  {t.common.instantPlay}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  {t.common.signInRegister}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Incoming Invites */}
              {incomingChallenges.length > 0 && (
                <div className="space-y-2.5">
                  <h2 className="text-xs font-black uppercase tracking-widest text-rose-400">
                    {t.durak.incomingChallenges} ({incomingChallenges.length})
                  </h2>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {incomingChallenges.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-500/40 bg-rose-950/20 p-4"
                      >
                        <div>
                          <div className="text-sm font-black text-white">
                            {m.p1.username} {t.toast.challengedYou}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-300">
                            {t.toast.proposedStake}{" "}
                            <span className="font-mono font-bold text-emerald-400">
                              {formatMoney(m.wager)}
                            </span>{" "}
                            •{" "}
                            {m.variant === "perevodnoy"
                              ? t.durak.perevodnoyTitle.split(" ")[0]
                              : t.durak.podkidnoyTitle.split(" ")[0]}
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleAcceptInvite(m.id)}
                            className="cursor-pointer rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-black text-white hover:bg-rose-400"
                          >
                            {t.pvp.acceptEnterRoom}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeclineInvite(m.id)}
                            className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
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
                <div className="space-y-2.5">
                  <h2 className="text-xs font-black uppercase tracking-widest text-emerald-400">
                    {t.pvp.activeRooms} ({activeRooms.length})
                  </h2>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {activeRooms.map((m) => {
                      const opp = m.p1.userId === user.id ? m.p2 : m.p1;
                      return (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-[#0d1424] p-4"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  opp.online ? "bg-emerald-400" : "bg-slate-600"
                                }`}
                              />
                              <span className="text-sm font-black text-white">
                                vs {opp.username}
                              </span>
                              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-300">
                                {m.status.replace("_", " ")}
                              </span>
                            </div>
                            <div className="mt-1 font-mono text-xs text-slate-400">
                              {formatMoney(m.wager)} • {m.variant} • {m.p1.score}–{m.p2.score}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openMatchRoom(m)}
                            className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400"
                          >
                            {t.pvp.openTable}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Instant Practice vs NPC Bot (Beginner, Professional, Guru or Random!) */}
              <div className="space-y-3 rounded-2xl border border-rose-500/30 bg-gradient-to-br from-[#1b0f1b] via-[#101627] to-[#0c1a1d] p-5 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-black text-white">{t.durak.npcSectionTitle}</h2>
                    <p className="text-xs text-slate-400">{t.durak.npcSectionSub}</p>
                  </div>
                  <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 font-mono text-[11px] font-black text-emerald-300">
                    {t.durak.practiceFreeBadge}
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {/* NPC Tier Selector */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "random", label: t.durak.npcRandom, desc: t.durak.npcRandomDesc },
                          {
                            id: "beginner",
                            label: t.durak.npcBeginner,
                            desc: t.durak.npcBeginnerDesc,
                          },
                          {
                            id: "professional",
                            label: t.durak.npcProfessional,
                            desc: t.durak.npcProfessionalDesc,
                          },
                          { id: "guru", label: t.durak.npcGuru, desc: t.durak.npcGuruDesc },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSelectedBotProfile(opt.id)}
                          className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                            selectedBotProfile === opt.id
                              ? "border-rose-400 bg-rose-500/25 text-white"
                              : "border-slate-700 bg-slate-900 text-slate-300 hover:border-rose-400/50"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {selectedBotProfile === "random"
                        ? t.durak.npcRandomDesc
                        : selectedBotProfile === "beginner"
                          ? t.durak.npcBeginnerDesc
                          : selectedBotProfile === "professional"
                            ? t.durak.npcProfessionalDesc
                            : t.durak.npcGuruDesc}
                    </p>
                  </div>

                  {/* Variant + Start CTA */}
                  <div className="flex flex-col justify-between gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      {(["podkidnoy", "perevodnoy"] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setSelectedBotVariant(v)}
                          className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-bold transition ${
                            selectedBotVariant === v
                              ? "border-amber-400 bg-amber-500/20 text-amber-200"
                              : "border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                          }`}
                        >
                          {v === "podkidnoy"
                            ? t.durak.podkidnoyTitle.split(" ")[0]
                            : t.durak.perevodnoyTitle.split(" ")[0]}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePlayVsBot()}
                      className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-rose-500 via-fuchsia-500 to-amber-400 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-rose-500/20 transition hover:brightness-110 disabled:opacity-50"
                    >
                      {t.durak.playVsBotBtn}
                    </button>
                  </div>
                </div>
              </div>

              {/* Quick Challenge Friends List */}
              <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-black text-white">
                      {t.durak.challengeFriendTitle}
                    </h2>
                    <p className="text-xs text-slate-400">{t.durak.challengeFriendSub}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("friends")}
                    className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800"
                  >
                    {t.pvp.addFriendsBtn}
                  </button>
                </div>

                {friends.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center text-xs text-slate-400">
                    {t.pvp.noFriendsCtaPrefix}{" "}
                    <button
                      type="button"
                      onClick={() => setTab("friends")}
                      className="cursor-pointer font-bold text-rose-400 underline"
                    >
                      {t.pvp.noFriendsCtaLink}
                    </button>{" "}
                    {t.pvp.noFriendsCtaSuffix}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {friends.map((f) => (
                      <div
                        key={f.friendshipId}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              f.online ? "bg-emerald-400" : "bg-slate-600"
                            }`}
                          />
                          <div>
                            <div className="text-sm font-bold text-white">{f.username}</div>
                            <div className="text-[11px] text-slate-400">
                              {f.online ? t.common.onlineNow : t.common.offline}
                            </div>
                          </div>
                        </div>

                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleChallengeFriend(f.userId, DEFAULT_DURAK_WAGER, "podkidnoy")
                            }
                            className="cursor-pointer rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-black text-white shadow hover:bg-rose-400 disabled:opacity-50"
                          >
                            {t.pvp.challenge50}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Past Matches */}
              {pastMatches.length > 0 && (
                <div className="space-y-2">
                  <h2 className="text-xs font-black uppercase tracking-widest text-slate-500">
                    {t.pvp.recentSeries}
                  </h2>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {pastMatches.slice(0, 6).map((m) => {
                      const opp = m.p1.userId === user.id ? m.p2 : m.p1;
                      return (
                        <div
                          key={m.id}
                          className="flex items-center justify-between rounded-xl border border-slate-800/70 bg-slate-950/50 px-4 py-2.5 text-xs"
                        >
                          <span className="font-semibold text-slate-300">
                            vs {opp.username} ({m.p1.score}–{m.p2.score})
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {formatMoney(m.wager)} • {m.status}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 2: FRIENDS */}
      {tab === "friends" && (
        <div className="space-y-6">
          {!user ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-8 text-center text-sm text-slate-300">
              {t.durak.signInTitle}
            </div>
          ) : (
            <>
              {/* Search Players */}
              <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                <h2 className="text-sm font-black text-white">{t.pvp.findAddFriends}</h2>
                <p className="mt-0.5 text-xs text-slate-400">{t.pvp.findFriendsSub}</p>
                <div className="mt-3 flex gap-2">
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.pvp.searchUserPlaceholder}
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-base text-white outline-none focus:border-rose-500 sm:text-xs"
                  />
                </div>

                {searching && (
                  <div className="mt-3 text-xs text-slate-400">{t.pvp.searchingPlayers}</div>
                )}

                {searchResults.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {searchResults.map((p) => (
                      <div
                        key={p.userId}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-2.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              p.online ? "bg-emerald-400" : "bg-slate-600"
                            }`}
                          />
                          <span className="text-xs font-bold text-white">{p.username}</span>
                        </div>
                        {p.relation === "friends" ? (
                          <span className="text-[11px] font-bold text-emerald-400">
                            {t.pvp.alreadyFriends}
                          </span>
                        ) : p.relation === "outgoing" ? (
                          <span className="text-[11px] font-bold text-amber-300">
                            {t.pvp.requestSent}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSendFriendRequest(p.username)}
                            className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
                          >
                            {p.relation === "incoming" ? t.pvp.acceptFriend : t.pvp.addFriend}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Incoming Friend Requests */}
              {incomingFriends.length > 0 && (
                <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-5">
                  <h2 className="text-xs font-black uppercase tracking-widest text-emerald-300">
                    {t.pvp.incomingFriendReqs} ({incomingFriends.length})
                  </h2>
                  <div className="mt-3 space-y-2">
                    {incomingFriends.map((f) => (
                      <div
                        key={f.friendshipId}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3"
                      >
                        <span className="text-sm font-bold text-white">{f.username}</span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleAcceptFriend(f.friendshipId, f.username)}
                            className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
                          >
                            {t.common.accept}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeclineOrRemoveFriend(f.friendshipId, true)}
                            className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300"
                          >
                            {t.common.decline}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sent Friend Requests */}
              {outgoingFriends.length > 0 && (
                <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                  <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">
                    {t.pvp.sentRequests} ({outgoingFriends.length})
                  </h2>
                  <div className="mt-3 space-y-2">
                    {outgoingFriends.map((f) => (
                      <div
                        key={f.friendshipId}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5"
                      >
                        <span className="text-xs font-bold text-slate-200">{f.username}</span>
                        <span className="text-[11px] text-amber-300">
                          {t.pvp.pendingAcceptance}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Friends List */}
              <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">
                  {t.pvp.yourFriends} ({friends.length})
                </h2>
                {friends.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-400">{t.pvp.noFriendsYet}</p>
                ) : (
                  <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                    {friends.map((f) => (
                      <div
                        key={f.friendshipId}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              f.online ? "bg-emerald-400" : "bg-slate-600"
                            }`}
                          />
                          <span className="text-sm font-bold text-white">{f.username}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleChallengeFriend(f.userId)}
                            className="cursor-pointer rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-black text-white hover:bg-rose-400"
                          >
                            {t.pvp.challenge50}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeclineOrRemoveFriend(f.friendshipId, false)}
                            className="cursor-pointer rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 hover:text-rose-300"
                          >
                            {t.common.remove}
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

      {/* TAB 3: ELO LEADERBOARD */}
      {tab === "leaderboard" && (
        <div className="space-y-6">
          {/* Top-3 Podium */}
          {leaderboard.length > 0 && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {leaderboard.slice(0, 3).map((entry, idx) => {
                const medals = ["🥇", "🥈", "🥉"];
                const borderColors = [
                  "border-amber-400/50 bg-gradient-to-b from-amber-950/30 to-[#0d1424]",
                  "border-slate-500/40 bg-gradient-to-b from-slate-800/30 to-[#0d1424]",
                  "border-orange-500/40 bg-gradient-to-b from-orange-950/30 to-[#0d1424]",
                ];
                return (
                  <div
                    key={entry.userId}
                    className={`rounded-2xl border p-5 text-center ${borderColors[idx]}`}
                  >
                    <div className="text-2xl">{medals[idx]}</div>
                    <div className="mt-1 flex items-center justify-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          entry.online ? "bg-emerald-400" : "bg-slate-600"
                        }`}
                      />
                      <span className="text-sm font-black text-white">{entry.username}</span>
                    </div>
                    <div className="mt-1 font-mono text-2xl font-black text-amber-400">
                      {entry.elo} ELO
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-400">
                      {entry.wins}W – {entry.losses}L{entry.draws > 0 ? ` – ${entry.draws}D` : ""} (
                      {entry.winRate}%) •{" "}
                      <span className={entry.netProfit >= 0 ? "text-emerald-400" : "text-rose-400"}>
                        {entry.netProfit >= 0 ? "+" : ""}
                        {formatMoney(entry.netProfit)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Rankings Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1424]">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <h2 className="text-xs font-black uppercase tracking-widest text-white">
                {t.durak.rankingsTitle}
              </h2>
              <button
                type="button"
                onClick={() => void loadLeaderboard()}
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
                      <th className="px-5 py-3">{t.pvp.rank}</th>
                      <th className="px-5 py-3">{t.pvp.player}</th>
                      <th className="px-5 py-3 text-right">{t.pvp.elo}</th>
                      <th className="px-5 py-3 text-right">{t.pvp.recordDraws}</th>
                      <th className="px-5 py-3 text-right">{t.pvp.winPct}</th>
                      <th className="px-5 py-3 text-right">{t.pvp.streak}</th>
                      <th className="px-5 py-3 text-right">{t.pvp.netProfit}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {leaderboard.map((row) => {
                      const isMe = row.userId === user?.id;
                      return (
                        <tr
                          key={row.userId}
                          className={isMe ? "bg-emerald-950/25" : "hover:bg-slate-900/50"}
                        >
                          <td className="px-5 py-3 font-mono font-black text-amber-400">
                            #{row.rank}
                          </td>
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  row.online ? "bg-emerald-400" : "bg-slate-600"
                                }`}
                              />
                              <span className="font-bold text-white">{row.username}</span>
                              {isMe && (
                                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-black text-emerald-300">
                                  {t.common.you}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-3 text-right font-mono font-black text-amber-300">
                            {row.elo}
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-slate-300">
                            {row.wins} – {row.losses}
                            {row.draws > 0 ? ` – ${row.draws}` : ""}
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-cyan-300">
                            {row.winRate}%
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-slate-300">
                            {row.winStreak > 0 ? `🔥 ${row.winStreak}` : "—"}
                          </td>
                          <td
                            className={`px-5 py-3 text-right font-mono font-bold ${
                              row.netProfit >= 0 ? "text-emerald-400" : "text-rose-400"
                            }`}
                          >
                            {row.netProfit >= 0 ? "+" : ""}
                            {formatMoney(row.netProfit)}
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

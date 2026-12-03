"use client";

import {
  type FriendProfile,
  type JokerLeaderboardEntry,
  type JokerMatchView,
  type SearchPlayerProfile,
  friendsApi,
  jokerApi,
} from "@/lib/apiTransport";
import { formatTemplate, useI18n } from "@/lib/i18n";
import {
  DEFAULT_JOKER_WAGER,
  JOKER_SUITS,
  JOKER_SUIT_SYMBOL,
  type JokerBotProfile,
  type JokerCard,
  type JokerDoublePassBonus,
  type JokerHandRow,
  type JokerPlayMode,
  type JokerPlayerView,
  type JokerPulkaSummary,
  type JokerReplayEvent,
  type JokerSuit,
  type JokerTeamMode,
  type JokerVariant,
  type KhishtiMode,
  getJokerBotProfileInfo,
} from "@casino/game-joker/logic";
import type { JokerPlaybackOverlay } from "@casino/game-joker/renderer";
import { type MinorUnits, formatMoney } from "@casino/game-sdk";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";
import { GameNavigatorBar } from "./GameNavigatorBar";
import { JokerBoardCanvas } from "./JokerBoardCanvas";
import { JokerScoreSheet } from "./JokerScoreSheet";
import { MatchChat } from "./MatchChat";
import { QuickPlayLinkCard, WaitingShareLinkBar } from "./QuickPlayLinkCard";
import { FullscreenButton, useFullscreenMode } from "./useFullscreenMode";

type ArenaTab = "arena" | "friends" | "leaderboard";

const STAKE_PRESETS: MinorUnits[] = [1_000, 2_500, 5_000, 10_000, 25_000, 50_000];

const SUIT_COLOR_CLASS: Record<JokerSuit, string> = {
  spades: "text-slate-100",
  clubs: "text-slate-100",
  hearts: "text-rose-400",
  diamonds: "text-rose-400",
};

export function JokerArena() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { locale, t } = useI18n();
  const {
    user,
    balance,
    muted,
    setAuthModalOpen,
    loginAsGuest,
    subscribeRealtime,
    refreshPendingCounts,
    refreshUser,
  } = useCasino();

  const [tab, setTab] = useState<ArenaTab>("arena");
  const [matches, setMatches] = useState<JokerMatchView[]>([]);
  const [activeMatch, setActiveMatch] = useState<JokerMatchView | null>(null);
  const [leaderboard, setLeaderboard] = useState<JokerLeaderboardEntry[]>([]);

  // Friends state
  const [friends, setFriends] = useState<FriendProfile[]>([]);
  const [incomingReqs, setIncomingReqs] = useState<FriendProfile[]>([]);
  const [outgoingReqs, setOutgoingReqs] = useState<FriendProfile[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchPlayerProfile[]>([]);
  const [searching, setSearching] = useState(false);

  // Table creation form state
  const [createVariant, setCreateVariant] = useState<JokerVariant>("standard");
  const [createTeamMode, setCreateTeamMode] = useState<JokerTeamMode>("solo");
  const [createDoublePassBonus, setCreateDoublePassBonus] = useState<JokerDoublePassBonus>(100);
  const [createKhishti, setCreateKhishti] = useState<KhishtiMode>("fixed");
  const [createWager, setCreateWager] = useState<MinorUnits>(DEFAULT_JOKER_WAGER);
  const [createBotProfile, setCreateBotProfile] = useState<JokerBotProfile | "random">("random");
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [autoFillBots, setAutoFillBots] = useState(true);
  const [customStakeInput, setCustomStakeInput] = useState("50");
  const [showAdvancedRules, setShowAdvancedRules] = useState(false);
  const [copiedTag, setCopiedTag] = useState(false);

  const npcOptions: ReadonlyArray<{
    id: JokerBotProfile | "random";
    label: string;
    desc: string;
  }> = useMemo(
    () => [
      { id: "random", label: t.joker.npcRandom, desc: t.joker.npcRandomDesc },
      { id: "beginner", label: t.joker.npcBeginner, desc: t.joker.npcBeginnerDesc },
      { id: "intermediate", label: t.joker.npcIntermediate, desc: t.joker.npcIntermediateDesc },
      { id: "master", label: t.joker.npcMaster, desc: t.joker.npcMasterDesc },
      { id: "guru", label: t.joker.npcGuru, desc: t.joker.npcGuruDesc },
      { id: "hammer", label: t.joker.npcHammer, desc: t.joker.npcHammerDesc },
      { id: "selfish", label: t.joker.npcSelfish, desc: t.joker.npcSelfishDesc },
      { id: "gambler", label: t.joker.npcGambler, desc: t.joker.npcGamblerDesc },
    ],
    [t],
  );

  const getNpcLabel = useCallback(
    (profile: JokerBotProfile | null | undefined) =>
      npcOptions.find((o) => o.id === (profile ?? "intermediate"))?.label ?? t.joker.botBadge,
    [npcOptions, t.joker.botBadge],
  );

  // Live Joker card modal & sequential playback state
  const [pendingJokerCard, setPendingJokerCard] = useState<JokerCard | null>(null);
  const [jokerModeChoice, setJokerModeChoice] = useState<JokerPlayMode>("high");
  const [jokerSuitChoice, setJokerSuitChoice] = useState<JokerSuit>("spades");
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [fastSpeed, setFastSpeed] = useState(false);
  const [playbackOverlay, setPlaybackOverlay] = useState<JokerPlaybackOverlay | null>(null);
  const [heldHandView, setHeldHandView] = useState<JokerPlayerView | null>(null);
  const [roundSummary, setRoundSummary] = useState<{
    row: JokerHandRow;
    pulkaSummary: JokerPulkaSummary | null;
  } | null>(null);

  const playbackTimersRef = useRef<number[]>([]);
  const seenTurnRef = useRef<{ matchId: string; turn: number }>({ matchId: "", turn: -1 });
  const prevViewSnapshotRef = useRef<JokerPlayerView | null>(null);
  const fastSpeedRef = useRef(fastSpeed);
  fastSpeedRef.current = fastSpeed;

  const clearPlayback = useCallback(() => {
    for (const id of playbackTimersRef.current) {
      window.clearTimeout(id);
    }
    playbackTimersRef.current = [];
    setPlaybackOverlay(null);
    setHeldHandView(null);
    setRoundSummary(null);
  }, []);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreenMode();

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const loadLeaderboard = useCallback(async () => {
    try {
      const res = await jokerApi.leaderboard();
      setLeaderboard(res.leaderboard);
    } catch {
      // ignore
    }
  }, []);

  const loadSocialData = useCallback(async () => {
    if (!user) return;
    try {
      const [fr, mRes] = await Promise.all([friendsApi.list(), jokerApi.listMatches()]);
      setFriends(fr.friends);
      setIncomingReqs(fr.incoming);
      setOutgoingReqs(fr.outgoing);
      setMatches(mRes.matches);

      const urlMatchId = searchParams.get("match");
      if (urlMatchId) {
        const found = mRes.matches.find((m) => m.id === urlMatchId);
        if (found) setActiveMatch(found);
      }
    } catch {
      // ignore
    }
  }, [user, searchParams]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  useEffect(() => {
    if (user) {
      void loadSocialData();
    } else {
      setMatches([]);
      setActiveMatch(null);
      setFriends([]);
    }
  }, [user, loadSocialData]);

  // Real-time WebSocket updates for Joker tables
  useEffect(() => {
    return subscribeRealtime((event) => {
      if (event.type === "joker:update" || event.type === "joker:invite") {
        const incoming = event.match;
        setMatches((prev) => {
          const exists = prev.some((m) => m.id === incoming.id);
          return exists
            ? prev.map((m) => (m.id === incoming.id ? incoming : m))
            : [incoming, ...prev];
        });
        setActiveMatch((cur) => {
          if (cur && cur.id === incoming.id) {
            if (
              cur.status === incoming.status &&
              cur.view?.turnNumber === incoming.view?.turnNumber &&
              cur.updatedAt === incoming.updatedAt
            ) {
              return cur;
            }
            // Only sync balance/leaderboard when transitioning into/out of a game, NEVER on every card play!
            const statusChanged = cur.status !== incoming.status;
            if (
              statusChanged &&
              (incoming.status === "game_over" || incoming.status === "playing")
            ) {
              void refreshUser();
              if (incoming.status === "game_over") {
                void loadLeaderboard();
              }
            }
            return incoming;
          }
          return cur;
        });
      } else if (event.type === "playlink:joined" && event.game === "joker") {
        void jokerApi
          .getMatch(event.matchId)
          .then((r) => {
            setActiveMatch((cur) => (cur && cur.id === r.match.id ? r.match : cur));
            void loadSocialData();
          })
          .catch(() => {});
      } else if (event.type === "friend:updated" || event.type === "friend:request") {
        void loadSocialData();
      }
    });
  }, [subscribeRealtime, refreshUser, loadLeaderboard, loadSocialData]);

  // Keep custom stake input synced when active match changes
  const activeMatchWager = activeMatch?.wager;
  useEffect(() => {
    if (activeMatchWager !== undefined) {
      setCustomStakeInput(String(Math.round(activeMatchWager / 100)));
    }
  }, [activeMatchWager]);

  // Reset pending joker modal when turn changes
  const activeTurnKey = `${activeMatch?.id ?? ""}:${activeMatch?.view?.turnNumber ?? -1}`;
  useEffect(() => {
    if (activeTurnKey) {
      setPendingJokerCard(null);
    }
  }, [activeTurnKey]);

  // Sequential Animated Playback Director for Bot/Opponent Bids, Card Drops, Trick Sweeps & Round Summaries
  const activeMatchId = activeMatch?.id ?? "";
  const activeView = activeMatch?.view ?? null;
  const activeSeats = activeMatch?.seats ?? null;
  const activeStatus = activeMatch?.status ?? "";
  const optimisticPlayedCardRef = useRef<string | null>(null);

  const pendingJokerPlayback =
    activeView !== null &&
    activeStatus !== "lobby" &&
    seenTurnRef.current.matchId === activeMatchId &&
    activeView.turnNumber > seenTurnRef.current.turn &&
    (activeView.recentActions ?? []).some((e) => e.turnNumber > seenTurnRef.current.turn);

  useEffect(() => {
    if (!activeMatchId || !activeView || !activeSeats || activeStatus === "lobby") {
      seenTurnRef.current = { matchId: "", turn: -1 };
      optimisticPlayedCardRef.current = null;
      clearPlayback();
      return;
    }

    if (
      seenTurnRef.current.matchId !== activeMatchId ||
      activeView.turnNumber < seenTurnRef.current.turn
    ) {
      seenTurnRef.current = { matchId: activeMatchId, turn: activeView.turnNumber };
      prevViewSnapshotRef.current = activeView;
      optimisticPlayedCardRef.current = null;
      clearPlayback();
      return;
    }

    const prevTurn = seenTurnRef.current.turn;
    const prevSnap = prevViewSnapshotRef.current;
    prevViewSnapshotRef.current = activeView;

    if (activeView.turnNumber <= prevTurn) return;
    seenTurnRef.current.turn = activeView.turnNumber;

    const events: JokerReplayEvent[] = (activeView.recentActions ?? []).filter(
      (e) => e.turnNumber > prevTurn,
    );
    const optimisticCardId = optimisticPlayedCardRef.current;
    optimisticPlayedCardRef.current = null;

    if (events.length === 0) {
      setPlaybackOverlay(null);
      setHeldHandView(null);
      return;
    }

    // Clear prior queue before scheduling the new sequence
    for (const id of playbackTimersRef.current) {
      window.clearTimeout(id);
    }
    playbackTimersRef.current = [];

    const mult = fastSpeedRef.current ? 0.52 : 1;
    const seatName = (seatIdx: number) =>
      (activeSeats[seatIdx]?.username ?? `P${seatIdx + 1}`).replace(" Bot", "");
    const cardLabel = (c: JokerCard) =>
      c.isJoker ? `🃏 6${JOKER_SUIT_SYMBOL[c.suit]}` : `${c.rank}${JOKER_SUIT_SYMBOL[c.suit]}`;

    // When a round finishes and deals the next hand, hold a frozen empty-hand previous-round view
    // so next round's cards are NOT shown until AFTER the final trick sweeps & Round Summary finishes!
    const handAdvanced = prevSnap !== null && activeView.handIndex > prevSnap.handIndex;
    const oldHandFrozenView: JokerPlayerView | null =
      handAdvanced && prevSnap
        ? {
            ...prevSnap,
            myHand: [],
            handCounts: [0, 0, 0, 0],
            currentTrick: [],
            lastCompletedTrick: null,
            legalCardIds: [],
          }
        : null;

    let offsetMs = 0;
    const scheduleAt = (ms: number, fn: () => void) => {
      const id = window.setTimeout(fn, ms);
      playbackTimersRef.current.push(id);
    };

    for (let evIdx = 0; evIdx < events.length; evIdx++) {
      const ev = events[evIdx]!;
      const belongsToOldHand =
        handAdvanced && prevSnap !== null && ev.handIndex === prevSnap.handIndex;

      if (ev.type === "trump") {
        const text = ev.trumpSuit
          ? formatTemplate(t.joker.trumpCallout, { s: JOKER_SUIT_SYMBOL[ev.trumpSuit] })
          : t.joker.noTrumpCallout;
        scheduleAt(offsetMs, () => {
          setRoundSummary(null);
          setHeldHandView(null);
          setPlaybackOverlay({
            trickPlays: [],
            activeSeat: ev.seat,
            callout: { seat: ev.seat, text },
          });
        });
        offsetMs += Math.round(560 * mult);
      } else if (ev.type === "bid") {
        const text =
          ev.bid === 0
            ? t.joker.passCallout
            : formatTemplate(t.joker.bidCallout, { n: String(ev.bid) });
        scheduleAt(offsetMs, () => {
          setRoundSummary(null);
          setHeldHandView(null);
          setPlaybackOverlay({
            trickPlays: [],
            activeSeat: ev.seat,
            callout: { seat: ev.seat, text },
          });
        });
        offsetMs += Math.round(480 * mult);
      } else if (ev.type === "play") {
        const myCardJustPlayed = ev.play.seat === activeView.mySeat;
        const alreadyFlyingOptimistically =
          evIdx === 0 && myCardJustPlayed && ev.play.card.id === optimisticCardId;

        if (ev.trickWinner === undefined) {
          if (alreadyFlyingOptimistically) {
            // Card is ALREADY mid-flight from our 0ms optimistic drop — keep heldHandView untouched until it lands!
            offsetMs += Math.round(320 * mult);
          } else {
            const bannerText = formatTemplate(t.joker.playedCardBanner, {
              name: seatName(ev.play.seat),
              card: cardLabel(ev.play.card),
            });
            scheduleAt(offsetMs, () => {
              setRoundSummary(null);
              setHeldHandView(belongsToOldHand ? oldHandFrozenView : null);
              setPlaybackOverlay({
                trickPlays: ev.trickAfter,
                activeSeat: ev.play.seat,
                bannerText,
                hideMyHand: belongsToOldHand,
              });
            });
            offsetMs += Math.round((myCardJustPlayed ? 320 : 580) * mult);
          }
        } else {
          // 4th card completes trick: if our card just started flying optimistically, let it land cleanly first!
          if (alreadyFlyingOptimistically) {
            offsetMs += Math.round(280 * mult);
          }
          // 1) Land + Golden Winner Burst -> 2) Sweep cards to winner -> 3) Clean Table!
          const winner = ev.trickWinner;
          const winnerBanner = formatTemplate(t.joker.wonTrickBanner, {
            name: seatName(winner),
            n: String(ev.trickNumber),
          });
          scheduleAt(offsetMs, () => {
            setRoundSummary(null);
            setHeldHandView(belongsToOldHand ? oldHandFrozenView : null);
            setPlaybackOverlay({
              trickPlays: ev.trickAfter,
              trickWinnerSeat: winner,
              sweepingToWinner: false,
              activeSeat: winner,
              bannerText: winnerBanner,
              hideMyHand: belongsToOldHand,
            });
          });
          offsetMs += Math.round(920 * mult);

          scheduleAt(offsetMs, () => {
            setHeldHandView(belongsToOldHand ? oldHandFrozenView : null);
            setPlaybackOverlay({
              trickPlays: ev.trickAfter,
              trickWinnerSeat: winner,
              sweepingToWinner: true,
              activeSeat: winner,
              hideMyHand: belongsToOldHand,
            });
          });
          offsetMs += Math.round(380 * mult);

          // Clean empty table!
          scheduleAt(offsetMs, () => {
            setHeldHandView(belongsToOldHand ? oldHandFrozenView : null);
            setPlaybackOverlay({
              trickPlays: [],
              activeSeat: winner,
              hideMyHand: belongsToOldHand,
            });
          });
          offsetMs += Math.round(220 * mult);

          // If this trick ended the entire hand/round, show Round Summary on clean table,
          // THEN release heldHandView so the new round's cards deal in smoothly from the deck!
          if (ev.handCompleted) {
            const finishedRow = activeView.history.find((r) => r.handIndex === ev.handIndex);
            if (finishedRow) {
              const nextHandRowExists = activeView.handIndex > finishedRow.handIndex;
              const pulkaSum =
                activeView.pulkaSummaries.find((p) => p.pulkaIndex === finishedRow.pulkaIndex) ??
                null;
              const isPulkaEnd =
                pulkaSum !== null &&
                activeView.history
                  .filter((r) => r.pulkaIndex === finishedRow.pulkaIndex)
                  .slice(-1)[0]?.handIndex === finishedRow.handIndex;

              scheduleAt(offsetMs, () => {
                setHeldHandView(oldHandFrozenView);
                setPlaybackOverlay({ trickPlays: [], hideMyHand: true });
                setRoundSummary({
                  row: finishedRow,
                  pulkaSummary: isPulkaEnd ? pulkaSum : null,
                });
              });
              offsetMs += Math.round((nextHandRowExists ? 2400 : 1800) * mult);
              scheduleAt(offsetMs, () => {
                setRoundSummary(null);
                setHeldHandView(null);
                setPlaybackOverlay({ trickPlays: [] });
              });
              // Give the fresh cards ~680ms to deal onto the felt before bot bids/trump!
              offsetMs += Math.round(680 * mult);
            }
          }
        }
      }
    }

    scheduleAt(offsetMs, () => {
      setHeldHandView(null);
      setPlaybackOverlay(null);
    });
  }, [activeMatchId, activeView, activeSeats, activeStatus, clearPlayback, t]);

  useEffect(() => clearPlayback, [clearPlayback]);

  const openMatch = (m: JokerMatchView) => {
    setActiveMatch(m);
    setTab("arena");
    setError(null);
    router.replace(`/joker?match=${m.id}`, { scroll: false });
  };

  const leaveActiveView = () => {
    exitFullscreen();
    setActiveMatch(null);
    setPendingJokerCard(null);
    router.replace("/joker", { scroll: false });
  };

  const handleQuickSoloBots = async (teamModeOverride?: JokerTeamMode) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const chosenTeamMode = teamModeOverride ?? createTeamMode;
    try {
      const created = await jokerApi.create({
        fillBots: true,
        botProfile: createBotProfile,
        variant: createVariant,
        teamMode: chosenTeamMode,
        doublePassBonus: createDoublePassBonus,
        khishtiMode: createKhishti,
        wager: createWager,
      });
      const started = await jokerApi.ready(created.match.id);
      openMatch(started.match);
      void loadSocialData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start table");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTable = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await jokerApi.create({
        friendUserIds: selectedFriendIds,
        fillBots: autoFillBots,
        botProfile: createBotProfile,
        variant: createVariant,
        teamMode: createTeamMode,
        doublePassBonus: createDoublePassBonus,
        khishtiMode: createKhishti,
        wager: createWager,
      });
      setSelectedFriendIds([]);
      openMatch(res.match);
      void loadSocialData();
      void refreshPendingCounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create table");
    } finally {
      setBusy(false);
    }
  };

  const runMatchAction = async (fn: () => Promise<{ match: JokerMatchView }>, msg?: string) => {
    if (busy) return;
    const prevStatus = activeMatch?.status;
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      setActiveMatch((prev) => {
        if (
          prev &&
          prev.id === res.match.id &&
          prev.status === res.match.status &&
          prev.view?.turnNumber === res.match.view?.turnNumber &&
          prev.updatedAt === res.match.updatedAt
        ) {
          return prev;
        }
        return res.match;
      });
      setMatches((prev) => prev.map((m) => (m.id === res.match.id ? res.match : m)));
      if (msg) showToast(msg);
      const statusChanged = prevStatus !== res.match.status;
      if (statusChanged) {
        if (res.match.status === "playing" || res.match.status === "game_over") {
          void refreshUser();
        }
        if (res.match.status === "game_over") {
          void loadLeaderboard();
        }
        if (res.match.status !== "playing") {
          void refreshPendingCounts();
        }
      }
    } catch (err) {
      optimisticPlayedCardRef.current = null;
      setHeldHandView(null);
      setPlaybackOverlay(null);
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSelectCard = (card: JokerCard) => {
    if (!activeMatch?.view || busy || playbackOverlay || roundSummary) return;
    const view = activeMatch.view;
    if (view.phase !== "playing" || view.activeSeat !== view.mySeat) return;
    if (!view.legalCardIds.includes(card.id)) return;

    if (card.isJoker) {
      setPendingJokerCard(card);
      setJokerModeChoice("high");
      setJokerSuitChoice(view.trumpSuit ?? "spades");
      return;
    }

    // Instant 0ms optimistic card drop into center felt so there is ZERO perceived lag!
    // Hold the pre-move view while the card flies so the server response NEVER interrupts its 280ms glide!
    optimisticPlayedCardRef.current = card.id;
    setHeldHandView(view);
    setPlaybackOverlay({
      trickPlays: [...view.currentTrick, { seat: view.mySeat, card }],
      activeSeat: view.mySeat,
      hiddenMyCardIds: [card.id],
    });
    void runMatchAction(() => jokerApi.play(activeMatch.id, { cardId: card.id })).catch(() => {
      optimisticPlayedCardRef.current = null;
      setHeldHandView(null);
      setPlaybackOverlay(null);
    });
  };

  const handleConfirmJokerPlay = (overrideMode?: JokerPlayMode, overrideSuit?: JokerSuit) => {
    if (!activeMatch?.view || !pendingJokerCard || busy) return;
    const view = activeMatch.view;
    const isLeading = view.currentTrick.length === 0;
    const card = pendingJokerCard;
    const mode = overrideMode ?? jokerModeChoice;
    const declaredSuit = isLeading ? (overrideSuit ?? jokerSuitChoice) : undefined;
    setPendingJokerCard(null);
    // Instant 0ms optimistic Joker drop!
    optimisticPlayedCardRef.current = card.id;
    setHeldHandView(view);
    setPlaybackOverlay({
      trickPlays: [
        ...view.currentTrick,
        { seat: view.mySeat, card, jokerMode: mode, declaredSuit },
      ],
      activeSeat: view.mySeat,
      hiddenMyCardIds: [card.id],
    });
    void runMatchAction(() =>
      jokerApi.play(activeMatch.id, {
        cardId: card.id,
        jokerMode: mode,
        declaredSuit,
      }),
    );
  };

  // Friend search handler
  const handleSearchPlayers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await friendsApi.search(searchQuery.trim());
      setSearchResults(res.players);
    } catch {
      // ignore
    } finally {
      setSearching(false);
    }
  };

  const seatMetas = useMemo(() => {
    if (!activeMatch) return [];
    return activeMatch.seats.map((s) => ({
      seat: s.seat,
      label: s.username,
      isBot: s.type === "bot",
      botIcon: s.botProfile ? getJokerBotProfileInfo(s.botProfile).icon : undefined,
    }));
  }, [activeMatch]);

  const mySeatInfo = useMemo(() => {
    if (!activeMatch || !user) return null;
    return activeMatch.seats.find((s) => s.userId === user.id) ?? null;
  }, [activeMatch, user]);

  const isHost = Boolean(activeMatch && user && activeMatch.hostUserId === user.id);
  const allSeatsFilled = Boolean(
    activeMatch?.seats.every((s) => s.type === "human" || s.type === "bot"),
  );
  const hasOpenSeat = Boolean(activeMatch?.seats.some((s) => s.type === "open"));
  const humanSeatsCount = activeMatch
    ? activeMatch.seats.filter((s) => s.type === "human").length
    : 0;
  const projectedPot =
    humanSeatsCount >= 2 && activeMatch ? activeMatch.wager * humanSeatsCount : 0;

  // Uninvited friends available to invite into current lobby
  const invitableFriends = useMemo(() => {
    if (!activeMatch) return [];
    const seatedIds = new Set(activeMatch.seats.map((s) => s.userId).filter(Boolean));
    return friends.filter((f) => !seatedIds.has(f.userId));
  }, [activeMatch, friends]);

  const toggleCreateFriend = (fid: string) => {
    setSelectedFriendIds((prev) => {
      if (prev.includes(fid)) return prev.filter((id) => id !== fid);
      if (prev.length >= 3) return prev;
      return [...prev, fid];
    });
  };

  const inLiveMobileTable = Boolean(
    tab === "arena" && activeMatch && activeMatch.status !== "lobby",
  );
  const isJokerFullscreen = Boolean(isFullscreen && inLiveMobileTable);

  return (
    <div
      className={
        isJokerFullscreen
          ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#080714] p-2 sm:p-3.5"
          : activeMatch
            ? "mx-auto max-w-7xl space-y-4 px-3 py-4 pb-20 sm:px-6 sm:py-6 lg:pb-6"
            : "mx-auto max-w-6xl space-y-5 px-4 py-5 sm:space-y-6 sm:px-6 sm:py-7"
      }
    >
      {/* Quick Game & Arena Navigator (hidden during live mobile table & fullscreen) */}
      {!isJokerFullscreen && (
        <div className={inLiveMobileTable ? "hidden lg:block" : "block"}>
          <GameNavigatorBar mode="pvp" currentSlug="joker" />
        </div>
      )}

      {/* Header Strip (hidden on mobile during active match & in fullscreen) */}
      <div
        className={`${
          isJokerFullscreen ? "hidden" : inLiveMobileTable ? "hidden lg:flex" : "flex"
        } relative flex-col gap-4 overflow-hidden rounded-3xl border border-purple-500/35 bg-gradient-to-br from-[#20103a] via-[#12162b] to-[#0b1322] p-5 shadow-2xl sm:p-6`}
      >
        <div className="nv-aurora pointer-events-none absolute -right-14 -top-14 h-56 w-56 rounded-full bg-purple-500/20 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex items-start gap-3.5">
            <div className="nv-float flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-purple-400/40 bg-slate-950/80 p-1.5 shadow-xl sm:h-16 sm:w-16">
              <GameIcon slug="joker" className="h-11 w-11 sm:h-13 sm:w-13" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-purple-400/35 bg-purple-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-purple-300">
                🃏 {t.joker.badge}
              </div>
              <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
                {t.joker.title}
              </h1>
              <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-300">
                {t.joker.subtitle}
              </p>
            </div>
          </div>

          {user && (
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(user.username);
                setCopiedTag(true);
                window.setTimeout(() => setCopiedTag(false), 1800);
              }}
              className="shrink-0 cursor-pointer rounded-2xl border border-purple-400/35 bg-slate-950/75 px-4 py-2.5 text-left transition hover:border-purple-400/60"
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {copiedTag ? t.pvp.copiedFriendTag : t.pvp.copyFriendTag}
              </div>
              <div className="mt-0.5 font-mono text-sm font-black text-purple-200">
                {user.username}
              </div>
            </button>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="relative flex flex-wrap items-center gap-2">
          {(
            [
              { id: "arena", label: t.joker.tabArena },
              {
                id: "friends",
                label: `${t.joker.tabFriends}${incomingReqs.length > 0 ? ` (${incomingReqs.length})` : ""}`,
              },
              { id: "leaderboard", label: t.joker.tabLeaderboard },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-black transition ${
                tab === item.id
                  ? "bg-gradient-to-r from-purple-500 to-fuchsia-500 text-white shadow-lg shadow-purple-500/25"
                  : "border border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-purple-400/40 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Feedback banners */}
      {error && (
        <div className="mb-3 flex items-center justify-between rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-200">
          <span>⚠️ {error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="cursor-pointer text-rose-300 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}
      {toast && (
        <div className="mb-3 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-200">
          ✓ {toast}
        </div>
      )}

      {/* Auth Gate for Arena & Friends */}
      {!user && tab !== "leaderboard" ? (
        <div className="mx-auto max-w-lg rounded-2xl border border-purple-500/30 bg-[#11162a] p-8 text-center shadow-2xl">
          <GameIcon slug="joker" className="mx-auto h-16 w-16" />
          <h2 className="mt-4 text-xl font-black text-white">{t.joker.signInTitle}</h2>
          <p className="mt-2 text-sm text-slate-400">{t.joker.signInSub}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void loginAsGuest()}
              className="cursor-pointer rounded-xl bg-gradient-to-r from-purple-500 to-fuchsia-500 px-5 py-3 text-sm font-black text-white shadow-lg shadow-purple-500/30 transition hover:brightness-110"
            >
              {t.common.instantPlay}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 text-sm font-bold text-slate-200 hover:border-purple-400/50"
            >
              {t.common.signInRegister}
            </button>
          </div>
        </div>
      ) : tab === "arena" ? (
        activeMatch ? (
          /* ======================== ACTIVE TABLE VIEW ======================== */
          <div className={isJokerFullscreen ? "flex min-h-0 flex-1 flex-col gap-2" : "space-y-4"}>
            {/* Back & Match Meta Header (2 compact rows on mobile, single row on sm+ -> zero horizontal overflow!) */}
            <div className="flex shrink-0 flex-col gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-3.5 sm:py-2">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={leaveActiveView}
                  className="shrink-0 cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700 sm:px-2.5 sm:text-xs"
                >
                  {t.joker.backToTable}
                </button>
                <span className="shrink-0 rounded-lg bg-purple-500/20 px-2 py-1 text-[11px] font-black text-purple-200 sm:px-2.5 sm:text-xs">
                  {activeMatch.variant === "nines"
                    ? t.joker.modeNinesShort
                    : t.joker.modeStandardShort}
                </span>
                <span
                  className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-black sm:px-2.5 sm:text-xs ${
                    activeMatch.teamMode === "pairs"
                      ? "bg-teal-500/20 text-teal-200"
                      : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {activeMatch.teamMode === "pairs"
                    ? `🤝 ${t.joker.teamPairsShort}`
                    : t.joker.teamSoloShort}
                </span>
                <span className="hidden shrink-0 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-amber-300 sm:inline">
                  {activeMatch.khishtiMode === "per_trick"
                    ? t.joker.khishtiPerTrickShort
                    : t.joker.khishtiFixedShort}
                </span>
                <span className="ml-auto shrink-0 rounded-lg bg-emerald-500/15 px-2 py-1 font-mono text-[11px] font-black text-emerald-300 sm:ml-0 sm:px-2.5 sm:text-xs">
                  {activeMatch.isPracticeMode
                    ? "$0"
                    : formatMoney(activeMatch.escrowPot > 0 ? activeMatch.escrowPot : projectedPot)}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 sm:justify-end sm:gap-2">
                {activeMatch.status === "playing" && (
                  <button
                    type="button"
                    onClick={() => setFastSpeed((f) => !f)}
                    className={`shrink-0 cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-black transition sm:px-2.5 ${
                      fastSpeed
                        ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                        : "border-slate-700 bg-slate-800 text-slate-300 hover:text-white"
                    }`}
                  >
                    {fastSpeed ? t.joker.speedFast : t.joker.speedNormal}
                  </button>
                )}
                {(playbackOverlay || roundSummary) && (
                  <button
                    type="button"
                    onClick={clearPlayback}
                    className="shrink-0 cursor-pointer rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-2 py-1 text-[11px] font-black text-emerald-200 hover:bg-emerald-500/30"
                  >
                    {t.joker.skipAnim}
                  </button>
                )}
                {activeMatch.view && (
                  <button
                    type="button"
                    onClick={() => setMobileSheetOpen((v) => !v)}
                    className={`shrink-0 cursor-pointer rounded-lg border border-purple-400/40 bg-purple-500/20 px-2.5 py-1 text-[11px] font-black text-purple-200 ${
                      isJokerFullscreen ? "" : "lg:hidden"
                    }`}
                  >
                    {mobileSheetOpen ? t.joker.hideSheet : t.joker.showSheet}
                  </button>
                )}
                {activeMatch.status !== "lobby" && (
                  <FullscreenButton
                    isFullscreen={isFullscreen}
                    onToggle={toggleFullscreen}
                    enterLabel={t.common.fullscreen}
                    exitLabel={t.common.exitFullscreen}
                    compact
                  />
                )}
                {activeMatch.status === "playing" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      clearPlayback();
                      setRoundSummary(null);
                      void runMatchAction(() => jokerApi.forfeit(activeMatch.id));
                    }}
                    className="shrink-0 cursor-pointer rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50 sm:text-xs"
                  >
                    {t.joker.forfeit}
                  </button>
                )}
              </div>
            </div>

            {/* Invited Join Banner */}
            {activeMatch.status === "lobby" && mySeatInfo?.type === "invited" && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-400/50 bg-purple-500/15 p-4">
                <div className="text-sm font-black text-white">🃏 {t.joker.invitedBanner}</div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runMatchAction(() => jokerApi.join(activeMatch.id))}
                    className="cursor-pointer rounded-xl bg-purple-500 px-4 py-2 text-xs font-black text-white hover:bg-purple-400"
                  >
                    {t.joker.joinSeat}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runMatchAction(() => jokerApi.decline(activeMatch.id)).then(
                        leaveActiveView,
                      )
                    }
                    className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-300"
                  >
                    {t.common.decline}
                  </button>
                </div>
              </div>
            )}

            {activeMatch.status === "lobby" ? (
              /* ======================== 4-SEAT LOBBY ======================== */
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="space-y-4 rounded-2xl border border-purple-500/25 bg-[#101528] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-black text-white">{t.joker.lobbyTitle}</h2>
                    {isHost && hasOpenSeat && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runMatchAction(() =>
                            jokerApi.bot(activeMatch.id, "fill", undefined, createBotProfile),
                          )
                        }
                        className="cursor-pointer rounded-xl bg-purple-500/25 px-3 py-1.5 text-xs font-black text-purple-200 ring-1 ring-purple-400/40 hover:bg-purple-500/35"
                      >
                        {t.joker.fillBotsBtn}
                      </button>
                    )}
                  </div>
                  {hasOpenSeat && <WaitingShareLinkBar game="joker" matchId={activeMatch.id} />}

                  {/* 4 Seats Grid */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {activeMatch.seats.map((s) => (
                      <div
                        key={s.seat}
                        className={`flex flex-col justify-between rounded-xl border p-3.5 ${
                          s.type === "human"
                            ? s.ready
                              ? "border-emerald-400/50 bg-emerald-500/10"
                              : "border-purple-400/40 bg-purple-500/10"
                            : s.type === "bot"
                              ? "border-sky-400/40 bg-sky-500/10"
                              : s.type === "invited"
                                ? "border-amber-400/40 bg-amber-500/10"
                                : "border-dashed border-slate-700 bg-slate-900/50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              <span>
                                {t.joker.seatLabel} {s.seat + 1}
                                {s.seat === 0 ? ` • ${t.joker.hostBadge}` : ""}
                              </span>
                              {activeMatch.teamMode === "pairs" && (
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[9px] font-black ${
                                    s.seat % 2 === 0
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : "bg-rose-500/20 text-rose-300"
                                  }`}
                                >
                                  {s.seat % 2 === 0 ? t.joker.team1Label : t.joker.team2Label}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-sm font-black text-white">
                              {s.type === "bot" ? "🤖 " : s.type === "human" ? "👤 " : ""}
                              {s.type === "open" ? t.joker.openSeat : s.username}
                            </div>
                            {s.type === "human" && (
                              <div className="text-[11px] text-slate-400">
                                ELO {s.elo} • {s.online ? t.common.online : t.common.offline}
                              </div>
                            )}
                          </div>
                          <div>
                            {s.type === "human" && s.ready && (
                              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                                ✓ READY
                              </span>
                            )}
                            {s.type === "bot" && (
                              <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-black text-sky-200">
                                {getNpcLabel(s.botProfile)}
                              </span>
                            )}
                            {s.type === "invited" && (
                              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-black text-amber-300">
                                {t.joker.invitedBadge}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Host controls per seat */}
                        {isHost && s.seat > 0 && (
                          <div className="mt-3 flex flex-wrap items-center gap-1.5">
                            {s.type === "open" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runMatchAction(() =>
                                    jokerApi.bot(activeMatch.id, "add", s.seat, createBotProfile),
                                  )
                                }
                                className="cursor-pointer rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                              >
                                {t.joker.addBot}
                              </button>
                            )}
                            {s.type === "bot" && (
                              <>
                                <select
                                  disabled={busy}
                                  value={s.botProfile ?? "intermediate"}
                                  onChange={(e) =>
                                    void runMatchAction(() =>
                                      jokerApi.bot(
                                        activeMatch.id,
                                        "set_profile",
                                        s.seat,
                                        e.target.value as JokerBotProfile | "random",
                                      ),
                                    )
                                  }
                                  className="cursor-pointer rounded-lg border border-purple-400/40 bg-slate-900 px-2 py-1 text-[11px] font-bold text-purple-100 outline-none"
                                >
                                  {npcOptions.map((opt) => (
                                    <option key={opt.id} value={opt.id}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void runMatchAction(() =>
                                      jokerApi.bot(activeMatch.id, "remove", s.seat),
                                    )
                                  }
                                  className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:text-white"
                                >
                                  {t.joker.removeBot}
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Host quick-invite friends bar */}
                  {isHost && invitableFriends.length > 0 && (
                    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                      <div className="mb-2 text-xs font-bold text-slate-300">
                        {t.joker.inviteFriendBtn}:
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {invitableFriends.map((f) => (
                          <button
                            key={f.userId}
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runMatchAction(
                                () => jokerApi.invite(activeMatch.id, f.userId),
                                `Invited ${f.username}!`,
                              )
                            }
                            className="cursor-pointer rounded-lg border border-purple-400/40 bg-purple-500/15 px-3 py-1.5 text-xs font-bold text-purple-200 hover:bg-purple-500/25"
                          >
                            + {f.username} {f.online ? "●" : ""}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Rules & Stake Configurator */}
                  {mySeatInfo?.type === "human" && (
                    <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                      <div className="grid gap-3 sm:grid-cols-2">
                        {/* Team Mode Toggle: Solo vs 2v2 Pairs (პარაში) */}
                        <div>
                          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            {t.joker.teamModeLabel}
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {(["solo", "pairs"] as const).map((tm) => (
                              <button
                                key={tm}
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runMatchAction(() =>
                                    jokerApi.setConfig(activeMatch.id, { teamMode: tm }),
                                  )
                                }
                                className={`cursor-pointer rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                                  activeMatch.teamMode === tm
                                    ? tm === "pairs"
                                      ? "bg-teal-400 text-slate-950"
                                      : "bg-purple-500 text-white"
                                    : "border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                                }`}
                              >
                                {tm === "pairs" ? t.joker.teamPairsShort : t.joker.teamSoloShort}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Double-Pass Toggle when in 2v2 Pairs */}
                        {activeMatch.teamMode === "pairs" && (
                          <div>
                            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              {t.joker.doublePassLabel}
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              {([100, 50] as const).map((dp) => (
                                <button
                                  key={dp}
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void runMatchAction(() =>
                                      jokerApi.setConfig(activeMatch.id, { doublePassBonus: dp }),
                                    )
                                  }
                                  className={`cursor-pointer rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                                    activeMatch.doublePassBonus === dp
                                      ? "bg-emerald-400 text-slate-950"
                                      : "border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                                  }`}
                                >
                                  {dp === 100 ? t.joker.doublePass100 : t.joker.doublePass50}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Mode Toggle */}
                        <div>
                          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Mode
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {(["standard", "nines"] as const).map((v) => (
                              <button
                                key={v}
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runMatchAction(() =>
                                    jokerApi.setConfig(activeMatch.id, { variant: v }),
                                  )
                                }
                                className={`cursor-pointer rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                                  activeMatch.variant === v
                                    ? "bg-purple-500 text-white"
                                    : "border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                                }`}
                              >
                                {v === "standard"
                                  ? t.joker.modeStandardShort
                                  : t.joker.modeNinesShort}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Khishti Toggle */}
                        <div>
                          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Khishti (ხიშტი)
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {(["fixed", "per_trick"] as const).map((k) => (
                              <button
                                key={k}
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runMatchAction(() =>
                                    jokerApi.setConfig(activeMatch.id, { khishtiMode: k }),
                                  )
                                }
                                className={`cursor-pointer rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                                  activeMatch.khishtiMode === k
                                    ? "bg-amber-400 text-slate-950"
                                    : "border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                                }`}
                              >
                                {k === "fixed"
                                  ? t.joker.khishtiFixedShort
                                  : t.joker.khishtiPerTrickShort}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Stake Presets & Custom */}
                      <div>
                        <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          <span>Stake / Player (Default $50)</span>
                          <span className="font-mono text-emerald-400">
                            {formatMoney(activeMatch.wager)}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {STAKE_PRESETS.map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runMatchAction(() =>
                                  jokerApi.setConfig(activeMatch.id, { wager: amt }),
                                )
                              }
                              className={`cursor-pointer rounded-lg px-2.5 py-1.5 font-mono text-xs font-bold ${
                                activeMatch.wager === amt
                                  ? "bg-emerald-500 text-slate-950"
                                  : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-400/50"
                              }`}
                            >
                              {formatMoney(amt)}
                            </button>
                          ))}
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const dollars = Number.parseFloat(customStakeInput);
                              if (!Number.isFinite(dollars) || dollars < 1) return;
                              void runMatchAction(() =>
                                jokerApi.setConfig(activeMatch.id, {
                                  wager: Math.round(dollars * 100),
                                }),
                              );
                            }}
                            className="flex items-center gap-1"
                          >
                            <input
                              type="number"
                              min={1}
                              max={5000}
                              value={customStakeInput}
                              onChange={(e) => setCustomStakeInput(e.target.value)}
                              className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-base text-white sm:text-xs"
                            />
                            <button
                              type="submit"
                              disabled={busy}
                              className="cursor-pointer rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
                            >
                              Set $
                            </button>
                          </form>
                        </div>
                      </div>

                      {/* Ready / Start CTA */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                        <div className="text-xs text-slate-400">
                          {allSeatsFilled
                            ? mySeatInfo.ready
                              ? t.joker.waitingReady
                              : `Balance: ${formatMoney(balance)}`
                            : t.joker.waitingReady}
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runMatchAction(() => jokerApi.finish(activeMatch.id)).then(
                                leaveActiveView,
                              )
                            }
                            className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-700"
                          >
                            {t.joker.cancelTable}
                          </button>
                          <button
                            type="button"
                            disabled={busy || mySeatInfo.ready}
                            onClick={() =>
                              void runMatchAction(() => jokerApi.ready(activeMatch.id))
                            }
                            className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-5 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110 disabled:opacity-50"
                          >
                            {mySeatInfo.ready ? "✓ READY" : t.joker.readyBtn}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Live Lobby Chat */}
                <MatchChat
                  game="joker"
                  matchId={activeMatch.id}
                  opponentUsername={t.joker.tableChatLabel}
                  opponentOnline={activeMatch.seats.some((s) => s.online && s.userId !== user?.id)}
                  accent="purple"
                />
              </div>
            ) : (
              /* ======================== PLAYING & GAME OVER ======================== */
              <div
                className={
                  isJokerFullscreen
                    ? "flex min-h-0 flex-1 flex-col gap-2"
                    : "grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]"
                }
              >
                {/* Left / Main Table & Controls */}
                <div
                  className={
                    isJokerFullscreen
                      ? "flex min-h-0 flex-1 flex-col gap-2"
                      : "space-y-2.5 sm:space-y-3"
                  }
                >
                  {activeMatch.view && (
                    <div className={isJokerFullscreen ? "relative min-h-0 flex-1" : "relative"}>
                      <JokerBoardCanvas
                        view={
                          heldHandView ??
                          (pendingJokerPlayback && prevViewSnapshotRef.current
                            ? prevViewSnapshotRef.current
                            : activeMatch.view)
                        }
                        canAct={
                          activeMatch.status === "playing" &&
                          activeMatch.view.activeSeat === activeMatch.view.mySeat &&
                          !busy &&
                          !playbackOverlay &&
                          !pendingJokerPlayback &&
                          !roundSummary &&
                          !heldHandView
                        }
                        seats={seatMetas}
                        selectedCardId={pendingJokerCard?.id ?? null}
                        playback={playbackOverlay}
                        locale={locale}
                        muted={muted}
                        fullscreen={isJokerFullscreen}
                        onSelectCard={handleSelectCard}
                      />

                      {/* Floating Glass Joker Power Selector Modal (Zero-jump overlay over felt!) */}
                      {pendingJokerCard &&
                        activeMatch.status === "playing" &&
                        activeMatch.view.phase === "playing" &&
                        !playbackOverlay &&
                        !roundSummary &&
                        (() => {
                          const isLeading = activeMatch.view.currentTrick.length === 0;
                          const trumpSuit = activeMatch.view.trumpSuit;
                          const jokerTag = pendingJokerCard.suit === "spades" ? "6♠" : "6♣";
                          return (
                            <div
                              className="absolute inset-0 z-30 flex items-center justify-center rounded-2xl bg-slate-950/75 p-3 backdrop-blur-sm sm:p-4"
                              onClick={() => setPendingJokerCard(null)}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") setPendingJokerCard(null);
                              }}
                              role="presentation"
                            >
                              <section
                                className="max-h-full w-full max-w-md space-y-3 overflow-y-auto rounded-3xl border border-fuchsia-400/50 bg-gradient-to-b from-[#1d1238]/98 via-[#121029]/98 to-[#0b0d1e]/98 p-3.5 shadow-2xl shadow-purple-950/80 sm:space-y-3.5 sm:p-5"
                                onClick={(e) => e.stopPropagation()}
                                onKeyDown={(e) => e.stopPropagation()}
                                aria-label={t.joker.jokerModalTitle}
                              >
                                {/* Modal Header */}
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5">
                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-gradient-to-br from-fuchsia-500/30 to-amber-500/25 text-lg shadow-inner">
                                      🃏
                                    </span>
                                    <div>
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-sm font-black text-white">
                                          {t.joker.jokerModalTitle}
                                        </span>
                                        <span className="rounded-md bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-black text-amber-300">
                                          {jokerTag}
                                        </span>
                                      </div>
                                      <div className="text-[11px] font-semibold text-purple-200/80">
                                        {isLeading
                                          ? locale === "ka"
                                            ? "პირველი ჩამოსვლა • აირჩიე ძალა და მასტი"
                                            : "Leading trick • Pick mode & suit"
                                          : locale === "ka"
                                            ? "დააჭირე ზემოდან ან ქვევიდან მყისიერად ჩამოსასვლელად"
                                            : "Tap High or Low to play immediately"}
                                      </div>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setPendingJokerCard(null)}
                                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-slate-900/90 text-xs font-black text-slate-300 transition hover:border-white/25 hover:text-white"
                                    aria-label={t.joker.cancel}
                                  >
                                    ✕
                                  </button>
                                </div>

                                {/* High (Top) vs Low (Bottom) Option Cards */}
                                <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      if (!isLeading) {
                                        handleConfirmJokerPlay("high");
                                      } else {
                                        setJokerModeChoice("high");
                                      }
                                    }}
                                    className={`group relative cursor-pointer overflow-hidden rounded-2xl border p-2.5 text-left transition active:scale-[0.98] disabled:opacity-50 sm:p-3.5 ${
                                      !isLeading
                                        ? "border-amber-400/60 bg-gradient-to-br from-amber-500/25 via-amber-500/10 to-slate-900/90 hover:border-amber-300 hover:brightness-110"
                                        : jokerModeChoice === "high"
                                          ? "border-amber-400 bg-gradient-to-br from-amber-500/25 via-amber-500/10 to-slate-900/90 ring-1 ring-amber-300/60"
                                          : "border-white/10 bg-slate-900/80 hover:border-amber-400/40"
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-400/20 text-sm font-black text-amber-300">
                                        ▲
                                      </span>
                                      {!isLeading ? (
                                        <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950">
                                          {locale === "ka" ? "ჩამოსვლა →" : "PLAY →"}
                                        </span>
                                      ) : (
                                        jokerModeChoice === "high" && (
                                          <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950">
                                            ✓
                                          </span>
                                        )
                                      )}
                                    </div>
                                    <div className="mt-2 text-xs font-black text-amber-200">
                                      {isLeading ? t.joker.jokerLeadHigh : t.joker.jokerFollowHigh}
                                    </div>
                                    <div className="mt-1 text-[11px] leading-snug text-slate-300">
                                      {isLeading
                                        ? t.joker.jokerLeadHighSub
                                        : t.joker.jokerFollowHighSub}
                                    </div>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      if (!isLeading) {
                                        handleConfirmJokerPlay("low");
                                      } else {
                                        setJokerModeChoice("low");
                                      }
                                    }}
                                    className={`group relative cursor-pointer overflow-hidden rounded-2xl border p-2.5 text-left transition active:scale-[0.98] disabled:opacity-50 sm:p-3.5 ${
                                      !isLeading
                                        ? "border-sky-400/60 bg-gradient-to-br from-sky-500/25 via-sky-500/10 to-slate-900/90 hover:border-sky-300 hover:brightness-110"
                                        : jokerModeChoice === "low"
                                          ? "border-sky-400 bg-gradient-to-br from-sky-500/25 via-sky-500/10 to-slate-900/90 ring-1 ring-sky-300/60"
                                          : "border-white/10 bg-slate-900/80 hover:border-sky-400/40"
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-sky-400/20 text-sm font-black text-sky-300">
                                        ▼
                                      </span>
                                      {!isLeading ? (
                                        <span className="rounded-full bg-sky-400 px-2 py-0.5 text-[10px] font-black text-slate-950">
                                          {locale === "ka" ? "ჩამოსვლა →" : "PLAY →"}
                                        </span>
                                      ) : (
                                        jokerModeChoice === "low" && (
                                          <span className="rounded-full bg-sky-400 px-2 py-0.5 text-[10px] font-black text-slate-950">
                                            ✓
                                          </span>
                                        )
                                      )}
                                    </div>
                                    <div className="mt-2 text-xs font-black text-sky-200">
                                      {isLeading ? t.joker.jokerLeadLow : t.joker.jokerFollowLow}
                                    </div>
                                    <div className="mt-1 text-[11px] leading-snug text-slate-300">
                                      {isLeading
                                        ? t.joker.jokerLeadLowSub
                                        : t.joker.jokerFollowLowSub}
                                    </div>
                                  </button>
                                </div>

                                {/* Declared Suit Selector + Confirm CTA (only when leading a trick) */}
                                {isLeading && (
                                  <div className="space-y-3 border-t border-white/10 pt-3">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                                        {t.joker.declareSuit}
                                      </span>
                                      {trumpSuit && (
                                        <span className="text-[10px] font-bold text-amber-300">
                                          👑 {locale === "ka" ? "კოზირი" : "Trump"}:{" "}
                                          {JOKER_SUIT_SYMBOL[trumpSuit]}
                                        </span>
                                      )}
                                    </div>

                                    <div className="grid grid-cols-4 gap-2">
                                      {JOKER_SUITS.map((suit) => {
                                        const selected = jokerSuitChoice === suit;
                                        const isTrump = trumpSuit === suit;
                                        return (
                                          <button
                                            key={suit}
                                            type="button"
                                            onClick={() => setJokerSuitChoice(suit)}
                                            className={`relative flex cursor-pointer flex-col items-center justify-center rounded-xl border py-2.5 text-xl font-black transition active:scale-[0.97] ${
                                              selected
                                                ? "border-amber-400 bg-amber-500/25 ring-1 ring-amber-300/60"
                                                : "border-white/10 bg-slate-900/90 hover:border-white/30"
                                            }`}
                                          >
                                            {isTrump && (
                                              <span className="absolute right-1 top-0.5 text-[10px]">
                                                👑
                                              </span>
                                            )}
                                            <span className={SUIT_COLOR_CLASS[suit]}>
                                              {JOKER_SUIT_SYMBOL[suit]}
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>

                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        handleConfirmJokerPlay(jokerModeChoice, jokerSuitChoice)
                                      }
                                      className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-fuchsia-500 via-amber-400 to-emerald-400 py-3 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
                                    >
                                      🃏 {t.joker.confirmJoker} •{" "}
                                      {jokerModeChoice === "high" ? "▲" : "▼"}{" "}
                                      {JOKER_SUIT_SYMBOL[jokerSuitChoice]}
                                    </button>
                                  </div>
                                )}
                              </section>
                            </div>
                          );
                        })()}

                      {/* Sleek Round Complete Summary Overlay (Fresh Clean Table Behind!) */}
                      {roundSummary && (
                        <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-slate-950/75 p-4 backdrop-blur-sm">
                          <div className="w-full max-w-sm space-y-3 rounded-2xl border border-amber-400/50 bg-[#121029]/95 p-4 shadow-2xl">
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                                  {roundSummary.pulkaSummary
                                    ? `★ ${formatTemplate(t.joker.pulkaComplete, { p: String(roundSummary.row.pulkaIndex + 1) })}`
                                    : formatTemplate(t.joker.roundComplete, {
                                        n: String(roundSummary.row.handIndex + 1),
                                      })}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={clearPlayback}
                                className="cursor-pointer rounded-lg bg-purple-500 px-3 py-1 text-xs font-black text-white hover:bg-purple-400"
                              >
                                {t.joker.nextHandBtn}
                              </button>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              {activeMatch.teamMode === "pairs"
                                ? ([0, 1] as const).map((tIdx) => {
                                    const sA = activeMatch.seats[tIdx]!;
                                    const sB = activeMatch.seats[tIdx + 2]!;
                                    const bA = roundSummary.row.bids[tIdx]!;
                                    const bB = roundSummary.row.bids[tIdx + 2]!;
                                    const teamBid = bA + bB;
                                    const teamTaken =
                                      roundSummary.row.taken[tIdx]! +
                                      roundSummary.row.taken[tIdx + 2]!;
                                    const sc = roundSummary.row.scores[tIdx]!;
                                    const isExact = teamBid === teamTaken;
                                    const isKhishti = teamTaken < teamBid;
                                    const hasPrem = roundSummary.pulkaSummary?.hasPremium[tIdx];
                                    return (
                                      <div
                                        key={tIdx}
                                        className={`rounded-xl border p-2.5 ${
                                          hasPrem
                                            ? "border-amber-400/60 bg-amber-500/15"
                                            : isExact
                                              ? "border-emerald-500/40 bg-emerald-500/10"
                                              : isKhishti
                                                ? "border-rose-500/40 bg-rose-500/10"
                                                : "border-slate-700 bg-slate-900/80"
                                        }`}
                                      >
                                        <div className="text-[11px] font-black text-white">
                                          🤝 {tIdx === 0 ? t.joker.team1Label : t.joker.team2Label}
                                        </div>
                                        <div className="truncate text-[10px] text-slate-400">
                                          {sA.username.replace(" Bot", "")} &{" "}
                                          {sB.username.replace(" Bot", "")}
                                        </div>
                                        <div className="mt-1 flex items-baseline justify-between font-mono">
                                          <span className="text-[10px] text-slate-300">
                                            {bA}+{bB}/{teamTaken} •{" "}
                                            {isExact
                                              ? t.joker.exactTag
                                              : isKhishti
                                                ? t.joker.khishtiTag
                                                : t.joker.overTag}
                                          </span>
                                          <span
                                            className={`text-sm font-black ${
                                              sc >= 0 ? "text-emerald-300" : "text-rose-400"
                                            }`}
                                          >
                                            {sc > 0 ? `+${sc}` : sc}
                                          </span>
                                        </div>
                                        {hasPrem && (
                                          <div className="mt-0.5 text-[10px] font-black text-amber-300">
                                            {t.joker.sheetPremiumBadge} +
                                            {roundSummary.pulkaSummary?.premiumBonus[tIdx]}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })
                                : activeMatch.seats.map((s) => {
                                    const b = roundSummary.row.bids[s.seat]!;
                                    const tk = roundSummary.row.taken[s.seat]!;
                                    const sc = roundSummary.row.scores[s.seat]!;
                                    const isExact = b === tk;
                                    const isKhishti = tk < b;
                                    const hasPrem = roundSummary.pulkaSummary?.hasPremium[s.seat];
                                    return (
                                      <div
                                        key={s.seat}
                                        className={`rounded-xl border p-2.5 ${
                                          hasPrem
                                            ? "border-amber-400/60 bg-amber-500/15"
                                            : isExact
                                              ? "border-emerald-500/40 bg-emerald-500/10"
                                              : isKhishti
                                                ? "border-rose-500/40 bg-rose-500/10"
                                                : "border-slate-700 bg-slate-900/80"
                                        }`}
                                      >
                                        <div className="truncate text-[11px] font-black text-white">
                                          {s.type === "bot" ? "🤖 " : ""}
                                          {s.username.replace(" Bot", "")}
                                        </div>
                                        <div className="mt-0.5 flex items-baseline justify-between font-mono">
                                          <span className="text-[10px] text-slate-300">
                                            {tk}/{b} •{" "}
                                            {isExact
                                              ? t.joker.exactTag
                                              : isKhishti
                                                ? t.joker.khishtiTag
                                                : t.joker.overTag}
                                          </span>
                                          <span
                                            className={`text-sm font-black ${
                                              sc >= 0 ? "text-emerald-300" : "text-rose-400"
                                            }`}
                                          >
                                            {sc > 0 ? `+${sc}` : sc}
                                          </span>
                                        </div>
                                        {hasPrem && (
                                          <div className="mt-0.5 text-[10px] font-black text-amber-300">
                                            {t.joker.sheetPremiumBadge} +
                                            {roundSummary.pulkaSummary?.premiumBonus[s.seat]}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Live Playback Progress Bar (strict fixed height matching Playing panel -> zero jump!) */}
                  {activeMatch.status === "playing" &&
                    activeMatch.view &&
                    (playbackOverlay || pendingJokerPlayback) &&
                    !roundSummary && (
                      <div className="flex h-[56px] shrink-0 items-center justify-between gap-2 overflow-hidden rounded-2xl border border-purple-500/30 bg-[#11162a] px-3.5 py-2 text-xs font-bold text-purple-200 shadow-lg">
                        <span className="truncate">
                          ✨{" "}
                          {playbackOverlay?.bannerText ?? playbackOverlay?.callout?.text ?? "..."}
                        </span>
                        <button
                          type="button"
                          onClick={clearPlayback}
                          className="shrink-0 cursor-pointer rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-black text-emerald-200 hover:bg-emerald-500/25"
                        >
                          {t.joker.skipAnim}
                        </button>
                      </div>
                    )}

                  {/* Contextual Phase Action Panel */}
                  {activeMatch.status === "playing" &&
                    activeMatch.view &&
                    !playbackOverlay &&
                    !pendingJokerPlayback &&
                    !roundSummary && (
                      <div
                        className={`shrink-0 rounded-2xl border border-purple-500/30 bg-[#11162a] shadow-xl ${
                          activeMatch.view.phase === "playing"
                            ? "flex h-[56px] items-center justify-center overflow-hidden px-3.5 py-2"
                            : "min-h-[56px] p-3 sm:p-4"
                        }`}
                      >
                        {/* 1. Calling Trump Phase (9-card hands, first 3 cards dealt) */}
                        {activeMatch.view.phase === "calling_trump" ? (
                          activeMatch.view.activeSeat === activeMatch.view.mySeat ? (
                            <div className="space-y-3">
                              <div>
                                <div className="text-sm font-black text-amber-300">
                                  👑 {t.joker.chooseTrumpTitle}
                                </div>
                                <p className="text-xs text-slate-400">{t.joker.chooseTrumpSub}</p>
                              </div>
                              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                                {JOKER_SUITS.map((suit) => (
                                  <button
                                    key={suit}
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void runMatchAction(() =>
                                        jokerApi.callTrump(activeMatch.id, suit),
                                      )
                                    }
                                    className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 py-3 text-lg font-black transition hover:border-amber-400 hover:bg-slate-800"
                                  >
                                    <span className={SUIT_COLOR_CLASS[suit]}>
                                      {JOKER_SUIT_SYMBOL[suit]}
                                    </span>
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void runMatchAction(() =>
                                      jokerApi.callTrump(activeMatch.id, null),
                                    )
                                  }
                                  className="col-span-2 cursor-pointer rounded-xl border border-purple-400/50 bg-purple-500/20 px-3 py-3 text-xs font-black text-purple-200 hover:bg-purple-500/30 sm:col-span-1"
                                >
                                  {t.joker.noTrump}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="text-center text-xs font-bold text-slate-300">
                              ⏳{" "}
                              {formatTemplate(t.joker.waitingFor, {
                                name:
                                  activeMatch.seats[activeMatch.view.activeSeat]?.username ??
                                  "Player",
                              })}
                            </div>
                          )
                        ) : activeMatch.view.phase === "bidding" ? (
                          /* 2. Bidding ("წერა") Phase with Golden Rule Dealer Restriction */
                          activeMatch.view.activeSeat === activeMatch.view.mySeat ? (
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="text-sm font-black text-amber-300">
                                  ✍️ {t.joker.biddingTitle} ({activeMatch.view.cardsDealt}c)
                                </div>
                                {activeMatch.view.forbiddenDealerBid !== null && (
                                  <span className="rounded-lg border border-rose-400/50 bg-rose-500/15 px-2.5 py-1 text-xs font-black text-rose-300">
                                    🚫{" "}
                                    {formatTemplate(t.joker.dealerRuleWarning, {
                                      n: String(activeMatch.view.forbiddenDealerBid),
                                    })}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
                                  .filter((bidVal) => bidVal <= (activeMatch.view?.cardsDealt ?? 0))
                                  .map((bidVal) => {
                                    const isForbidden =
                                      activeMatch.view?.forbiddenDealerBid === bidVal;
                                    return (
                                      <button
                                        key={`bid-${bidVal}`}
                                        type="button"
                                        disabled={busy || isForbidden}
                                        onClick={() =>
                                          void runMatchAction(() =>
                                            jokerApi.bid(activeMatch.id, bidVal),
                                          )
                                        }
                                        className={`min-w-[52px] cursor-pointer rounded-xl px-3.5 py-2.5 text-sm font-black transition ${
                                          isForbidden
                                            ? "cursor-not-allowed border border-rose-500/40 bg-rose-950/40 text-rose-400/60 line-through"
                                            : bidVal === 0
                                              ? "border border-slate-600 bg-slate-800 text-slate-100 hover:border-amber-400"
                                              : "border border-purple-400/40 bg-purple-500/20 text-white hover:bg-purple-500"
                                        }`}
                                      >
                                        {bidVal === 0 ? t.joker.passZero : bidVal}
                                      </button>
                                    );
                                  })}
                              </div>
                            </div>
                          ) : (
                            <div className="text-center text-xs font-bold text-slate-300">
                              ⏳{" "}
                              {formatTemplate(t.joker.waitingFor, {
                                name:
                                  activeMatch.seats[activeMatch.view.activeSeat]?.username ??
                                  "Player",
                              })}
                            </div>
                          )
                        ) : activeMatch.view.phase === "playing" ? (
                          /* 3. Trick Playing Phase (Compact single-row status; Joker modal floats cleanly over felt!) */
                          <div className="flex w-full items-center justify-center">
                            {pendingJokerCard ? (
                              <div className="flex w-full items-center justify-between gap-2 text-xs font-black text-amber-300">
                                <span className="truncate">
                                  🃏 {t.joker.jokerModalTitle} (
                                  {pendingJokerCard.suit === "spades" ? "6♠" : "6♣"})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setPendingJokerCard(null)}
                                  className="shrink-0 cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:text-white"
                                >
                                  {t.joker.cancel}
                                </button>
                              </div>
                            ) : activeMatch.view.activeSeat === activeMatch.view.mySeat ? (
                              <div className="flex items-center justify-between gap-2 text-xs font-black text-emerald-300">
                                <span>👆 {t.joker.playingTurn}</span>
                              </div>
                            ) : (
                              <div className="text-center text-xs font-bold text-slate-300">
                                ⏳{" "}
                                {formatTemplate(t.joker.waitingFor, {
                                  name:
                                    activeMatch.seats[activeMatch.view.activeSeat]?.username ??
                                    "Player",
                                })}
                              </div>
                            )}
                          </div>
                        ) : null}
                      </div>
                    )}

                  {/* Post-Game Podium (game_over / finished) */}
                  {(activeMatch.status === "game_over" || activeMatch.status === "finished") &&
                    activeMatch.view && (
                      <div className="space-y-4 rounded-2xl border border-amber-400/45 bg-gradient-to-b from-purple-950/70 to-slate-950 p-5 shadow-2xl">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-black uppercase tracking-widest text-amber-300">
                              {activeMatch.winReason === "forfeit"
                                ? `🏳️ ${t.pvp.resign} • ${t.joker.matchFinished}`
                                : `🏆 ${t.joker.matchFinished}`}
                            </div>
                            <h3 className="mt-0.5 text-lg font-black text-white">
                              {activeMatch.winnerSeat !== null
                                ? activeMatch.teamMode === "pairs"
                                  ? `${t.joker.winnerLabel}: ${
                                      activeMatch.winnerSeat % 2 === 0
                                        ? t.joker.team1Label
                                        : t.joker.team2Label
                                    }`
                                  : `${t.joker.winnerLabel}: ${activeMatch.seats[activeMatch.winnerSeat]?.username}`
                                : t.joker.tieLabel}
                            </h3>
                          </div>
                          {activeMatch.status === "game_over" && (
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={busy || mySeatInfo?.rematch}
                                onClick={() =>
                                  void runMatchAction(() => jokerApi.rematch(activeMatch.id))
                                }
                                className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg disabled:opacity-50"
                              >
                                {mySeatInfo?.rematch ? t.joker.waitingRematch : t.joker.retryBtn}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runMatchAction(() => jokerApi.finish(activeMatch.id))
                                }
                                className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
                              >
                                {t.joker.finishBtn}
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Ranked 1st-4th table */}
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {[...activeMatch.seats]
                            .sort(
                              (a, b) =>
                                (activeMatch.view?.totals[b.seat] ?? 0) -
                                (activeMatch.view?.totals[a.seat] ?? 0),
                            )
                            .map((s, rankIdx) => {
                              const score = activeMatch.view?.totals[s.seat] ?? 0;
                              const prems =
                                activeMatch.view?.pulkaSummaries.filter((p) => p.hasPremium[s.seat])
                                  .length ?? 0;
                              return (
                                <div
                                  key={s.seat}
                                  className={`rounded-xl border p-3 text-center ${
                                    rankIdx === 0
                                      ? "border-amber-400/60 bg-amber-500/15"
                                      : "border-slate-800 bg-slate-900/70"
                                  }`}
                                >
                                  <div className="text-[10px] font-black text-slate-400">
                                    #{rankIdx + 1}
                                  </div>
                                  <div className="truncate text-xs font-black text-white">
                                    {s.type === "bot" ? "🤖 " : ""}
                                    {s.username}
                                  </div>
                                  <div
                                    className={`mt-1 font-mono text-base font-black ${
                                      score >= 0 ? "text-emerald-400" : "text-rose-400"
                                    }`}
                                  >
                                    {score > 0 ? `+${score}` : score}
                                  </div>
                                  {prems > 0 && (
                                    <div className="text-[10px] font-bold text-amber-300">
                                      ★ {prems}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    )}

                  {/* Mobile / Fullscreen collapsible Score Sheet */}
                  {mobileSheetOpen && activeMatch.view && (
                    <div
                      className={
                        isJokerFullscreen
                          ? "fixed inset-x-3 bottom-3 z-50 max-h-[65dvh] overflow-y-auto shadow-2xl sm:inset-x-auto sm:right-4 sm:w-[400px]"
                          : "lg:hidden"
                      }
                    >
                      <JokerScoreSheet
                        seats={activeMatch.seats}
                        teamMode={activeMatch.teamMode}
                        history={activeMatch.view.history}
                        pulkaSummaries={activeMatch.view.pulkaSummaries}
                        totals={activeMatch.view.totals}
                        currentHandIndex={activeMatch.view.handIndex}
                        currentCardsDealt={activeMatch.view.cardsDealt}
                        currentBids={activeMatch.view.bids}
                        currentTricks={activeMatch.view.tricksTaken}
                        isFinished={activeMatch.view.phase === "finished"}
                      />
                    </div>
                  )}
                </div>

                {/* Right Sidebar: Official Paper Score Sheet (Desktop) + 4P Match Chat (hidden in fullscreen) */}
                {!isJokerFullscreen && (
                  <div className="space-y-4">
                    {activeMatch.view && (
                      <div className="hidden lg:block">
                        <JokerScoreSheet
                          seats={activeMatch.seats}
                          teamMode={activeMatch.teamMode}
                          history={activeMatch.view.history}
                          pulkaSummaries={activeMatch.view.pulkaSummaries}
                          totals={activeMatch.view.totals}
                          currentHandIndex={activeMatch.view.handIndex}
                          currentCardsDealt={activeMatch.view.cardsDealt}
                          currentBids={activeMatch.view.bids}
                          currentTricks={activeMatch.view.tricksTaken}
                          isFinished={activeMatch.view.phase === "finished"}
                        />
                      </div>
                    )}
                    {activeMatch.seats.filter((s) => s.type === "human").length > 1 && (
                      <MatchChat
                        game="joker"
                        matchId={activeMatch.id}
                        opponentUsername={t.joker.tableChatLabel}
                        opponentOnline={activeMatch.seats.some(
                          (s) => s.online && s.userId !== user?.id,
                        )}
                        accent="purple"
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* ======================== STREAMLINED JOKER HUB ======================== */
          <div className="space-y-5">
            {/* 1. Instant 1-Click Play Cards (Solo 4P & 2v2 Pairs — Zero Setup Required!) */}
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleQuickSoloBots("solo")}
                className="group relative flex cursor-pointer items-center justify-between gap-4 overflow-hidden rounded-3xl border border-purple-400/40 bg-gradient-to-br from-purple-600/25 via-[#171232] to-[#0d1222] p-5 text-left shadow-xl transition-all duration-300 hover:-translate-y-1 hover:border-purple-300/70 hover:shadow-purple-500/20 disabled:opacity-50"
              >
                <div className="nv-aurora pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-purple-500/25 blur-2xl" />
                <div className="relative min-w-0 space-y-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-purple-400/40 bg-purple-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-purple-200">
                    ⚡ $0 • 4P SOLO
                  </div>
                  <div className="text-base font-black text-white sm:text-lg">
                    {t.joker.quickPlaySoloTitle}
                  </div>
                  <p className="text-xs text-slate-300">{t.joker.quickPlaySoloSub}</p>
                </div>
                <span className="relative shrink-0 rounded-2xl bg-gradient-to-r from-purple-400 to-fuchsia-400 px-3.5 py-2.5 text-xs font-black text-slate-950 shadow-lg transition group-hover:scale-105">
                  {t.joker.quickPlayCta}
                </span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleQuickSoloBots("pairs")}
                className="group relative flex cursor-pointer items-center justify-between gap-4 overflow-hidden rounded-3xl border border-teal-400/40 bg-gradient-to-br from-teal-600/25 via-[#10202b] to-[#0d1222] p-5 text-left shadow-xl transition-all duration-300 hover:-translate-y-1 hover:border-teal-300/70 hover:shadow-teal-500/20 disabled:opacity-50"
              >
                <div className="nv-aurora pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-teal-400/25 blur-2xl" />
                <div className="relative min-w-0 space-y-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/40 bg-teal-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-teal-200">
                    🤝 $0 • 2v2 PAIRS
                  </div>
                  <div className="text-base font-black text-white sm:text-lg">
                    {t.joker.quickPlayPairsTitle}
                  </div>
                  <p className="text-xs text-slate-300">{t.joker.quickPlayPairsSub}</p>
                </div>
                <span className="relative shrink-0 rounded-2xl bg-gradient-to-r from-teal-400 to-emerald-400 px-3.5 py-2.5 text-xs font-black text-slate-950 shadow-lg transition group-hover:scale-105">
                  {t.joker.quickPlayCta}
                </span>
              </button>
            </div>

            {/* 2. Instant Shareable Play Link (Friends Join as Demo in 1 Click!) */}
            <QuickPlayLinkCard
              fixedGame="joker"
              variant={createVariant}
              teamMode={createTeamMode}
              wager={createWager}
              compact
            />

            {/* 3. Custom Table Builder + Active & Recent Tables (Compact 2-Col Grid) */}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
              {/* Streamlined Custom 4P Table Builder */}
              <div className="space-y-4 rounded-3xl border border-purple-500/30 bg-[#0e1426] p-5 shadow-xl">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-black text-white sm:text-lg">
                      {t.joker.createTableTitle}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">{t.joker.createTableSub}</p>
                  </div>
                  <span className="rounded-xl border border-purple-400/30 bg-purple-500/15 px-2.5 py-1 font-mono text-[11px] font-black text-purple-200">
                    {createVariant === "nines" ? t.joker.modeNinesShort : t.joker.modeStandardShort}{" "}
                    • {createTeamMode === "pairs" ? t.joker.teamPairsShort : t.joker.teamSoloShort}
                  </span>
                </div>

                {/* Core Choices: Format + Length */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      {t.joker.teamModeLabel}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(["solo", "pairs"] as const).map((tm) => (
                        <button
                          key={tm}
                          type="button"
                          onClick={() => setCreateTeamMode(tm)}
                          className={`cursor-pointer rounded-xl border px-2.5 py-2 text-xs font-black transition ${
                            createTeamMode === tm
                              ? tm === "pairs"
                                ? "border-teal-400 bg-teal-500/20 text-teal-100"
                                : "border-purple-400 bg-purple-500/25 text-white"
                              : "border-slate-800 bg-slate-900/75 text-slate-300 hover:border-slate-700"
                          }`}
                        >
                          {tm === "pairs" ? t.joker.teamPairsShort : t.joker.teamSoloShort}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      Mode
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(["standard", "nines"] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setCreateVariant(v)}
                          className={`cursor-pointer rounded-xl border px-2.5 py-2 text-xs font-black transition ${
                            createVariant === v
                              ? "border-purple-400 bg-purple-500/25 text-white"
                              : "border-slate-800 bg-slate-900/75 text-slate-300 hover:border-slate-700"
                          }`}
                        >
                          {v === "standard" ? t.joker.modeStandardShort : t.joker.modeNinesShort}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Stake Presets */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-400">
                    <span>{t.joker.stakeLabel}</span>
                    <span className="font-mono text-emerald-400">{formatMoney(createWager)}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {STAKE_PRESETS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCreateWager(amt)}
                        className={`cursor-pointer rounded-xl px-3 py-1.5 font-mono text-xs font-black transition ${
                          createWager === amt
                            ? "bg-emerald-400 text-slate-950 shadow-md shadow-emerald-500/20"
                            : "border border-slate-700/80 bg-slate-900 text-slate-300 hover:border-emerald-400/50"
                        }`}
                      >
                        {formatMoney(amt)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Collapsible Advanced Rules, NPC Bots & Friends Picker (Keeps Page Clean & Short!) */}
                <div className="overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-950/60">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedRules((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-bold text-slate-200 transition hover:bg-white/[0.03]"
                  >
                    <span className="flex items-center gap-2">
                      <span>⚙️</span>
                      <span>
                        {showAdvancedRules ? t.joker.advancedRulesHide : t.joker.advancedRulesBtn}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-400">
                      <span className="hidden rounded-lg bg-slate-900 px-2 py-0.5 text-amber-300 sm:inline">
                        {createKhishti === "fixed"
                          ? t.joker.khishtiFixedShort
                          : t.joker.khishtiPerTrickShort}
                      </span>
                      <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-purple-200">
                        {npcOptions.find((o) => o.id === createBotProfile)?.label}
                      </span>
                      <span>{showAdvancedRules ? "▲" : "▼"}</span>
                    </span>
                  </button>

                  {showAdvancedRules && (
                    <div className="nv-fade-slide space-y-3 border-t border-slate-800/80 p-3.5">
                      {/* Khishti Rule */}
                      <div className="grid gap-2 sm:grid-cols-2">
                        {(["fixed", "per_trick"] as const).map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setCreateKhishti(k)}
                            className={`cursor-pointer rounded-xl border p-2.5 text-left text-xs font-black transition ${
                              createKhishti === k
                                ? "border-amber-400 bg-amber-500/15 text-amber-200"
                                : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700"
                            }`}
                          >
                            {k === "fixed" ? t.joker.khishtiFixed : t.joker.khishtiPerTrick}
                          </button>
                        ))}
                      </div>

                      {/* Double Pass Bonus when in 2v2 Pairs */}
                      {createTeamMode === "pairs" && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-500/30 bg-teal-950/30 px-3 py-2">
                          <span className="text-[11px] font-semibold text-teal-200">
                            {t.joker.teamPairsHint}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase text-slate-400">
                              {t.joker.doublePassLabel}:
                            </span>
                            {([100, 50] as const).map((dp) => (
                              <button
                                key={dp}
                                type="button"
                                onClick={() => setCreateDoublePassBonus(dp)}
                                className={`cursor-pointer rounded-lg px-2 py-1 text-[11px] font-black transition ${
                                  createDoublePassBonus === dp
                                    ? "bg-emerald-400 text-slate-950"
                                    : "border border-slate-700 bg-slate-900 text-slate-300"
                                }`}
                              >
                                +{dp}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* NPC Personality Selector */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-purple-200">
                          {t.joker.npcSectionTitle}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {npcOptions.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setCreateBotProfile(opt.id)}
                              className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                                createBotProfile === opt.id
                                  ? opt.id === "hammer"
                                    ? "border-rose-400 bg-rose-500/25 text-rose-100"
                                    : "border-purple-400 bg-purple-500/30 text-white"
                                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-purple-400/50"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {npcOptions.find((o) => o.id === createBotProfile)?.desc}
                        </p>
                      </div>

                      {/* Pre-invite friends picker */}
                      {friends.length > 0 && (
                        <div>
                          <div className="mb-1.5 text-[11px] font-bold text-slate-400">
                            {t.joker.selectFriendsHint} ({selectedFriendIds.length}/3):
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {friends.map((f) => {
                              const picked = selectedFriendIds.includes(f.userId);
                              return (
                                <button
                                  key={f.userId}
                                  type="button"
                                  onClick={() => toggleCreateFriend(f.userId)}
                                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                                    picked
                                      ? "border-purple-400 bg-purple-500/30 text-white"
                                      : "border-slate-700 bg-slate-900 text-slate-300 hover:border-purple-400/50"
                                  }`}
                                >
                                  {picked ? "✓ " : "+ "}
                                  {f.username} {f.online ? "●" : ""}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                        <input
                          type="checkbox"
                          checked={autoFillBots}
                          onChange={(e) => setAutoFillBots(e.target.checked)}
                          className="h-4 w-4 accent-purple-500"
                        />
                        {t.joker.fillBotsOption}
                      </label>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap gap-2.5 pt-0.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleQuickSoloBots()}
                    className="flex-1 cursor-pointer rounded-2xl bg-gradient-to-r from-purple-500 via-fuchsia-500 to-amber-400 px-4 py-3 text-xs font-black text-slate-950 shadow-lg shadow-purple-500/25 transition hover:brightness-110 disabled:opacity-50"
                  >
                    {t.joker.createSoloBots}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCreateTable()}
                    className="cursor-pointer rounded-2xl border border-purple-400/50 bg-purple-500/20 px-4 py-3 text-xs font-black text-purple-100 transition hover:bg-purple-500/30 disabled:opacity-50"
                  >
                    {t.joker.createFriendsTable}
                  </button>
                </div>
              </div>

              {/* Active & Recent Tables List (Bounded Scroll Height!) */}
              <div className="flex flex-col rounded-3xl border border-slate-800/90 bg-[#0d1222] p-5 shadow-xl">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-black uppercase tracking-wider text-slate-200">
                    {t.joker.activeTables}
                  </h2>
                  <button
                    type="button"
                    onClick={() => void loadSocialData()}
                    className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-300 transition hover:border-purple-400/50 hover:text-white"
                  >
                    {t.common.refresh}
                  </button>
                </div>

                {matches.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-400">
                    {t.joker.noTablesYet}
                  </div>
                ) : (
                  <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                    {matches.map((m) => {
                      const invited = m.seats.some(
                        (s) => s.type === "invited" && s.userId === user?.id,
                      );
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => openMatch(m)}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-3 text-left transition hover:border-purple-400/50 hover:bg-slate-800/80"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-lg bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase text-purple-300">
                                {m.variant === "nines" ? "9s" : "24h"}
                              </span>
                              {m.teamMode === "pairs" && (
                                <span className="rounded-lg bg-teal-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase text-teal-300">
                                  2v2
                                </span>
                              )}
                              <span
                                className={`rounded-lg px-1.5 py-0.5 text-[10px] font-black uppercase ${
                                  invited
                                    ? "bg-amber-500/25 text-amber-300"
                                    : m.status === "playing"
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : "bg-slate-800 text-slate-400"
                                }`}
                              >
                                {invited ? "INVITED" : m.status.toUpperCase()}
                              </span>
                              <span className="font-mono text-xs font-bold text-emerald-400">
                                {m.isPracticeMode ? "FREE" : formatMoney(m.wager)}
                              </span>
                            </div>
                            <div className="mt-1 truncate text-xs text-slate-300">
                              {m.seats
                                .map((s) => (s.type === "open" ? "Open" : s.username))
                                .join(" • ")}
                            </div>
                          </div>
                          <span className="shrink-0 text-xs font-black text-purple-300">→</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 4. Ultra-Clear 3-Step Visual "How Georgian Joker Works" Strip */}
            <div className="rounded-3xl border border-purple-500/20 bg-[#0c1121]/90 p-5 shadow-lg">
              <div className="mb-3 text-xs font-black uppercase tracking-widest text-purple-300">
                ✨ {t.joker.howToPlayTitle}
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="rounded-2xl border border-white/[0.06] bg-slate-950/60 p-3.5">
                  <div className="text-xs font-black text-white">🎯 {t.joker.howStep1Title}</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {t.joker.howStep1Desc}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/[0.06] bg-slate-950/60 p-3.5">
                  <div className="text-xs font-black text-amber-200">
                    🃏 {t.joker.howStep2Title}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {t.joker.howStep2Desc}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/[0.06] bg-slate-950/60 p-3.5">
                  <div className="text-xs font-black text-emerald-300">
                    🏆 {t.joker.howStep3Title}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {t.joker.howStep3Desc}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )
      ) : tab === "friends" ? (
        /* ======================== FRIENDS TAB ======================== */
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#101528] p-5">
            <h2 className="text-sm font-black uppercase tracking-wider text-purple-300">
              {t.pvp.findAddFriends}
            </h2>
            <form onSubmit={(e) => void handleSearchPlayers(e)} className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.pvp.searchUserPlaceholder}
                className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-base text-white sm:text-xs"
              />
              <button
                type="submit"
                disabled={searching}
                className="cursor-pointer rounded-xl bg-purple-500 px-4 py-2 text-xs font-black text-white hover:bg-purple-400"
              >
                {searching ? "..." : "🔍"}
              </button>
            </form>
            {searchResults.length > 0 && (
              <div className="space-y-2">
                {searchResults.map((u) => (
                  <div
                    key={u.userId}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/80 px-3.5 py-2.5"
                  >
                    <span className="text-xs font-bold text-white">{u.username}</span>
                    {u.relation === "none" ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await friendsApi.sendRequest(u.username);
                          showToast(`Sent friend request to ${u.username}`);
                          void loadSocialData();
                          setSearchResults((prev) =>
                            prev.map((x) =>
                              x.userId === u.userId ? { ...x, relation: "outgoing" } : x,
                            ),
                          );
                        }}
                        className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1 text-xs font-black text-slate-950"
                      >
                        {t.pvp.addFriend}
                      </button>
                    ) : (
                      <span className="text-[11px] font-bold uppercase text-slate-400">
                        {u.relation}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {incomingReqs.length > 0 && (
              <div className="space-y-2 pt-2">
                <div className="text-xs font-bold text-amber-300">{t.pvp.incomingFriendReqs}</div>
                {incomingReqs.map((r) => (
                  <div
                    key={r.friendshipId}
                    className="flex items-center justify-between rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5"
                  >
                    <span className="text-xs font-bold text-white">{r.username}</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await friendsApi.accept(r.friendshipId);
                          void loadSocialData();
                          void refreshPendingCounts();
                        }}
                        className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1 text-xs font-black text-slate-950"
                      >
                        {t.common.accept}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await friendsApi.decline(r.friendshipId);
                          void loadSocialData();
                          void refreshPendingCounts();
                        }}
                        className="cursor-pointer rounded-lg bg-slate-800 px-3 py-1 text-xs font-bold text-slate-300"
                      >
                        {t.common.decline}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#101528] p-5">
            <h2 className="text-sm font-black uppercase tracking-wider text-emerald-300">
              {t.pvp.yourFriends} ({friends.length})
            </h2>
            {friends.length === 0 ? (
              <p className="text-xs text-slate-500">{t.pvp.noFriendsYet}</p>
            ) : (
              <div className="space-y-2">
                {friends.map((f) => (
                  <div
                    key={f.userId}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5"
                  >
                    <div>
                      <div className="text-xs font-black text-white">
                        {f.online ? "🟢 " : "⚫ "}
                        {f.username}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const res = await jokerApi.create({
                          friendUserIds: [f.userId],
                          fillBots: true,
                          variant: createVariant,
                          khishtiMode: createKhishti,
                          wager: createWager,
                        });
                        openMatch(res.match);
                      }}
                      className="cursor-pointer rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-black text-white hover:bg-purple-400"
                    >
                      🃏 {t.joker.inviteFriendBtn}
                    </button>
                  </div>
                ))}
              </div>
            )}
            {outgoingReqs.length > 0 && (
              <div className="pt-2 text-xs text-slate-400">
                Pending sent: {outgoingReqs.map((o) => o.username).join(", ")}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ======================== ELO LEADERBOARD TAB ======================== */
        <div className="overflow-hidden rounded-2xl border border-purple-500/25 bg-[#101528] shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
            <h2 className="text-base font-black text-white">🏆 {t.joker.rankingsTitle}</h2>
            <button
              type="button"
              onClick={() => void loadLeaderboard()}
              className="cursor-pointer rounded-lg border border-slate-700 px-3 py-1 text-xs font-bold text-slate-300 hover:text-white"
            >
              {t.common.refresh}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="bg-slate-950/70 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">{t.liveFeed.colPlayer}</th>
                  <th className="px-4 py-3 text-right">ELO</th>
                  <th className="px-4 py-3 text-right">W / L</th>
                  <th className="px-4 py-3 text-right">★ {t.joker.colPremiums}</th>
                  <th className="px-4 py-3 text-right">{t.joker.colBestScore}</th>
                  <th className="px-4 py-3 text-right">Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {leaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No Georgian Joker matches completed yet — claim the #1 throne!
                    </td>
                  </tr>
                ) : (
                  leaderboard.map((row) => (
                    <tr key={row.userId} className="hover:bg-slate-900/50">
                      <td className="px-4 py-3 font-mono font-black text-amber-300">#{row.rank}</td>
                      <td className="px-4 py-3 font-bold text-white">
                        {row.online ? "🟢 " : ""}
                        {row.username}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-black text-purple-300">
                        {row.elo}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300">
                        {row.wins} / {row.losses}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-amber-300">
                        {row.premiumsEarned}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-200">
                        {row.highestScore}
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
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

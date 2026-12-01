"use client";

import {
  type DurakLeaderboardEntry,
  type DurakMatchView,
  type FriendProfile,
  type SearchPlayerProfile,
  durakApi,
  friendsApi,
} from "@/lib/apiTransport";
import {
  DEFAULT_DURAK_WAGER,
  type DurakAction,
  type DurakVariant,
  SUIT_SYMBOL,
} from "@casino/game-durak/logic";
import { formatMoney } from "@casino/game-sdk";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { DurakBoardCanvas } from "./DurakBoardCanvas";
import { GameIcon } from "./GameIcon";
import { MatchChat } from "./MatchChat";

type ArenaTab = "play" | "friends" | "leaderboard";

const STAKE_PRESETS = [1000, 2500, 5000, 10_000, 25_000, 50_000]; // $10 .. $500

export function DurakArena() {
  const router = useRouter();
  const searchParams = useSearchParams();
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
  const [copiedTag, setCopiedTag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activeMatchIdRef = useRef<string | null>(null);
  activeMatchIdRef.current = activeMatch?.id ?? null;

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
          setActiveMatch(incoming);
          setCustomStakeDollars(String(incoming.wager / 100));
        }
        if (incoming.status === "game_over" || incoming.status === "finished") {
          void loadLeaderboard();
          void refreshUser();
        }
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

  const openMatchRoom = (match: DurakMatchView) => {
    setError(null);
    setActiveMatch(match);
    setCustomStakeDollars(String(match.wager / 100));
    router.replace(`/durak?match=${match.id}`, { scroll: false });
  };

  const leaveMatchRoom = () => {
    setActiveMatch(null);
    setError(null);
    router.replace("/durak", { scroll: false });
    void loadSocialAndMatches();
    void loadLeaderboard();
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
      try {
        const res = await durakApi.action(activeMatchIdRef.current, action);
        setActiveMatch(res.match);
        if (res.match.status === "game_over") {
          void refreshUser();
          void loadLeaderboard();
        }
      } catch (err) {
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
      setActiveMatch(res.match);
      flashNotice(
        res.match.status === "negotiating"
          ? "Both players voted Retry — agree on stakes for the next game!"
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
      (view.legalActions.canAttackCardIds.length > 0 ||
        view.legalActions.canDefendPairs.length > 0 ||
        view.legalActions.canTransferCardIds.length > 0 ||
        view.legalActions.canPass ||
        view.legalActions.canTake);

    const iWon = activeMatch.winnerUserId === user.id;
    const isDraw = activeMatch.status === "game_over" && activeMatch.winnerUserId === null;

    return (
      <div className="mx-auto max-w-7xl space-y-3.5 px-3 py-4 pb-20 sm:space-y-5 sm:px-6 sm:py-6 lg:pb-6">
        {/* Top Match Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-800 bg-[#0d1424] px-3 py-2.5 sm:px-4 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={leaveMatchRoom}
              className="min-h-[36px] shrink-0 cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white sm:px-3"
            >
              ← Arena
            </button>
            <GameIcon slug="durak" className="hidden h-8 w-8 shrink-0 sm:block" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="truncate text-xs font-black text-white sm:text-sm">
                  Durak PvP Room
                </h1>
                <span className="shrink-0 rounded-md bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-rose-300 sm:px-2 sm:text-[10px]">
                  {activeMatch.variant === "perevodnoy" ? "Perevodnoy" : "Podkidnoy"}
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

          <div className="flex shrink-0 items-center gap-2">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-1 text-right sm:px-3 sm:py-1.5">
              <div className="text-[8px] font-bold uppercase tracking-widest text-emerald-300/80 sm:text-[9px]">
                Pot (0% Rake)
              </div>
              <div className="font-mono text-xs font-black text-emerald-400 sm:text-sm">
                {formatMoney(pot)}
              </div>
            </div>
          </div>
        </div>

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

        {/* Main 2-Column Desktop / Single-Column Mobile Workspace + Live Match Chat */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
          <div className="min-w-0 space-y-3.5 sm:space-y-4">
            {/* Players Strip (Compact 2-Col on Mobile) */}
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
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
                  className={`flex flex-col justify-between gap-1.5 rounded-2xl border px-3 py-2.5 sm:flex-row sm:items-center sm:px-4 sm:py-3 ${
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
                      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                        <span className="truncate text-xs font-black text-white sm:text-sm">
                          {seat.username}
                        </span>
                        {isMe && (
                          <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[8px] font-black text-emerald-300 sm:px-1.5 sm:text-[9px]">
                            YOU
                          </span>
                        )}
                        {role && (
                          <span
                            className={`rounded px-1 py-0.5 text-[8px] font-black uppercase sm:px-1.5 sm:text-[9px] ${
                              role === "ATTACKER"
                                ? "bg-amber-400/20 text-amber-300"
                                : "bg-sky-400/20 text-sky-300"
                            }`}
                          >
                            {role}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 sm:text-[11px]">
                        {seat.elo} ELO • {seat.score}W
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
                      {seat.ready ? "✓ READY" : "Waiting"}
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
                      Waiting for {opp.username} to accept your Durak challenge...
                    </h2>
                    <p className="mt-2 text-xs text-slate-400">
                      Proposed Stake:{" "}
                      <span className="font-mono font-bold text-emerald-400">
                        {formatMoney(activeMatch.wager)}
                      </span>{" "}
                      • Rules:{" "}
                      <span className="font-bold text-rose-300">
                        {activeMatch.variant === "perevodnoy"
                          ? "Perevodnoy (Transfer)"
                          : "Podkidnoy (Throw-in)"}
                      </span>
                    </p>
                    <div className="mt-5 flex justify-center">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeclineInvite(activeMatch.id)}
                        className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
                      >
                        Cancel Challenge
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="text-xl font-black text-white">
                      {opp.username} challenged you to 1v1 Durak!
                    </h2>
                    <p className="mt-2 text-xs text-slate-300">
                      Proposed Stake:{" "}
                      <span className="font-mono font-bold text-emerald-400">
                        {formatMoney(activeMatch.wager)}
                      </span>{" "}
                      • Variant:{" "}
                      <span className="font-bold text-rose-300">
                        {activeMatch.variant === "perevodnoy"
                          ? "Perevodnoy (Transfer)"
                          : "Podkidnoy (Throw-in)"}
                      </span>
                    </p>
                    <div className="mt-5 flex justify-center gap-3">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAcceptInvite(activeMatch.id)}
                        className="cursor-pointer rounded-xl bg-rose-500 px-6 py-2.5 text-xs font-black text-white shadow-lg hover:bg-rose-400"
                      >
                        Accept & Enter Room
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeclineInvite(activeMatch.id)}
                        className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800"
                      >
                        Decline
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* PHASE 2: STAKE & RULES NEGOTIATION */}
            {activeMatch.status === "negotiating" && (
              <div className="rounded-3xl border border-rose-500/30 bg-gradient-to-br from-[#161020] via-[#0d1424] to-[#0a1b1b] p-6 shadow-2xl sm:p-8">
                <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-5 sm:flex-row sm:items-center">
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-widest text-rose-400">
                      Step 1 • Agree on Stake & Rules
                    </div>
                    <h2 className="mt-1 text-2xl font-black text-white">
                      Set Your Stake (Default $50.00)
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">
                      Either player can adjust the wager or rules. Both players must click Ready to
                      deal the 36-card deck.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-emerald-500/30 bg-slate-950/80 px-5 py-3 text-center">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Winner Takes All
                    </div>
                    <div className="font-mono text-2xl font-black text-emerald-400">
                      {formatMoney(pot)}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {formatMoney(activeMatch.wager)} each • 0% rake
                    </div>
                  </div>
                </div>

                {/* Variant Selector */}
                <div className="mt-5">
                  <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Durak Rules Variant
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {(
                      [
                        {
                          id: "podkidnoy",
                          title: "Podkidnoy (Throw-in)",
                          desc: "Classic Durak — throw in matching ranks to overload the defender.",
                        },
                        {
                          id: "perevodnoy",
                          title: "Perevodnoy (Transfer)",
                          desc: "Defender can pass an undefended attack back by playing the same rank!",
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
                                ACTIVE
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
                    Stake Per Player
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
                        className="w-28 bg-transparent py-2 pr-3 font-mono text-xs font-bold text-white outline-none"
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
                      Propose Amount
                    </button>
                    <span className="text-[11px] text-slate-400">
                      Your Balance:{" "}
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
                    Leave & Finish Match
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
                      ? `✓ Ready! Waiting for ${opp.username}...`
                      : `Agree on ${formatMoney(activeMatch.wager)} & Ready Up`}
                  </button>
                </div>
              </div>
            )}

            {/* PHASE 3 & 4: LIVE DURAK TABLE + GAME OVER OVERLAY */}
            {(activeMatch.status === "playing" || activeMatch.status === "game_over") && view && (
              <div className="relative space-y-3">
                {/* PixiJS 60fps Durak Card Table */}
                <div className="relative">
                  <DurakBoardCanvas
                    view={view}
                    canAct={myTurnCanAct}
                    muted={muted}
                    onAction={(act) => void handleDurakAction(act)}
                  />

                  {/* Post-Game Retry / Finish Overlay */}
                  {activeMatch.status === "game_over" && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-slate-950/80 p-4 backdrop-blur-sm">
                      <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-[#0d1424] p-6 text-center shadow-2xl">
                        <div className="text-xs font-black uppercase tracking-widest text-amber-400">
                          GAME #{activeMatch.gamesPlayed} COMPLETE •{" "}
                          {(activeMatch.winReason ?? "emptied").toUpperCase()}
                        </div>
                        <h2
                          className={`mt-2 text-3xl font-black ${
                            isDraw ? "text-sky-300" : iWon ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {isDraw ? "DRAW!" : iWon ? "VICTORY!" : "DURAK!"}
                        </h2>
                        <p className="mt-1.5 text-xs text-slate-300">
                          {isDraw
                            ? `Both hands emptied simultaneously — ${formatMoney(activeMatch.wager)} refunded to each player.`
                            : iWon
                              ? `You emptied your hand first and won the ${formatMoney(pot)} pot (+${formatMoney(activeMatch.wager)} profit)!`
                              : `${opp.username} won the ${formatMoney(pot)} pot. Ready for revenge?`}
                        </p>

                        <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3 font-mono text-sm font-black text-white">
                          {activeMatch.p1.username} {activeMatch.p1.score} – {activeMatch.p2.score}{" "}
                          {activeMatch.p2.username}
                        </div>

                        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                          <button
                            type="button"
                            disabled={busy || me.rematch}
                            onClick={() => void handleRematch()}
                            className="flex-1 cursor-pointer rounded-xl bg-emerald-500 px-4 py-3 text-xs font-black text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:opacity-60"
                          >
                            {me.rematch
                              ? `✓ Waiting for ${opp.username}...`
                              : opp.rematch
                                ? "🔄 Accept Retry (Rematch)"
                                : "🔄 Retry (Rematch)"}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleFinishSeries()}
                            className="flex-1 cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-bold text-slate-200 transition hover:bg-slate-800"
                          >
                            🏁 Finish Match
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Live Action Controls & Event Ticker */}
                <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#0d1424] px-3.5 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4">
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 rounded-lg border border-amber-500/30 bg-amber-950/40 px-2 py-1 font-mono text-xs font-black text-amber-300">
                      Trump {SUIT_SYMBOL[view.trumpSuit]}
                    </span>
                    <span className="text-xs font-semibold text-slate-200">{view.lastEvent}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeMatch.status === "playing" && view.legalActions.canPass && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDurakAction({ type: "pass" })}
                        className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-50 sm:flex-none"
                      >
                        {view.phase === "taking"
                          ? "✓ Done Throwing In (Let Take)"
                          : "✓ End Bout (Bita)"}
                      </button>
                    )}

                    {activeMatch.status === "playing" && view.legalActions.canTake && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDurakAction({ type: "take" })}
                        className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300 active:scale-[0.98] disabled:opacity-50 sm:flex-none"
                      >
                        📥 Take Cards
                      </button>
                    )}

                    {activeMatch.status === "playing" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleForfeit()}
                        className="min-h-[44px] cursor-pointer rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-900/50"
                      >
                        Resign
                      </button>
                    )}
                  </div>
                </div>

                {/* Subtle quick rules bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/70 bg-slate-950/60 px-3.5 py-2 text-[11px] text-slate-400 sm:px-4">
                  <span>
                    <strong className="text-slate-200">Tip:</strong> Tap any glowing card to{" "}
                    {view.attacker === mySeat
                      ? "attack or throw in matching ranks"
                      : "beat an attacking card (higher same suit or Trump)"}
                    .
                  </span>
                  <span className="font-mono text-slate-500">
                    {view.deckCount} Talon • {view.discardCount} Bita
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Live Match Chat Room (Sidebar on Desktop, Floating Bottom Sheet on Mobile) */}
          <MatchChat
            game="durak"
            matchId={activeMatch.id}
            opponentUsername={opp.username}
            opponentOnline={opp.online}
            accent="rose"
          />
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
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      {/* Arena Header */}
      <section className="relative overflow-hidden rounded-3xl border border-rose-500/30 bg-gradient-to-br from-[#230c17] via-[#10182b] to-[#0a1d19] p-6 shadow-2xl sm:p-8">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-rose-500/15 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-rose-400/35 bg-slate-950/80 p-1.5 shadow-lg">
              <GameIcon slug="durak" className="h-14 w-14" />
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-widest text-rose-400">
                1v1 Real-Time 36-Card PvP • 0% House Rake
              </div>
              <h1 className="mt-0.5 text-2xl font-black tracking-tight text-white sm:text-3xl">
                Durak PvP Arena
              </h1>
              <p className="mt-1 max-w-xl text-xs text-slate-300 sm:text-sm">
                Add friends, challenge them to Podkidnoy or Perevodnoy Durak, agree on stakes
                (default $50), play live, rematch anytime, and climb the ELO leaderboard.
              </p>
            </div>
          </div>

          {user ? (
            <button
              type="button"
              onClick={() => void handleCopyTag()}
              className="cursor-pointer rounded-2xl border border-slate-700/80 bg-slate-950/75 px-4 py-3 text-left transition hover:border-rose-400/50"
            >
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                {copiedTag ? "✓ Copied Friend Tag!" : "Your Friend Tag (Click to Copy)"}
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
                Instant Play ($1,000)
              </button>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                Sign In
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
                label: "Play & Challenges",
                badge: incomingChallenges.length,
              },
              {
                id: "friends",
                label: `Friends (${friends.length})`,
                badge: incomingFriends.length,
              },
              {
                id: "leaderboard",
                label: "Leaderboard",
                badge: 0,
              },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                router.replace(t.id === "play" ? "/durak" : `/durak?tab=${t.id}`, {
                  scroll: false,
                });
              }}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
                tab === t.id
                  ? "bg-rose-500 text-white shadow-lg shadow-rose-500/20"
                  : "border border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:text-white"
              }`}
            >
              <span>{t.label}</span>
              {t.badge > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[10px] font-black text-slate-950">
                  {t.badge}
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
          {!user ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-8 text-center">
              <h2 className="text-lg font-black text-white">Sign in to play Durak with friends</h2>
              <p className="mt-1 text-xs text-slate-400">
                Create an account or start Instant Play with $1,000 credits to add friends and
                challenge them.
              </p>
              <div className="mt-4 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void loginAsGuest()}
                  className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
                >
                  Start Instant Play ($1,000)
                </button>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Sign In / Register
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Incoming Invites */}
              {incomingChallenges.length > 0 && (
                <div className="space-y-2.5">
                  <h2 className="text-xs font-black uppercase tracking-widest text-rose-400">
                    Incoming Durak Challenges ({incomingChallenges.length})
                  </h2>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {incomingChallenges.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-4 rounded-2xl border border-rose-500/40 bg-rose-950/20 p-4"
                      >
                        <div>
                          <div className="text-sm font-black text-white">
                            {m.p1.username} challenged you!
                          </div>
                          <div className="mt-0.5 text-xs text-slate-300">
                            Stake:{" "}
                            <span className="font-mono font-bold text-emerald-400">
                              {formatMoney(m.wager)}
                            </span>{" "}
                            • {m.variant === "perevodnoy" ? "Perevodnoy" : "Podkidnoy"}
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleAcceptInvite(m.id)}
                            className="cursor-pointer rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-black text-white hover:bg-rose-400"
                          >
                            Accept & Enter Room
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeclineInvite(m.id)}
                            className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
                          >
                            Decline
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
                    Active Match Rooms ({activeRooms.length})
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
                              Stake {formatMoney(m.wager)} • {m.variant} • Score {m.p1.score}–
                              {m.p2.score}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openMatchRoom(m)}
                            className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400"
                          >
                            Open Table
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quick Challenge Friends List */}
              <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-black text-white">Challenge a Friend to Durak</h2>
                    <p className="text-xs text-slate-400">
                      Starts at $50.00 default stake — you can negotiate the stake & rules together
                      in the room.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("friends")}
                    className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800"
                  >
                    + Add Friends
                  </button>
                </div>

                {friends.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center text-xs text-slate-400">
                    You haven&apos;t added any friends yet. Head to the{" "}
                    <button
                      type="button"
                      onClick={() => setTab("friends")}
                      className="cursor-pointer font-bold text-rose-400 underline"
                    >
                      Friends tab
                    </button>{" "}
                    to find players and add them first!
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
                              {f.online ? "Online now" : "Offline"}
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
                            Challenge ($50)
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
                    Recent Completed Series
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
              Sign in to search players and manage your friends list.
            </div>
          ) : (
            <>
              {/* Search Players */}
              <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                <h2 className="text-sm font-black text-white">Find & Add Friends</h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Search any Neon Vault player by username (friends work across both Durak and
                  Backgammon!).
                </p>
                <div className="mt-3 flex gap-2">
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Type at least 2 letters of username..."
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-xs text-white outline-none focus:border-rose-500"
                  />
                </div>

                {searching && (
                  <div className="mt-3 text-xs text-slate-400">Searching players...</div>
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
                          <span className="text-[11px] font-bold text-emerald-400">✓ Friends</span>
                        ) : p.relation === "outgoing" ? (
                          <span className="text-[11px] font-bold text-amber-300">Request Sent</span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSendFriendRequest(p.username)}
                            className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
                          >
                            {p.relation === "incoming" ? "Accept Friend" : "Add Friend"}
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
                    Incoming Friend Requests ({incomingFriends.length})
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
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeclineOrRemoveFriend(f.friendshipId, true)}
                            className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300"
                          >
                            Decline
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
                    Sent Requests ({outgoingFriends.length})
                  </h2>
                  <div className="mt-3 space-y-2">
                    {outgoingFriends.map((f) => (
                      <div
                        key={f.friendshipId}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5"
                      >
                        <span className="text-xs font-bold text-slate-200">{f.username}</span>
                        <span className="text-[11px] text-amber-300">Pending acceptance...</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Friends List */}
              <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
                <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">
                  Your Friends ({friends.length})
                </h2>
                {friends.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-400">No friends yet — search above!</p>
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
                            Challenge $50
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeclineOrRemoveFriend(f.friendshipId, false)}
                            className="cursor-pointer rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 hover:text-rose-300"
                          >
                            Remove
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
                Durak Player Rankings (ELO)
              </h2>
              <button
                type="button"
                onClick={() => void loadLeaderboard()}
                className="cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-[11px] font-bold text-slate-300 hover:text-white"
              >
                Refresh
              </button>
            </div>

            {leaderboard.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No ranked Durak games completed yet — challenge a friend to claim #1!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800/80 bg-slate-950/60 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Rank</th>
                      <th className="px-5 py-3">Player</th>
                      <th className="px-5 py-3 text-right">ELO</th>
                      <th className="px-5 py-3 text-right">W – L – D</th>
                      <th className="px-5 py-3 text-right">Win %</th>
                      <th className="px-5 py-3 text-right">Streak</th>
                      <th className="px-5 py-3 text-right">Net Profit</th>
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
                                  YOU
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

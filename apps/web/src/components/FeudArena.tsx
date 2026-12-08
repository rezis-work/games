"use client";

import {
  type FeudLeaderboardEntry,
  type FeudMatchView,
  type FriendProfile,
  feudApi,
  friendsApi,
} from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import { FeudSoundEngine } from "@casino/game-family-feud/audio";
import {
  FAST_MONEY_TARGET_SCORE,
  FEUD_BOT_PROFILES,
  type FeudBotProfile,
  type FeudMode,
  type FeudTeam,
} from "@casino/game-family-feud/logic";
import { formatMoney } from "@casino/game-sdk";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";
import { GameNavigatorBar } from "./GameNavigatorBar";
import { MatchChat } from "./MatchChat";
import { QuickPlayLinkCard, WaitingShareLinkBar } from "./QuickPlayLinkCard";
import { FullscreenButton, useFullscreenMode } from "./useFullscreenMode";

const STAKE_PRESETS = [
  { label: "Free Party", minor: 0 },
  { label: "$10", minor: 1_000 },
  { label: "$25", minor: 2_500 },
  { label: "$50", minor: 5_000 },
  { label: "$100", minor: 10_000 },
] as const;

const FEUD_RULES = [
  "Face-Off: One player from each team steps up to the podium and races to BUZZ IN (Spacebar or button). Hitting the #1 top answer wins immediate control; lower answers give the opponent 1 chance to top it.",
  "Play or Pass: The Face-Off winner chooses to PLAY (try to clear the board) or PASS (force the other team to play).",
  "3 Strikes & The Steal: Reveal all answers before 3 strikes (X X X) to bank the Round Pot. On 3 strikes, the opposing team huddles for ONE answer to STEAL the entire pot!",
  "4 Escalating Rounds (1×, 1×, 2×, 3×) + Sudden Death on ties, followed by the 200-Point FAST MONEY rapid-fire bonus round (20s Pass 1, 25s Pass 2 with no duplicate answers)!",
] as const;

export function FeudArena() {
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const { user, muted, loginAsGuest, setAuthModalOpen, subscribeRealtime, refreshUser } =
    useCasino();

  const urlMatchId = searchParams.get("match");
  const [tab, setTab] = useState<"play" | "leaderboard">("play");
  const [selectedMode, setSelectedMode] = useState<FeudMode>("classic_4");
  const [selectedBot, setSelectedBot] = useState<FeudBotProfile>("professional");
  const [customTeam1, setCustomTeam1] = useState("");
  const [selectedWager, setSelectedWager] = useState(0); // Default Free Party for easy 2–10P play!
  const [matches, setMatches] = useState<FeudMatchView[]>([]);
  const [friends, setFriends] = useState<FriendProfile[]>([]);
  const [leaderboard, setLeaderboard] = useState<FeudLeaderboardEntry[]>([]);
  const [activeMatch, setActiveMatch] = useState<FeudMatchView | null>(null);
  const [showRulesModal, setShowRulesModal] = useState(false);

  const [answerInput, setAnswerInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [botThinking, setBotThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [strikeOverlayCount, setStrikeOverlayCount] = useState<number>(0);
  const [fmSecondsLeft, setFmSecondsLeft] = useState<number>(20);
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreenMode();

  const soundRef = useRef<FeudSoundEngine | null>(null);
  const lastEventSeqRef = useRef<number>(0);
  const answerInputRef = useRef<HTMLInputElement | null>(null);
  const botTimerRef = useRef<number | null>(null);
  const strikeTimerRef = useRef<number | null>(null);
  const fmTimeoutSentRef = useRef<string>("");

  // Initialize sound engine cleanly
  useEffect(() => {
    const s = new FeudSoundEngine();
    s.setMuted(muted);
    soundRef.current = s;
    return () => {
      s.destroy();
      soundRef.current = null;
    };
  }, [muted]);

  const loadHub = useCallback(async () => {
    try {
      const lbRes = await feudApi.leaderboard();
      setLeaderboard(lbRes.leaderboard);
      if (user) {
        const [mRes, fRes] = await Promise.all([
          feudApi.listMatches(),
          friendsApi.list().catch(() => ({ friends: [] })),
        ]);
        setMatches(mRes.matches);
        setFriends(fRes.friends);
      }
    } catch {
      // ignore transient errors
    }
  }, [user]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  // Open match from URL `?match=ID`
  useEffect(() => {
    if (!urlMatchId || !user || activeMatch?.id === urlMatchId) return;
    void feudApi
      .getMatch(urlMatchId)
      .then((res) => setActiveMatch(res.match))
      .catch(() => {});
  }, [urlMatchId, user, activeMatch?.id]);

  // Real-time WebSocket updates for live PvP & Party Team shows!
  useEffect(() => {
    return subscribeRealtime((ev) => {
      if (ev.type === "feud:update") {
        setMatches((prev) => {
          const idx = prev.findIndex((m) => m.id === ev.match.id);
          if (idx === -1) return [ev.match, ...prev];
          const copy = [...prev];
          copy[idx] = ev.match;
          return copy;
        });
        setActiveMatch((cur) => (cur?.id === ev.match.id ? ev.match : cur));
        if (ev.match.status === "game_over" || ev.match.status === "playing") {
          void refreshUser();
        }
      } else if (ev.type === "playlink:joined" && ev.game === "feud") {
        void feudApi
          .getMatch(ev.matchId)
          .then((res) => {
            setMatches((prev) => {
              const idx = prev.findIndex((m) => m.id === res.match.id);
              if (idx === -1) return [res.match, ...prev];
              const copy = [...prev];
              copy[idx] = res.match;
              return copy;
            });
            setActiveMatch((cur) => (cur?.id === res.match.id ? res.match : cur));
          })
          .catch(() => {});
      }
    });
  }, [subscribeRealtime, refreshUser]);

  // Fallback polling inside human lobby / live match so mobile WebSocket drops never stall a room
  const activeMatchId = activeMatch?.id ?? null;
  const activeIsBot = activeMatch?.isBotMatch ?? false;
  const activeStatus = activeMatch?.status ?? null;
  const activeView = activeMatch?.view ?? null;
  const activePhase = activeView?.phase ?? null;
  const activeEventSeq = activeView?.eventSeq ?? 0;
  const activeLastEvent = activeView?.lastEvent ?? null;
  const activeStrikes = activeView?.round.strikes ?? 0;
  const activeTurnTeam = activeView?.round.activeTeam ?? null;

  useEffect(() => {
    if (!activeMatchId || activeIsBot) return;
    if (activeStatus !== "lobby" && activeStatus !== "negotiating" && activeStatus !== "playing") {
      return;
    }
    const timer = window.setInterval(() => {
      void feudApi
        .getMatch(activeMatchId)
        .then((res) => setActiveMatch(res.match))
        .catch(() => {});
    }, 3500);
    return () => window.clearInterval(timer);
  }, [activeMatchId, activeIsBot, activeStatus]);

  // Sound FX + Dramatic Red X Strike Overlay driven by authoritative eventSeq!
  useEffect(() => {
    if (!activeMatchId || !activeLastEvent || activeEventSeq === 0) return;
    if (lastEventSeqRef.current === activeEventSeq) return;
    const isInitialLoad = lastEventSeqRef.current === 0;
    lastEventSeqRef.current = activeEventSeq;
    if (isInitialLoad) return;

    const s = soundRef.current;
    if (activeLastEvent === "buzz") {
      s?.buzz();
    } else if (activeLastEvent === "reveal" || activeLastEvent === "fast_money_answer") {
      s?.reveal(false);
    } else if (activeLastEvent === "control_won") {
      s?.reveal(true);
    } else if (
      activeLastEvent === "strike" ||
      activeLastEvent === "steal_opportunity" ||
      activeLastEvent === "steal_fail"
    ) {
      s?.strike();
      const xCount =
        activeLastEvent === "steal_opportunity" ? 3 : Math.max(1, Math.min(3, activeStrikes || 1));
      setStrikeOverlayCount(xCount);
      if (strikeTimerRef.current) window.clearTimeout(strikeTimerRef.current);
      strikeTimerRef.current = window.setTimeout(() => {
        setStrikeOverlayCount(0);
      }, 1150);
    } else if (activeLastEvent === "fast_money_duplicate") {
      s?.duplicate();
    } else if (
      activeLastEvent === "steal_success" ||
      activeLastEvent === "board_cleared" ||
      activeLastEvent === "fast_money_complete" ||
      activeLastEvent === "game_over"
    ) {
      s?.fanfare();
    }
  }, [activeMatchId, activeEventSeq, activeLastEvent, activeStrikes]);

  // Paced AI Bot reaction sequencer (for Solo vs AI mode!)
  const activeBotProfile = activeMatch?.botProfile ?? "professional";
  useEffect(() => {
    void activeEventSeq;
    if (botTimerRef.current) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    if (!activeMatchId || !activeIsBot || activeStatus !== "playing" || !activePhase) {
      setBotThinking(false);
      return;
    }

    const botShouldAct = activePhase === "face_off_buzz" || activeTurnTeam === "team2";
    if (!botShouldAct || activePhase === "finished") {
      setBotThinking(false);
      return;
    }

    let delayMs = 1150;
    if (activePhase === "face_off_buzz") {
      const [minB, maxB] = FEUD_BOT_PROFILES[activeBotProfile].buzzDelayMs;
      delayMs = Math.round(minB + Math.random() * (maxB - minB));
    } else if (activePhase === "play_or_pass") {
      delayMs = 950;
    } else {
      delayMs = 1350;
    }

    setBotThinking(activePhase !== "face_off_buzz");
    botTimerRef.current = window.setTimeout(() => {
      void feudApi
        .botTurn(activeMatchId)
        .then((res) => {
          setActiveMatch(res.match);
          setBotThinking(false);
        })
        .catch(() => {
          setBotThinking(false);
        });
    }, delayMs);

    return () => {
      if (botTimerRef.current) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
    };
  }, [
    activeMatchId,
    activeIsBot,
    activeStatus,
    activePhase,
    activeTurnTeam,
    activeEventSeq,
    activeBotProfile,
  ]);

  const sendAction = useCallback(
    async (payload: Parameters<typeof feudApi.action>[1]) => {
      if (!activeMatchId || busy) return;
      setBusy(true);
      setError(null);
      try {
        const res = await feudApi.action(activeMatchId, payload);
        setActiveMatch(res.match);
        setAnswerInput("");
        if (res.match.status === "game_over") {
          void refreshUser();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Action failed");
      } finally {
        setBusy(false);
      }
    },
    [activeMatchId, busy, refreshUser],
  );

  // Fast Money Live Countdown Timer (20s Pass 1 / 25s Pass 2)
  const fmPass = activeView?.fastMoney?.activePass ?? null;
  const fmStartedAt = activeView?.fastMoney?.passStartedAtMs ?? 0;
  const myTeam = activeMatch?.myTeam ?? null;
  const winnerTeam = activeView?.winnerTeam ?? null;

  useEffect(() => {
    if (
      !activeMatchId ||
      (activePhase !== "fast_money_p1" && activePhase !== "fast_money_p2") ||
      !fmPass ||
      !fmStartedAt
    ) {
      return;
    }
    const totalSec = fmPass === 1 ? 20 : 25;
    const passKey = `${activeMatchId}:${fmPass}:${fmStartedAt}`;
    const tick = () => {
      const elapsed = Math.floor((Date.now() - fmStartedAt) / 1000);
      const rem = Math.max(0, totalSec - elapsed);
      setFmSecondsLeft(rem);
      if (rem > 0 && rem <= 5) {
        soundRef.current?.tick(rem <= 3);
      }
      if (rem === 0 && myTeam === winnerTeam && fmTimeoutSentRef.current !== passKey) {
        fmTimeoutSentRef.current = passKey;
        void sendAction({ type: "fast_money_finish_pass" });
      }
    };
    tick();
    const iv = window.setInterval(tick, 1000);
    return () => window.clearInterval(iv);
  }, [activeMatchId, activePhase, fmPass, fmStartedAt, myTeam, winnerTeam, sendAction]);

  // Auto-focus answer input whenever it's our turn to type!
  const canTypeMainAnswer = Boolean(
    activeMatch &&
      activeStatus === "playing" &&
      activeView &&
      myTeam &&
      ((activePhase === "face_off_answer" && activeView.round.faceOffBuzzerTeam === myTeam) ||
        (activePhase === "face_off_challenge" && activeTurnTeam === myTeam) ||
        (activePhase === "playing_board" && activeView.round.controllingTeam === myTeam) ||
        (activePhase === "steal" && activeTurnTeam === myTeam)),
  );
  const canTypeFastMoney = Boolean(
    activeMatch &&
      activeStatus === "playing" &&
      myTeam &&
      winnerTeam === myTeam &&
      (activePhase === "fast_money_p1" || activePhase === "fast_money_p2"),
  );

  useEffect(() => {
    void activeEventSeq;
    if (canTypeMainAnswer || canTypeFastMoney) {
      window.setTimeout(() => answerInputRef.current?.focus(), 60);
    }
  }, [canTypeMainAnswer, canTypeFastMoney, activeEventSeq]);

  // SPACEBAR quick-buzz during Face-Off!
  const canBuzzNow = Boolean(
    activeMatch && activeStatus === "playing" && activePhase === "face_off_buzz" && myTeam && !busy,
  );
  useEffect(() => {
    if (!canBuzzNow) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.code === "Space") {
        e.preventDefault();
        void sendAction({ type: "buzz" });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canBuzzNow, sendAction]);

  const handleStartBotShow = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      if (!user) await loginAsGuest();
      lastEventSeqRef.current = 0;
      const res = await feudApi.createBotMatch(
        selectedBot,
        selectedMode,
        customTeam1.trim() || undefined,
      );
      setActiveMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start Family Feud show");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateOpenPartyRoom = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      if (!user) await loginAsGuest();
      lastEventSeqRef.current = 0;
      const res = await feudApi.createRoom({
        wager: selectedWager,
        mode: selectedMode,
        team1Name: customTeam1.trim() || "Team Blue",
      });
      setActiveMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create party room");
    } finally {
      setBusy(false);
    }
  };

  const handleChallengeFriend = async (friendUserId: string) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      lastEventSeqRef.current = 0;
      const res = await feudApi.createRoom({
        friendUserId,
        wager: selectedWager,
        mode: selectedMode,
        team1Name: customTeam1.trim() || "Team Blue",
      });
      setActiveMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not challenge friend");
    } finally {
      setBusy(false);
    }
  };

  // =========================================================================
  // RENDER: ACTIVE FAMILY FEUD STUDIO ROOM (LOBBY / LIVE SHOW / GAME OVER)
  // =========================================================================
  if (activeMatch && user) {
    const view = activeMatch.view;
    const isLobby = activeMatch.status === "lobby" || activeMatch.status === "negotiating";
    const isPlaying = activeMatch.status === "playing" && view;
    const isGameOver = activeMatch.status === "game_over" && view;
    const liveFull = isFullscreen && Boolean(isPlaying);
    const totalHumans =
      activeMatch.team1Members.filter((m) => !m.isBot).length +
      activeMatch.team2Members.filter((m) => !m.isBot).length;

    return (
      <div
        className={
          liveFull
            ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col gap-3 overflow-y-auto bg-[#060b1d] p-3 sm:p-5"
            : "mx-auto max-w-6xl space-y-4 px-3 py-4 pb-20 sm:px-6 lg:pb-10"
        }
      >
        {/* Dramatic Full-Screen RED X Strike Flash Overlay */}
        {strikeOverlayCount > 0 && (
          <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-rose-950/35 backdrop-blur-[2px]">
            <div className="flex animate-bounce items-center gap-4 sm:gap-7">
              {Array.from({ length: strikeOverlayCount }).map((_, idx) => (
                <div
                  key={`strike-x-${idx + 1}`}
                  className="flex h-28 w-28 items-center justify-center rounded-3xl border-4 border-rose-300 bg-gradient-to-b from-rose-600 to-red-800 font-black text-7xl text-white shadow-[0_0_60px_rgba(244,63,94,0.85)] sm:h-40 sm:w-40 sm:text-9xl"
                >
                  ✕
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Top Studio Broadcast Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-gradient-to-r from-[#0a1433] via-[#131d47] to-[#0a1433] px-3 py-2.5 shadow-xl sm:px-4">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                exitFullscreen();
                setActiveMatch(null);
                lastEventSeqRef.current = 0;
                void loadHub();
              }}
              className="cursor-pointer rounded-xl border border-white/15 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800"
            >
              ← Studio Hall
            </button>
            <GameIcon slug="feud" className="h-8 w-8 shrink-0" />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-black text-white sm:text-sm">Family Feud Studio</span>
                <span className="rounded-md bg-amber-400/20 px-1.5 py-0.5 font-mono text-[9px] font-black text-amber-200">
                  {activeMatch.wager > 0
                    ? `POT ${formatMoney(activeMatch.wager * Math.max(2, totalHumans))}`
                    : activeMatch.isBotMatch
                      ? "SOLO VS AI"
                      : "FREE PARTY"}
                </span>
              </div>
              <div className="text-[10px] font-bold text-slate-400">
                {activeMatch.mode === "tv_300" ? "300-Pt TV Race" : "4-Round + Fast Money"} • Series{" "}
                {activeMatch.team1SeriesScore}–{activeMatch.team2SeriesScore}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowRulesModal(true)}
              className="cursor-pointer rounded-xl border border-white/15 bg-slate-900 px-2.5 py-1.5 text-xs font-black text-amber-200 hover:bg-slate-800"
            >
              📖 Rules
            </button>
            {isPlaying && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    void feudApi.forfeit(activeMatch.id).then((r) => setActiveMatch(r.match))
                  }
                  className="cursor-pointer rounded-xl border border-rose-500/35 bg-rose-950/40 px-2.5 py-1.5 text-xs font-black text-rose-300 hover:bg-rose-900/50"
                  title="Forfeit Show"
                >
                  🏳️
                </button>
                <FullscreenButton
                  isFullscreen={isFullscreen}
                  onToggle={toggleFullscreen}
                  enterLabel={t.common.fullscreen}
                  exitLabel={t.common.exitFullscreen}
                  compact
                />
              </>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/45 bg-rose-950/50 px-4 py-2 text-xs font-bold text-rose-200">
            ⚠️ {error}
          </div>
        )}

        {/* GREEN ROOM / TEAM LOBBY (1v1 up to 5v5!) */}
        {isLobby && (
          <div className="mx-auto max-w-3xl space-y-5 rounded-3xl border border-amber-400/40 bg-gradient-to-b from-[#0e193d] to-[#080f24] p-5 shadow-2xl sm:p-7">
            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-0.5 font-mono text-[10px] font-black uppercase tracking-widest text-amber-200">
                🎬 STUDIO GREEN ROOM • 2 TO 10 PLAYERS (UP TO 5v5)
              </span>
              <h2 className="mt-2 text-2xl font-black text-white">Divide Into Two Teams</h2>
              <p className="mt-1 text-xs text-slate-300">
                Share the instant play link below — anyone can join with 1 click and pick their
                team!
              </p>
              <WaitingShareLinkBar game="feud" matchId={activeMatch.id} />
            </div>

            {/* Team 1 vs Team 2 Rosters */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {(
                [
                  {
                    id: "team1" as const,
                    name: activeMatch.team1Name,
                    members: activeMatch.team1Members,
                    ready: activeMatch.p1Ready,
                    border: "border-sky-400/50 bg-sky-950/35",
                    titleCls: "text-sky-300",
                    btnCls: "bg-sky-400 text-slate-950 hover:bg-sky-300",
                  },
                  {
                    id: "team2" as const,
                    name: activeMatch.team2Name,
                    members: activeMatch.team2Members,
                    ready: activeMatch.p2Ready,
                    border: "border-amber-400/50 bg-amber-950/30",
                    titleCls: "text-amber-300",
                    btnCls: "bg-amber-400 text-slate-950 hover:bg-amber-300",
                  },
                ] as const
              ).map((tm) => (
                <div key={tm.id} className={`space-y-3 rounded-2xl border p-4 ${tm.border}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className={`text-sm font-black ${tm.titleCls}`}>{tm.name}</div>
                      <div className="font-mono text-[10px] text-slate-400">
                        {tm.members.length}/5 players {tm.ready ? "• ✓ READY" : ""}
                      </div>
                    </div>
                    {activeMatch.myTeam !== tm.id && tm.members.length < 5 && (
                      <button
                        type="button"
                        onClick={() =>
                          void feudApi
                            .switchTeam(activeMatch.id, tm.id)
                            .then((r) => setActiveMatch(r.match))
                            .catch((e) =>
                              setError(e instanceof Error ? e.message : "Switch failed"),
                            )
                        }
                        className={`cursor-pointer rounded-xl px-3 py-1.5 text-[11px] font-black transition ${tm.btnCls}`}
                      >
                        Join {tm.id === "team1" ? "Team 1" : "Team 2"}
                      </button>
                    )}
                  </div>
                  {tm.members.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/15 py-4 text-center text-xs text-slate-400">
                      Waiting for player to join via link...
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {tm.members.map((m, idx) => (
                        <div
                          key={m.userId}
                          className="flex items-center justify-between rounded-xl bg-slate-950/75 px-3 py-2 text-xs font-bold text-white"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${m.online ? "bg-emerald-400" : "bg-slate-600"}`}
                            />
                            <span>{m.username}</span>
                            {idx === 0 && (
                              <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
                                CAPTAIN
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-slate-400">ELO {m.elo}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Show Format & Stake Controls */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Show Format
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "classic_4", label: "4 Rounds + Fast Money" },
                      { id: "tv_300", label: "300-Pt TV Race" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        void feudApi
                          .setConfig(activeMatch.id, { mode: m.id })
                          .then((r) => setActiveMatch(r.match))
                      }
                      className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-black ${
                        activeMatch.mode === m.id
                          ? "border-amber-400 bg-amber-400/20 text-amber-200"
                          : "border-white/10 bg-slate-900 text-slate-300"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Entry Stake (Per Player)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {STAKE_PRESETS.map((s) => (
                    <button
                      key={s.minor}
                      type="button"
                      onClick={() =>
                        void feudApi
                          .setConfig(activeMatch.id, { wager: s.minor })
                          .then((r) => setActiveMatch(r.match))
                      }
                      className={`cursor-pointer rounded-xl border px-3 py-2 font-mono text-[11px] font-black ${
                        activeMatch.wager === s.minor
                          ? "border-emerald-400 bg-emerald-400 text-slate-950"
                          : "border-white/10 bg-slate-900 text-slate-300"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={
                activeMatch.team1Members.length === 0 || activeMatch.team2Members.length === 0
              }
              onClick={() =>
                void feudApi
                  .start(activeMatch.id)
                  .then((r) => {
                    setActiveMatch(r.match);
                    void refreshUser();
                  })
                  .catch((e) => setError(e instanceof Error ? e.message : "Could not start show"))
              }
              className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 py-4 text-sm font-black uppercase tracking-wider text-slate-950 shadow-xl shadow-amber-500/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {activeMatch.team1Members.length === 0 || activeMatch.team2Members.length === 0
                ? "Need at least 1 player on each team to start"
                : activeMatch.wager > 0
                  ? `✓ Ready / Start Show (${formatMoney(activeMatch.wager)})`
                  : "🎬 Start Family Feud Show Now!"}
            </button>
          </div>
        )}

        {/* LIVE TV STUDIO STAGE (MAIN ROUNDS + FAST MONEY + VICTORY!) */}
        {(isPlaying || isGameOver) && view && (
          <div className="space-y-4">
            {/* 1. GIANT LED SCOREBOARD + ROUND BANK + STRIKE LAMPS */}
            <div className="grid grid-cols-3 items-stretch gap-2.5 sm:gap-4">
              {/* Team 1 Podium Score */}
              <div
                className={`flex flex-col justify-between rounded-2xl border-2 p-3 transition sm:p-4 ${
                  view.round.controllingTeam === "team1" || view.round.activeTeam === "team1"
                    ? "border-sky-400 bg-gradient-to-b from-sky-500/25 to-[#0b1736] shadow-[0_0_28px_rgba(56,189,248,0.3)]"
                    : "border-sky-500/25 bg-[#0b1530]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-black text-sky-300 sm:text-sm">
                    {view.team1Name}
                  </span>
                  {activeMatch.myTeam === "team1" && (
                    <span className="rounded bg-sky-400 px-1.5 py-0.5 font-mono text-[9px] font-black text-slate-950">
                      YOU
                    </span>
                  )}
                </div>
                <div className="my-1 text-center font-mono text-3xl font-black tracking-tight text-white sm:text-5xl">
                  {view.team1Score}
                </div>
                <div className="flex flex-wrap gap-1">
                  {view.team1Members.map((m) => (
                    <span
                      key={m.userId}
                      className={`truncate rounded-md px-1.5 py-0.5 text-[9px] font-bold ${
                        view.round.activePlayerUserId === m.userId
                          ? "bg-sky-400 text-slate-950"
                          : "bg-white/10 text-slate-300"
                      }`}
                    >
                      {m.username}
                    </span>
                  ))}
                </div>
              </div>

              {/* Center: Round Bank + Multiplier + 3 Red X Strike Lamps */}
              <div className="flex flex-col items-center justify-between rounded-2xl border-2 border-amber-400/60 bg-gradient-to-b from-[#1d2a66] via-[#101a47] to-[#0b1233] p-3 text-center shadow-[0_0_32px_rgba(251,191,36,0.2)] sm:p-4">
                <div className="rounded-full border border-amber-300/60 bg-amber-400/20 px-2.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-amber-200 sm:text-[10px]">
                  {view.phase.startsWith("fast_money")
                    ? "⚡ FAST MONEY"
                    : view.round.isSuddenDeath
                      ? "⚡ SUDDEN DEATH • 3×"
                      : `ROUND ${view.round.roundNumber} • ${view.round.multiplier}×`}
                </div>
                <div>
                  <div className="font-mono text-[9px] font-bold uppercase tracking-widest text-amber-300/80">
                    {view.phase.startsWith("fast_money") ? "BONUS TOTAL" : "ROUND BANK"}
                  </div>
                  <div className="font-mono text-3xl font-black text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.5)] sm:text-5xl">
                    {view.phase.startsWith("fast_money")
                      ? (view.fastMoney?.totalScore ?? 0)
                      : view.round.roundPot}
                  </div>
                </div>
                {/* 3 Illuminated Red-X Strike Indicators */}
                <div className="flex items-center gap-1.5 sm:gap-2">
                  {[1, 2, 3].map((n) => (
                    <span
                      key={n}
                      className={`flex h-6 w-6 items-center justify-center rounded-lg border-2 font-black text-xs transition sm:h-8 sm:w-8 sm:text-base ${
                        view.round.strikes >= n
                          ? "border-rose-300 bg-rose-600 text-white shadow-[0_0_16px_rgba(244,63,94,0.8)]"
                          : "border-white/15 bg-slate-950/60 text-slate-700"
                      }`}
                    >
                      ✕
                    </span>
                  ))}
                </div>
              </div>

              {/* Team 2 Podium Score */}
              <div
                className={`flex flex-col justify-between rounded-2xl border-2 p-3 transition sm:p-4 ${
                  view.round.controllingTeam === "team2" || view.round.activeTeam === "team2"
                    ? "border-amber-400 bg-gradient-to-b from-amber-500/25 to-[#291709] shadow-[0_0_28px_rgba(251,191,36,0.3)]"
                    : "border-amber-500/25 bg-[#1b140d]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-black text-amber-300 sm:text-sm">
                    {view.team2Name}
                  </span>
                  {activeMatch.myTeam === "team2" && (
                    <span className="rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[9px] font-black text-slate-950">
                      YOU
                    </span>
                  )}
                </div>
                <div className="my-1 text-center font-mono text-3xl font-black tracking-tight text-white sm:text-5xl">
                  {view.team2Score}
                </div>
                <div className="flex flex-wrap gap-1">
                  {view.team2Members.map((m) => (
                    <span
                      key={m.userId}
                      className={`truncate rounded-md px-1.5 py-0.5 text-[9px] font-bold ${
                        view.round.activePlayerUserId === m.userId
                          ? "bg-amber-400 text-slate-950"
                          : "bg-white/10 text-slate-300"
                      }`}
                    >
                      {m.username}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* 2. TV HOST TELEPROMPTER BAR */}
            <div className="flex items-center gap-3 rounded-2xl border border-amber-400/40 bg-gradient-to-r from-[#16204d] via-[#1c2863] to-[#16204d] px-4 py-3 shadow-lg">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-amber-300 bg-amber-400/20 text-xl">
                🎙️
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] font-black uppercase tracking-widest text-amber-300">
                  TV HOST • SURVEY SAYS!
                </div>
                <div className="text-xs font-bold leading-snug text-white sm:text-sm">
                  {botThinking ? `🤖 ${view.team2Name} is answering...` : view.hostCallout}
                </div>
              </div>
            </div>

            {/* 3A. FAST MONEY BONUS STUDIO */}
            {view.phase === "fast_money_intro" ||
            view.phase === "fast_money_p1" ||
            view.phase === "fast_money_p2" ? (
              <div className="space-y-4 rounded-3xl border-4 border-amber-400/70 bg-gradient-to-b from-[#132056] via-[#0c163d] to-[#070d26] p-5 shadow-[0_0_50px_rgba(251,191,36,0.2)] sm:p-7">
                {view.phase === "fast_money_intro" ? (
                  <div className="space-y-4 py-4 text-center">
                    <div className="text-5xl">⚡🏆⚡</div>
                    <h2 className="text-2xl font-black uppercase text-amber-300 sm:text-3xl">
                      FAST MONEY BONUS ROUND!
                    </h2>
                    <p className="mx-auto max-w-xl text-xs leading-relaxed text-slate-200 sm:text-sm">
                      <strong>
                        {view.winnerTeam === "team1" ? view.team1Name : view.team2Name}
                      </strong>{" "}
                      won the main game! Answer 5 rapid-fire survey questions in{" "}
                      <strong>Pass 1 (20s)</strong> and <strong>Pass 2 (25s)</strong> with{" "}
                      <strong>no duplicate answers</strong>. Reach{" "}
                      <strong className="text-amber-300">{FAST_MONEY_TARGET_SCORE}+ points</strong>{" "}
                      to claim the Fast Money Grand Championship!
                    </p>
                    {myTeam === view.winnerTeam ? (
                      <div className="flex flex-wrap justify-center gap-3 pt-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void sendAction({ type: "start_fast_money" })}
                          className="cursor-pointer rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 px-8 py-4 text-sm font-black uppercase tracking-wider text-slate-950 shadow-xl hover:brightness-110"
                        >
                          ⚡ Start 20s Fast Money Clock!
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void sendAction({ type: "skip_fast_money" })}
                          className="cursor-pointer rounded-2xl border border-white/20 bg-slate-900 px-5 py-4 text-xs font-bold text-slate-300 hover:bg-slate-800"
                        >
                          Skip Bonus
                        </button>
                      </div>
                    ) : (
                      <div className="text-xs font-bold text-amber-200">
                        Waiting for the winning team to launch Fast Money...
                      </div>
                    )}
                  </div>
                ) : (
                  view.fastMoney && (
                    <div className="space-y-4">
                      {/* Countdown & 200-Pt Progress Header */}
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/40 bg-slate-950/75 px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-12 w-12 items-center justify-center rounded-2xl border-2 font-mono text-xl font-black ${
                              fmSecondsLeft <= 5
                                ? "animate-pulse border-rose-400 bg-rose-600 text-white"
                                : "border-amber-400 bg-amber-500/20 text-amber-200"
                            }`}
                          >
                            {fmSecondsLeft}s
                          </span>
                          <div>
                            <div className="font-mono text-xs font-black uppercase text-amber-300">
                              PASS {view.fastMoney.activePass} OF 2 • QUESTION{" "}
                              {view.fastMoney.activeQuestionIndex + 1}/5
                            </div>
                            <div className="text-[11px] text-slate-300">
                              {view.fastMoney.activePass === 1
                                ? "Answer fast! Click Pass to skip & return."
                                : "NO DUPLICATES from Pass 1 — hit 200+ combined points!"}
                            </div>
                          </div>
                        </div>

                        <div className="w-full sm:w-52">
                          <div className="flex justify-between font-mono text-[10px] font-black text-amber-200">
                            <span>BONUS TARGET</span>
                            <span>
                              {view.fastMoney.totalScore} / {FAST_MONEY_TARGET_SCORE}
                            </span>
                          </div>
                          <div className="mt-1 h-3 overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 transition-all duration-300"
                              style={{
                                width: `${Math.min(100, (view.fastMoney.totalScore / FAST_MONEY_TARGET_SCORE) * 100)}%`,
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Duplicate Buzzer Warning */}
                      {view.fastMoney.lastDuplicateWarning && (
                        <div className="animate-pulse rounded-xl border-2 border-rose-400 bg-rose-600/30 px-4 py-2.5 text-center text-xs font-black text-rose-100">
                          🚨 {view.fastMoney.lastDuplicateWarning}
                        </div>
                      )}

                      {/* Active Fast Money Question + Rapid-Fire Input */}
                      <div className="rounded-2xl border-2 border-cyan-400/50 bg-[#0a1333] p-4 text-center">
                        <div className="text-base font-black text-white sm:text-xl">
                          {view.fastMoney.prompts[view.fastMoney.activeQuestionIndex]}
                        </div>
                        {canTypeFastMoney && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (answerInput.trim()) {
                                void sendAction({
                                  type: "fast_money_answer",
                                  text: answerInput.trim(),
                                });
                              }
                            }}
                            className="mx-auto mt-3 flex max-w-xl gap-2"
                          >
                            <input
                              ref={answerInputRef}
                              type="text"
                              value={answerInput}
                              onChange={(e) => setAnswerInput(e.target.value)}
                              placeholder="Type quick answer & press Enter..."
                              className="flex-1 rounded-xl border-2 border-amber-400/60 bg-slate-950 px-4 py-3 text-sm font-bold text-white placeholder:text-slate-500 focus:border-amber-300 focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={busy || !answerInput.trim()}
                              className="cursor-pointer rounded-xl bg-amber-400 px-5 py-3 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 disabled:opacity-40"
                            >
                              Submit
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void sendAction({ type: "fast_money_pass" })}
                              className="cursor-pointer rounded-xl border border-white/15 bg-slate-900 px-3.5 py-3 text-xs font-black text-slate-300 hover:bg-slate-800"
                            >
                              Pass
                            </button>
                          </form>
                        )}
                      </div>

                      {/* Iconic 2-Column Fast Money LED Board */}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {[0, 1, 2, 3, 4].map((idx) => {
                          const e1 = view.fastMoney!.pass1Answers[idx];
                          const e2 = view.fastMoney!.pass2Answers[idx];
                          const isCurrent = view.fastMoney!.activeQuestionIndex === idx;
                          return (
                            <div
                              key={idx}
                              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                                isCurrent
                                  ? "border-amber-300 bg-amber-400/15"
                                  : "border-white/10 bg-slate-950/65"
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[10px] font-bold text-slate-400">
                                  Q{idx + 1}: {view.fastMoney!.prompts[idx]}
                                </div>
                                <div className="mt-1 flex items-center gap-2 text-xs font-black">
                                  <span className="truncate text-sky-200">
                                    P1: {e1 ? (e1.matchedLabel ?? e1.guess) : "—"} (
                                    {e1?.points ?? 0})
                                  </span>
                                  <span className="text-slate-600">|</span>
                                  <span className="truncate text-amber-200">
                                    P2: {e2 ? (e2.matchedLabel ?? e2.guess) : "—"} (
                                    {e2?.points ?? 0})
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )
                )}
              </div>
            ) : (
              /* 3B. MAIN ILLUMINATED FAMILY FEUD SURVEY BOARD */
              <div className="relative overflow-hidden rounded-3xl border-4 border-amber-400/80 bg-gradient-to-b from-[#162768] via-[#0e1b4d] to-[#081033] p-4 shadow-[0_0_60px_rgba(251,191,36,0.22)] sm:p-6">
                {/* Survey Question Header */}
                <div className="mb-4 text-center">
                  <span className="inline-block rounded-full border border-sky-400/40 bg-sky-500/15 px-3 py-0.5 font-mono text-[10px] font-black uppercase tracking-widest text-sky-200">
                    100 PEOPLE SURVEYED • {view.round.category}
                  </span>
                  <h2 className="mt-2 text-lg font-black leading-tight text-white drop-shadow sm:text-2xl">
                    “{view.round.prompt}”
                  </h2>
                </div>

                {/* Iconic 2-Column LED Survey Answer Slots */}
                <div
                  className={`grid gap-2.5 sm:gap-3 ${
                    view.round.slots.length === 1
                      ? "mx-auto max-w-md grid-cols-1"
                      : "grid-cols-1 sm:grid-cols-2"
                  }`}
                >
                  {view.round.slots.map((slot) => (
                    <div
                      key={slot.id}
                      className={`flex h-14 items-center justify-between overflow-hidden rounded-xl border-2 px-3 transition-all duration-300 sm:h-16 sm:px-4 ${
                        slot.revealed
                          ? "border-amber-300 bg-gradient-to-r from-[#0e347a] via-[#1346a3] to-[#0e347a] shadow-[0_0_22px_rgba(56,189,248,0.35)]"
                          : "border-sky-400/35 bg-gradient-to-b from-[#0b1947] to-[#060f2e]"
                      }`}
                    >
                      {slot.revealed ? (
                        <>
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-400 font-mono text-xs font-black text-slate-950">
                              {slot.rank}
                            </span>
                            <span className="truncate text-sm font-black uppercase tracking-wide text-white sm:text-base">
                              {slot.label}
                            </span>
                          </div>
                          <span className="ml-2 flex h-10 min-w-[46px] shrink-0 items-center justify-center rounded-lg border border-amber-300/70 bg-slate-950/90 px-2 font-mono text-lg font-black text-amber-300">
                            {slot.points}
                          </span>
                        </>
                      ) : (
                        <div className="flex w-full items-center justify-center">
                          <span className="flex h-9 w-16 items-center justify-center rounded-full border-2 border-amber-400/70 bg-gradient-to-b from-[#1a3380] to-[#0e1c52] font-mono text-lg font-black text-amber-200 shadow-inner">
                            {slot.rank}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* INTERACTIVE PODIUM / ANSWER / PLAY-OR-PASS / NEXT-ROUND STAGE CONTROLS */}
                {!isGameOver && (
                  <div className="mt-5 rounded-2xl border border-white/15 bg-slate-950/75 p-4">
                    {/* PHASE: FACE-OFF BUZZER RACE */}
                    {view.phase === "face_off_buzz" && (
                      <div className="flex flex-col items-center gap-3 text-center">
                        <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-black">
                          <span className="rounded-lg bg-sky-500/20 px-3 py-1 text-sky-200">
                            🔵 {view.round.podiumTeam1?.username ?? view.team1Name}
                          </span>
                          <span className="font-mono text-amber-300">VS</span>
                          <span className="rounded-lg bg-amber-500/20 px-3 py-1 text-amber-200">
                            🟡 {view.round.podiumTeam2?.username ?? view.team2Name}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={!canBuzzNow}
                          onClick={() => void sendAction({ type: "buzz" })}
                          className="group relative flex h-24 w-64 cursor-pointer flex-col items-center justify-center rounded-full border-4 border-amber-300 bg-gradient-to-b from-rose-500 via-red-600 to-red-800 shadow-[0_0_45px_rgba(244,63,94,0.65)] transition hover:scale-105 active:scale-95 disabled:opacity-50"
                        >
                          <span className="text-2xl font-black uppercase tracking-wider text-white drop-shadow">
                            🔔 BUZZ IN!
                          </span>
                          <span className="font-mono text-[10px] font-bold text-amber-200">
                            TAP OR PRESS SPACEBAR
                          </span>
                        </button>
                      </div>
                    )}

                    {/* PHASE: PLAY OR PASS DECISION */}
                    {view.phase === "play_or_pass" && (
                      <div className="space-y-3 text-center">
                        <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                          {view.round.faceOffWinnerTeam === myTeam
                            ? "You won the Face-Off! Play the board or Pass to the other team?"
                            : `Waiting for ${view.round.faceOffWinnerTeam === "team1" ? view.team1Name : view.team2Name} to choose PLAY or PASS...`}
                        </div>
                        {view.round.faceOffWinnerTeam === myTeam && (
                          <div className="flex flex-wrap justify-center gap-3">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void sendAction({ type: "play_or_pass", choice: "play" })
                              }
                              className="cursor-pointer rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-300 px-8 py-3.5 text-sm font-black uppercase text-slate-950 shadow-lg hover:brightness-110"
                            >
                              🎯 PLAY THE BOARD
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void sendAction({ type: "play_or_pass", choice: "pass" })
                              }
                              className="cursor-pointer rounded-2xl border-2 border-amber-400/70 bg-amber-500/20 px-7 py-3.5 text-sm font-black uppercase text-amber-200 hover:bg-amber-500/30"
                            >
                              👉 PASS TO OPPONENT
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* PHASE: TYPING SURVEY ANSWER (FACE-OFF / BOARD PLAY / STEAL) */}
                    {(view.phase === "face_off_answer" ||
                      view.phase === "face_off_challenge" ||
                      view.phase === "playing_board" ||
                      view.phase === "steal") && (
                      <div className="space-y-2.5">
                        {view.phase === "steal" && (
                          <div className="rounded-xl border border-amber-400/60 bg-amber-500/20 px-3 py-2 text-center text-xs font-black uppercase text-amber-200">
                            ⚡ STEAL OPPORTUNITY! One answer on the board steals all{" "}
                            {view.round.roundPot} points!
                          </div>
                        )}
                        {canTypeMainAnswer ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (answerInput.trim()) {
                                void sendAction({ type: "answer", text: answerInput.trim() });
                              }
                            }}
                            className="mx-auto flex max-w-xl flex-col gap-2 sm:flex-row"
                          >
                            <input
                              ref={answerInputRef}
                              type="text"
                              value={answerInput}
                              onChange={(e) => setAnswerInput(e.target.value)}
                              placeholder={
                                view.phase === "steal"
                                  ? "Enter your team's FINAL STEAL guess..."
                                  : "Type your survey answer..."
                              }
                              className="flex-1 rounded-xl border-2 border-amber-400/60 bg-slate-900 px-4 py-3 text-sm font-bold text-white placeholder:text-slate-500 focus:border-amber-300 focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={busy || !answerInput.trim()}
                              className="cursor-pointer rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 px-6 py-3 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-40"
                            >
                              {view.phase === "steal" ? "⚡ STEAL!" : "Survey Says! →"}
                            </button>
                          </form>
                        ) : (
                          <div className="py-2 text-center text-xs font-bold text-slate-300">
                            {botThinking
                              ? `🤖 ${view.team2Name} is submitting an answer...`
                              : `Waiting for ${view.round.activePlayerUsername ?? "opponent"} to answer...`}
                          </div>
                        )}
                      </div>
                    )}

                    {/* PHASE: ROUND SUMMARY */}
                    {view.phase === "round_summary" && (
                      <div className="flex flex-col items-center gap-3 text-center">
                        <div className="text-sm font-black text-emerald-300">
                          🏆{" "}
                          {view.round.roundWinnerTeam === "team1" ? view.team1Name : view.team2Name}{" "}
                          banked +{view.round.roundPointsAwarded} points this round!
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void sendAction({ type: "next_round" })}
                          className="cursor-pointer rounded-2xl bg-gradient-to-r from-amber-400 to-emerald-400 px-8 py-3.5 text-sm font-black uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110"
                        >
                          {view.round.roundNumber >= 4
                            ? "Continue to Final / Fast Money →"
                            : `▶ Start Round ${view.round.roundNumber + 1} →`}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* GAME OVER GRAND TROPHY OVERLAY */}
                {isGameOver && (
                  <div className="mt-5 space-y-4 rounded-3xl border-2 border-amber-400 bg-gradient-to-b from-[#162559] to-[#09112b] p-6 text-center shadow-2xl">
                    <div className="text-5xl">{view.winnerTeam === myTeam ? "🏆" : "🎬"}</div>
                    <h2
                      className={`text-3xl font-black uppercase ${
                        view.winnerTeam === myTeam ? "text-amber-300" : "text-rose-300"
                      }`}
                    >
                      {view.winnerTeam === myTeam ? "YOU'VE WON THE SHOW!" : "SHOW COMPLETE!"}
                    </h2>
                    <div className="font-mono text-lg font-black text-white">
                      {view.team1Name} {view.team1Score} — {view.team2Score} {view.team2Name}
                    </div>
                    {view.fastMoney && (
                      <div
                        className={`mx-auto max-w-md rounded-2xl border px-4 py-2.5 text-xs font-black ${
                          view.fastMoney.wonBonus
                            ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                            : "border-amber-400/40 bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        {view.fastMoney.wonBonus
                          ? `🎉 FAST MONEY GRAND CHAMPION! ${view.fastMoney.totalScore} / 200 POINTS!`
                          : `⚡ Fast Money Score: ${view.fastMoney.totalScore} / 200 Points`}
                      </div>
                    )}
                    <div className="flex flex-wrap justify-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          void feudApi.rematch(activeMatch.id).then((r) => {
                            lastEventSeqRef.current = 0;
                            setActiveMatch(r.match);
                          })
                        }
                        className="cursor-pointer rounded-2xl bg-gradient-to-r from-amber-400 to-emerald-400 px-7 py-3.5 text-xs font-black uppercase text-slate-950 shadow-lg hover:brightness-110"
                      >
                        🔄 Play Again
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          exitFullscreen();
                          setActiveMatch(null);
                          lastEventSeqRef.current = 0;
                          void loadHub();
                        }}
                        className="cursor-pointer rounded-2xl border border-white/15 bg-slate-900 px-5 py-3.5 text-xs font-bold text-slate-200 hover:bg-slate-800"
                      >
                        Studio Hall
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Live Studio Match Chat (great for team huddling during Steals!) */}
            {!liveFull && !activeMatch.isBotMatch && (
              <MatchChat
                game="feud"
                matchId={activeMatch.id}
                opponentUsername={
                  activeMatch.myTeam === "team1" ? activeMatch.team2Name : activeMatch.team1Name
                }
                opponentOnline={true}
                accent="amber"
              />
            )}
          </div>
        )}

        {/* Official Rules Modal */}
        {showRulesModal && (
          <dialog
            open
            aria-label="Family Feud Official Rules"
            className="fixed inset-0 z-50 m-0 flex h-screen w-screen max-h-none max-w-none items-center justify-center border-0 bg-transparent p-4 text-inherit"
          >
            <button
              type="button"
              aria-label="Close rules"
              onClick={() => setShowRulesModal(false)}
              className="fixed inset-0 cursor-default bg-slate-950/80 backdrop-blur-md"
            />
            <div className="relative z-10 w-full max-w-lg space-y-4 rounded-3xl border border-amber-400/50 bg-[#0d1738] p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-black text-amber-300">
                  🎙️ Family Feud — Official TV Rules
                </h3>
                <button
                  type="button"
                  onClick={() => setShowRulesModal(false)}
                  className="cursor-pointer rounded-xl bg-slate-800 px-3 py-1 text-xs font-bold text-slate-300"
                >
                  ✕
                </button>
              </div>
              <ul className="space-y-2.5 text-xs leading-relaxed text-slate-200">
                {FEUD_RULES.map((r, i) => (
                  <li key={r} className="flex gap-2.5 rounded-xl bg-slate-950/80 p-3">
                    <span className="font-mono font-black text-amber-400">{i + 1}.</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          </dialog>
        )}
      </div>
    );
  }

  // =========================================================================
  // RENDER: FAMILY FEUD STUDIO HALL HUB
  // =========================================================================
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 pb-20 sm:px-6 lg:pb-10">
      <GameNavigatorBar mode="pvp" currentSlug="feud" />

      {/* Studio Hero Header */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-400/40 bg-gradient-to-br from-[#16235c] via-[#0e173a] to-[#1a1333] p-6 shadow-2xl sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-12 h-64 w-64 rounded-full bg-amber-400/20 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <GameIcon slug="feud" className="h-14 w-14 shrink-0 sm:h-16 sm:w-16" />
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/15 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-amber-200">
                🎙️ 100 PEOPLE SURVEYED • 1v1, 5v5 TEAMS &amp; AI BOTS
              </div>
              <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-4xl">
                Family Feud TV Studio
              </h1>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                Step up to the buzzer for <strong>Face-Offs</strong>, choose{" "}
                <strong>Play or Pass</strong>, clear the board before{" "}
                <strong>3 Red-X Strikes</strong>, huddle up for dramatic <strong>Steals</strong>{" "}
                across <strong>1× / 2× / 3×</strong> rounds, and race the clock in{" "}
                <strong>200-Point Fast Money</strong>!
              </p>
            </div>
          </div>

          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => setTab("play")}
              className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-black transition ${
                tab === "play"
                  ? "bg-amber-400 text-slate-950 shadow-lg"
                  : "border border-slate-700 bg-slate-900 text-slate-300"
              }`}
            >
              🎙️ Studio
            </button>
            <button
              type="button"
              onClick={() => setTab("leaderboard")}
              className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-black transition ${
                tab === "leaderboard"
                  ? "bg-amber-400 text-slate-950 shadow-lg"
                  : "border border-slate-700 bg-slate-900 text-slate-300"
              }`}
            >
              🏆 Champions
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs font-semibold text-rose-200">
          {error}
        </div>
      )}

      {!user && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-amber-950/25 p-4">
          <div className="text-xs font-bold text-amber-200">
            Jump straight on stage — play Solo vs AI or host a 2–10 player Team Show instantly!
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void loginAsGuest()}
              className="cursor-pointer rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950"
            >
              {t.common.instantPlay}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-white"
            >
              {t.common.signIn}
            </button>
          </div>
        </div>
      )}

      {tab === "play" ? (
        <div className="space-y-6">
          {/* 1. Solo vs Smart AI Bot + Official TV Rules */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-4 rounded-3xl border border-amber-400/35 bg-[#0c1533] p-5 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-amber-300">
                    🤖 Play Solo vs Smart AI Bot ($0 Free)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Race the AI to the podium buzzer, steal rounds, and play Fast Money!
                  </p>
                </div>
                <div className="flex gap-1">
                  {(
                    [
                      { id: "classic_4", label: "4 Rounds" },
                      { id: "tv_300", label: "300 Pts" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMode(m.id)}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 font-mono text-[10px] font-black ${
                        selectedMode === m.id
                          ? "bg-amber-400 text-slate-950"
                          : "bg-slate-900 text-slate-400"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                value={customTeam1}
                onChange={(e) => setCustomTeam1(e.target.value)}
                maxLength={28}
                placeholder="Your Team Name (optional, e.g. The Smiths)"
                className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "beginner", label: "Rookie", elo: "980", icon: "🟢" },
                    { id: "professional", label: "Shark", elo: "1420", icon: "🟡" },
                    { id: "guru", label: "Champion", elo: "1860", icon: "🔴" },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBot(b.id)}
                    className={`cursor-pointer rounded-2xl border p-2.5 text-center transition ${
                      selectedBot === b.id
                        ? "border-amber-400 bg-amber-500/20 text-white"
                        : "border-white/10 bg-slate-900 text-slate-300"
                    }`}
                  >
                    <div className="text-lg">{b.icon}</div>
                    <div className="mt-0.5 text-xs font-black">{b.label}</div>
                    <div className="font-mono text-[10px] text-slate-400">ELO {b.elo}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStartBotShow()}
                  className="cursor-pointer rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 py-3.5 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-50"
                >
                  🎙️ Play vs AI Now →
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreateOpenPartyRoom()}
                  className="cursor-pointer rounded-2xl border border-sky-400/50 bg-sky-500/20 py-3.5 text-xs font-black uppercase tracking-wider text-sky-200 hover:bg-sky-500/30 disabled:opacity-50"
                >
                  👥 Host 2–10P Team Room
                </button>
              </div>
            </div>

            {/* Official Rules Card */}
            <div className="space-y-3 rounded-3xl border border-white/10 bg-[#0c1533] p-5 shadow-xl">
              <h2 className="text-sm font-black uppercase tracking-wider text-sky-300">
                📖 How Family Feud Works
              </h2>
              <ul className="space-y-2 text-xs leading-relaxed text-slate-300">
                {FEUD_RULES.map((r, i) => (
                  <li key={r} className="flex gap-2">
                    <span className="font-mono font-black text-amber-400">{i + 1}.</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* 2. Instant 1-Click Shareable Play Link (1v1 or up to 5v5 Teams!) */}
          <QuickPlayLinkCard
            fixedGame="feud"
            variant={selectedMode}
            wager={selectedWager}
            compact
            onCreated={(created) => {
              void feudApi
                .getMatch(created.matchId)
                .then((r) => {
                  setMatches((prev) => [r.match, ...prev.filter((x) => x.id !== r.match.id)]);
                })
                .catch(() => {});
            }}
          />

          {/* 3. Challenge Friends + Active Shows */}
          {user && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0c1533] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-black uppercase tracking-wider text-amber-300">
                    🤝 Challenge a Friend (1v1 or Party)
                  </h3>
                  <div className="flex flex-wrap gap-1">
                    {STAKE_PRESETS.slice(0, 4).map((s) => (
                      <button
                        key={s.minor}
                        type="button"
                        onClick={() => setSelectedWager(s.minor)}
                        className={`cursor-pointer rounded-lg px-2 py-1 font-mono text-[10px] font-black ${
                          selectedWager === s.minor
                            ? "bg-amber-400 text-slate-950"
                            : "bg-slate-900 text-slate-400"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
                {friends.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Use the Instant Play Link above to invite anyone with 1 click, or add friends
                    for direct challenges!
                  </p>
                ) : (
                  <div className="space-y-2">
                    {friends.map((f) => (
                      <div
                        key={f.friendshipId}
                        className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-slate-950/75 px-3 py-2"
                      >
                        <div className="flex items-center gap-2 text-xs font-bold text-white">
                          <span
                            className={`h-2 w-2 rounded-full ${f.online ? "bg-emerald-400" : "bg-slate-600"}`}
                          />
                          <span>{f.username}</span>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleChallengeFriend(f.userId)}
                          className="cursor-pointer rounded-lg bg-amber-400 px-3 py-1 text-xs font-black text-slate-950 hover:bg-amber-300"
                        >
                          Invite ({selectedWager > 0 ? formatMoney(selectedWager) : "Free"})
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0c1533] p-5">
                <h3 className="text-sm font-black uppercase tracking-wider text-sky-300">
                  🎬 Your Active &amp; Recent Shows ({matches.length})
                </h3>
                {matches.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No active shows yet — launch Solo vs AI or host a 2–10 player team show!
                  </p>
                ) : (
                  <div className="max-h-[220px] space-y-2 overflow-y-auto">
                    {matches.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-slate-950/75 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-black text-white">
                            🎙️ {m.team1Name} vs {m.team2Name}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {m.status} • {m.team1Members.length + m.team2Members.length} players •{" "}
                            {m.wager > 0 ? formatMoney(m.wager) : "Free"}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            lastEventSeqRef.current = 0;
                            setActiveMatch(m);
                          }}
                          className="shrink-0 cursor-pointer rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950"
                        >
                          Open
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ELO & FAST MONEY CHAMPIONS LEADERBOARD */
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c1533]">
          <div className="border-b border-white/10 px-5 py-3.5 text-sm font-black text-amber-300">
            🏆 Family Feud ELO &amp; Fast Money Champions
          </div>
          {leaderboard.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Win a PvP or Team show to claim #1 on the Family Feud Leaderboard!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 bg-slate-950/60 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">#</th>
                    <th className="px-4 py-2.5">Player</th>
                    <th className="px-4 py-2.5">ELO</th>
                    <th className="px-4 py-2.5">W–L</th>
                    <th className="px-4 py-2.5">Fast Money</th>
                    <th className="px-4 py-2.5">Survey Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {leaderboard.map((row) => (
                    <tr key={row.userId} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5 font-mono font-black text-amber-300">
                        #{row.rank}
                      </td>
                      <td className="px-4 py-2.5 font-black text-white">{row.username}</td>
                      <td className="px-4 py-2.5 font-mono font-black text-sky-300">{row.elo}</td>
                      <td className="px-4 py-2.5 font-mono text-emerald-400">
                        {row.wins}–{row.losses} ({row.winRate}%)
                      </td>
                      <td className="px-4 py-2.5 font-mono font-bold text-amber-300">
                        ⚡ {row.fastMoneyWins}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-200">{row.totalPoints}</td>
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

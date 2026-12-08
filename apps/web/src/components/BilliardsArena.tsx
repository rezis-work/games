"use client";

import {
  type BilliardsLeaderboardEntry,
  type BilliardsMatchView,
  type FriendProfile,
  billiardsApi,
  friendsApi,
} from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import {
  type BilliardsBotProfile,
  POOL_BALL_STYLES,
  SNOOKER_COLOR_STYLES,
  type SnookerTarget,
  getLowestRemainingBallId,
} from "@casino/game-billiards/logic";
import type { BilliardsVariant } from "@casino/game-billiards/physics";
import { formatMoney } from "@casino/game-sdk";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";
import { GameNavigatorBar } from "./GameNavigatorBar";
import { MatchChat } from "./MatchChat";
import { QuickPlayLinkCard, WaitingShareLinkBar } from "./QuickPlayLinkCard";
import { FullscreenButton, useFullscreenMode } from "./useFullscreenMode";

const BilliardsCanvas = dynamic(() => import("./BilliardsCanvas").then((m) => m.BilliardsCanvas), {
  ssr: false,
  loading: () => (
    <div className="flex aspect-[16/9] min-h-[260px] w-full items-center justify-center rounded-2xl border border-emerald-500/30 bg-[#050914] font-mono text-xs text-emerald-300">
      Preparing Championship Table...
    </div>
  ),
});

const VARIANT_META: Record<
  BilliardsVariant,
  {
    readonly title: string;
    readonly badge: string;
    readonly icon: string;
    readonly clothLabel: string;
    readonly accentCls: string;
    readonly summary: string;
    readonly rules: readonly string[];
  }
> = {
  eight_ball: {
    title: "8-Ball Pool",
    badge: "WPA OFFICIAL",
    icon: "🎱",
    clothLabel: "Royal Teal Cloth",
    accentCls: "border-teal-400/50 from-teal-500/20 via-[#0d1c24] to-[#080f1c]",
    summary: "Solids (1–7) vs Stripes (9–15), then sink the Black 8-Ball to win!",
    rules: [
      "Break from behind the head string (kitchen). Table stays OPEN until a legal non-break pot assigns Solids (1–7) vs Stripes (9–15).",
      "Hit your assigned group first on every shot; at least one ball must hit a rail or drop into a pocket.",
      "Scratching, hitting the wrong group first, or no rail gives your opponent Ball-in-Hand anywhere on the table.",
      "Clear all 7 balls of your group, then legally sink the Black 8-Ball to win! Sinking the 8-Ball early or fouling on the 8-Ball loses the rack.",
    ],
  },
  nine_ball: {
    title: "9-Ball Pool",
    badge: "PRO ROTATION",
    icon: "🟡",
    clothLabel: "Tournament Blue Cloth",
    accentCls: "border-sky-400/50 from-sky-500/20 via-[#0d192c] to-[#080f1c]",
    summary:
      "Diamond rack 1–9. Always strike the lowest-numbered ball first — legal 9-Ball pot wins!",
    rules: [
      "Balls 1–9 are racked in a diamond (1-ball at apex, 9-ball dead center).",
      "On EVERY shot, the cue ball MUST strike the lowest-numbered ball remaining on the table first (highlighted in gold).",
      "Any ball pocketed after a legal lowest-ball hit counts & continues your turn — legally sinking the 9-Ball at ANY time (even via early combo!) wins instantly!",
      "Fouls (wrong first ball, scratch, no rail) grant Ball-in-Hand anywhere on the table. A fouled 9-Ball re-spots on the foot spot.",
    ],
  },
  pyramid: {
    title: "Russian Billiards",
    badge: "FREE PYRAMID • ბილიარდი",
    icon: "⚪",
    clothLabel: "Emerald Green Cloth",
    accentCls: "border-emerald-400/50 from-emerald-500/20 via-[#0c2118] to-[#080f1c]",
    summary:
      "15 large Ivory balls + Crimson cue ball, tight pockets — shoot ANY ball! First to 8 wins!",
    rules: [
      "Opening break uses the Crimson cue ball from behind the head string.",
      "FREE CUE BALL: After the break, click/tap ANY ball on the table to shoot with it! Pocket an object ball OR pocket your own shooter ball off another ball (Svoyak!) for +1 point.",
      "First player to legally score 8 balls wins the rack!",
      "Foul (missing all balls, direct scratch with no contact, or no rail) awards your opponent +1 penalty point and passes the turn.",
    ],
  },
  snooker: {
    title: "Snooker",
    badge: "WPBSA 15-RED",
    icon: "🔴",
    clothLabel: "Crucible Baize Green",
    accentCls: "border-rose-400/50 from-rose-500/20 via-[#0d2219] to-[#080f1c]",
    summary:
      "15 Reds (1 pt) + 6 Colors (2–7 pts). Alternate Red & Color, build massive breaks, clear the colors to win!",
    rules: [
      "Break from inside the Baulk 'D' semicircle. Alternate potting a Red (1 pt) followed by any Color — Yellow (2), Green (3), Brown (4), Blue (5), Pink (6), Black (7).",
      "While Reds remain on the table, every legally potted Color re-spots onto its designated spot (or highest open spot) and your live Break climbs!",
      "Once all 15 Reds are cleared, pot the 6 Colors in strict ascending order: Yellow → Green → Brown → Blue → Pink → Black. Tied scores trigger a sudden-death Re-Spotted Black!",
      "Fouls (hitting wrong ball first, potting wrong ball, or scratching) award 4–7 penalty points to your opponent. Scratching gives Ball-in-Hand inside the 'D'.",
    ],
  },
};

const ALL_VARIANTS = ["eight_ball", "nine_ball", "pyramid", "snooker"] as const;

function formatSnookerTargetBadge(target?: SnookerTarget): { label: string; cls: string } {
  switch (target) {
    case "color":
      return {
        label: "🌈 ON ANY COLOR (2–7)",
        cls: "border-amber-400/50 bg-amber-500/20 text-amber-200",
      };
    case "yellow":
      return {
        label: "🟡 ON YELLOW (2)",
        cls: "border-yellow-400/50 bg-yellow-500/20 text-yellow-200",
      };
    case "green":
      return {
        label: "🟢 ON GREEN (3)",
        cls: "border-emerald-400/50 bg-emerald-500/20 text-emerald-200",
      };
    case "brown":
      return {
        label: "🟤 ON BROWN (4)",
        cls: "border-amber-600/60 bg-amber-900/40 text-amber-200",
      };
    case "blue":
      return {
        label: "🔵 ON BLUE (5)",
        cls: "border-blue-400/50 bg-blue-500/20 text-blue-200",
      };
    case "pink":
      return {
        label: "🩷 ON PINK (6)",
        cls: "border-pink-400/50 bg-pink-500/20 text-pink-200",
      };
    case "black":
      return {
        label: "⚫ ON BLACK (7)",
        cls: "border-slate-400/60 bg-slate-800 text-white",
      };
    default:
      return {
        label: "🔴 ON RED (1)",
        cls: "border-rose-400/50 bg-rose-500/20 text-rose-200",
      };
  }
}

function formatSpinLabel(sx: number, sy: number): string {
  const parts: string[] = [];
  if (sy >= 0.25) parts.push("Follow");
  else if (sy <= -0.25) parts.push("Draw");
  if (sx <= -0.25) parts.push("Left");
  else if (sx >= 0.25) parts.push("Right");
  return parts.length > 0 ? parts.join(" + ") : "Center";
}

const STAKE_PRESETS = [
  { label: "$10", minor: 1_000 },
  { label: "$25", minor: 2_500 },
  { label: "$50", minor: 5_000 },
  { label: "$100", minor: 10_000 },
  { label: "$250", minor: 25_000 },
] as const;

function MiniBallIcon({
  ballId,
  variant,
  potted,
  highlight,
}: {
  ballId: number;
  variant: BilliardsVariant;
  potted: boolean;
  highlight?: boolean;
}) {
  if (variant === "pyramid") {
    return (
      <span
        className={`inline-flex h-5 w-5 items-center justify-center rounded-full border font-mono text-[9px] font-black shadow transition ${
          potted
            ? "border-emerald-400 bg-[#faf5e6] text-slate-900 shadow-emerald-400/40"
            : "border-white/15 bg-slate-900/70 text-slate-600"
        }`}
      >
        {potted ? "●" : ""}
      </span>
    );
  }
  if (variant === "snooker") {
    const isRed = ballId >= 8;
    const sc = SNOOKER_COLOR_STYLES[ballId];
    const bg = isRed ? "#dc2626" : (sc?.cssHex ?? "#dc2626");
    const lightBg = ballId === 2 || ballId === 6;
    return (
      <span
        title={isRed ? "Red (1 pt)" : `${sc?.name ?? "Color"} (${sc?.points ?? ballId} pts)`}
        className={`inline-flex h-6 w-6 items-center justify-center rounded-full border font-mono text-[9px] font-black shadow transition ${
          potted ? "scale-90 opacity-20 grayscale" : "opacity-100"
        } ${
          highlight
            ? "ring-2 ring-amber-300 ring-offset-1 ring-offset-slate-950"
            : "border-slate-950/80"
        } ${lightBg ? "text-slate-950" : "text-white"}`}
        style={{ background: bg }}
      >
        {isRed ? 1 : (sc?.points ?? ballId)}
      </span>
    );
  }
  const st = POOL_BALL_STYLES[ballId] ?? POOL_BALL_STYLES[1]!;
  return (
    <span
      title={`Ball #${ballId}`}
      className={`relative inline-flex h-6 w-6 items-center justify-center rounded-full border font-mono text-[9px] font-black shadow transition ${
        potted ? "scale-90 opacity-20 grayscale" : "opacity-100"
      } ${highlight ? "ring-2 ring-amber-300 ring-offset-1 ring-offset-slate-950" : "border-slate-950"}`}
      style={{
        background: st.isStripe
          ? `linear-gradient(180deg, #f8fafc 22%, ${st.cssHex} 22%, ${st.cssHex} 78%, #f8fafc 78%)`
          : st.cssHex,
      }}
    >
      <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-white text-[8px] font-black text-slate-950">
        {ballId}
      </span>
    </span>
  );
}

export function BilliardsArena() {
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const { user, muted, loginAsGuest, setAuthModalOpen, subscribeRealtime, refreshUser } =
    useCasino();

  const urlMatchId = searchParams.get("match");
  const [tab, setTab] = useState<"play" | "leaderboard">("play");
  const [selectedVariant, setSelectedVariant] = useState<BilliardsVariant>("eight_ball");
  const [selectedBot, setSelectedBot] = useState<BilliardsBotProfile>("professional");
  const [challengeWager, setChallengeWager] = useState(5_000);
  const [matches, setMatches] = useState<BilliardsMatchView[]>([]);
  const [friends, setFriends] = useState<FriendProfile[]>([]);
  const [leaderboard, setLeaderboard] = useState<BilliardsLeaderboardEntry[]>([]);
  const [activeMatch, setActiveMatch] = useState<BilliardsMatchView | null>(null);
  const [showRulesModal, setShowRulesModal] = useState(false);

  // Live Shot Aiming, Pull-Back Power & Cue-Tip Spin State
  const [aimAngle, setAimAngle] = useState(0);
  const [pullPower, setPullPower] = useState(0); // 0..1 while dragging power bar or holding Space
  const [spinX, setSpinX] = useState(0); // -1..1
  const [spinY, setSpinY] = useState(0); // -1..1
  const [animatingShot, setAnimatingShot] = useState(false);
  const [botThinking, setBotThinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreenMode();

  const powerTrackRef = useRef<HTMLDivElement | null>(null);
  const draggingPowerRef = useRef(false);
  const draggingSpinRef = useRef(false);
  const pullPowerRef = useRef(0);
  const spaceChargingRef = useRef<number | null>(null);
  const botTimerRef = useRef<number | null>(null);

  pullPowerRef.current = pullPower;

  const loadHub = useCallback(async () => {
    try {
      const lbRes = await billiardsApi.leaderboard();
      setLeaderboard(lbRes.leaderboard);
      if (user) {
        const [mRes, fRes] = await Promise.all([
          billiardsApi.listMatches(),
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
    void billiardsApi
      .getMatch(urlMatchId)
      .then((res) => setActiveMatch(res.match))
      .catch(() => {});
  }, [urlMatchId, user, activeMatch?.id]);

  // Live WebSocket updates for PvP friend matches & instant Play Link joins!
  useEffect(() => {
    return subscribeRealtime((ev) => {
      if (ev.type === "billiards:update") {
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
      } else if (ev.type === "playlink:joined" && ev.game === "billiards") {
        void billiardsApi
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

  // Live AI Bot turn sequencer & waiting-room fallback polling
  const activeMatchId = activeMatch?.id ?? null;
  const activeIsBot = activeMatch?.isBotMatch ?? false;
  const activeStatus = activeMatch?.status ?? null;
  const activeTurn = activeMatch?.state?.turn ?? null;
  const activePhase = activeMatch?.state?.phase ?? null;

  useEffect(() => {
    if (
      !activeMatchId ||
      activeIsBot ||
      (activeStatus !== "pending_invite" && activeStatus !== "negotiating")
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      void billiardsApi
        .getMatch(activeMatchId)
        .then((res) => setActiveMatch(res.match))
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeMatchId, activeIsBot, activeStatus]);

  useEffect(() => {
    if (botTimerRef.current) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    if (
      !activeMatchId ||
      !activeIsBot ||
      activeStatus !== "playing" ||
      activeTurn !== "p2" ||
      activePhase === "finished" ||
      animatingShot
    ) {
      setBotThinking(false);
      return;
    }

    setBotThinking(true);
    botTimerRef.current = window.setTimeout(() => {
      void billiardsApi
        .botTurn(activeMatchId)
        .then((res) => {
          setActiveMatch(res.match);
          setBotThinking(false);
        })
        .catch(() => {
          setBotThinking(false);
        });
    }, 520);

    return () => {
      if (botTimerRef.current) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
    };
  }, [activeMatchId, activeIsBot, activeStatus, activeTurn, activePhase, animatingShot]);

  const myTurnToShoot = Boolean(
    activeMatch &&
      activeMatch.status === "playing" &&
      activeMatch.state &&
      activeMatch.state.phase !== "finished" &&
      activeMatch.mySeat === activeMatch.state.turn &&
      !animatingShot &&
      !busy,
  );

  const executeShot = useCallback(
    async (powerVal: number) => {
      if (!activeMatch || !myTurnToShoot) return;
      const clamped = Math.max(0.1, Math.min(1, powerVal));
      setBusy(true);
      setError(null);
      setPullPower(0);
      try {
        const res = await billiardsApi.action(activeMatch.id, {
          type: "shoot",
          cueBallId: activeMatch.state?.activeCueBallId,
          angle: aimAngle,
          power: clamped,
          spinX,
          spinY,
        });
        setActiveMatch(res.match);
        setSpinX(0);
        setSpinY(0);
        if (res.match.status === "game_over") {
          void refreshUser();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Shot failed");
      } finally {
        setBusy(false);
      }
    },
    [activeMatch, myTurnToShoot, aimAngle, spinX, spinY, refreshUser],
  );

  const handlePlaceCue = useCallback(
    async (x: number, y: number) => {
      if (!activeMatch || !myTurnToShoot) return;
      setError(null);
      try {
        const res = await billiardsApi.action(activeMatch.id, { type: "place_cue", x, y });
        setActiveMatch(res.match);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Invalid cue placement");
      }
    },
    [activeMatch, myTurnToShoot],
  );

  const handleSelectCueBall = useCallback(
    async (ballId: number) => {
      if (!activeMatch || !myTurnToShoot) return;
      setError(null);
      try {
        const res = await billiardsApi.action(activeMatch.id, { type: "select_cue_ball", ballId });
        setActiveMatch(res.match);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Cannot select ball");
      }
    },
    [activeMatch, myTurnToShoot],
  );

  // Keyboard precision micro-aim (A/D or Left/Right) + Hold Spacebar to pull back cue & release to strike!
  useEffect(() => {
    if (!myTurnToShoot) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const key = e.key.toLowerCase();
      if (key === "arrowleft" || key === "a") {
        e.preventDefault();
        setAimAngle((a) => a - (e.shiftKey ? 0.004 : 0.022));
      } else if (key === "arrowright" || key === "d") {
        e.preventDefault();
        setAimAngle((a) => a + (e.shiftKey ? 0.004 : 0.022));
      } else if (key === " " && spaceChargingRef.current === null) {
        e.preventDefault();
        setPullPower(0.15);
        spaceChargingRef.current = window.setInterval(() => {
          setPullPower((p) => Math.min(1, p + 0.035));
        }, 30);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " " && spaceChargingRef.current !== null) {
        window.clearInterval(spaceChargingRef.current);
        spaceChargingRef.current = null;
        if (pullPowerRef.current >= 0.1) {
          void executeShot(pullPowerRef.current);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      if (spaceChargingRef.current !== null) {
        window.clearInterval(spaceChargingRef.current);
        spaceChargingRef.current = null;
      }
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [myTurnToShoot, executeShot]);

  // Vertical Pull-Back Power Gauge pointer handlers (pull DOWN to charge cue, release to STRIKE!)
  const updatePowerFromClientY = (clientY: number) => {
    const el = powerTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    setPullPower(ratio);
  };

  const handlePowerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!myTurnToShoot) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingPowerRef.current = true;
    updatePowerFromClientY(e.clientY);
  };

  const handlePowerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingPowerRef.current) return;
    updatePowerFromClientY(e.clientY);
  };

  const handlePowerUp = () => {
    if (!draggingPowerRef.current) return;
    draggingPowerRef.current = false;
    if (pullPowerRef.current >= 0.09) {
      void executeShot(pullPowerRef.current);
    } else {
      setPullPower(0);
    }
  };

  // Interactive Cue-Tip Spin Pad click & drag (Follow, Draw, Left/Right English)
  const updateSpinFromEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1); // +1 = top (follow), -1 = bottom (draw)
    const mag = Math.hypot(nx, ny);
    const scale = mag > 0.88 ? 0.88 / mag : 1;
    setSpinX(Math.round(nx * scale * 100) / 100);
    setSpinY(Math.round(ny * scale * 100) / 100);
  };

  const handleSpinDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!myTurnToShoot) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingSpinRef.current = true;
    updateSpinFromEvent(e);
  };

  const handleSpinMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSpinRef.current || !myTurnToShoot) return;
    updateSpinFromEvent(e);
  };

  const handleSpinUp = () => {
    draggingSpinRef.current = false;
  };

  const handleStartBotMatch = async (variant = selectedVariant, bot = selectedBot) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      if (!user) await loginAsGuest();
      const res = await billiardsApi.createBotMatch(bot, variant);
      setActiveMatch(res.match);
      setAimAngle(0);
      setSpinX(0);
      setSpinY(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start Billiards match");
    } finally {
      setBusy(false);
    }
  };

  const handleChallengeFriend = async (friendUserId: string) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await billiardsApi.challenge(friendUserId, challengeWager, selectedVariant);
      setActiveMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send challenge");
    } finally {
      setBusy(false);
    }
  };

  // =========================================================================
  // RENDER: ACTIVE MATCH (NEGOTIATING / PLAYING / GAME OVER)
  // =========================================================================
  if (activeMatch && user) {
    const vMeta = VARIANT_META[activeMatch.variant];
    const gState = activeMatch.state;
    const isPlaying = activeMatch.status === "playing" && gState;
    const isGameOver = activeMatch.status === "game_over";
    const isNegotiating =
      activeMatch.status === "negotiating" || activeMatch.status === "pending_invite";
    const iAmP1 = activeMatch.mySeat === "p1";
    const lowest9 =
      gState && gState.variant === "nine_ball" ? getLowestRemainingBallId(gState.balls) : null;
    const liveFull = isFullscreen && Boolean(isPlaying);

    const p1Balls =
      gState?.variant === "eight_ball"
        ? gState.p1Group === "solids"
          ? [1, 2, 3, 4, 5, 6, 7]
          : gState.p1Group === "stripes"
            ? [9, 10, 11, 12, 13, 14, 15]
            : []
        : [];
    const p2Balls =
      gState?.variant === "eight_ball"
        ? gState.p2Group === "solids"
          ? [1, 2, 3, 4, 5, 6, 7]
          : gState.p2Group === "stripes"
            ? [9, 10, 11, 12, 13, 14, 15]
            : []
        : [];

    return (
      <div
        className={
          liveFull
            ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col gap-2 overflow-hidden bg-[#040812] p-2 sm:p-3"
            : "mx-auto max-w-[1400px] space-y-3 px-2.5 py-3 pb-20 sm:px-5 sm:py-4 lg:pb-8"
        }
      >
        {/* Top Broadcast Scoreboard Bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-[#0a1624] via-[#0e1f2b] to-[#0a1624] px-3 py-2.5 shadow-xl sm:px-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                exitFullscreen();
                setActiveMatch(null);
                void loadHub();
              }}
              className="cursor-pointer rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              ← Hall
            </button>
            <span className="text-lg">{vMeta.icon}</span>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-black text-white sm:text-sm">{vMeta.title}</span>
                <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-black text-emerald-300">
                  {activeMatch.wager > 0 ? `POT ${formatMoney(activeMatch.wager * 2)}` : "FREE AI"}
                </span>
              </div>
              <div className="text-[10px] font-bold text-slate-400">
                {activeMatch.variant === "snooker" ? "Frame" : "Rack"} #
                {activeMatch.gamesPlayed + 1} • Series {activeMatch.p1.score}–{activeMatch.p2.score}
              </div>
            </div>
          </div>

          {/* Center Player vs Player Scoreboard */}
          {gState && (
            <div className="flex flex-1 flex-wrap items-center justify-center gap-3">
              {/* Player 1 */}
              <div
                className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 transition ${
                  gState.turn === "p1" && gState.phase !== "finished"
                    ? "border-amber-400 bg-amber-500/15 shadow-[0_0_18px_rgba(251,191,36,0.25)]"
                    : "border-white/10 bg-slate-900/70"
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-black text-white">
                    <span>{activeMatch.p1.username}</span>
                    {gState.variant === "eight_ball" && gState.p1Group && (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] uppercase text-cyan-200">
                        {gState.p1Group}
                      </span>
                    )}
                    {gState.variant === "pyramid" && (
                      <span className="font-mono text-xs text-emerald-300">{gState.p1Score}/8</span>
                    )}
                    {gState.variant === "snooker" && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-xs font-black text-emerald-300">
                        {gState.p1Score} pts
                      </span>
                    )}
                  </div>
                  {gState.variant === "snooker" && (gState.p1HighBreak ?? 0) > 0 && (
                    <div className="mt-0.5 font-mono text-[9px] font-bold text-amber-300">
                      High Break: {gState.p1HighBreak}
                    </div>
                  )}
                  {gState.variant === "eight_ball" && p1Balls.length > 0 && (
                    <div className="mt-1 flex items-center gap-1">
                      {p1Balls.map((bid) => (
                        <MiniBallIcon
                          key={bid}
                          ballId={bid}
                          variant="eight_ball"
                          potted={gState.balls.find((b) => b.id === bid)?.potted ?? false}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <span className="font-mono text-xs font-black text-slate-500">VS</span>

              {/* Player 2 / AI */}
              <div
                className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 transition ${
                  gState.turn === "p2" && gState.phase !== "finished"
                    ? "border-amber-400 bg-amber-500/15 shadow-[0_0_18px_rgba(251,191,36,0.25)]"
                    : "border-white/10 bg-slate-900/70"
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-black text-white">
                    <span>{activeMatch.p2.username}</span>
                    {gState.variant === "eight_ball" && gState.p2Group && (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] uppercase text-rose-200">
                        {gState.p2Group}
                      </span>
                    )}
                    {gState.variant === "pyramid" && (
                      <span className="font-mono text-xs text-emerald-300">{gState.p2Score}/8</span>
                    )}
                    {gState.variant === "snooker" && (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-xs font-black text-rose-300">
                        {gState.p2Score} pts
                      </span>
                    )}
                  </div>
                  {gState.variant === "snooker" && (gState.p2HighBreak ?? 0) > 0 && (
                    <div className="mt-0.5 font-mono text-[9px] font-bold text-amber-300">
                      High Break: {gState.p2HighBreak}
                    </div>
                  )}
                  {gState.variant === "eight_ball" && p2Balls.length > 0 && (
                    <div className="mt-1 flex items-center gap-1">
                      {p2Balls.map((bid) => (
                        <MiniBallIcon
                          key={bid}
                          ballId={bid}
                          variant="eight_ball"
                          potted={gState.balls.find((b) => b.id === bid)?.potted ?? false}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowRulesModal((r) => !r)}
              className="cursor-pointer rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs font-black text-cyan-200 hover:bg-slate-800"
            >
              📖 Rules
            </button>
            {isPlaying && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    void billiardsApi.forfeit(activeMatch.id).then((r) => setActiveMatch(r.match))
                  }
                  className="cursor-pointer rounded-xl border border-rose-500/35 bg-rose-950/40 px-2.5 py-1.5 text-xs font-black text-rose-300 hover:bg-rose-900/50"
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

        {/* 9-Ball Rotation Tracker OR Russian Pyramid OR Snooker Break & Color Bar */}
        {gState &&
          (gState.variant === "nine_ball" ||
            gState.variant === "pyramid" ||
            gState.variant === "snooker") && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-slate-950/75 px-3 py-1.5">
              {gState.variant === "nine_ball" ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] font-black uppercase tracking-wider text-amber-300">
                    TARGET ORDER:
                  </span>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((bid) => (
                    <MiniBallIcon
                      key={bid}
                      ballId={bid}
                      variant="nine_ball"
                      potted={gState.balls.find((b) => b.id === bid)?.potted ?? false}
                      highlight={lowest9 === bid}
                    />
                  ))}
                </div>
              ) : gState.variant === "pyramid" ? (
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                  <span className="text-emerald-300">
                    ⚪ FREE PYRAMID (First to 8):{" "}
                    <strong className="text-white">
                      {activeMatch.p1.username} {gState.p1Score}/8
                    </strong>{" "}
                    •{" "}
                    <strong className="text-white">
                      {activeMatch.p2.username} {gState.p2Score}/8
                    </strong>
                  </span>
                  <span className="text-amber-300">
                    Active Cue:{" "}
                    {gState.activeCueBallId === 0
                      ? "🔴 Crimson Ball"
                      : `⚪ Ivory #${gState.activeCueBallId}`}
                  </span>
                </div>
              ) : (
                (() => {
                  const redsRemaining = gState.balls.filter((b) => b.id >= 8 && !b.potted).length;
                  const tBadge = formatSnookerTargetBadge(gState.snookerTarget);
                  const curBreak = gState.currentBreak ?? 0;
                  const targetColorId =
                    gState.snookerTarget === "yellow"
                      ? 2
                      : gState.snookerTarget === "green"
                        ? 3
                        : gState.snookerTarget === "brown"
                          ? 4
                          : gState.snookerTarget === "blue"
                            ? 5
                            : gState.snookerTarget === "pink"
                              ? 6
                              : gState.snookerTarget === "black"
                                ? 7
                                : null;
                  return (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-lg border px-2 py-0.5 font-mono text-[10px] font-black uppercase ${tBadge.cls}`}
                        >
                          {tBadge.label}
                        </span>
                        {curBreak > 0 && (
                          <span className="rounded-lg border border-amber-400/50 bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-black text-amber-200">
                            🔥 BREAK {curBreak}
                          </span>
                        )}
                        <span className="font-mono text-[10px] font-bold text-slate-300">
                          REDS: <strong className="text-rose-300">{redsRemaining}</strong>/15
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[9px] font-black uppercase text-slate-400">
                          COLORS:
                        </span>
                        {[2, 3, 4, 5, 6, 7].map((cid) => (
                          <MiniBallIcon
                            key={cid}
                            ballId={cid}
                            variant="snooker"
                            potted={gState.balls.find((b) => b.id === cid)?.potted ?? false}
                            highlight={gState.snookerTarget === "color" || targetColorId === cid}
                          />
                        ))}
                      </div>
                    </>
                  );
                })()
              )}
            </div>
          )}

        {/* Live Referee Callout Strip */}
        {gState && (
          <div
            className={`flex shrink-0 items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-black ${
              gState.foulMessage
                ? "border-rose-500/50 bg-rose-950/45 text-rose-200"
                : myTurnToShoot
                  ? "border-emerald-400/45 bg-emerald-950/35 text-emerald-200"
                  : "border-white/10 bg-slate-900/80 text-slate-200"
            }`}
          >
            <span>
              {botThinking
                ? `🤖 ${activeMatch.p2.username} is lining up a shot...`
                : animatingShot
                  ? "🎱 Shot in motion..."
                  : gState.lastCallout}
            </span>
            {myTurnToShoot && gState.ballInHand && (
              <span className="shrink-0 animate-pulse rounded-lg bg-emerald-400 px-2.5 py-0.5 font-mono text-[10px] font-black text-slate-950">
                {gState.variant === "snooker" && gState.ballInHandKitchenOnly
                  ? '✋ PLACE CUE IN THE "D"'
                  : "✋ DRAG CUE BALL TO PLACE"}
              </span>
            )}
            {myTurnToShoot && gState.variant === "pyramid" && gState.phase === "playing" && (
              <span className="hidden shrink-0 rounded-lg bg-amber-400/20 px-2.5 py-0.5 font-mono text-[10px] font-black text-amber-200 sm:inline">
                TAP ANY BALL TO SWITCH SHOOTER
              </span>
            )}
          </div>
        )}

        {error && (
          <div className="shrink-0 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-xs font-semibold text-rose-200">
            {error}
          </div>
        )}

        {/* NEGOTIATION ROOM (PvP Friend Stake & Variant Lock-In) */}
        {isNegotiating && (
          <div className="mx-auto max-w-2xl space-y-5 rounded-3xl border border-emerald-500/35 bg-[#0a1426] p-6 shadow-2xl">
            <div className="text-center">
              <div className="text-3xl">{vMeta.icon}</div>
              <h2 className="mt-1 text-xl font-black text-white">
                {activeMatch.status === "pending_invite"
                  ? "Match Invite Pending"
                  : "Negotiate Stake & Game Type"}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {activeMatch.p1.username} vs {activeMatch.p2.username}
              </p>
            </div>

            {activeMatch.status === "pending_invite" && !iAmP1 ? (
              <div className="flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    void billiardsApi.accept(activeMatch.id).then((r) => setActiveMatch(r.match))
                  }
                  className="cursor-pointer rounded-xl bg-emerald-400 px-6 py-3 text-xs font-black text-slate-950"
                >
                  ✓ Accept Challenge ({formatMoney(activeMatch.wager)})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void billiardsApi.decline(activeMatch.id).then(() => setActiveMatch(null))
                  }
                  className="cursor-pointer rounded-xl border border-rose-500/40 bg-rose-950/40 px-5 py-3 text-xs font-black text-rose-300"
                >
                  Decline
                </button>
              </div>
            ) : activeMatch.status === "negotiating" ? (
              <div className="space-y-4">
                <div>
                  <div className="mb-1.5 text-[11px] font-black uppercase text-slate-400">
                    Game Variant
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {ALL_VARIANTS.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          void billiardsApi
                            .setConfig(activeMatch.id, { variant: v })
                            .then((r) => setActiveMatch(r.match))
                        }
                        className={`cursor-pointer rounded-xl border px-3 py-2.5 text-xs font-black transition ${
                          activeMatch.variant === v
                            ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                            : "border-white/10 bg-slate-900 text-slate-300"
                        }`}
                      >
                        {VARIANT_META[v].icon} {VARIANT_META[v].title}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[11px] font-black uppercase text-slate-400">
                    Match Stake (Winner Takes 2× Pot)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {STAKE_PRESETS.map((s) => (
                      <button
                        key={s.minor}
                        type="button"
                        onClick={() =>
                          void billiardsApi
                            .setConfig(activeMatch.id, { wager: s.minor })
                            .then((r) => setActiveMatch(r.match))
                        }
                        className={`cursor-pointer rounded-xl border px-4 py-2 font-mono text-xs font-black ${
                          activeMatch.wager === s.minor
                            ? "border-amber-400 bg-amber-400 text-slate-950"
                            : "border-white/10 bg-slate-900 text-slate-300"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-slate-900/80 p-3.5 text-xs">
                  <span>
                    {activeMatch.p1.username}:{" "}
                    <strong
                      className={activeMatch.p1.ready ? "text-emerald-400" : "text-slate-400"}
                    >
                      {activeMatch.p1.ready ? "✓ READY" : "Waiting"}
                    </strong>
                  </span>
                  <span>
                    {activeMatch.p2.username}:{" "}
                    <strong
                      className={activeMatch.p2.ready ? "text-emerald-400" : "text-slate-400"}
                    >
                      {activeMatch.p2.ready ? "✓ READY" : "Waiting"}
                    </strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    void billiardsApi
                      .ready(activeMatch.id)
                      .then((r) => {
                        setActiveMatch(r.match);
                        void refreshUser();
                      })
                      .catch((err) => setError(err instanceof Error ? err.message : "Ready failed"))
                  }
                  className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 py-3.5 text-sm font-black uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110"
                >
                  {(iAmP1 ? activeMatch.p1.ready : activeMatch.p2.ready)
                    ? "Cancel Ready"
                    : `✓ Lock In & Start (${formatMoney(activeMatch.wager)})`}
                </button>
              </div>
            ) : (
              <div className="space-y-3 text-center">
                <div className="text-xs font-bold text-slate-400">
                  {activeMatch.p2.userId === "open-seat"
                    ? "Open table ready! Share the instant play link below so anyone can join with 1 click:"
                    : `Waiting for ${activeMatch.p2.username} to accept your challenge...`}
                </div>
                {activeMatch.p2.userId === "open-seat" && (
                  <WaitingShareLinkBar game="billiards" matchId={activeMatch.id} />
                )}
              </div>
            )}
          </div>
        )}

        {/* LIVE CHAMPIONSHIP TABLE + PULL-BACK POWER CUE & SPIN CONSOLE */}
        {(isPlaying || isGameOver) && gState && (
          <div
            className={
              liveFull
                ? "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_88px] gap-2.5 sm:grid-cols-[minmax(0,1fr)_116px]"
                : "grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_132px]"
            }
          >
            {/* Left: PixiJS Championship Table + Game Over Overlay */}
            <div className={liveFull ? "relative h-full" : "relative"}>
              <BilliardsCanvas
                state={gState}
                mySeat={activeMatch.mySeat}
                aimAngle={aimAngle}
                pullPower={pullPower}
                spinX={spinX}
                spinY={spinY}
                muted={muted}
                fullscreen={liveFull}
                onAimAngleChange={setAimAngle}
                onPlaceCue={(x, y) => void handlePlaceCue(x, y)}
                onSelectCueBall={(bid) => void handleSelectCueBall(bid)}
                onPlaybackStateChange={setAnimatingShot}
              />

              {/* GAME OVER CELEBRATION OVERLAY */}
              {isGameOver && !animatingShot && (
                <div className="absolute inset-0 z-30 flex items-center justify-center rounded-2xl bg-slate-950/85 p-4 backdrop-blur-md">
                  <div className="w-full max-w-md space-y-4 rounded-3xl border border-emerald-400/50 bg-gradient-to-b from-[#102032] to-[#080f1d] p-6 text-center shadow-2xl">
                    <div className="text-5xl">
                      {gState.winner === activeMatch.mySeat ? "🏆" : vMeta.icon}
                    </div>
                    <h2
                      className={`text-3xl font-black uppercase ${
                        gState.winner === activeMatch.mySeat ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {gState.winner === activeMatch.mySeat
                        ? activeMatch.variant === "snooker"
                          ? "YOU WON THE FRAME!"
                          : "YOU WON THE RACK!"
                        : activeMatch.variant === "snooker"
                          ? "FRAME LOST"
                          : "RACK LOST"}
                    </h2>
                    <p className="text-xs font-bold text-slate-300">{gState.lastCallout}</p>
                    {gState.variant === "snooker" && (
                      <div className="flex items-center justify-center gap-4 rounded-xl border border-white/10 bg-slate-900/80 py-2 font-mono text-xs font-black text-slate-200">
                        <span>
                          Score: <strong className="text-emerald-300">{gState.p1Score}</strong> –{" "}
                          <strong className="text-rose-300">{gState.p2Score}</strong>
                        </span>
                        <span>
                          High Break:{" "}
                          <strong className="text-amber-300">
                            {Math.max(gState.p1HighBreak ?? 0, gState.p2HighBreak ?? 0)}
                          </strong>
                        </span>
                      </div>
                    )}
                    {activeMatch.wager > 0 && (
                      <div className="rounded-xl border border-amber-400/35 bg-amber-950/35 py-2 font-mono text-sm font-black text-amber-300">
                        {gState.winner === activeMatch.mySeat
                          ? `+${formatMoney(activeMatch.wager)} NET PROFIT`
                          : `-${formatMoney(activeMatch.wager)}`}
                      </div>
                    )}
                    <div className="flex items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          void billiardsApi
                            .rematch(activeMatch.id)
                            .then((r) => setActiveMatch(r.match))
                        }
                        className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-6 py-3 text-xs font-black uppercase text-slate-950 shadow-lg hover:brightness-110"
                      >
                        🔄 Play Again
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          exitFullscreen();
                          setActiveMatch(null);
                          void loadHub();
                        }}
                        className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 text-xs font-bold text-slate-300 hover:bg-slate-800"
                      >
                        Hall
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right: Tactile Pro Cue Control Deck (Pull-Back Power Bar + Cue-Tip Spin Pad + Fine Aim!) */}
            <div className="flex flex-row items-center justify-between gap-2.5 rounded-2xl border border-emerald-500/25 bg-[#091222] p-2.5 shadow-xl lg:flex-col lg:justify-between lg:py-3">
              {/* Cue-Tip English (Spin) Pad with Drag & Quick Spin Presets */}
              <div className="flex flex-col items-center gap-1">
                <div className="font-mono text-[9px] font-black uppercase tracking-wider text-cyan-300">
                  {formatSpinLabel(spinX, spinY)}
                </div>
                <div
                  onPointerDown={handleSpinDown}
                  onPointerMove={handleSpinMove}
                  onPointerUp={handleSpinUp}
                  onPointerCancel={handleSpinUp}
                  title="Drag tip: Top = Follow, Bottom = Screw-Back Draw, Left/Right = Side English"
                  className={`relative h-14 w-14 touch-none select-none rounded-full border-2 bg-gradient-to-br from-white via-slate-100 to-slate-300 shadow-inner transition sm:h-16 sm:w-16 ${
                    myTurnToShoot
                      ? "cursor-crosshair border-cyan-300/80 shadow-[0_0_16px_rgba(34,211,238,0.22)]"
                      : "border-slate-600 opacity-50"
                  }`}
                >
                  {/* Pro-Cup Reference Rings */}
                  <div className="pointer-events-none absolute inset-2 rounded-full border border-dashed border-slate-300/90" />
                  <div className="pointer-events-none absolute inset-x-2 top-1/2 h-px bg-slate-300" />
                  <div className="pointer-events-none absolute inset-y-2 left-1/2 w-px bg-slate-300" />
                  <span
                    className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-rose-600 shadow"
                    style={{
                      left: `${50 + spinX * 42}%`,
                      top: `${50 - spinY * 42}%`,
                    }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    disabled={!myTurnToShoot}
                    onClick={() => {
                      setSpinX(0);
                      setSpinY(0.78);
                    }}
                    className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[8px] font-black uppercase transition disabled:opacity-40 ${
                      spinY >= 0.4
                        ? "bg-emerald-400 text-slate-950"
                        : "bg-slate-800 text-emerald-300 hover:bg-slate-700"
                    }`}
                  >
                    TOP
                  </button>
                  <button
                    type="button"
                    disabled={!myTurnToShoot}
                    onClick={() => {
                      setSpinX(0);
                      setSpinY(-0.82);
                    }}
                    className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[8px] font-black uppercase transition disabled:opacity-40 ${
                      spinY <= -0.4
                        ? "bg-rose-400 text-slate-950"
                        : "bg-slate-800 text-rose-300 hover:bg-slate-700"
                    }`}
                  >
                    DRAW
                  </button>
                  <button
                    type="button"
                    disabled={!myTurnToShoot}
                    onClick={() => {
                      setSpinX(-0.75);
                      setSpinY(0);
                    }}
                    className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[8px] font-black uppercase transition disabled:opacity-40 ${
                      spinX <= -0.4
                        ? "bg-cyan-400 text-slate-950"
                        : "bg-slate-800 text-cyan-300 hover:bg-slate-700"
                    }`}
                  >
                    L-EN
                  </button>
                  <button
                    type="button"
                    disabled={!myTurnToShoot}
                    onClick={() => {
                      setSpinX(0.75);
                      setSpinY(0);
                    }}
                    className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[8px] font-black uppercase transition disabled:opacity-40 ${
                      spinX >= 0.4
                        ? "bg-cyan-400 text-slate-950"
                        : "bg-slate-800 text-cyan-300 hover:bg-slate-700"
                    }`}
                  >
                    R-EN
                  </button>
                </div>
                {(spinX !== 0 || spinY !== 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSpinX(0);
                      setSpinY(0);
                    }}
                    className="cursor-pointer font-mono text-[9px] font-bold text-slate-400 hover:text-white"
                  >
                    Center
                  </button>
                )}
              </div>

              {/* Vertical Pull-Back Power Cue Gauge (Drag DOWN to pull cue back, RELEASE to strike!) */}
              <div className="flex flex-1 flex-col items-center gap-1.5 lg:w-full">
                <div className="font-mono text-[9px] font-black uppercase tracking-wider text-amber-300">
                  {pullPower > 0 ? `${Math.round(pullPower * 100)}%` : "PULL CUE"}
                </div>
                <div
                  ref={powerTrackRef}
                  onPointerDown={handlePowerDown}
                  onPointerMove={handlePowerMove}
                  onPointerUp={handlePowerUp}
                  onPointerCancel={handlePowerUp}
                  className={`relative h-12 w-full max-w-[190px] touch-none select-none overflow-hidden rounded-2xl border-2 transition lg:h-48 lg:w-14 ${
                    myTurnToShoot
                      ? "cursor-ns-resize border-amber-400/60 bg-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.18)]"
                      : "border-slate-800 bg-slate-950/60 opacity-40"
                  }`}
                >
                  {/* Power Gradient Fill */}
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
                    style={{ height: `${Math.round(pullPower * 100)}%` }}
                  />
                  {/* Mini Cue Handle Visual inside slider */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center font-mono text-[9px] font-black text-white/90 drop-shadow">
                    <span>▼</span>
                    <span className="hidden lg:inline">DRAG</span>
                  </div>
                </div>
                {/* Quick Tap Strike Button (accessible 1-click option alongside drag & Spacebar!) */}
                <button
                  type="button"
                  disabled={!myTurnToShoot}
                  onClick={() => void executeShot(0.74)}
                  className="w-full max-w-[190px] cursor-pointer rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 py-2 font-mono text-[10px] font-black uppercase text-slate-950 shadow transition hover:brightness-110 active:scale-95 disabled:opacity-35"
                >
                  ⚡ STRIKE
                </button>
              </div>

              {/* Micro Fine-Aim Adjustment Buttons */}
              <div className="flex flex-col items-center gap-1">
                <div className="font-mono text-[9px] font-black uppercase text-slate-400">
                  FINE AIM
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={!myTurnToShoot}
                    onClick={() => setAimAngle((a) => a - 0.008)}
                    className="h-9 w-9 cursor-pointer rounded-xl border border-white/15 bg-slate-900 font-mono text-xs font-black text-white hover:border-cyan-400 disabled:opacity-35"
                  >
                    ◄
                  </button>
                  <button
                    type="button"
                    disabled={!myTurnToShoot}
                    onClick={() => setAimAngle((a) => a + 0.008)}
                    className="h-9 w-9 cursor-pointer rounded-xl border border-white/15 bg-slate-900 font-mono text-xs font-black text-white hover:border-cyan-400 disabled:opacity-35"
                  >
                    ►
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Controls Tip + Live PvP Match Chat */}
        {!liveFull && isPlaying && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-slate-950/70 px-4 py-2.5 text-[11px] text-slate-400">
              <span>
                <strong className="text-slate-100">Aim:</strong> Click/Drag on Table or{" "}
                <strong className="text-cyan-300">A/D / Arrows</strong> (Hold{" "}
                <strong className="text-cyan-300">Shift</strong> for micro-aim) •{" "}
                <strong className="text-amber-300">Shoot:</strong> Pull Cue Bar, Click{" "}
                <strong className="text-amber-300">STRIKE</strong>, or Hold &amp; Release{" "}
                <strong className="text-amber-300">SPACE</strong>!
              </span>
            </div>
            {!activeMatch.isBotMatch && (
              <MatchChat
                game="billiards"
                matchId={activeMatch.id}
                opponentUsername={iAmP1 ? activeMatch.p2.username : activeMatch.p1.username}
                opponentOnline={iAmP1 ? activeMatch.p2.online : activeMatch.p1.online}
              />
            )}
          </div>
        )}

        {/* Rules Modal */}
        {showRulesModal && (
          <dialog
            open
            aria-label={`${vMeta.title} Official Rules`}
            className="fixed inset-0 z-50 m-0 flex h-screen w-screen max-h-none max-w-none items-center justify-center border-0 bg-transparent p-4 text-inherit"
          >
            <button
              type="button"
              aria-label="Close rules"
              onClick={() => setShowRulesModal(false)}
              className="fixed inset-0 cursor-default bg-slate-950/80 backdrop-blur-md"
            />
            <div className="relative z-10 w-full max-w-lg space-y-4 rounded-3xl border border-emerald-400/45 bg-[#0b1526] p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-black text-white">
                  {vMeta.icon} {vMeta.title} — Official Rules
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
                {vMeta.rules.map((r, i) => (
                  <li key={r} className="flex gap-2.5 rounded-xl bg-slate-900/90 p-3">
                    <span className="font-mono font-black text-emerald-400">{i + 1}.</span>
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
  // RENDER: CHAMPIONSHIP BILLIARDS & POOL HALL HUB
  // =========================================================================
  const activeV = VARIANT_META[selectedVariant];

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 pb-20 sm:px-6 lg:pb-10">
      <GameNavigatorBar mode="pvp" currentSlug="billiards" />

      {/* Hero Header */}
      <section className="relative overflow-hidden rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-[#0b2620] via-[#0c182c] to-[#081322] p-6 shadow-2xl sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-12 h-64 w-64 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <GameIcon slug="billiards" className="h-14 w-14 shrink-0 sm:h-16 sm:w-16" />
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-emerald-200">
                🎱 POOL, RUSSIAN PYRAMID &amp; WPBSA SNOOKER • 3D BALL SPIN PHYSICS
              </div>
              <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-4xl">
                Billiards, Pool &amp; Snooker Hall
              </h1>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                Master official <strong>8-Ball Pool</strong>, <strong>9-Ball Rotation</strong>,{" "}
                <strong>Russian Free Pyramid (ბილიარდი)</strong>, and{" "}
                <strong>WPBSA 15-Red Snooker</strong> with realistic 3D rolling ball spin, Follow
                &amp; Screw-Back Draw, side English swerve, procedural clack audio &amp; 3-tier AI
                bots or 1v1 Friend stakes!
              </p>
            </div>
          </div>

          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => setTab("play")}
              className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-black transition ${
                tab === "play"
                  ? "bg-emerald-400 text-slate-950 shadow-lg"
                  : "border border-slate-700 bg-slate-900 text-slate-300"
              }`}
            >
              🎱 Tables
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
              🏆 ELO Ranks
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
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/35 bg-emerald-950/25 p-4">
          <div className="text-xs font-bold text-emerald-200">
            Jump on the table immediately — play free vs AI or $1,000 Demo balance!
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void loginAsGuest()}
              className="cursor-pointer rounded-xl bg-emerald-400 px-4 py-2 text-xs font-black text-slate-950"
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
          {/* 1. Variant Selector Cards (8-Ball / 9-Ball / Russian Free Pyramid / WPBSA Snooker!) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {ALL_VARIANTS.map((v) => {
              const meta = VARIANT_META[v];
              const picked = selectedVariant === v;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSelectedVariant(v)}
                  className={`cursor-pointer rounded-3xl border bg-gradient-to-br p-5 text-left shadow-xl transition hover:-translate-y-0.5 ${meta.accentCls} ${
                    picked ? "ring-2 ring-emerald-400" : "opacity-80 hover:opacity-100"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-3xl">{meta.icon}</span>
                    <span className="rounded-full border border-white/15 bg-black/30 px-2 py-0.5 font-mono text-[9px] font-black text-emerald-200">
                      {meta.badge}
                    </span>
                  </div>
                  <h2 className="mt-2.5 text-lg font-black text-white">{meta.title}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{meta.summary}</p>
                  <div className="mt-3 text-[10px] font-bold text-emerald-300/90">
                    ✓ {meta.clothLabel}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 2. Selected Variant Rules + Instant AI Launch */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Instant $0 Play vs 3-Tier Smart AI Bot */}
            <div className="space-y-4 rounded-3xl border border-emerald-500/30 bg-[#0b1426] p-5 shadow-xl">
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-emerald-300">
                  🤖 Play vs Smart AI Bot ($0 Free)
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Selected table: <strong className="text-white">{activeV.title}</strong> — watch
                  every AI shot live with real physics &amp; sound!
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "beginner", label: "Rookie", elo: "980", icon: "🟢" },
                    { id: "professional", label: "Shark Pro", elo: "1420", icon: "🟡" },
                    { id: "guru", label: "Maestro", elo: "1850", icon: "🔴" },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBot(b.id)}
                    className={`cursor-pointer rounded-2xl border p-2.5 text-center transition ${
                      selectedBot === b.id
                        ? "border-emerald-400 bg-emerald-500/20 text-white"
                        : "border-white/10 bg-slate-900 text-slate-300"
                    }`}
                  >
                    <div className="text-lg">{b.icon}</div>
                    <div className="mt-0.5 text-xs font-black">{b.label}</div>
                    <div className="font-mono text-[10px] text-slate-400">ELO {b.elo}</div>
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStartBotMatch(selectedVariant, selectedBot)}
                className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 py-3.5 text-sm font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110 disabled:opacity-50"
              >
                {activeV.icon} Play {activeV.title} vs AI Now →
              </button>
            </div>

            {/* Official Rules Summary for Selected Variant */}
            <div className="space-y-3 rounded-3xl border border-white/10 bg-[#0b1426] p-5 shadow-xl">
              <h3 className="text-sm font-black uppercase tracking-wider text-cyan-300">
                📖 {activeV.title} Official Rules
              </h3>
              <ul className="space-y-2 text-xs leading-relaxed text-slate-300">
                {activeV.rules.map((r, i) => (
                  <li key={r} className="flex gap-2">
                    <span className="font-mono font-black text-emerald-400">{i + 1}.</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* 3. Instant 1-Click Shareable Play Link (No Friend Required!) */}
          <QuickPlayLinkCard
            fixedGame="billiards"
            variant={selectedVariant}
            wager={challengeWager}
            compact
            onCreated={(created) => {
              void billiardsApi
                .getMatch(created.matchId)
                .then((r) => {
                  setMatches((prev) => [r.match, ...prev.filter((x) => x.id !== r.match.id)]);
                })
                .catch(() => {});
            }}
          />

          {/* 4. Challenge Friends (1v1 PvP Stakes) + Active Matches */}
          {user && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0b1426] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-black uppercase tracking-wider text-amber-300">
                    🤝 Challenge a Friend (1v1 Stakes)
                  </h3>
                  <div className="flex gap-1">
                    {STAKE_PRESETS.slice(0, 4).map((s) => (
                      <button
                        key={s.minor}
                        type="button"
                        onClick={() => setChallengeWager(s.minor)}
                        className={`cursor-pointer rounded-lg px-2 py-1 font-mono text-[10px] font-black ${
                          challengeWager === s.minor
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
                    Add friends from the Friends drawer to challenge them to 8-Ball, 9-Ball, Russian
                    Pyramid, or Snooker for live stakes!
                  </p>
                ) : (
                  <div className="space-y-2">
                    {friends.map((f) => (
                      <div
                        key={f.friendshipId}
                        className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-slate-900/90 px-3 py-2"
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
                          Challenge ({formatMoney(challengeWager)})
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0b1426] p-5">
                <h3 className="text-sm font-black uppercase tracking-wider text-emerald-300">
                  🎯 Your Active &amp; Recent Tables ({matches.length})
                </h3>
                {matches.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No active tables yet — launch a match vs AI or challenge a friend!
                  </p>
                ) : (
                  <div className="max-h-[220px] space-y-2 overflow-y-auto">
                    {matches
                      .filter((m) => m.status !== "finished" && m.status !== "declined")
                      .map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-slate-900/90 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-black text-white">
                              {VARIANT_META[m.variant].icon} {m.p1.username} vs {m.p2.username}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {VARIANT_META[m.variant].title} • {m.status.replace("_", " ")} •{" "}
                              {m.wager > 0 ? formatMoney(m.wager) : "Free AI"}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveMatch(m)}
                            className="shrink-0 cursor-pointer rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-black text-slate-950"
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
        /* ELO LEADERBOARD */
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b1426]">
          <div className="border-b border-white/10 px-5 py-3.5 text-sm font-black text-amber-300">
            🏆 Billiards &amp; Pool ELO Leaderboard
          </div>
          {leaderboard.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Win a 1v1 PvP match to claim #1 on the Billiards ELO Leaderboard!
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
                    <th className="px-4 py-2.5">Potted</th>
                    <th className="px-4 py-2.5">Net Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {leaderboard.map((row) => (
                    <tr key={row.userId} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5 font-mono font-black text-amber-300">
                        #{row.rank}
                      </td>
                      <td className="px-4 py-2.5 font-black text-white">{row.username}</td>
                      <td className="px-4 py-2.5 font-mono font-black text-cyan-300">{row.elo}</td>
                      <td className="px-4 py-2.5 font-mono text-emerald-400">
                        {row.wins}–{row.losses} ({row.winRate}%)
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-200">{row.ballsPotted}</td>
                      <td
                        className={`px-4 py-2.5 font-mono font-bold ${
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

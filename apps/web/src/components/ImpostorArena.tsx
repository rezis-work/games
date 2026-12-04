"use client";

import {
  type ImpostorLeaderboardEntry,
  type ImpostorRoomSummary,
  impostorApi,
} from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import {
  BEAN_COLORS,
  BEAN_COLOR_MAP,
  type BeanColorId,
  EMERGENCY_RANGE,
  type ImpostorRole,
  KILL_RANGE,
  type PublicImpostorState,
  REPORT_RANGE,
  TASK_RANGE,
  VENT_RANGE,
} from "@casino/game-impostor/logic";
import {
  EMERGENCY_BUTTON_POS,
  SABOTAGE_CONSOLES,
  SHIP_VENTS,
  TASK_STATIONS,
  type TaskStationDef,
} from "@casino/game-impostor/map";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";
import { GameNavigatorBar } from "./GameNavigatorBar";
import { ImpostorMeetingModal } from "./ImpostorMeetingModal";
import { ImpostorTaskModal } from "./ImpostorTaskModal";
import { FullscreenButton, useFullscreenMode } from "./useFullscreenMode";

const ImpostorCanvas = dynamic(() => import("./ImpostorCanvas").then((m) => m.ImpostorCanvas), {
  ssr: false,
  loading: () => (
    <div className="flex h-[410px] w-full items-center justify-center rounded-2xl border border-cyan-500/30 bg-[#030712] font-mono text-xs text-cyan-300 sm:h-[520px]">
      Launching Starship Vault...
    </div>
  ),
});

const ROLE_META: Record<
  ImpostorRole,
  {
    readonly label: string;
    readonly icon: string;
    readonly badgeCls: string;
    readonly desc: string;
  }
> = {
  crewmate: {
    label: "CREWMATE",
    icon: "👨‍🚀",
    badgeCls: "border-cyan-400/50 bg-cyan-500/20 text-cyan-200",
    desc: "Finish all Starship tasks or vote out every Impostor to win!",
  },
  impostor: {
    label: "IMPOSTOR",
    icon: "🔪",
    badgeCls: "border-rose-500/60 bg-rose-500/25 text-rose-200",
    desc: "Eliminate Crewmates, use Vents, and trigger Lights/Reactor Sabotages!",
  },
  sheriff: {
    label: "SHERIFF",
    icon: "⭐",
    badgeCls: "border-amber-400/60 bg-amber-500/25 text-amber-200",
    desc: "Shoot Impostors or Jester cleanly — misfiring on innocent Crew eliminates YOU!",
  },
  jester: {
    label: "JESTER",
    icon: "🃏",
    badgeCls: "border-fuchsia-400/60 bg-fuchsia-500/25 text-fuchsia-200",
    desc: "Act sus and trick the lobby into voting YOU out to steal an instant solo win!",
  },
  engineer: {
    label: "ENGINEER",
    icon: "🔧",
    badgeCls: "border-emerald-400/60 bg-emerald-500/25 text-emerald-200",
    desc: "Crewmate with Vent access — hop through vents to patrol and catch killers!",
  },
  detective: {
    label: "DETECTIVE",
    icon: "🔍",
    badgeCls: "border-sky-400/60 bg-sky-500/25 text-sky-200",
    desc: "Reporting a dead body reveals exact time-of-death & killer suit color clue!",
  },
};

export function ImpostorArena() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const { user, muted, loginAsGuest, setAuthModalOpen, subscribeRealtime, sendRealtime } =
    useCasino();

  const urlRoom = searchParams.get("room");
  const [tab, setTab] = useState<"play" | "leaderboard">("play");
  const [rooms, setRooms] = useState<ImpostorRoomSummary[]>([]);
  const [leaderboard, setLeaderboard] = useState<ImpostorLeaderboardEntry[]>([]);
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [roomState, setRoomState] = useState<PublicImpostorState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [sabotageMenuOpen, setSabotageMenuOpen] = useState(false);
  const [activeTaskModal, setActiveTaskModal] = useState<TaskStationDef | null>(null);
  const [activeSabotageModal, setActiveSabotageModal] = useState<"lights" | "reactor" | null>(null);
  const [localVel, setLocalVel] = useState<{ vx: number; vy: number }>({ vx: 0, vy: 0 });
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreenMode();

  const keysPressedRef = useRef<Set<string>>(new Set());
  const joyVecRef = useRef<{ vx: number; vy: number }>({ vx: 0, vy: 0 });
  const joyCenterRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const lastSentVelRef = useRef<{ vx: number; vy: number }>({ vx: 0, vy: 0 });
  const activeRoomIdRef = useRef<string | null>(null);
  const autoJoinedRef = useRef<string | null>(null);

  activeRoomIdRef.current = roomState?.id ?? null;

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  const loadHub = useCallback(async () => {
    try {
      const [rRes, lbRes] = await Promise.all([impostorApi.listRooms(), impostorApi.leaderboard()]);
      setRooms(rRes.rooms);
      setLeaderboard(lbRes.leaderboard);
    } catch {
      // ignore transient errors
    }
  }, []);

  useEffect(() => {
    void loadHub();
    const timer = window.setInterval(() => {
      if (!activeRoomIdRef.current) void loadHub();
    }, 6_000);
    return () => window.clearInterval(timer);
  }, [loadHub]);

  // Auto-join room from URL `?room=CODE` when signed in
  useEffect(() => {
    if (!urlRoom || !user || roomState) return;
    if (autoJoinedRef.current === urlRoom) return;
    autoJoinedRef.current = urlRoom;
    void impostorApi
      .joinRoom(urlRoom)
      .then((res) => setRoomState(res.state))
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Could not join room");
      });
  }, [urlRoom, user, roomState]);

  // Subscribe to real-time 15 Hz `au:state` updates over WebSocket!
  useEffect(() => {
    return subscribeRealtime((ev) => {
      if (ev.type === "au:state") {
        if (!activeRoomIdRef.current || ev.state.id === activeRoomIdRef.current) {
          setRoomState(ev.state);
        }
      }
    });
  }, [subscribeRealtime]);

  // Light fallback HTTP sync if WS momentarily disconnects while in a room
  useEffect(() => {
    const rid = roomState?.id;
    if (!rid || !user) return;
    const id = window.setInterval(() => {
      void impostorApi
        .getRoom(rid)
        .then((res) => setRoomState(res.state))
        .catch(() => {});
    }, 3_500);
    return () => window.clearInterval(id);
  }, [roomState?.id, user]);

  // Close task modals automatically if meeting starts or game finishes
  useEffect(() => {
    if (roomState && roomState.phase !== "playing") {
      setActiveTaskModal(null);
      setActiveSabotageModal(null);
      setSabotageMenuOpen(false);
    }
  }, [roomState?.phase, roomState]);

  const sendAction = useCallback(
    (payload: Parameters<typeof impostorApi.action>[1]) => {
      const rid = activeRoomIdRef.current;
      if (!rid) return;
      const sentViaWs = sendRealtime({
        type: "au:action",
        roomId: rid,
        ...payload,
      });
      if (!sentViaWs) {
        void impostorApi
          .action(rid, payload)
          .then((res) => setRoomState(res.state))
          .catch((err) => setError(err instanceof Error ? err.message : "Action failed"));
      }
    },
    [sendRealtime],
  );

  // Compute local player proximity states for dynamic action buttons & keyboard shortcuts
  const myPlayer = useMemo(
    () => roomState?.players.find((p) => p.id === roomState.myPlayerId) ?? null,
    [roomState],
  );

  const nearbyTask = useMemo(() => {
    if (!roomState || !myPlayer || roomState.phase !== "playing") return null;
    const remaining = roomState.myAssignedTaskIds.filter(
      (id) => !roomState.myCompletedTaskIds.includes(id),
    );
    for (const tid of remaining) {
      const st = TASK_STATIONS.find((t) => t.id === tid);
      if (st && Math.hypot(st.x - myPlayer.x, st.y - myPlayer.y) <= TASK_RANGE) {
        return st;
      }
    }
    return null;
  }, [roomState, myPlayer]);

  const canFixSabotage = useMemo(() => {
    if (!roomState || !myPlayer || !roomState.myAlive || !roomState.sabotage) return false;
    const sc = SABOTAGE_CONSOLES.find((c) => c.id === roomState.sabotage!.kind);
    return Boolean(sc && Math.hypot(sc.x - myPlayer.x, sc.y - myPlayer.y) <= TASK_RANGE + 20);
  }, [roomState, myPlayer]);

  const canReport = useMemo(() => {
    if (!roomState || !myPlayer || !roomState.myAlive || roomState.phase !== "playing")
      return false;
    return roomState.bodies.some(
      (b) => Math.hypot(b.x - myPlayer.x, b.y - myPlayer.y) <= REPORT_RANGE,
    );
  }, [roomState, myPlayer]);

  const canEmergency = useMemo(() => {
    if (
      !roomState ||
      !myPlayer ||
      !roomState.myAlive ||
      roomState.phase !== "playing" ||
      roomState.sabotage ||
      roomState.emergencyCooldownSec > 0 ||
      roomState.myEmergenciesLeft <= 0
    ) {
      return false;
    }
    return (
      Math.hypot(EMERGENCY_BUTTON_POS.x - myPlayer.x, EMERGENCY_BUTTON_POS.y - myPlayer.y) <=
      EMERGENCY_RANGE
    );
  }, [roomState, myPlayer]);

  const canKill = useMemo(() => {
    if (
      !roomState ||
      !myPlayer ||
      !roomState.myAlive ||
      roomState.myInVentId ||
      roomState.phase !== "playing" ||
      roomState.myKillCooldownSec > 0
    ) {
      return false;
    }
    if (roomState.myRole !== "impostor" && roomState.myRole !== "sheriff") return false;
    return roomState.players.some(
      (p) =>
        p.alive &&
        p.id !== myPlayer.id &&
        !p.inVentId &&
        !(roomState.myRole === "impostor" && p.role === "impostor") &&
        Math.hypot(p.x - myPlayer.x, p.y - myPlayer.y) <= KILL_RANGE,
    );
  }, [roomState, myPlayer]);

  const canVent = useMemo(() => {
    if (!roomState || !myPlayer || !roomState.myAlive || roomState.phase !== "playing")
      return false;
    if (roomState.myRole !== "impostor" && roomState.myRole !== "engineer") return false;
    if (roomState.myInVentId) return true;
    if (roomState.myVentCooldownSec > 0) return false;
    return SHIP_VENTS.some((v) => Math.hypot(v.x - myPlayer.x, v.y - myPlayer.y) <= VENT_RANGE);
  }, [roomState, myPlayer]);

  // Keyboard movement (WASD + Arrows) + action hotkeys (E, Q, R, V, Space)
  useEffect(() => {
    if (!roomState) return;
    const isMovePhase = roomState.phase === "lobby" || roomState.phase === "playing";

    const computeAndPushVel = () => {
      if (!isMovePhase || activeTaskModal || activeSabotageModal) {
        if (lastSentVelRef.current.vx !== 0 || lastSentVelRef.current.vy !== 0) {
          lastSentVelRef.current = { vx: 0, vy: 0 };
          setLocalVel({ vx: 0, vy: 0 });
          sendRealtime({ type: "au:move", roomId: roomState.id, vx: 0, vy: 0 });
        }
        return;
      }
      const k = keysPressedRef.current;
      let vx = joyVecRef.current.vx;
      let vy = joyVecRef.current.vy;
      if (k.has("a") || k.has("arrowleft")) vx -= 1;
      if (k.has("d") || k.has("arrowright")) vx += 1;
      if (k.has("w") || k.has("arrowup")) vy -= 1;
      if (k.has("s") || k.has("arrowdown")) vy += 1;

      const mag = Math.hypot(vx, vy);
      if (mag > 1) {
        vx /= mag;
        vy /= mag;
      }
      const rvx = Math.round(vx * 100) / 100;
      const rvy = Math.round(vy * 100) / 100;
      if (
        Math.abs(rvx - lastSentVelRef.current.vx) > 0.04 ||
        Math.abs(rvy - lastSentVelRef.current.vy) > 0.04
      ) {
        lastSentVelRef.current = { vx: rvx, vy: rvy };
        setLocalVel({ vx: rvx, vy: rvy });
        sendRealtime({ type: "au:move", roomId: roomState.id, vx: rvx, vy: rvy });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const key = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
        e.preventDefault();
        keysPressedRef.current.add(key);
        computeAndPushVel();
      } else if (key === "e" && roomState.phase === "playing") {
        if (canFixSabotage && roomState.sabotage) {
          setActiveSabotageModal(roomState.sabotage.kind);
        } else if (nearbyTask) {
          setActiveTaskModal(nearbyTask);
        }
      } else if (key === "q" && canKill) {
        sendAction({ action: "kill" });
      } else if (key === "r" && canReport) {
        sendAction({ action: "report" });
      } else if (key === "v" && canVent) {
        sendAction({ action: "vent" });
      } else if (key === " " && canEmergency) {
        e.preventDefault();
        sendAction({ action: "emergency" });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (keysPressedRef.current.delete(key)) {
        computeAndPushVel();
      }
    };

    const onBlur = () => {
      keysPressedRef.current.clear();
      joyVecRef.current = { vx: 0, vy: 0 };
      setJoyKnob({ x: 0, y: 0 });
      computeAndPushVel();
    };

    // Keep joystick/keyboard velocity synced smoothly
    const syncId = window.setInterval(computeAndPushVel, 80);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.clearInterval(syncId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [
    roomState,
    activeTaskModal,
    activeSabotageModal,
    canFixSabotage,
    nearbyTask,
    canKill,
    canReport,
    canVent,
    canEmergency,
    sendRealtime,
    sendAction,
  ]);

  const handleQuickStart = async (maxPlayers: 10 | 12, impostorCount: 2 | 3) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      if (!user) await loginAsGuest();
      const res = await impostorApi.createRoom({
        settings: { maxPlayers, impostorCount },
        autoFillBots: true,
        autoStart: true,
      });
      setRoomState(res.state);
      router.replace(`/impostor?room=${res.state.code}`, { scroll: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not launch Starship");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLobby = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      if (!user) await loginAsGuest();
      const res = await impostorApi.createRoom({
        settings: { maxPlayers: 12, impostorCount: 2 },
        isPublic: true,
        autoFillBots: false,
        autoStart: false,
      });
      setRoomState(res.state);
      router.replace(`/impostor?room=${res.state.code}`, { scroll: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create lobby");
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (idOrCode: string) => {
    if (!idOrCode.trim() || busy) return;
    setError(null);
    setBusy(true);
    try {
      if (!user) await loginAsGuest();
      const res = await impostorApi.joinRoom(idOrCode.trim());
      setRoomState(res.state);
      router.replace(`/impostor?room=${res.state.code}`, { scroll: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join lobby");
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    const rid = roomState?.id;
    exitFullscreen();
    setRoomState(null);
    autoJoinedRef.current = null;
    router.replace("/impostor", { scroll: false });
    if (rid) {
      try {
        await impostorApi.leaveRoom(rid);
      } catch {
        // ignore
      }
    }
    void loadHub();
  };

  const handleCopyInviteLink = () => {
    if (!roomState) return;
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://rezis-games.vercel.app";
    const url = `${origin}/impostor?room=${roomState.code}`;
    void navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    showNotice(`Invite link copied! Room code: ${roomState.code}`);
    window.setTimeout(() => setCopiedLink(false), 2400);
  };

  // Virtual touch joystick pointer handlers
  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    joyCenterRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      pointerId: e.pointerId,
    };
    handleJoyMove(e);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const c = joyCenterRef.current;
    if (!c || c.pointerId !== e.pointerId) return;
    const maxR = 36;
    const dx = e.clientX - c.x;
    const dy = e.clientY - c.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxR, dist);
    const ang = Math.atan2(dy, dx);
    const kx = dist > 4 ? Math.cos(ang) * clampedDist : 0;
    const ky = dist > 4 ? Math.sin(ang) * clampedDist : 0;
    setJoyKnob({ x: kx, y: ky });
    joyVecRef.current = {
      vx: dist > 6 ? Math.cos(ang) * (clampedDist / maxR) : 0,
      vy: dist > 6 ? Math.sin(ang) * (clampedDist / maxR) : 0,
    };
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyCenterRef.current?.pointerId === e.pointerId) {
      joyCenterRef.current = null;
      joyVecRef.current = { vx: 0, vy: 0 };
      setJoyKnob({ x: 0, y: 0 });
    }
  };

  // ==========================
  // RENDER: ACTIVE ROOM / LIVE STARSHIP
  // ==========================
  if (roomState && user) {
    const isHost = roomState.hostId === user.id;
    const roleInfo = ROLE_META[roomState.myRole];
    const inLobby = roomState.phase === "lobby";
    const isPlaying = roomState.phase === "playing";
    const fellowImpostors =
      roomState.myRole === "impostor"
        ? roomState.players.filter((p) => p.role === "impostor" && p.id !== roomState.myPlayerId)
        : [];
    const liveFull = isFullscreen && !inLobby;

    return (
      <div
        className={
          liveFull
            ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col gap-2 overflow-hidden bg-[#030712] p-2 sm:p-3"
            : "mx-auto max-w-7xl space-y-3 px-3 py-4 pb-20 sm:px-6 sm:py-5 lg:pb-8"
        }
      >
        {/* Top Starship HUD Bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-500/30 bg-[#0b1224] px-3 py-2 sm:px-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleLeaveRoom()}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              ← Leave
            </button>
            <GameIcon slug="impostor" className="hidden h-7 w-7 sm:block" />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-black text-white sm:text-sm">
                  Starship #{roomState.code}
                </span>
                <span className="rounded-md bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-black text-cyan-300">
                  {roomState.players.length}/{roomState.settings.maxPlayers}
                </span>
              </div>
              {!inLobby && (
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-black ${roleInfo.badgeCls}`}
                  >
                    {roleInfo.icon} {roleInfo.label} {!roomState.myAlive && "• GHOST"}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Center Global Task Progress Bar */}
          {!inLobby && (
            <div className="flex min-w-[160px] flex-1 max-w-xs flex-col gap-1">
              <div className="flex items-center justify-between font-mono text-[10px] font-black">
                <span className="text-emerald-300">TOTAL TASKS</span>
                <span className="text-white">
                  {roomState.taskProgress.completed}/{roomState.taskProgress.total} (
                  {roomState.taskProgress.pct}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full border border-emerald-500/40 bg-slate-900">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
                  style={{ width: `${roomState.taskProgress.pct}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            {inLobby && (
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="cursor-pointer rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-black text-cyan-200 hover:bg-cyan-500/25"
              >
                {copiedLink ? "✓ Copied!" : `🔗 Share (${roomState.code})`}
              </button>
            )}
            {!inLobby && (
              <FullscreenButton
                isFullscreen={isFullscreen}
                onToggle={toggleFullscreen}
                enterLabel={t.common.fullscreen}
                exitLabel={t.common.exitFullscreen}
                compact
              />
            )}
          </div>
        </div>

        {/* Sabotage Alert Banner */}
        {roomState.sabotage && isPlaying && (
          <div className="flex shrink-0 items-center justify-between rounded-xl border border-rose-500/70 bg-rose-950/75 px-4 py-2 text-xs font-black text-rose-200 animate-pulse">
            <span>
              {roomState.sabotage.kind === "lights"
                ? "⚡ LIGHTS SABOTAGED! Head to Electrical to flip the breakers!"
                : `☢️ REACTOR MELTDOWN IN ${roomState.sabotage.remainingSec ?? 0}s! Rush to Reactor!`}
            </span>
            {canFixSabotage && (
              <button
                type="button"
                onClick={() => setActiveSabotageModal(roomState.sabotage!.kind)}
                className="cursor-pointer rounded-lg bg-amber-400 px-3 py-1 text-slate-950"
              >
                FIX NOW
              </button>
            )}
          </div>
        )}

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

        {/* Main Workspace: PixiJS Starship Canvas + Interactive Controls Overlay */}
        <div
          className={
            liveFull
              ? "relative min-h-0 flex-1"
              : inLobby
                ? "grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]"
                : "relative"
          }
        >
          <div className={liveFull ? "relative h-full" : "relative"}>
            <ImpostorCanvas
              state={roomState}
              muted={muted}
              fullscreen={liveFull}
              localVelocity={localVel}
              onVentJump={(targetVentId) => sendAction({ action: "vent", targetVentId })}
              onTaskClick={(tid) => {
                const st = TASK_STATIONS.find((x) => x.id === tid);
                if (st) setActiveTaskModal(st);
              }}
              onSabotageFixClick={() => {
                if (roomState.sabotage) setActiveSabotageModal(roomState.sabotage.kind);
              }}
              onEmergencyClick={() => sendAction({ action: "emergency" })}
            />

            {/* Top-Left Personal Task List Overlay (during live play) */}
            {isPlaying && (
              <div className="pointer-events-none absolute left-2 top-2 z-10 max-w-[190px] rounded-xl border border-white/10 bg-slate-950/75 p-2 backdrop-blur-sm sm:left-3 sm:top-3 sm:max-w-[230px] sm:p-2.5">
                <div className="font-mono text-[9px] font-black uppercase tracking-wider text-amber-300 sm:text-[10px]">
                  {roomState.myRole === "impostor"
                    ? "🔪 IMPOSTOR MISSION"
                    : roomState.myRole === "jester"
                      ? "🃏 JESTER CHAOS"
                      : `📋 MY TASKS (${roomState.myCompletedTaskIds.length}/${roomState.myAssignedTaskIds.length})`}
                </div>
                {roomState.myRole === "impostor" ? (
                  <p className="mt-1 text-[10px] leading-snug text-rose-200">
                    Eliminate Crewmates, Sabotage Lights/Reactor &amp; fake tasks!
                    {fellowImpostors.length > 0 && (
                      <span className="mt-1 block font-bold text-rose-300">
                        Partner: {fellowImpostors.map((f) => f.username).join(", ")}
                      </span>
                    )}
                  </p>
                ) : roomState.myRole === "jester" ? (
                  <p className="mt-1 text-[10px] leading-snug text-fuchsia-200">
                    Get yourself voted out in a meeting to steal an instant solo win!
                  </p>
                ) : (
                  <ul className="mt-1 space-y-0.5 text-[10px]">
                    {roomState.myAssignedTaskIds.map((tid) => {
                      const st = TASK_STATIONS.find((x) => x.id === tid);
                      const done = roomState.myCompletedTaskIds.includes(tid);
                      return (
                        <li
                          key={tid}
                          className={`truncate font-semibold ${
                            done ? "text-emerald-400 line-through opacity-70" : "text-slate-200"
                          }`}
                        >
                          {done ? "✓" : "•"} {st?.title ?? tid}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {/* Virtual On-Screen Thumb Joystick (Bottom-Left — great on Mobile & Touch!) */}
            {(inLobby || isPlaying) && (
              <div
                onPointerDown={handleJoyStart}
                onPointerMove={handleJoyMove}
                onPointerUp={handleJoyEnd}
                onPointerCancel={handleJoyEnd}
                className="absolute bottom-3 left-3 z-20 flex h-24 w-24 touch-none items-center justify-center rounded-full border-2 border-white/20 bg-slate-950/55 backdrop-blur-sm sm:bottom-4 sm:left-4"
              >
                <div
                  className="h-10 w-10 rounded-full border-2 border-cyan-300 bg-cyan-400/50 shadow-lg"
                  style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
                />
              </div>
            )}

            {/* Action Buttons Cluster (Bottom-Right — Tactile Among Us Circular Buttons!) */}
            {isPlaying && (
              <div className="absolute bottom-3 right-3 z-20 flex flex-wrap items-end justify-end gap-2 sm:bottom-4 sm:right-4">
                {/* Impostor Sabotage Popover + Button */}
                {roomState.myRole === "impostor" && (
                  <div className="relative">
                    {sabotageMenuOpen && (
                      <div className="absolute bottom-full right-0 mb-2 flex w-44 flex-col gap-1.5 rounded-2xl border border-rose-400/50 bg-[#120b1d]/95 p-2 shadow-2xl">
                        <button
                          type="button"
                          disabled={
                            Boolean(roomState.sabotage) || roomState.sabotageCooldownSec > 0
                          }
                          onClick={() => {
                            sendAction({ action: "sabotage", kind: "lights" });
                            setSabotageMenuOpen(false);
                          }}
                          className="cursor-pointer rounded-xl bg-amber-500/20 px-3 py-2 text-left text-xs font-black text-amber-200 hover:bg-amber-500/35 disabled:opacity-40"
                        >
                          ⚡ Cut Lights
                        </button>
                        <button
                          type="button"
                          disabled={
                            Boolean(roomState.sabotage) || roomState.sabotageCooldownSec > 0
                          }
                          onClick={() => {
                            sendAction({ action: "sabotage", kind: "reactor" });
                            setSabotageMenuOpen(false);
                          }}
                          className="cursor-pointer rounded-xl bg-rose-500/25 px-3 py-2 text-left text-xs font-black text-rose-200 hover:bg-rose-500/40 disabled:opacity-40"
                        >
                          ☢️ Melt Reactor
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(roomState.sabotage) || roomState.sabotageCooldownSec > 0}
                      onClick={() => setSabotageMenuOpen((v) => !v)}
                      className="flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-full border-2 border-amber-400/70 bg-amber-950/80 text-[10px] font-black text-amber-200 shadow-xl transition active:scale-95 disabled:opacity-40 sm:h-16 sm:w-16"
                    >
                      <span className="text-lg">☢️</span>
                      <span>
                        {roomState.sabotageCooldownSec > 0
                          ? `${roomState.sabotageCooldownSec}s`
                          : "SAB"}
                      </span>
                    </button>
                  </div>
                )}

                {/* Vent Button (Impostor & Engineer) */}
                {(roomState.myRole === "impostor" || roomState.myRole === "engineer") &&
                  roomState.myAlive && (
                    <button
                      type="button"
                      disabled={!canVent}
                      onClick={() => sendAction({ action: "vent" })}
                      className={`flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-[10px] font-black shadow-xl transition active:scale-95 disabled:opacity-35 sm:h-16 sm:w-16 ${
                        roomState.myInVentId
                          ? "border-cyan-300 bg-cyan-500 text-slate-950"
                          : "border-cyan-400/70 bg-cyan-950/80 text-cyan-200"
                      }`}
                    >
                      <span className="text-lg">🕳️</span>
                      <span>
                        {roomState.myInVentId
                          ? "EXIT"
                          : roomState.myVentCooldownSec > 0
                            ? `${roomState.myVentCooldownSec}s`
                            : "VENT"}
                      </span>
                    </button>
                  )}

                {/* Kill / Sheriff Shoot Button */}
                {(roomState.myRole === "impostor" || roomState.myRole === "sheriff") &&
                  roomState.myAlive && (
                    <button
                      type="button"
                      disabled={!canKill}
                      onClick={() => sendAction({ action: "kill" })}
                      className={`flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-[10px] font-black shadow-xl transition active:scale-95 disabled:opacity-35 sm:h-16 sm:w-16 ${
                        canKill
                          ? "animate-pulse border-rose-300 bg-rose-600 text-white shadow-rose-500/40"
                          : "border-rose-500/50 bg-rose-950/80 text-rose-300"
                      }`}
                    >
                      <span className="text-lg">
                        {roomState.myRole === "sheriff" ? "⭐" : "🔪"}
                      </span>
                      <span>
                        {roomState.myKillCooldownSec > 0
                          ? `${roomState.myKillCooldownSec}s`
                          : roomState.myRole === "sheriff"
                            ? "SHOOT"
                            : "KILL"}
                      </span>
                    </button>
                  )}

                {/* Report Body Button */}
                {roomState.myAlive && (
                  <button
                    type="button"
                    disabled={!canReport}
                    onClick={() => sendAction({ action: "report" })}
                    className={`flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-[10px] font-black shadow-xl transition active:scale-95 disabled:opacity-30 sm:h-16 sm:w-16 ${
                      canReport
                        ? "animate-bounce border-orange-300 bg-orange-500 text-slate-950"
                        : "border-orange-500/50 bg-slate-900/85 text-orange-300"
                    }`}
                  >
                    <span className="text-lg">📢</span>
                    <span>REPORT</span>
                  </button>
                )}

                {/* Primary Context USE Button (Fix Sabotage / Task / Emergency Button) */}
                <button
                  type="button"
                  disabled={!canFixSabotage && !nearbyTask && !canEmergency}
                  onClick={() => {
                    if (canFixSabotage && roomState.sabotage) {
                      setActiveSabotageModal(roomState.sabotage.kind);
                    } else if (nearbyTask) {
                      setActiveTaskModal(nearbyTask);
                    } else if (canEmergency) {
                      sendAction({ action: "emergency" });
                    }
                  }}
                  className={`flex h-16 w-16 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-[10px] font-black shadow-2xl transition active:scale-95 disabled:opacity-30 sm:h-[70px] sm:w-[70px] ${
                    canFixSabotage
                      ? "animate-pulse border-rose-300 bg-rose-500 text-white"
                      : nearbyTask
                        ? "border-amber-200 bg-amber-400 text-slate-950 shadow-amber-400/40"
                        : canEmergency
                          ? "border-rose-300 bg-rose-600 text-white"
                          : "border-slate-600 bg-slate-900/85 text-slate-300"
                  }`}
                >
                  <span className="text-xl">
                    {canFixSabotage ? "⚡" : nearbyTask ? "🔧" : canEmergency ? "🚨" : "USE"}
                  </span>
                  <span>
                    {canFixSabotage ? "FIX" : nearbyTask ? "TASK" : canEmergency ? "MEET" : "USE"}
                  </span>
                </button>
              </div>
            )}

            {/* ROLE REVEAL SPLASH OVERLAY */}
            {roomState.phase === "role_reveal" && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center rounded-2xl bg-slate-950/90 p-6 text-center backdrop-blur-md">
                <div className="text-6xl">{roleInfo.icon}</div>
                <div className="mt-2 font-mono text-xs font-black uppercase tracking-[0.25em] text-slate-400">
                  YOUR SECRET ROLE
                </div>
                <h2
                  className={`mt-1 text-4xl font-black tracking-tight sm:text-5xl ${
                    roomState.myRole === "impostor"
                      ? "text-rose-500"
                      : roomState.myRole === "jester"
                        ? "text-fuchsia-400"
                        : roomState.myRole === "sheriff"
                          ? "text-amber-300"
                          : "text-cyan-300"
                  }`}
                >
                  {roleInfo.label}
                </h2>
                <p className="mt-3 max-w-md text-sm text-slate-200">{roleInfo.desc}</p>
                {fellowImpostors.length > 0 && (
                  <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-2 text-xs font-black text-rose-200">
                    Fellow Impostor(s): {fellowImpostors.map((f) => f.username).join(", ")}
                  </div>
                )}
              </div>
            )}

            {/* SPACE EJECTION OVERLAY */}
            {roomState.phase === "ejecting" && roomState.ejection && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center rounded-2xl bg-[#020617]/95 p-6 text-center backdrop-blur-md">
                {roomState.ejection.ejectedColor && (
                  <div
                    className="mb-5 flex h-16 w-16 animate-spin items-center justify-center rounded-full border-4 border-slate-950 shadow-2xl"
                    style={{
                      backgroundColor:
                        BEAN_COLOR_MAP.get(roomState.ejection.ejectedColor)?.cssHex ?? "#ef4444",
                    }}
                  >
                    <span className="h-4 w-7 translate-x-1 rounded-full bg-sky-200" />
                  </div>
                )}
                <h2 className="text-2xl font-black text-white sm:text-3xl">
                  {roomState.ejection.message}
                </h2>
                <p className="mt-2 font-mono text-sm font-bold text-slate-400">
                  {roomState.ejection.remainingImpostors} Impostor
                  {roomState.ejection.remainingImpostors === 1 ? "" : "s"} remain.
                </p>
              </div>
            )}

            {/* VICTORY / GAME OVER OVERLAY */}
            {roomState.phase === "finished" && roomState.winner && (
              <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto rounded-2xl bg-slate-950/90 p-4 backdrop-blur-md">
                <div className="w-full max-w-lg space-y-4 rounded-3xl border border-cyan-400/40 bg-[#0d1426] p-5 text-center shadow-2xl sm:p-6">
                  <div className="text-5xl">
                    {roomState.winner === "jester"
                      ? "🃏"
                      : roomState.winner === "impostors"
                        ? "🔪"
                        : "🏆"}
                  </div>
                  <div>
                    <h2
                      className={`text-3xl font-black uppercase ${
                        roomState.winner === "impostors"
                          ? "text-rose-400"
                          : roomState.winner === "jester"
                            ? "text-fuchsia-400"
                            : "text-emerald-400"
                      }`}
                    >
                      {roomState.winner === "impostors"
                        ? "IMPOSTORS WIN!"
                        : roomState.winner === "jester"
                          ? "JESTER WINS!"
                          : "CREWMATES WIN!"}
                    </h2>
                    <p className="mt-1 text-xs text-slate-300">{roomState.winReason}</p>
                  </div>

                  {/* Full Role Reveal Grid */}
                  <div className="grid max-h-[210px] grid-cols-2 gap-1.5 overflow-y-auto text-left">
                    {roomState.players.map((p) => {
                      const rm = ROLE_META[p.role ?? "crewmate"];
                      return (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-900/90 px-2.5 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-4 w-4 shrink-0 rounded-full border border-slate-950"
                              style={{
                                backgroundColor: BEAN_COLOR_MAP.get(p.color)?.cssHex ?? "#fff",
                              }}
                            />
                            <span className="truncate text-xs font-bold text-white">
                              {p.username}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] font-black ${rm.badgeCls}`}
                          >
                            {rm.icon} {rm.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-center gap-3 pt-1">
                    {isHost ? (
                      <button
                        type="button"
                        onClick={() =>
                          void impostorApi
                            .rematch(roomState.id)
                            .then((res) => setRoomState(res.state))
                        }
                        className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-6 py-3 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110"
                      >
                        🔄 Play Again (Lobby)
                      </button>
                    ) : (
                      <span className="text-xs font-bold text-slate-400">
                        Waiting for host to return to lobby...
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleLeaveRoom()}
                      className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 text-xs font-bold text-slate-300 hover:bg-slate-800"
                    >
                      Leave
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* LOBBY SIDEBAR (Color Picker, 4–12 Player Roster, NPC Bots & Sidemen Chaos Role Toggles!) */}
          {inLobby && (
            <aside className="space-y-3 rounded-2xl border border-cyan-500/30 bg-[#0b1224] p-4 shadow-xl">
              {/* Bean Color Picker */}
              <div>
                <div className="mb-1.5 text-[11px] font-black uppercase tracking-wider text-slate-300">
                  🎨 Pick Suit Color
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {BEAN_COLORS.map((c) => {
                    const isMine = myPlayer?.color === c.id;
                    const takenByHuman = roomState.players.some(
                      (p) => !p.isBot && p.id !== user.id && p.color === c.id,
                    );
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={takenByHuman}
                        title={c.name}
                        onClick={() =>
                          void impostorApi
                            .changeColor(roomState.id, c.id as BeanColorId)
                            .then((res) => setRoomState(res.state))
                            .catch((err) =>
                              setError(err instanceof Error ? err.message : "Color taken"),
                            )
                        }
                        className={`h-8 cursor-pointer rounded-xl border-2 transition disabled:cursor-not-allowed disabled:opacity-25 ${
                          isMine
                            ? "scale-105 border-white ring-2 ring-cyan-400"
                            : "border-slate-950 hover:scale-105"
                        }`}
                        style={{ backgroundColor: c.cssHex }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Host Rules & NPC Bot Fill Controls */}
              {isHost && (
                <div className="space-y-2.5 border-t border-white/10 pt-3">
                  <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-amber-300">
                    <span>⚙️ Sidemen Chaos Rules</span>
                    <span className="font-mono text-slate-400">Host</span>
                  </div>

                  {/* Max Players (4..12) & Impostors (1..3) */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-slate-900/90 p-2">
                      <div className="text-[10px] font-bold text-slate-400">Max Players</div>
                      <div className="mt-1 flex gap-1">
                        {[6, 8, 10, 12].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() =>
                              void impostorApi
                                .updateSettings(roomState.id, { maxPlayers: n })
                                .then((r) => setRoomState(r.state))
                            }
                            className={`flex-1 cursor-pointer rounded-md py-1 font-mono text-[11px] font-black ${
                              roomState.settings.maxPlayers === n
                                ? "bg-cyan-400 text-slate-950"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-900/90 p-2">
                      <div className="text-[10px] font-bold text-slate-400">Impostors</div>
                      <div className="mt-1 flex gap-1">
                        {[1, 2, 3].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() =>
                              void impostorApi
                                .updateSettings(roomState.id, { impostorCount: n })
                                .then((r) => setRoomState(r.state))
                            }
                            className={`flex-1 cursor-pointer rounded-md py-1 font-mono text-[11px] font-black ${
                              roomState.settings.impostorCount === n
                                ? "bg-rose-500 text-white"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Special Role Toggles */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { key: "enableSheriff", label: "⭐ Sheriff" },
                        { key: "enableJester", label: "🃏 Jester" },
                        { key: "enableEngineer", label: "🔧 Engineer" },
                        { key: "enableDetective", label: "🔍 Detective" },
                      ] as const
                    ).map((role) => {
                      const on = roomState.settings[role.key];
                      return (
                        <button
                          key={role.key}
                          type="button"
                          onClick={() =>
                            void impostorApi
                              .updateSettings(roomState.id, { [role.key]: !on })
                              .then((r) => setRoomState(r.state))
                          }
                          className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-black transition ${
                            on
                              ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                              : "border-slate-700 bg-slate-900 text-slate-400"
                          }`}
                        >
                          {role.label} {on ? "ON" : "OFF"}
                        </button>
                      );
                    })}
                  </div>

                  {/* Fill Lobby with NPC Bots */}
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void impostorApi
                          .manageBots(roomState.id, "fill")
                          .then((r) => setRoomState(r.state))
                      }
                      className="flex-1 cursor-pointer rounded-xl border border-purple-400/50 bg-purple-500/20 px-3 py-2 text-xs font-black text-purple-200 hover:bg-purple-500/30"
                    >
                      🤖 Fill with Bots
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void impostorApi
                          .manageBots(roomState.id, "add")
                          .then((r) => setRoomState(r.state))
                      }
                      className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-black text-slate-200 hover:bg-slate-800"
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void impostorApi
                          .manageBots(roomState.id, "remove")
                          .then((r) => setRoomState(r.state))
                      }
                      className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-black text-slate-300 hover:bg-slate-800"
                    >
                      -1
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={roomState.players.length < 4}
                    onClick={() =>
                      void impostorApi
                        .startMatch(roomState.id)
                        .then((r) => setRoomState(r.state))
                        .catch((err) =>
                          setError(err instanceof Error ? err.message : "Need 4+ players"),
                        )
                    }
                    className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-sky-400 py-3 text-sm font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    🚀 START GAME ({roomState.players.length}/{roomState.settings.maxPlayers})
                  </button>
                </div>
              )}

              {/* Roster List */}
              <div className="border-t border-white/10 pt-2.5">
                <div className="mb-1.5 text-[11px] font-black uppercase tracking-wider text-slate-400">
                  Crew Manifest ({roomState.players.length}/{roomState.settings.maxPlayers})
                </div>
                <div className="grid max-h-[180px] grid-cols-2 gap-1.5 overflow-y-auto">
                  {roomState.players.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-1.5 rounded-lg bg-slate-900/90 px-2 py-1.5 text-[11px]"
                    >
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-950"
                        style={{
                          backgroundColor: BEAN_COLOR_MAP.get(p.color)?.cssHex ?? "#fff",
                        }}
                      />
                      <span className="truncate font-bold text-white">{p.username}</span>
                      {p.isBot && <span className="ml-auto text-[9px] text-purple-300">BOT</span>}
                      {p.isHost && <span className="ml-auto text-[10px]">👑</span>}
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          )}
        </div>

        {/* Desktop Hotkey Hint Strip */}
        {!liveFull && isPlaying && (
          <div className="hidden items-center justify-between rounded-xl border border-white/[0.06] bg-slate-950/70 px-4 py-2 text-[11px] text-slate-400 sm:flex">
            <span>
              <strong className="text-slate-200">Move:</strong> WASD / Arrows &nbsp;•&nbsp;
              <strong className="text-amber-300">E:</strong> Task/Fix &nbsp;•&nbsp;
              <strong className="text-orange-300">R:</strong> Report &nbsp;•&nbsp;
              <strong className="text-rose-300">Q:</strong> Kill/Shoot &nbsp;•&nbsp;
              <strong className="text-cyan-300">V:</strong> Vent &nbsp;•&nbsp;
              <strong className="text-slate-200">Space:</strong> Emergency Button
            </span>
          </div>
        )}

        {/* Interactive Mini-Game Task / Sabotage Fix Modal */}
        <ImpostorTaskModal
          task={activeTaskModal}
          sabotageKind={activeSabotageModal}
          onClose={() => {
            setActiveTaskModal(null);
            setActiveSabotageModal(null);
          }}
          onComplete={() => {
            if (activeSabotageModal) {
              sendAction({ action: "fix_sabotage" });
              setActiveSabotageModal(null);
            } else if (activeTaskModal) {
              sendAction({ action: "complete_task", taskId: activeTaskModal.id });
              setActiveTaskModal(null);
            }
          }}
        />

        {/* Emergency Meeting & Voting Tablet */}
        {roomState.phase === "meeting" && (
          <ImpostorMeetingModal
            state={roomState}
            onVote={(targetId) => sendAction({ action: "vote", targetId })}
            onSendChat={(text) => sendAction({ action: "chat", text })}
          />
        )}
      </div>
    );
  }

  // ==========================
  // RENDER: STREAMLINED HUB (Quick Play with Bots + 12P Lobbies + Leaderboard)
  // ==========================
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 pb-20 sm:px-6 lg:pb-10">
      <GameNavigatorBar mode="pvp" currentSlug="impostor" />

      {/* Hero Header */}
      <section className="relative overflow-hidden rounded-3xl border border-cyan-500/35 bg-gradient-to-br from-[#1b0e2d] via-[#0d162c] to-[#081d25] p-6 shadow-2xl sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-rose-500/20 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <GameIcon slug="impostor" className="h-14 w-14 shrink-0 sm:h-16 sm:w-16" />
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-200">
                🚀 4–12 PLAYERS • PIXIJS REAL-TIME • SMART NPC BOTS
              </div>
              <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-3xl">
                Among Us: Sidemen Chaos Edition
              </h1>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                Walk the Starship Vault in real time with up to 12 friends or fill your lobby with
                talking Sidemen NPC Bots! Includes Sheriff, Jester, Engineer, Detective, Vents,
                Lights Out &amp; Reactor Meltdown.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => setTab("play")}
              className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-black transition ${
                tab === "play"
                  ? "bg-cyan-400 text-slate-950"
                  : "border border-slate-700 bg-slate-900 text-slate-300"
              }`}
            >
              🚀 Play
            </button>
            <button
              type="button"
              onClick={() => setTab("leaderboard")}
              className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-black transition ${
                tab === "leaderboard"
                  ? "bg-amber-400 text-slate-950"
                  : "border border-slate-700 bg-slate-900 text-slate-300"
              }`}
            >
              🏆 Leaderboard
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
            Jump straight in with 1 click — no signup needed!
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
          {/* 1-Click Instant Play Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleQuickStart(10, 2)}
              className="group cursor-pointer rounded-3xl border border-cyan-400/45 bg-gradient-to-br from-cyan-500/20 via-[#101a32] to-[#0b1020] p-5 text-left shadow-xl transition hover:-translate-y-1 hover:border-cyan-300 disabled:opacity-50"
            >
              <div className="text-3xl">⚡</div>
              <h2 className="mt-2 text-lg font-black text-white">10P Sidemen Chaos</h2>
              <p className="mt-1 text-xs text-slate-300">
                Instant solo launch with 9 talking NPC Bots, 2 Impostors + Sheriff, Jester, Engineer
                &amp; Detective!
              </p>
              <div className="mt-4 inline-flex items-center gap-1 rounded-xl bg-cyan-400 px-3.5 py-2 text-xs font-black text-slate-950">
                Launch 10P Now →
              </div>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleQuickStart(12, 3)}
              className="group cursor-pointer rounded-3xl border border-rose-400/45 bg-gradient-to-br from-rose-500/20 via-[#1d1128] to-[#0b1020] p-5 text-left shadow-xl transition hover:-translate-y-1 hover:border-rose-300 disabled:opacity-50"
            >
              <div className="text-3xl">🔥</div>
              <h2 className="mt-2 text-lg font-black text-white">12P Mega Chaos</h2>
              <p className="mt-1 text-xs text-slate-300">
                Full 12-bean Starship mayhem with 3 Impostors, 11 NPC Bots &amp; every chaos role
                enabled!
              </p>
              <div className="mt-4 inline-flex items-center gap-1 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-black text-white">
                Launch 12P Now →
              </div>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCreateLobby()}
              className="group cursor-pointer rounded-3xl border border-emerald-400/45 bg-gradient-to-br from-emerald-500/20 via-[#0e1f26] to-[#0b1020] p-5 text-left shadow-xl transition hover:-translate-y-1 hover:border-emerald-300 disabled:opacity-50"
            >
              <div className="text-3xl">👥</div>
              <h2 className="mt-2 text-lg font-black text-white">Host 12P Friend Lobby</h2>
              <p className="mt-1 text-xs text-slate-300">
                Create a live Cafeteria lobby, share your link for up to 12 friends &amp; fill empty
                seats with Bots!
              </p>
              <div className="mt-4 inline-flex items-center gap-1 rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-black text-slate-950">
                Create Lobby →
              </div>
            </button>
          </div>

          {/* Join by Code + Public Lobbies */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-[#0c1326] p-5">
              <h3 className="text-sm font-black uppercase tracking-wider text-cyan-300">
                🔑 Join by Room Code
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleJoinRoom(joinCodeInput);
                }}
                className="mt-3 flex gap-2"
              >
                <input
                  type="text"
                  maxLength={10}
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="Enter 6-letter code (e.g. X7K9P2)"
                  className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 font-mono text-xs font-bold uppercase text-white outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  disabled={busy || !joinCodeInput.trim()}
                  className="cursor-pointer rounded-xl bg-cyan-400 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-cyan-300 disabled:opacity-45"
                >
                  Join
                </button>
              </form>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0c1326] p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase tracking-wider text-emerald-300">
                  🌐 Open Public Lobbies ({rooms.length})
                </h3>
                <button
                  type="button"
                  onClick={() => void loadHub()}
                  className="cursor-pointer text-[11px] font-bold text-slate-400 hover:text-white"
                >
                  🔄 Refresh
                </button>
              </div>
              {rooms.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">
                  No open lobbies right now — launch a 10P/12P match or host a lobby above!
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {rooms.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-slate-900/90 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-black text-white">
                          #{r.code} • {r.hostUsername}&apos;s Ship
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {r.playerCount}/{r.maxPlayers} players ({r.humanCount} humans,{" "}
                          {r.botCount} bots) • {r.impostorCount} Imp
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!r.canJoin || busy}
                        onClick={() => void handleJoinRoom(r.id)}
                        className="shrink-0 cursor-pointer rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-black text-slate-950 disabled:opacity-40"
                      >
                        {r.canJoin ? "Join" : "In Game"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Sidemen Roles Guide */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(ROLE_META) as ImpostorRole[]).map((role) => {
              const meta = ROLE_META[role];
              return (
                <div key={role} className="rounded-2xl border border-white/[0.07] bg-[#0c1326] p-4">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">{meta.icon}</span>
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] font-black ${meta.badgeCls}`}
                    >
                      {meta.label}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">{meta.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* LEADERBOARD TAB */
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c1326]">
          <div className="border-b border-white/10 px-5 py-3.5 text-sm font-black text-amber-300">
            🏆 Starship Impostor Leaderboard
          </div>
          {leaderboard.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Finish a round to claim #1 on the Starship Leaderboard!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 bg-slate-950/60 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">#</th>
                    <th className="px-4 py-2.5">Player</th>
                    <th className="px-4 py-2.5">Wins</th>
                    <th className="px-4 py-2.5">Crew</th>
                    <th className="px-4 py-2.5">Imp</th>
                    <th className="px-4 py-2.5">Jester</th>
                    <th className="px-4 py-2.5">Kills</th>
                    <th className="px-4 py-2.5">Tasks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {leaderboard.map((row) => (
                    <tr key={row.userId} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5 font-mono font-black text-amber-300">
                        #{row.rank}
                      </td>
                      <td className="px-4 py-2.5 font-black text-white">{row.username}</td>
                      <td className="px-4 py-2.5 font-mono font-black text-emerald-400">
                        {row.wins} ({row.winRate}%)
                      </td>
                      <td className="px-4 py-2.5 font-mono text-cyan-300">{row.crewWins}</td>
                      <td className="px-4 py-2.5 font-mono text-rose-400">{row.impostorWins}</td>
                      <td className="px-4 py-2.5 font-mono text-fuchsia-300">{row.jesterWins}</td>
                      <td className="px-4 py-2.5 font-mono text-white">{row.kills}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-300">{row.tasksCompleted}</td>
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

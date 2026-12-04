"use client";

import {
  type ImpostorLeaderboardEntry,
  type ImpostorRoomSummary,
  impostorApi,
} from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import type { ImpostorRendererHandle } from "@casino/game-impostor";
import {
  BEAN_COLORS,
  BEAN_COLOR_MAP,
  BEAN_HATS,
  BEAN_HAT_MAP,
  type BeanColorId,
  type BeanHatId,
  EMERGENCY_RANGE,
  type ImpostorRole,
  KILL_RANGE,
  type PublicImpostorState,
  REPORT_RANGE,
  TASK_RANGE,
  UTILITY_RANGE,
  VENT_RANGE,
} from "@casino/game-impostor/logic";
import {
  EMERGENCY_BUTTON_POS,
  SABOTAGE_CONSOLES,
  SECURITY_CAMERAS,
  SHIP_VENTS,
  type SabotageKind,
  TASK_STATIONS,
  type TaskStationDef,
  UTILITY_CONSOLES,
} from "@casino/game-impostor/map";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";
import { GameNavigatorBar } from "./GameNavigatorBar";
import { ImpostorMeetingModal } from "./ImpostorMeetingModal";
import { ImpostorTaskModal } from "./ImpostorTaskModal";
import { type ActiveUtilityModal, ImpostorUtilitiesModal } from "./ImpostorUtilitiesModal";
import { FullscreenButton, useFullscreenMode } from "./useFullscreenMode";

const ImpostorCanvas = dynamic(() => import("./ImpostorCanvas").then((m) => m.ImpostorCanvas), {
  ssr: false,
  loading: () => (
    <div className="flex h-[470px] w-full items-center justify-center rounded-2xl border border-cyan-500/30 bg-[#030712] font-mono text-xs text-cyan-300 sm:h-[590px] lg:h-[660px]">
      Launching 14-Room Starship Vault...
    </div>
  ),
});

const ROLE_META: Record<
  ImpostorRole,
  {
    readonly label: string;
    readonly icon: string;
    readonly badgeCls: string;
    readonly glowHex: string;
    readonly desc: string;
  }
> = {
  crewmate: {
    label: "CREWMATE",
    icon: "👨‍🚀",
    badgeCls: "border-cyan-400/50 bg-cyan-500/20 text-cyan-200",
    glowHex: "rgba(34,211,238,0.28)",
    desc: "Finish all Starship tasks, watch Cams/Admin/Vitals, or vote out every Impostor to win!",
  },
  impostor: {
    label: "IMPOSTOR",
    icon: "🔪",
    badgeCls: "border-rose-500/60 bg-rose-500/25 text-rose-200",
    glowHex: "rgba(244,63,94,0.32)",
    desc: "Eliminate Crewmates, use 3 Vent networks, and trigger Lights, Reactor, or O2 Sabotages!",
  },
  sheriff: {
    label: "SHERIFF",
    icon: "⭐",
    badgeCls: "border-amber-400/60 bg-amber-500/25 text-amber-200",
    glowHex: "rgba(251,191,36,0.3)",
    desc: "Shoot Impostors or Jester cleanly — misfiring on innocent Crew eliminates YOU!",
  },
  jester: {
    label: "JESTER",
    icon: "🃏",
    badgeCls: "border-fuchsia-400/60 bg-fuchsia-500/25 text-fuchsia-200",
    glowHex: "rgba(232,121,249,0.3)",
    desc: "Act sus and trick the lobby into voting YOU out to steal an instant solo win!",
  },
  engineer: {
    label: "ENGINEER",
    icon: "🔧",
    badgeCls: "border-emerald-400/60 bg-emerald-500/25 text-emerald-200",
    glowHex: "rgba(52,211,153,0.3)",
    desc: "Crewmate with full Vent access — zip through vents to patrol and catch killers!",
  },
  detective: {
    label: "DETECTIVE",
    icon: "🔍",
    badgeCls: "border-sky-400/60 bg-sky-500/25 text-sky-200",
    glowHex: "rgba(56,189,248,0.3)",
    desc: "Reporting a dead body reveals exact time-of-death & killer suit color forensic clue!",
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
  const [tasksCollapsed, setTasksCollapsed] = useState(false);
  const [activeTaskModal, setActiveTaskModal] = useState<TaskStationDef | null>(null);
  const [activeSabotageModal, setActiveSabotageModal] = useState<SabotageKind | null>(null);
  const [activeUtilityModal, setActiveUtilityModal] = useState<ActiveUtilityModal>(null);
  const [cctvCamId, setCctvCamId] = useState<string | null>(null);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreenMode();

  const rendererRef = useRef<ImpostorRendererHandle | null>(null);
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

  // Auto-join room from URL `?room=CODE`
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

  const lastReactHudSyncRef = useRef<number>(0);
  const lastUiSigRef = useRef<string>("");

  // Subscribe to real-time 30 Hz `au:state` updates:
  // Feed PixiJS canvas DIRECTLY at 0ms (bypassing React reconciler!) and commit HUD state cleanly!
  useEffect(() => {
    return subscribeRealtime((ev) => {
      if (ev.type === "au:state") {
        if (!activeRoomIdRef.current || ev.state.id === activeRoomIdRef.current) {
          const next = ev.state;
          rendererRef.current?.updateState(next);

          const sig = `${next.phase}|${next.players.length}|${next.bodies.length}|${next.myCompletedTaskIds.length}|${next.sabotage?.kind ?? ""}|${next.sabotage?.remainingSec ?? ""}|${next.myInVentId ?? ""}|${next.myAlive}|${next.myKillCooldownSec}|${next.chat.length}|${next.meeting?.votedIds.length ?? ""}|${next.meeting?.remainingSec ?? ""}|${next.myDeathEvent?.id ?? ""}|${next.myLastKillEvent?.id ?? ""}|${next.camsActive}`;
          const now = performance.now();
          if (sig !== lastUiSigRef.current || now - lastReactHudSyncRef.current >= 95) {
            lastUiSigRef.current = sig;
            lastReactHudSyncRef.current = now;
            setRoomState(next);
          }
        }
      }
    });
  }, [subscribeRealtime]);

  // Fallback HTTP sync if WS momentarily disconnects
  useEffect(() => {
    const rid = roomState?.id;
    if (!rid || !user) return;
    const id = window.setInterval(() => {
      void impostorApi
        .getRoom(rid)
        .then((res) => setRoomState(res.state))
        .catch(() => {});
    }, 4_000);
    return () => window.clearInterval(id);
  }, [roomState?.id, user]);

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

  const openCams = useCallback(
    (camId = SECURITY_CAMERAS[0]!.id) => {
      setCctvCamId(camId);
      setActiveUtilityModal(null);
      sendAction({ action: "cams", active: true });
    },
    [sendAction],
  );

  const closeCams = useCallback(() => {
    setCctvCamId((prev) => {
      if (prev) sendAction({ action: "cams", active: false });
      return null;
    });
  }, [sendAction]);

  // Close overlays automatically if meeting starts or game finishes
  useEffect(() => {
    if (roomState && roomState.phase !== "playing") {
      setActiveTaskModal(null);
      setActiveSabotageModal(null);
      setActiveUtilityModal(null);
      setSabotageMenuOpen(false);
      setCctvCamId(null);
    }
  }, [roomState?.phase, roomState]);

  // Compute local player proximity states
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

  const nearbyUtility = useMemo(() => {
    if (!roomState || !myPlayer || !roomState.myAlive || roomState.phase !== "playing") return null;
    for (const u of UTILITY_CONSOLES) {
      if (Math.hypot(u.x - myPlayer.x, u.y - myPlayer.y) <= UTILITY_RANGE) {
        return u;
      }
    }
    return null;
  }, [roomState, myPlayer]);

  const canFixSabotage = useMemo(() => {
    if (!roomState || !myPlayer || !roomState.myAlive || !roomState.sabotage) return false;
    const sc = SABOTAGE_CONSOLES.find((c) => c.id === roomState.sabotage!.kind);
    return Boolean(sc && Math.hypot(sc.x - myPlayer.x, sc.y - myPlayer.y) <= TASK_RANGE + 25);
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

  const killTarget = useMemo(() => {
    if (
      !roomState ||
      !myPlayer ||
      !roomState.myAlive ||
      roomState.myInVentId ||
      roomState.phase !== "playing" ||
      roomState.myKillCooldownSec > 0
    ) {
      return null;
    }
    if (roomState.myRole !== "impostor" && roomState.myRole !== "sheriff") return null;
    let best: (typeof roomState.players)[number] | null = null;
    let bestD = KILL_RANGE;
    for (const p of roomState.players) {
      if (!p.alive || p.id === myPlayer.id || p.inVentId) continue;
      if (roomState.myRole === "impostor" && p.role === "impostor") continue;
      const d = Math.hypot(p.x - myPlayer.x, p.y - myPlayer.y);
      if (d <= bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }, [roomState, myPlayer]);

  const canKill = Boolean(killTarget);

  const canVent = useMemo(() => {
    if (!roomState || !myPlayer || !roomState.myAlive || roomState.phase !== "playing")
      return false;
    if (roomState.myRole !== "impostor" && roomState.myRole !== "engineer") return false;
    if (roomState.myInVentId) return true;
    if (roomState.myVentCooldownSec > 0) return false;
    return SHIP_VENTS.some((v) => Math.hypot(v.x - myPlayer.x, v.y - myPlayer.y) <= VENT_RANGE);
  }, [roomState, myPlayer]);

  // Ref snapshot so keyboard & joystick input loop NEVER re-mounts on 30Hz state updates!
  const inputCtxRef = useRef({
    roomState,
    activeTaskModal,
    activeSabotageModal,
    activeUtilityModal,
    cctvCamId,
    canFixSabotage,
    nearbyTask,
    nearbyUtility,
    canKill,
    canReport,
    canVent,
    canEmergency,
    sendRealtime,
    sendAction,
    openCams,
    closeCams,
  });
  inputCtxRef.current = {
    roomState,
    activeTaskModal,
    activeSabotageModal,
    activeUtilityModal,
    cctvCamId,
    canFixSabotage,
    nearbyTask,
    nearbyUtility,
    canKill,
    canReport,
    canVent,
    canEmergency,
    sendRealtime,
    sendAction,
    openCams,
    closeCams,
  };

  const pushVelocityNow = useCallback((force = false) => {
    const ctx = inputCtxRef.current;
    const rs = ctx.roomState;
    if (!rs) return;

    const blocked =
      (rs.phase !== "lobby" && rs.phase !== "playing") ||
      Boolean(ctx.activeTaskModal) ||
      Boolean(ctx.activeSabotageModal) ||
      Boolean(ctx.activeUtilityModal) ||
      Boolean(ctx.cctvCamId);

    let vx = 0;
    let vy = 0;
    if (!blocked) {
      const k = keysPressedRef.current;
      vx = joyVecRef.current.vx;
      vy = joyVecRef.current.vy;
      if (k.has("a") || k.has("arrowleft")) vx -= 1;
      if (k.has("d") || k.has("arrowright")) vx += 1;
      if (k.has("w") || k.has("arrowup")) vy -= 1;
      if (k.has("s") || k.has("arrowdown")) vy += 1;
      const mag = Math.hypot(vx, vy);
      if (mag > 1) {
        vx /= mag;
        vy /= mag;
      }
    }

    const rvx = Math.round(vx * 100) / 100;
    const rvy = Math.round(vy * 100) / 100;

    // Update PixiJS local client-side prediction at 0ms latency!
    rendererRef.current?.setLocalVelocityHint(rvx, rvy);

    if (
      force ||
      Math.abs(rvx - lastSentVelRef.current.vx) > 0.03 ||
      Math.abs(rvy - lastSentVelRef.current.vy) > 0.03
    ) {
      lastSentVelRef.current = { vx: rvx, vy: rvy };
      ctx.sendRealtime({ type: "au:move", roomId: rs.id, vx: rvx, vy: rvy });
    }
  }, []);

  const isMovementBlocked =
    (roomState?.phase !== "lobby" && roomState?.phase !== "playing") ||
    Boolean(activeTaskModal) ||
    Boolean(activeSabotageModal) ||
    Boolean(activeUtilityModal) ||
    Boolean(cctvCamId);

  // Re-sync zero velocity immediately if movement lock state changes
  useEffect(() => {
    if (isMovementBlocked) {
      pushVelocityNow(true);
    } else {
      pushVelocityNow(false);
    }
  }, [isMovementBlocked, pushVelocityNow]);

  // SINGLE-MOUNT keyboard engine (zero teardown stutter!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ctx = inputCtxRef.current;
      const rs = ctx.roomState;
      if (!rs) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      const key = e.key.toLowerCase();
      if (key === "escape") {
        setActiveTaskModal(null);
        setActiveSabotageModal(null);
        setActiveUtilityModal(null);
        setSabotageMenuOpen(false);
        ctx.closeCams();
        return;
      }

      if ((key === "m" || key === "tab") && (rs.phase === "playing" || rs.phase === "lobby")) {
        e.preventDefault();
        ctx.closeCams();
        setActiveUtilityModal((prev) => (prev === "tactical_map" ? null : "tactical_map"));
        return;
      }

      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
        e.preventDefault();
        if (!keysPressedRef.current.has(key)) {
          keysPressedRef.current.add(key);
          pushVelocityNow();
        }
      } else if (key === "e" && rs.phase === "playing") {
        if (ctx.cctvCamId) {
          ctx.closeCams();
        } else if (ctx.canFixSabotage && rs.sabotage) {
          setActiveSabotageModal(rs.sabotage.kind);
        } else if (ctx.nearbyTask) {
          setActiveTaskModal(ctx.nearbyTask);
        } else if (ctx.nearbyUtility) {
          if (ctx.nearbyUtility.id === "cams") ctx.openCams();
          else setActiveUtilityModal(ctx.nearbyUtility.id);
        }
      } else if (key === "q" && ctx.canKill) {
        ctx.sendAction({ action: "kill" });
      } else if (key === "r" && ctx.canReport) {
        ctx.sendAction({ action: "report" });
      } else if (key === "v" && ctx.canVent) {
        ctx.sendAction({ action: "vent" });
      } else if (key === " " && ctx.canEmergency) {
        e.preventDefault();
        ctx.sendAction({ action: "emergency" });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (keysPressedRef.current.delete(key)) {
        pushVelocityNow();
      }
    };

    const onBlur = () => {
      keysPressedRef.current.clear();
      joyVecRef.current = { vx: 0, vy: 0 };
      setJoyKnob({ x: 0, y: 0 });
      pushVelocityNow(true);
    };

    // Gentle heartbeat keeps analog joystick smooth
    const syncId = window.setInterval(() => pushVelocityNow(false), 60);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.clearInterval(syncId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [pushVelocityNow]);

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
    closeCams();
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
    const maxR = 38;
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
    pushVelocityNow();
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyCenterRef.current?.pointerId === e.pointerId) {
      joyCenterRef.current = null;
      joyVecRef.current = { vx: 0, vy: 0 };
      setJoyKnob({ x: 0, y: 0 });
      pushVelocityNow(true);
    }
  };

  const handleUtilityOpen = useCallback(
    (uid: "cams" | "admin_map" | "vitals") => {
      if (uid === "cams") {
        openCams();
      } else {
        setActiveUtilityModal(uid);
      }
    },
    [openCams],
  );

  // ==========================
  // RENDER: ACTIVE ROOM / LIVE STARSHIP
  // ==========================
  if (roomState && user) {
    const isHost = roomState.hostId === user.id;
    const roleInfo = ROLE_META[roomState.myRole];
    const inLobby = roomState.phase === "lobby";
    const isPlaying = roomState.phase === "playing";
    const aliveCount = roomState.players.filter((p) => p.alive).length;
    const fellowImpostors =
      roomState.myRole === "impostor"
        ? roomState.players.filter((p) => p.role === "impostor" && p.id !== roomState.myPlayerId)
        : [];
    const liveFull = isFullscreen && !inLobby;
    const myColorHex = BEAN_COLOR_MAP.get(myPlayer?.color ?? "red")?.cssHex ?? "#ef4444";
    const myHatIcon = BEAN_HAT_MAP.get(myPlayer?.hat ?? "none")?.icon ?? "";

    return (
      <div
        className={
          liveFull
            ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col gap-2 overflow-hidden bg-[#030712] p-2 sm:p-3"
            : "mx-auto max-w-[1440px] space-y-2.5 px-2.5 py-3 pb-20 sm:px-5 sm:py-4 lg:pb-8"
        }
      >
        {/* Sleek Glass Starship Top HUD */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-500/30 bg-gradient-to-r from-[#0b1328]/95 via-[#0f1933]/95 to-[#091225]/95 px-3 py-2 shadow-lg backdrop-blur-xl sm:px-4">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleLeaveRoom()}
              className="cursor-pointer rounded-xl border border-white/10 bg-slate-900/90 px-2.5 py-1.5 text-xs font-bold text-slate-300 transition hover:border-white/25 hover:bg-slate-800 hover:text-white"
            >
              ← Exit
            </button>
            <GameIcon slug="impostor" className="hidden h-7 w-7 sm:block" />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-xs font-black tracking-tight text-white sm:text-sm">
                  #{roomState.code}
                </span>
                <span className="rounded-md border border-cyan-400/30 bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-black text-cyan-200">
                  {inLobby
                    ? `${roomState.players.length}/${roomState.settings.maxPlayers}`
                    : `${aliveCount}/${roomState.players.length} ALIVE`}
                </span>
                {roomState.camsActive && isPlaying && (
                  <span className="hidden animate-pulse items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/20 px-1.5 py-0.5 font-mono text-[9px] font-black text-rose-200 sm:inline-flex">
                    ● CAMS ON
                  </span>
                )}
              </div>
              {!inLobby && (
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span
                    className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-black ${roleInfo.badgeCls}`}
                  >
                    {roleInfo.icon} {roleInfo.label} {!roomState.myAlive && "• GHOST"}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Iconic Segmented Among Us Green Task Progress Bar */}
          {!inLobby && (
            <div className="flex min-w-[165px] max-w-sm flex-1 flex-col gap-1">
              <div className="flex items-center justify-between font-mono text-[10px] font-black">
                <span className="tracking-wider text-emerald-300">STARSHIP TASKS</span>
                <span className="text-white">
                  {roomState.taskProgress.completed}/{roomState.taskProgress.total} (
                  {roomState.taskProgress.pct}%)
                </span>
              </div>
              <div className="relative h-3 w-full overflow-hidden rounded-full border border-emerald-400/45 bg-slate-950/90 p-0.5 shadow-inner">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-cyan-300 shadow-[0_0_14px_rgba(52,211,153,0.65)] transition-all duration-500"
                  style={{ width: `${roomState.taskProgress.pct}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            {inLobby ? (
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="cursor-pointer rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-black text-cyan-200 transition hover:bg-cyan-500/25"
              >
                {copiedLink ? "✓ Link Copied!" : `🔗 Invite (${roomState.code})`}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    closeCams();
                    setActiveUtilityModal((prev) =>
                      prev === "tactical_map" ? null : "tactical_map",
                    );
                  }}
                  className="cursor-pointer rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-black text-cyan-200 transition hover:bg-cyan-500/25"
                >
                  🧭 Map <span className="hidden opacity-65 sm:inline">[M]</span>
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

        {/* Urgent Sabotage Alert Strip */}
        {roomState.sabotage && isPlaying && (
          <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-rose-500/70 bg-gradient-to-r from-rose-950/90 via-rose-900/70 to-amber-950/80 px-4 py-2 text-xs font-black text-rose-100 shadow-[0_0_24px_rgba(244,63,94,0.3)] animate-pulse">
            <span>
              {roomState.sabotage.kind === "lights"
                ? "⚡ LIGHTS SABOTAGED! Rush to Electrical to flip the 5 circuit breakers!"
                : roomState.sabotage.kind === "o2"
                  ? `🫁 OXYGEN DEPLETING IN ${roomState.sabotage.remainingSec ?? 0}s! Enter the override code in O2!`
                  : `☢️ REACTOR MELTDOWN IN ${roomState.sabotage.remainingSec ?? 0}s! Stabilize Reactor Core!`}
            </span>
            {canFixSabotage && (
              <button
                type="button"
                onClick={() => setActiveSabotageModal(roomState.sabotage!.kind)}
                className="shrink-0 cursor-pointer rounded-xl bg-amber-400 px-3.5 py-1 text-slate-950 shadow hover:bg-amber-300"
              >
                FIX NOW [E]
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

        {/* Main Workspace: PixiJS 60fps Starship Canvas + Overlays */}
        <div
          className={
            liveFull
              ? "relative min-h-0 flex-1"
              : inLobby
                ? "grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]"
                : "relative"
          }
        >
          <div className={liveFull ? "relative h-full" : "relative"}>
            <ImpostorCanvas
              state={roomState}
              muted={muted}
              fullscreen={liveFull}
              cctvCamId={cctvCamId}
              onRendererReady={(handle) => {
                rendererRef.current = handle;
              }}
              onVentJump={(targetVentId) => sendAction({ action: "vent", targetVentId })}
              onTaskClick={(tid) => {
                const st = TASK_STATIONS.find((x) => x.id === tid);
                if (st) setActiveTaskModal(st);
              }}
              onSabotageFixClick={() => {
                if (roomState.sabotage) setActiveSabotageModal(roomState.sabotage.kind);
              }}
              onEmergencyClick={() => sendAction({ action: "emergency" })}
              onUtilityClick={handleUtilityOpen}
              onKillClick={(targetId) => sendAction({ action: "kill", targetId })}
              onLocalPositionSync={(pos) => {
                const rid = activeRoomIdRef.current;
                if (!rid) return;
                sendRealtime({
                  type: "au:move",
                  roomId: rid,
                  x: pos.x,
                  y: pos.y,
                  vx: pos.vx,
                  vy: pos.vy,
                  facing: pos.facing,
                  walking: pos.walking,
                });
              }}
            />

            {/* Floating Killer Confirmation Banner (when YOU land a kill / Sheriff shot!) */}
            {isPlaying && roomState.myLastKillEvent && !roomState.myLastKillEvent.misfire && (
              <div className="pointer-events-none absolute left-1/2 top-11 z-20 -translate-x-1/2 rounded-2xl border border-rose-400/70 bg-gradient-to-r from-rose-950/95 via-rose-900/90 to-slate-950/95 px-4 py-2 text-center shadow-[0_0_30px_rgba(244,63,94,0.55)] backdrop-blur-md">
                <div className="font-mono text-xs font-black uppercase tracking-wider text-rose-200">
                  {roomState.myRole === "sheriff"
                    ? `⭐ SHERIFF BULLSEYE! ELIMINATED ${roomState.myLastKillEvent.victimName}!`
                    : `🔪 ELIMINATED ${roomState.myLastKillEvent.victimName}!`}
                </div>
              </div>
            )}

            {/* DRAMATIC VICTIM KILL CUTSCENE OVERLAY (when YOU get killed or Sheriff misfires!) */}
            {isPlaying && roomState.myDeathEvent && (
              <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center rounded-2xl bg-[radial-gradient(circle_at_center,rgba(153,27,27,0.88),rgba(2,6,23,0.96))] p-6 text-center backdrop-blur-sm">
                <div className="flex items-center justify-center gap-6">
                  {/* Killer Bean */}
                  <div
                    className="relative flex h-16 w-16 items-center justify-center rounded-full border-4 border-rose-300 shadow-[0_0_35px_rgba(244,63,94,0.8)]"
                    style={{
                      backgroundColor:
                        BEAN_COLOR_MAP.get(roomState.myDeathEvent.killerColor)?.cssHex ?? "#ef4444",
                    }}
                  >
                    <span className="h-5 w-8 translate-x-1 rounded-full border-2 border-slate-950 bg-sky-200" />
                    {BEAN_HAT_MAP.get(roomState.myDeathEvent.killerHat)?.id !== "none" && (
                      <span className="absolute -top-4 text-2xl">
                        {BEAN_HAT_MAP.get(roomState.myDeathEvent.killerHat)?.icon}
                      </span>
                    )}
                  </div>
                  <div className="animate-ping text-4xl">
                    {roomState.myDeathEvent.misfire ? "💥" : "🔪"}
                  </div>
                  {/* Victim Bean */}
                  <div
                    className="relative flex h-16 w-16 items-center justify-center rounded-full border-4 border-slate-950 opacity-75"
                    style={{ backgroundColor: myColorHex }}
                  >
                    <span className="text-2xl">☠️</span>
                  </div>
                </div>
                <h2 className="mt-5 font-mono text-2xl font-black uppercase tracking-wider text-rose-400 drop-shadow-[0_0_20px_rgba(244,63,94,0.75)] sm:text-4xl">
                  {roomState.myDeathEvent.misfire
                    ? "SHERIFF MISFIRE!"
                    : `${roomState.myDeathEvent.killerName} KILLED YOU!`}
                </h2>
                <p className="mt-2 text-xs font-bold text-slate-200 sm:text-sm">
                  {roomState.myDeathEvent.misfire
                    ? "You shot an innocent Crewmate! You are now a Ghost."
                    : "👻 You are now a Ghost — fly through walls & finish tasks to help Crew win!"}
                </p>
              </div>
            )}

            {/* Collapsible Sleek Glass Task Panel (Top-Left) */}
            {isPlaying && !cctvCamId && (
              <div className="absolute left-2 top-2 z-10 max-w-[205px] overflow-hidden rounded-2xl border border-white/15 bg-slate-950/75 shadow-xl backdrop-blur-md sm:left-3 sm:top-3 sm:max-w-[245px]">
                <button
                  type="button"
                  onClick={() => setTasksCollapsed((c) => !c)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left font-mono text-[10px] font-black uppercase tracking-wider text-amber-300 hover:bg-white/[0.04]"
                >
                  <span className="truncate">
                    {roomState.myRole === "impostor"
                      ? "🔪 IMPOSTOR MISSION"
                      : roomState.myRole === "jester"
                        ? "🃏 JESTER CHAOS"
                        : `📋 TASKS (${roomState.myCompletedTaskIds.length}/${roomState.myAssignedTaskIds.length})`}
                  </span>
                  <span className="text-slate-400">{tasksCollapsed ? "▸" : "▾"}</span>
                </button>
                {!tasksCollapsed && (
                  <div className="border-t border-white/[0.07] px-3 py-2">
                    {roomState.myRole === "impostor" ? (
                      <div className="space-y-1.5 text-[11px]">
                        <p className="leading-snug text-rose-200">
                          Hunt Crewmates [Q], Sabotage [M], &amp; Vent [V]!
                        </p>
                        {fellowImpostors.length > 0 && (
                          <div className="rounded-lg bg-rose-500/20 px-2 py-1 font-bold text-rose-200">
                            Partner: {fellowImpostors.map((f) => f.username).join(", ")}
                          </div>
                        )}
                        {roomState.myFakeTaskIds.length > 0 && (
                          <div className="border-t border-white/10 pt-1.5">
                            <div className="font-mono text-[9px] font-black uppercase tracking-wider text-amber-300/90">
                              🎭 FAKE TASKS (BLEND IN)
                            </div>
                            <ul className="mt-1 space-y-0.5 text-[10px] text-amber-100/80">
                              {roomState.myFakeTaskIds.map((tid) => {
                                const st = TASK_STATIONS.find((x) => x.id === tid);
                                return (
                                  <li key={tid} className="truncate">
                                    • {st?.title ?? tid}
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}
                      </div>
                    ) : roomState.myRole === "jester" ? (
                      <p className="text-[11px] leading-snug text-fuchsia-200">
                        Act suspicious &amp; get voted out in a meeting to steal an instant solo
                        win!
                      </p>
                    ) : (
                      <ul className="space-y-1 text-[11px]">
                        {roomState.myAssignedTaskIds.map((tid) => {
                          const st = TASK_STATIONS.find((x) => x.id === tid);
                          const done = roomState.myCompletedTaskIds.includes(tid);
                          return (
                            <li
                              key={tid}
                              className={`flex items-center gap-1.5 truncate font-semibold ${
                                done ? "text-emerald-400 line-through opacity-65" : "text-slate-100"
                              }`}
                            >
                              <span className={done ? "text-emerald-400" : "text-amber-400"}>
                                {done ? "✓" : "▸"}
                              </span>
                              <span className="truncate">{st?.title ?? tid}</span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* LIVE SECURITY CCTV CAMERA SWITCHER HUD (Directly over live PixiJS feed!) */}
            {cctvCamId && isPlaying && (
              <div className="absolute inset-x-3 bottom-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-400/50 bg-slate-950/85 px-3 py-2.5 shadow-2xl backdrop-blur-md sm:inset-x-5 sm:bottom-4 sm:px-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 inline-flex items-center gap-1.5 rounded-lg bg-rose-500/20 px-2 py-1 font-mono text-[10px] font-black text-rose-300">
                    <span className="h-2 w-2 animate-ping rounded-full bg-rose-400" />
                    LIVE CCTV
                  </span>
                  {SECURITY_CAMERAS.map((cam, idx) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => setCctvCamId(cam.id)}
                      className={`cursor-pointer rounded-xl px-2.5 py-1.5 font-mono text-[11px] font-black transition ${
                        cctvCamId === cam.id
                          ? "bg-cyan-400 text-slate-950 shadow-lg"
                          : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-400/50"
                      }`}
                    >
                      CAM {idx + 1}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={closeCams}
                  className="cursor-pointer rounded-xl bg-rose-500 px-3.5 py-1.5 font-mono text-xs font-black text-white shadow hover:bg-rose-400"
                >
                  ✕ EXIT CAMS [ESC]
                </button>
              </div>
            )}

            {/* Mobile / Tablet Virtual Thumb Joystick (Hidden on Desktop lg+ for crisp unobstructed view!) */}
            {(inLobby || isPlaying) && !cctvCamId && (
              <div
                onPointerDown={handleJoyStart}
                onPointerMove={handleJoyMove}
                onPointerUp={handleJoyEnd}
                onPointerCancel={handleJoyEnd}
                className="absolute bottom-3 left-3 z-20 flex h-24 w-24 touch-none items-center justify-center rounded-full border-2 border-white/25 bg-slate-950/60 shadow-2xl backdrop-blur-sm sm:bottom-4 sm:left-4 lg:hidden"
              >
                <div
                  className="h-10 w-10 rounded-full border-2 border-cyan-300 bg-cyan-400/60 shadow-lg"
                  style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
                />
              </div>
            )}

            {/* Pro Tactile Action Buttons Cluster (Bottom-Right) */}
            {isPlaying && !cctvCamId && (
              <div className="absolute bottom-3 right-3 z-20 flex flex-wrap items-end justify-end gap-2 sm:bottom-4 sm:right-4">
                {/* Impostor Sabotage Popover + Button (Lights / Reactor / O2!) */}
                {roomState.myRole === "impostor" && (
                  <div className="relative">
                    {sabotageMenuOpen && (
                      <div className="absolute bottom-full right-0 mb-2 flex w-52 flex-col gap-1.5 rounded-2xl border border-rose-400/50 bg-[#120b1d]/95 p-2.5 shadow-2xl backdrop-blur-xl">
                        <div className="px-1 font-mono text-[9px] font-black uppercase tracking-widest text-rose-300">
                          TRIGGER SABOTAGE
                        </div>
                        {(
                          [
                            {
                              kind: "lights",
                              label: "⚡ Cut Lights",
                              sub: "Blinds Crew",
                              cls: "bg-amber-500/20 text-amber-200 hover:bg-amber-500/35",
                            },
                            {
                              kind: "reactor",
                              label: "☢️ Melt Reactor",
                              sub: "42s Countdown",
                              cls: "bg-rose-500/25 text-rose-200 hover:bg-rose-500/40",
                            },
                            {
                              kind: "o2",
                              label: "🫁 Cut Oxygen O2",
                              sub: "45s Countdown",
                              cls: "bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/35",
                            },
                          ] as const
                        ).map((s) => (
                          <button
                            key={s.kind}
                            type="button"
                            disabled={
                              Boolean(roomState.sabotage) || roomState.sabotageCooldownSec > 0
                            }
                            onClick={() => {
                              sendAction({ action: "sabotage", kind: s.kind });
                              setSabotageMenuOpen(false);
                            }}
                            className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-black transition disabled:opacity-40 ${s.cls}`}
                          >
                            <span>{s.label}</span>
                            <span className="text-[9px] opacity-75">{s.sub}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(roomState.sabotage) || roomState.sabotageCooldownSec > 0}
                      onClick={() => setSabotageMenuOpen((v) => !v)}
                      className="flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-full border-2 border-amber-400/75 bg-amber-950/85 text-[10px] font-black text-amber-200 shadow-xl backdrop-blur-sm transition hover:scale-105 active:scale-95 disabled:opacity-40 sm:h-16 sm:w-16"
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
                      className={`relative flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-[10px] font-black shadow-xl backdrop-blur-sm transition hover:scale-105 active:scale-95 disabled:opacity-35 sm:h-16 sm:w-16 ${
                        roomState.myInVentId
                          ? "border-cyan-200 bg-cyan-400 text-slate-950 shadow-cyan-400/40"
                          : "border-cyan-400/75 bg-cyan-950/85 text-cyan-200"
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
                      <span className="absolute -top-1.5 right-0 hidden rounded bg-slate-950/90 px-1 font-mono text-[8px] text-cyan-300 ring-1 ring-cyan-400/40 sm:block">
                        V
                      </span>
                    </button>
                  )}

                {/* Kill / Sheriff Shoot Button + Live Target Lock Indicator */}
                {(roomState.myRole === "impostor" || roomState.myRole === "sheriff") &&
                  roomState.myAlive && (
                    <div className="relative flex flex-col items-center">
                      {killTarget && (
                        <div className="pointer-events-none absolute -top-9 whitespace-nowrap rounded-full border border-rose-400/70 bg-slate-950/90 px-2.5 py-0.5 font-mono text-[10px] font-black text-rose-200 shadow-lg backdrop-blur-sm">
                          <span
                            className="mr-1.5 inline-block h-2 w-2 rounded-full"
                            style={{
                              backgroundColor:
                                BEAN_COLOR_MAP.get(killTarget.color)?.cssHex ?? "#ef4444",
                            }}
                          />
                          🎯 {killTarget.username}
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={!canKill}
                        onClick={() => sendAction({ action: "kill", targetId: killTarget?.id })}
                        className={`relative flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-[10px] font-black shadow-xl backdrop-blur-sm transition hover:scale-105 active:scale-95 disabled:opacity-35 sm:h-16 sm:w-16 ${
                          canKill
                            ? "animate-pulse border-rose-200 bg-rose-600 text-white shadow-[0_0_28px_rgba(244,63,94,0.7)]"
                            : "border-rose-500/50 bg-rose-950/85 text-rose-300"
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
                        <span className="absolute -top-1.5 right-0 hidden rounded bg-slate-950/90 px-1 font-mono text-[8px] text-rose-300 ring-1 ring-rose-400/40 sm:block">
                          Q
                        </span>
                      </button>
                    </div>
                  )}

                {/* Report Body Button */}
                {roomState.myAlive && (
                  <button
                    type="button"
                    disabled={!canReport}
                    onClick={() => sendAction({ action: "report" })}
                    className={`relative flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-[10px] font-black shadow-xl backdrop-blur-sm transition hover:scale-105 active:scale-95 disabled:opacity-30 sm:h-16 sm:w-16 ${
                      canReport
                        ? "animate-bounce border-orange-200 bg-orange-500 text-slate-950 shadow-[0_0_24px_rgba(249,115,22,0.55)]"
                        : "border-orange-500/45 bg-slate-900/85 text-orange-300"
                    }`}
                  >
                    <span className="text-lg">📢</span>
                    <span>REPORT</span>
                    <span className="absolute -top-1.5 right-0 hidden rounded bg-slate-950/90 px-1 font-mono text-[8px] text-orange-300 ring-1 ring-orange-400/40 sm:block">
                      R
                    </span>
                  </button>
                )}

                {/* Primary Context USE Button (Fix Sabotage / Task / Security Cams / Admin / Vitals / Emergency!) */}
                <button
                  type="button"
                  disabled={!canFixSabotage && !nearbyTask && !nearbyUtility && !canEmergency}
                  onClick={() => {
                    if (canFixSabotage && roomState.sabotage) {
                      setActiveSabotageModal(roomState.sabotage.kind);
                    } else if (nearbyTask) {
                      setActiveTaskModal(nearbyTask);
                    } else if (nearbyUtility) {
                      handleUtilityOpen(nearbyUtility.id);
                    } else if (canEmergency) {
                      sendAction({ action: "emergency" });
                    }
                  }}
                  className={`relative flex h-16 w-16 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-[10px] font-black shadow-2xl backdrop-blur-sm transition hover:scale-105 active:scale-95 disabled:opacity-30 sm:h-[72px] sm:w-[72px] ${
                    canFixSabotage
                      ? "animate-pulse border-rose-200 bg-rose-500 text-white shadow-[0_0_26px_rgba(244,63,94,0.6)]"
                      : nearbyTask
                        ? "border-amber-200 bg-amber-400 text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.5)]"
                        : nearbyUtility
                          ? "border-cyan-200 bg-cyan-400 text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.5)]"
                          : canEmergency
                            ? "border-rose-200 bg-rose-600 text-white shadow-[0_0_24px_rgba(244,63,94,0.5)]"
                            : "border-slate-600 bg-slate-900/85 text-slate-300"
                  }`}
                >
                  <span className="text-xl">
                    {canFixSabotage
                      ? "⚡"
                      : nearbyTask
                        ? "🔧"
                        : nearbyUtility?.id === "cams"
                          ? "📹"
                          : nearbyUtility?.id === "admin_map"
                            ? "🗺️"
                            : nearbyUtility?.id === "vitals"
                              ? "💓"
                              : canEmergency
                                ? "🚨"
                                : "USE"}
                  </span>
                  <span>
                    {canFixSabotage
                      ? "FIX"
                      : nearbyTask
                        ? "TASK"
                        : nearbyUtility?.id === "cams"
                          ? "CAMS"
                          : nearbyUtility?.id === "admin_map"
                            ? "ADMIN"
                            : nearbyUtility?.id === "vitals"
                              ? "VITALS"
                              : canEmergency
                                ? "MEET"
                                : "USE"}
                  </span>
                  <span className="absolute -top-1.5 right-0 hidden rounded bg-slate-950/90 px-1 font-mono text-[8px] text-white ring-1 ring-white/30 sm:block">
                    {canEmergency && !nearbyTask && !canFixSabotage && !nearbyUtility ? "SPC" : "E"}
                  </span>
                </button>
              </div>
            )}

            {/* DRAMATIC CINEMATIC ROLE REVEAL SPLASH */}
            {roomState.phase === "role_reveal" && (
              <div
                className="absolute inset-0 z-30 flex flex-col items-center justify-center rounded-2xl bg-slate-950/92 p-6 text-center backdrop-blur-md"
                style={{
                  backgroundImage: `radial-gradient(circle at center, ${roleInfo.glowHex}, transparent 60%)`,
                }}
              >
                {/* Styled Crewmate Bean Preview with chosen Hat! */}
                <div
                  className="relative mb-3 flex h-20 w-20 items-center justify-center rounded-full border-4 border-slate-950 shadow-2xl"
                  style={{ backgroundColor: myColorHex }}
                >
                  <span className="h-6 w-10 translate-x-1.5 rounded-full border-2 border-slate-950 bg-sky-200 shadow-inner" />
                  {myHatIcon && myHatIcon !== "🚫" && (
                    <span className="absolute -top-5 text-3xl drop-shadow-lg">{myHatIcon}</span>
                  )}
                </div>
                <div className="font-mono text-xs font-black uppercase tracking-[0.3em] text-slate-400">
                  YOUR SECRET ROLE
                </div>
                <h2
                  className={`mt-1 text-4xl font-black tracking-tight sm:text-6xl ${
                    roomState.myRole === "impostor"
                      ? "text-rose-500 drop-shadow-[0_0_20px_rgba(244,63,94,0.5)]"
                      : roomState.myRole === "jester"
                        ? "text-fuchsia-400"
                        : roomState.myRole === "sheriff"
                          ? "text-amber-300"
                          : "text-cyan-300"
                  }`}
                >
                  {roleInfo.icon} {roleInfo.label}
                </h2>
                <p className="mt-3 max-w-md text-sm font-medium text-slate-200">{roleInfo.desc}</p>
                {fellowImpostors.length > 0 && (
                  <div className="mt-4 rounded-2xl border border-rose-500/45 bg-rose-950/60 px-4 py-2 text-xs font-black text-rose-200">
                    🔪 Fellow Impostor(s): {fellowImpostors.map((f) => f.username).join(", ")}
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
                <h2 className="text-2xl font-black text-white sm:text-4xl">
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
                <div className="w-full max-w-lg space-y-4 rounded-3xl border border-cyan-400/45 bg-gradient-to-b from-[#111a33] to-[#0a1021] p-5 text-center shadow-2xl sm:p-6">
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
                  <div className="grid max-h-[220px] grid-cols-2 gap-1.5 overflow-y-auto text-left">
                    {roomState.players.map((p) => {
                      const rm = ROLE_META[p.role ?? "crewmate"];
                      const hat = BEAN_HAT_MAP.get(p.hat);
                      return (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-900/90 px-2.5 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-950"
                              style={{
                                backgroundColor: BEAN_COLOR_MAP.get(p.color)?.cssHex ?? "#fff",
                              }}
                            >
                              {hat && hat.id !== "none" && (
                                <span className="absolute -top-2 text-[10px]">{hat.icon}</span>
                              )}
                            </span>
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

          {/* UPGRADED LOBBY SIDEBAR (Suit + Hat Drip Studio, Chaos Rules, NPC Bots & Crew Manifest!) */}
          {inLobby && (
            <aside className="space-y-3 rounded-2xl border border-cyan-500/30 bg-gradient-to-b from-[#0d162c] to-[#090f20] p-4 shadow-2xl">
              {/* Live Avatar Preview + Suit Color & Hat Picker */}
              <div className="space-y-3">
                <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-900/80 p-3">
                  <div
                    className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-slate-950 shadow-lg"
                    style={{ backgroundColor: myColorHex }}
                  >
                    <span className="h-3.5 w-6 translate-x-1 rounded-full bg-sky-200" />
                    {myHatIcon && myHatIcon !== "🚫" && (
                      <span className="absolute -top-3.5 text-xl">{myHatIcon}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-black text-white">
                      {myPlayer?.username ?? user.username}
                    </div>
                    <div className="text-[11px] font-bold text-cyan-300">
                      {BEAN_COLOR_MAP.get(myPlayer?.color ?? "red")?.name} •{" "}
                      {BEAN_HAT_MAP.get(myPlayer?.hat ?? "none")?.name}
                    </div>
                  </div>
                </div>

                {/* 12 Suit Colors */}
                <div>
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
                    🎨 Suit Color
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
                          className={`h-7 cursor-pointer rounded-xl border-2 transition disabled:cursor-not-allowed disabled:opacity-25 ${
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

                {/* 12 Cosmetic Hats! */}
                <div>
                  <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
                    👑 Cosmetic Hat
                  </div>
                  <div className="grid grid-cols-6 gap-1.5">
                    {BEAN_HATS.map((h) => {
                      const isMine = (myPlayer?.hat ?? "none") === h.id;
                      return (
                        <button
                          key={h.id}
                          type="button"
                          title={h.name}
                          onClick={() =>
                            void impostorApi
                              .changeHat(roomState.id, h.id as BeanHatId)
                              .then((res) => setRoomState(res.state))
                              .catch(() => {})
                          }
                          className={`flex h-8 cursor-pointer items-center justify-center rounded-xl border text-base transition ${
                            isMine
                              ? "scale-105 border-amber-300 bg-amber-400/20 ring-1 ring-amber-300"
                              : "border-white/10 bg-slate-900 hover:border-white/30"
                          }`}
                        >
                          {h.icon}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Host Rules & NPC Bot Controls */}
              {isHost && (
                <div className="space-y-2.5 border-t border-white/10 pt-3">
                  <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-amber-300">
                    <span>⚙️ Sidemen Chaos Rules</span>
                    <span className="font-mono text-slate-400">Host</span>
                  </div>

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

                    <div className="rounded-xl bg-slate-900/90 p-2">
                      <div className="text-[10px] font-bold text-slate-400">Walk Speed</div>
                      <div className="mt-1 flex gap-1">
                        {[1, 1.25, 1.5].map((sp) => (
                          <button
                            key={sp}
                            type="button"
                            onClick={() =>
                              void impostorApi
                                .updateSettings(roomState.id, { speedMultiplier: sp })
                                .then((r) => setRoomState(r.state))
                            }
                            className={`flex-1 cursor-pointer rounded-md py-1 font-mono text-[10px] font-black ${
                              roomState.settings.speedMultiplier === sp
                                ? "bg-emerald-400 text-slate-950"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            {sp}x
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-900/90 p-2">
                      <div className="text-[10px] font-bold text-slate-400">Kill Cooldown</div>
                      <div className="mt-1 flex gap-1">
                        {[15, 20, 30].map((cd) => (
                          <button
                            key={cd}
                            type="button"
                            onClick={() =>
                              void impostorApi
                                .updateSettings(roomState.id, { killCooldownSec: cd })
                                .then((r) => setRoomState(r.state))
                            }
                            className={`flex-1 cursor-pointer rounded-md py-1 font-mono text-[10px] font-black ${
                              roomState.settings.killCooldownSec === cd
                                ? "bg-amber-400 text-slate-950"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            {cd}s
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

              {/* Crew Manifest */}
              <div className="border-t border-white/10 pt-2.5">
                <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Crew Manifest ({roomState.players.length}/{roomState.settings.maxPlayers})
                </div>
                <div className="grid max-h-[155px] grid-cols-2 gap-1.5 overflow-y-auto">
                  {roomState.players.map((p) => {
                    const hat = BEAN_HAT_MAP.get(p.hat);
                    return (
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
                        {hat && hat.id !== "none" && (
                          <span className="text-[10px]">{hat.icon}</span>
                        )}
                        <span className="truncate font-bold text-white">{p.username}</span>
                        {p.isBot && <span className="ml-auto text-[9px] text-purple-300">BOT</span>}
                        {p.isHost && <span className="ml-auto text-[10px]">👑</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
            </aside>
          )}
        </div>

        {/* Desktop Hotkey Hint Strip */}
        {!liveFull && isPlaying && (
          <div className="hidden flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-slate-950/75 px-4 py-2 text-[11px] text-slate-400 sm:flex">
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                <strong className="text-slate-100">WASD / Arrows / Hold Click</strong> Move
              </span>
              <span>
                <strong className="text-amber-300">E</strong> Task / Cams / Admin / Vitals
              </span>
              <span>
                <strong className="text-cyan-300">M / Tab</strong> 14-Room Map
              </span>
              <span>
                <strong className="text-orange-300">R</strong> Report
              </span>
              <span>
                <strong className="text-rose-300">Q</strong> Kill/Shoot
              </span>
              <span>
                <strong className="text-sky-300">V</strong> Vent
              </span>
              <span>
                <strong className="text-slate-200">Space</strong> Emergency
              </span>
            </span>
          </div>
        )}

        {/* Interactive Mini-Game Task / Sabotage Fix Modal (9 Tasks + 3 Sabotages!) */}
        <ImpostorTaskModal
          task={activeTaskModal}
          sabotageKind={activeSabotageModal}
          playerColorHex={myColorHex}
          playerName={myPlayer?.username ?? user.username}
          muted={muted}
          onClose={() => {
            setActiveTaskModal(null);
            setActiveSabotageModal(null);
          }}
          onComplete={() => {
            if (activeSabotageModal) {
              sendAction({ action: "fix_sabotage" });
              showNotice("✓ Sabotage fixed! Starship systems restored.");
              setActiveSabotageModal(null);
            } else if (activeTaskModal) {
              const titleDone = activeTaskModal.title;
              sendAction({ action: "complete_task", taskId: activeTaskModal.id });
              showNotice(`✓ Task completed: ${titleDone}`);
              setActiveTaskModal(null);
            }
          }}
        />

        {/* Interactive Ship Utility Modals (Admin Crew Radar, MedBay Vitals ECG, 14-Room Tactical Map!) */}
        <ImpostorUtilitiesModal
          mode={activeUtilityModal}
          state={roomState}
          onTriggerSabotage={(kind) => sendAction({ action: "sabotage", kind })}
          onClose={() => setActiveUtilityModal(null)}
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
  // RENDER: STREAMLINED PREMIUM HUB
  // ==========================
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 pb-20 sm:px-6 lg:pb-10">
      <GameNavigatorBar mode="pvp" currentSlug="impostor" />

      {/* Upgraded Hero Header */}
      <section className="relative overflow-hidden rounded-3xl border border-cyan-500/35 bg-gradient-to-br from-[#1b0e2d] via-[#0d162c] to-[#081d25] p-6 shadow-2xl sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-12 h-60 w-60 rounded-full bg-rose-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 h-48 w-48 rounded-full bg-cyan-500/15 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <GameIcon slug="impostor" className="h-14 w-14 shrink-0 sm:h-16 sm:w-16" />
            <div>
              <div className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-200">
                🚀 4–12 PLAYERS • 14-ROOM STARSHIP • 60FPS PIXIJS
              </div>
              <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-4xl">
                Among Us: Sidemen Chaos Edition
              </h1>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                Explore our expanded 14-room Starship Vault at silky 60fps with up to 12 friends or
                talking Sidemen NPC Bots! Features Live Security CCTV Cams, Admin Radar, MedBay
                Vitals ECG, 12 Hats, 9 Interactive Tasks &amp; 3 Sabotages.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] font-black">
                {[
                  "📹 Live 4-Cam CCTV",
                  "🗺️ Admin Crew Radar",
                  "💓 MedBay Vitals",
                  "👑 12 Cosmetic Hats",
                  "☄️ Asteroids & Shields",
                  "🫁 Lights / Reactor / O2",
                ].map((pill) => (
                  <span
                    key={pill}
                    className="rounded-lg border border-white/10 bg-slate-900/70 px-2.5 py-1 text-cyan-200"
                  >
                    {pill}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => setTab("play")}
              className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-black transition ${
                tab === "play"
                  ? "bg-cyan-400 text-slate-950 shadow-lg shadow-cyan-400/25"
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
                  ? "bg-amber-400 text-slate-950 shadow-lg shadow-amber-400/25"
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
                Full 12-bean 14-room Starship mayhem with 3 Impostors, 11 NPC Bots &amp; every chaos
                role enabled!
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
                Pick your Suit &amp; Hat in Cafeteria, share your link for up to 12 friends &amp;
                fill empty seats with Bots!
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

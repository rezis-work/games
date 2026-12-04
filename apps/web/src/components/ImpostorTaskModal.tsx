"use client";

import type { SabotageKind, TaskStationDef } from "@casino/game-impostor/map";
import { useCallback, useEffect, useRef, useState } from "react";

interface ImpostorTaskModalProps {
  task: TaskStationDef | null;
  sabotageKind: SabotageKind | null;
  playerColorHex?: string;
  playerName?: string;
  muted?: boolean;
  onComplete: () => void;
  onClose: () => void;
}

const WIRE_COLORS = [
  { id: "red", label: "RED", stroke: "#f43f5e", cls: "bg-rose-500 border-rose-300" },
  { id: "blue", label: "BLUE", stroke: "#38bdf8", cls: "bg-sky-500 border-sky-300" },
  { id: "yellow", label: "GOLD", stroke: "#facc15", cls: "bg-amber-400 border-amber-200" },
  { id: "pink", label: "PINK", stroke: "#e879f9", cls: "bg-fuchsia-500 border-fuchsia-300" },
] as const;

interface AsteroidTarget {
  readonly id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
}

interface LaserShot {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

let sharedAudioCtx: AudioContext | null = null;
function playTaskTone(
  muted: boolean,
  freq: number,
  duration = 0.08,
  type: OscillatorType = "triangle",
  gainPeak = 0.09,
  endFreq?: number,
): void {
  if (muted || typeof window === "undefined") return;
  try {
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtor();
    if (sharedAudioCtx.state === "suspended") void sharedAudioCtx.resume();
    const now = sharedAudioCtx.currentTime;
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    // ignore audio autoplay block
  }
}

function playCompleteFanfare(muted: boolean): void {
  playTaskTone(muted, 523.25, 0.12, "sine", 0.11);
  window.setTimeout(() => playTaskTone(muted, 659.25, 0.12, "sine", 0.11), 85);
  window.setTimeout(() => playTaskTone(muted, 783.99, 0.14, "sine", 0.12), 170);
  window.setTimeout(() => playTaskTone(muted, 1046.5, 0.24, "triangle", 0.12), 255);
}

export function ImpostorTaskModal({
  task,
  sabotageKind,
  playerColorHex = "#38bdf8",
  playerName = "Crewmate",
  muted = false,
  onComplete,
  onClose,
}: ImpostorTaskModalProps) {
  const taskId = task?.id ?? null;

  // Completion stamp state
  const [completedStamp, setCompletedStamp] = useState(false);
  const completedRef = useRef(false);

  const finishTaskWithJuice = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    setCompletedStamp(true);
    playCompleteFanfare(muted);
    window.setTimeout(() => {
      onComplete();
    }, 560);
  }, [muted, onComplete]);

  // Wiring state
  const [selectedWire, setSelectedWire] = useState<string | null>(null);
  const [connectedWires, setConnectedWires] = useState<string[]>([]);
  const [rightOrder, setRightOrder] = useState<Array<(typeof WIRE_COLORS)[number]>>([
    ...WIRE_COLORS,
  ]);
  const [wireError, setWireError] = useState(false);

  // Manifolds 1..9
  const [nextNum, setNextNum] = useState(1);
  const [shuffledNums, setShuffledNums] = useState<number[]>([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const [manifoldFlashErr, setManifoldFlashErr] = useState(false);

  // Card swipe real slider
  const [swipePos, setSwipePos] = useState(0); // 0..100
  const [swipeStatus, setSwipeStatus] = useState<string>("DRAG CARD SMOOTHLY RIGHT →");
  const swipeStartMsRef = useRef<number>(0);
  const swipeTrackRef = useRef<HTMLDivElement | null>(null);
  const draggingCardRef = useRef(false);

  // Calibrate spinning timing rings
  const [calibrations, setCalibrations] = useState(0);
  const [spinAngle, setSpinAngle] = useState(0);
  const [calStatus, setCalStatus] = useState<string>("TAP LOCK WHEN BAR HITS THE GREEN ZONE!");

  // MedBay / Download / Reactor hold
  const [progress, setProgress] = useState(0);
  const [scanning, setScanning] = useState(false);

  // Lights / O2 keypad / Asteroids / Shields / Leaves
  const [lightsSwitches, setLightsSwitches] = useState<boolean[]>([
    false,
    true,
    false,
    false,
    true,
  ]);
  const [o2Code, setO2Code] = useState("48219");
  const [o2Typed, setO2Typed] = useState("");
  const [o2Err, setO2Err] = useState(false);
  const [asteroids, setAsteroids] = useState<AsteroidTarget[]>([]);
  const [asteroidsHit, setAsteroidsHit] = useState(0);
  const [lasers, setLasers] = useState<LaserShot[]>([]);
  const [shieldCells, setShieldCells] = useState<boolean[]>([
    false,
    true,
    false,
    false,
    true,
    false,
    false,
  ]);
  const [leavesLeft, setLeavesLeft] = useState<
    Array<{ id: number; x: number; y: number; rot: number }>
  >([]);

  useEffect(() => {
    if (!taskId && !sabotageKind) return;
    completedRef.current = false;
    setCompletedStamp(false);
    setSelectedWire(null);
    setConnectedWires([]);
    setWireError(false);
    setRightOrder([...WIRE_COLORS].sort(() => Math.random() - 0.5));
    setNextNum(1);
    setManifoldFlashErr(false);
    setShuffledNums([1, 2, 3, 4, 5, 6, 7, 8, 9].sort(() => Math.random() - 0.5));
    setSwipePos(0);
    setSwipeStatus("DRAG CARD SMOOTHLY RIGHT →");
    draggingCardRef.current = false;
    setCalibrations(0);
    setSpinAngle(0);
    setCalStatus("TAP LOCK WHEN BAR HITS THE GREEN ZONE!");
    setProgress(0);
    setScanning(false);
    setLightsSwitches([false, Math.random() < 0.4, false, Math.random() < 0.4, false]);
    setO2Code(String(10000 + Math.floor(Math.random() * 89999)));
    setO2Typed("");
    setO2Err(false);
    setAsteroidsHit(0);
    setLasers([]);
    setAsteroids(
      Array.from({ length: 6 }, (_, i) => ({
        id: i + 1,
        x: 16 + Math.random() * 68,
        y: 16 + Math.random() * 62,
        dx: (Math.random() < 0.5 ? -1 : 1) * (0.85 + Math.random() * 1.15),
        dy: (Math.random() < 0.5 ? -1 : 1) * (0.75 + Math.random() * 1.0),
        size: 36 + Math.floor(Math.random() * 10),
      })),
    );
    setShieldCells([false, Math.random() < 0.5, false, false, Math.random() < 0.5, false, false]);
    setLeavesLeft(
      Array.from({ length: 6 }, (_, i) => ({
        id: i + 1,
        x: 24 + Math.random() * 66,
        y: 16 + Math.random() * 68,
        rot: Math.floor(Math.random() * 360),
      })),
    );
  }, [taskId, sabotageKind]);

  // Animated progress for medbay_scan, download, and reactor hold
  useEffect(() => {
    if (!scanning || completedStamp) return;
    const id = window.setInterval(() => {
      setProgress((p) => {
        const next = Math.min(100, p + 5);
        if (next % 20 === 0) playTaskTone(muted, 420 + next * 3, 0.05, "sine", 0.05);
        if (next >= 100) {
          window.clearInterval(id);
          finishTaskWithJuice();
        }
        return next;
      });
    }, 95);
    return () => window.clearInterval(id);
  }, [scanning, completedStamp, muted, finishTaskWithJuice]);

  // Animate Calibrate Distributor spinning wheel!
  const isCalibrate = !sabotageKind && task?.miniGame === "calibrate";
  useEffect(() => {
    if (!isCalibrate || completedStamp) return;
    const speed = 4.6 + calibrations * 1.15;
    const id = window.setInterval(() => {
      setSpinAngle((a) => (a + speed) % 360);
    }, 16);
    return () => window.clearInterval(id);
  }, [isCalibrate, calibrations, completedStamp]);

  // Animate moving asteroids for Weapons task
  const isAsteroids = !sabotageKind && task?.miniGame === "asteroids";
  useEffect(() => {
    if (!isAsteroids || completedStamp) return;
    const id = window.setInterval(() => {
      setAsteroids((prev) =>
        prev.map((a) => {
          let nx = a.x + a.dx * 2.1;
          let ny = a.y + a.dy * 2.1;
          let ndx = a.dx;
          let ndy = a.dy;
          if (nx < 9 || nx > 89) {
            ndx = -ndx;
            nx = Math.max(9, Math.min(89, nx));
          }
          if (ny < 11 || ny > 78) {
            ndy = -ndy;
            ny = Math.max(11, Math.min(78, ny));
          }
          return { ...a, x: nx, y: ny, dx: ndx, dy: ndy };
        }),
      );
    }, 45);
    return () => window.clearInterval(id);
  }, [isAsteroids, completedStamp]);

  if (!task && !sabotageKind) return null;

  const title =
    sabotageKind === "lights"
      ? "⚡ FIX ELECTRICAL LIGHTS"
      : sabotageKind === "reactor"
        ? "☢️ STABILIZE REACTOR CORE"
        : sabotageKind === "o2"
          ? "🫁 RESTORE O2 SCRUBBER"
          : (task?.title ?? "Starship Task");

  const handleConnectWire = (rightId: string) => {
    if (!selectedWire || connectedWires.includes(rightId) || completedStamp) return;
    if (selectedWire === rightId) {
      playTaskTone(muted, 580 + connectedWires.length * 110, 0.09, "triangle", 0.1);
      const next = [...connectedWires, rightId];
      setConnectedWires(next);
      setSelectedWire(null);
      if (next.length >= WIRE_COLORS.length) {
        finishTaskWithJuice();
      }
    } else {
      playTaskTone(muted, 170, 0.14, "sawtooth", 0.09, 110);
      setWireError(true);
      setSelectedWire(null);
      window.setTimeout(() => setWireError(false), 320);
    }
  };

  const handleManifoldTap = (n: number) => {
    if (completedStamp) return;
    if (n === nextNum) {
      playTaskTone(muted, 380 + n * 58, 0.08, "sine", 0.1);
      if (n === 9) {
        setNextNum(10);
        finishTaskWithJuice();
      } else {
        setNextNum(n + 1);
      }
    } else {
      playTaskTone(muted, 160, 0.15, "sawtooth", 0.1, 100);
      setManifoldFlashErr(true);
      setNextNum(1);
      window.setTimeout(() => setManifoldFlashErr(false), 320);
    }
  };

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (completedStamp) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingCardRef.current = true;
    swipeStartMsRef.current = performance.now();
    setSwipeStatus("SWIPING...");
    playTaskTone(muted, 260, 0.06, "sine", 0.06, 420);
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingCardRef.current || !swipeTrackRef.current || completedStamp) return;
    const rect = swipeTrackRef.current.getBoundingClientRect();
    const pct = Math.max(
      0,
      Math.min(100, ((e.clientX - rect.left - 34) / (rect.width - 68)) * 100),
    );
    setSwipePos(pct);
    if (pct >= 96) {
      draggingCardRef.current = false;
      const elapsed = performance.now() - swipeStartMsRef.current;
      if (elapsed < 190) {
        playTaskTone(muted, 180, 0.14, "sawtooth", 0.09, 110);
        setSwipeStatus("⚡ TOO FAST! Swipe smoothly!");
        setSwipePos(0);
      } else if (elapsed > 1800) {
        playTaskTone(muted, 180, 0.14, "sawtooth", 0.09, 110);
        setSwipeStatus("🐢 TOO SLOW! Try again!");
        setSwipePos(0);
      } else {
        setSwipeStatus("✓ KEYCARD ACCEPTED!");
        finishTaskWithJuice();
      }
    }
  };

  const handleCardPointerUp = () => {
    if (!draggingCardRef.current || completedStamp) return;
    draggingCardRef.current = false;
    setSwipePos(0);
    setSwipeStatus("BAD READ — Drag all the way right →");
    playTaskTone(muted, 190, 0.1, "sawtooth", 0.07);
  };

  const handleCalibrateLock = () => {
    if (completedStamp) return;
    // Target zone is centered at 0° (right side: 322°..360° or 0°..38° — generous 76° arc!)
    const inZone = spinAngle <= 38 || spinAngle >= 322;
    if (inZone) {
      const next = calibrations + 1;
      playTaskTone(muted, 540 + next * 140, 0.11, "triangle", 0.12);
      setCalibrations(next);
      setCalStatus(`✓ NODE ${next}/3 LOCKED!`);
      if (next >= 3) {
        finishTaskWithJuice();
      }
    } else {
      playTaskTone(muted, 165, 0.16, "sawtooth", 0.1, 105);
      setCalStatus("✕ MISSED TARGET ZONE — TRY AGAIN!");
      setCalibrations(0);
    }
  };

  const handleToggleLight = (idx: number) => {
    if (completedStamp) return;
    playTaskTone(muted, 480 + idx * 55, 0.06, "square", 0.06);
    setLightsSwitches((prev) => {
      const next = [...prev];
      next[idx] = !next[idx];
      if (next.every(Boolean)) {
        finishTaskWithJuice();
      }
      return next;
    });
  };

  const handleO2Digit = (d: string) => {
    if (completedStamp) return;
    playTaskTone(muted, 620 + Number(d) * 30, 0.05, "sine", 0.07);
    const next = (o2Typed + d).slice(0, 5);
    setO2Typed(next);
    if (next === o2Code) {
      finishTaskWithJuice();
    } else if (next.length === 5) {
      playTaskTone(muted, 160, 0.16, "sawtooth", 0.09, 100);
      setO2Err(true);
      window.setTimeout(() => {
        setO2Typed("");
        setO2Err(false);
      }, 360);
    }
  };

  const handleShootAsteroid = (a: AsteroidTarget) => {
    if (completedStamp) return;
    playTaskTone(muted, 880, 0.1, "sawtooth", 0.09, 240);
    const shotId = Date.now() + Math.random();
    setLasers((prev) => [...prev, { id: shotId, x: a.x, y: a.y }]);
    window.setTimeout(() => {
      setLasers((prev) => prev.filter((l) => l.id !== shotId));
    }, 220);
    setAsteroids((prev) => prev.filter((item) => item.id !== a.id));
    setAsteroidsHit((c) => {
      const next = c + 1;
      if (next >= 6) {
        finishTaskWithJuice();
      }
      return next;
    });
  };

  const handlePrimeShield = (idx: number) => {
    if (completedStamp) return;
    playTaskTone(muted, 500 + idx * 45, 0.08, "triangle", 0.09, 760);
    setShieldCells((prev) => {
      const next = [...prev];
      next[idx] = true;
      if (next.every(Boolean)) {
        finishTaskWithJuice();
      }
      return next;
    });
  };

  const handleVacuumLeaf = (lid: number) => {
    if (completedStamp) return;
    playTaskTone(muted, 340, 0.09, "sine", 0.08, 720);
    setLeavesLeft((prev) => {
      const next = prev.filter((l) => l.id !== lid);
      if (next.length === 0) {
        finishTaskWithJuice();
      }
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-cyan-400/50 bg-gradient-to-b from-[#101c36] to-[#080e1d] shadow-[0_0_70px_rgba(6,182,212,0.28)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-slate-900/90 px-5 py-3.5">
          <h3 className="font-mono text-sm font-black uppercase tracking-wider text-cyan-200">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-slate-700 hover:text-white"
          >
            ✕ ESC
          </button>
        </div>

        <div className="relative p-5">
          {/* ✓ TASK COMPLETED! / SABOTAGE FIXED! CELEBRATION STAMP OVERLAY */}
          {completedStamp && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-emerald-950/90 backdrop-blur-sm">
              <div className="flex h-16 w-16 animate-bounce items-center justify-center rounded-full border-4 border-emerald-300 bg-emerald-500/25 text-3xl shadow-[0_0_35px_rgba(52,211,153,0.7)]">
                ✓
              </div>
              <div className="mt-3 font-mono text-xl font-black tracking-widest text-emerald-300 drop-shadow">
                {sabotageKind ? "SABOTAGE FIXED!" : "TASK COMPLETED!"}
              </div>
              <div className="mt-1 text-xs font-bold text-emerald-100/80">
                {sabotageKind ? "Starship systems back online" : "+1 Progress added to Task Bar"}
              </div>
            </div>
          )}

          {/* SABOTAGE: FIX LIGHTS (Tactile 5-breaker electrical box) */}
          {sabotageKind === "lights" && (
            <div className="space-y-4 text-center">
              <p className="text-xs text-slate-300">
                Flip all 5 circuit breakers <strong className="text-emerald-300">ON</strong> to
                restore ship lighting!
              </p>
              <div className="grid grid-cols-5 gap-2.5 rounded-2xl border border-white/10 bg-slate-950/80 p-3">
                {lightsSwitches.map((on, i) => (
                  <button
                    key={`sw-${i + 1}`}
                    type="button"
                    onClick={() => handleToggleLight(i)}
                    className={`flex h-28 cursor-pointer flex-col items-center justify-between rounded-2xl border-2 p-2.5 transition active:scale-95 ${
                      on
                        ? "border-emerald-400 bg-emerald-500/20 shadow-[0_0_22px_rgba(52,211,153,0.35)]"
                        : "border-slate-700 bg-slate-900"
                    }`}
                  >
                    <span
                      className={`h-3 w-3 rounded-full ${on ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-rose-500"}`}
                    />
                    <div className="flex h-10 w-6 items-center justify-center rounded-md bg-slate-800 p-0.5">
                      <div
                        className={`h-5 w-full rounded transition-transform ${
                          on ? "-translate-y-2 bg-emerald-400" : "translate-y-2 bg-slate-500"
                        }`}
                      />
                    </div>
                    <span className="font-mono text-[10px] font-black text-white">
                      {on ? "ON" : "OFF"}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* SABOTAGE: REACTOR MELTDOWN (Hold-or-Tap Biometric Palm Scanner) */}
          {sabotageKind === "reactor" && (
            <div className="space-y-4 text-center">
              <p className="text-xs text-rose-200">
                Hold (or tap) the biometric hand scanner to stabilize the Reactor Core!
              </p>
              <div className="h-3.5 w-full overflow-hidden rounded-full border border-rose-500/40 bg-slate-900">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <button
                type="button"
                onPointerDown={() => {
                  setScanning(true);
                  playTaskTone(muted, 310, 0.1, "sine", 0.08, 490);
                }}
                onClick={() => setScanning(true)}
                className={`relative mx-auto flex h-32 w-32 cursor-pointer flex-col items-center justify-center rounded-full border-4 text-4xl transition active:scale-95 ${
                  scanning
                    ? "animate-pulse border-emerald-400 bg-emerald-500/20 shadow-[0_0_40px_rgba(52,211,153,0.45)]"
                    : "border-cyan-400 bg-cyan-500/20 shadow-[0_0_30px_rgba(34,211,238,0.35)] hover:scale-105"
                }`}
              >
                <span>🖐️</span>
                <span className="mt-1 font-mono text-[10px] font-black text-cyan-200">
                  {scanning ? `${progress}%` : "HOLD PALM"}
                </span>
              </button>
            </div>
          )}

          {/* SABOTAGE: O2 EMERGENCY KEYPAD */}
          {sabotageKind === "o2" && (
            <div className="space-y-4 text-center">
              <div className="flex items-center justify-between rounded-2xl border border-amber-400/50 bg-amber-300/15 px-4 py-2.5 shadow-inner">
                <span className="text-xs font-black text-amber-200">📝 TODAY&apos;S CODE:</span>
                <span className="font-mono text-2xl font-black tracking-[0.25em] text-amber-300">
                  {o2Code}
                </span>
              </div>
              <div
                className={`rounded-xl border py-2.5 font-mono text-2xl font-black tracking-[0.35em] transition ${
                  o2Err
                    ? "border-rose-500 bg-rose-950/60 text-rose-300"
                    : "border-emerald-500/35 bg-slate-950 text-emerald-300"
                }`}
              >
                {o2Typed.padEnd(5, "_")}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "✓"].map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      if (k === "C") setO2Typed("");
                      else if (k === "✓") {
                        if (o2Typed === o2Code) finishTaskWithJuice();
                      } else {
                        handleO2Digit(k);
                      }
                    }}
                    className="h-12 cursor-pointer rounded-xl border border-slate-700 bg-slate-800/90 font-mono text-base font-black text-white transition hover:border-cyan-400 hover:bg-slate-700 active:scale-95"
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TASK: CLEAR ASTEROIDS (TWIN LASER CANNON TURRET ARCADE!) */}
          {!sabotageKind && task?.miniGame === "asteroids" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-emerald-300">🎯 Blast all incoming asteroids!</span>
                <span className="rounded-lg bg-emerald-500/20 px-2 py-0.5 font-mono text-emerald-300">
                  DESTROYED {asteroidsHit}/6
                </span>
              </div>
              <div className="relative h-64 w-full overflow-hidden rounded-2xl border-2 border-emerald-500/45 bg-[#03130f]">
                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.2),transparent_70%)]" />
                <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-emerald-500/25" />
                <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-emerald-500/25" />
                {/* Live Twin Laser Beam Tracer SVG */}
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  {lasers.map((l) => (
                    <g key={l.id}>
                      <line x1="12" y1="98" x2={l.x} y2={l.y} stroke="#34d399" strokeWidth="2.4" />
                      <line x1="88" y1="98" x2={l.x} y2={l.y} stroke="#34d399" strokeWidth="2.4" />
                      <circle
                        cx={l.x}
                        cy={l.y}
                        r="7"
                        fill="#fde04788"
                        stroke="#facc15"
                        strokeWidth="1.5"
                      />
                    </g>
                  ))}
                </svg>
                {asteroids.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => handleShootAsteroid(a)}
                    style={{
                      left: `${a.x}%`,
                      top: `${a.y}%`,
                      width: `${a.size}px`,
                      height: `${a.size}px`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 cursor-crosshair rounded-full border-2 border-amber-300 bg-gradient-to-br from-slate-500 to-slate-800 text-base shadow-[0_0_18px_rgba(251,191,36,0.45)] transition hover:scale-110 active:scale-75"
                  >
                    ☄️
                  </button>
                ))}
                {/* Twin bottom turret muzzles */}
                <div className="pointer-events-none absolute bottom-0 left-3 h-4 w-5 rounded-t-md border border-emerald-400/50 bg-slate-800" />
                <div className="pointer-events-none absolute bottom-0 right-3 h-4 w-5 rounded-t-md border border-emerald-400/50 bg-slate-800" />
              </div>
            </div>
          )}

          {/* TASK: PRIME SHIELDS (7-CELL HONEYCOMB HEXAGON MATRIX!) */}
          {!sabotageKind && task?.miniGame === "prime_shields" && (
            <div className="space-y-4 text-center">
              <p className="text-xs text-slate-300">
                Tap every <strong className="text-rose-400">RED</strong> hex emitter to prime all
                Starship Shields!
              </p>
              <div className="mx-auto flex max-w-[280px] flex-col items-center gap-2 py-2">
                {[
                  [0, 1],
                  [2, 3, 4],
                  [5, 6],
                ].map((row, rIdx) => (
                  <div key={`hr-${rIdx + 1}`} className="flex items-center justify-center gap-2.5">
                    {row.map((idx) => {
                      const primed = shieldCells[idx] ?? false;
                      return (
                        <button
                          key={`sh-${idx + 1}`}
                          type="button"
                          onClick={() => handlePrimeShield(idx)}
                          style={{
                            clipPath: "polygon(25% 5%, 75% 5%, 100% 50%, 75% 95%, 25% 95%, 0% 50%)",
                          }}
                          className={`flex h-16 w-[72px] cursor-pointer items-center justify-center font-mono text-xs font-black transition active:scale-90 ${
                            primed
                              ? "bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.6)]"
                              : "bg-gradient-to-br from-rose-500 to-rose-700 text-white hover:brightness-110"
                          }`}
                        >
                          {primed ? "🛡️" : "⚡"}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TASK: CLEAN O2 FILTER (SUCTION CHUTE + DRIFTING LEAVES!) */}
          {!sabotageKind && task?.miniGame === "o2_filter" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-emerald-300">
                  🍃 Tap leaves to vacuum them into the chute!
                </span>
                <span className="font-mono text-white">{6 - leavesLeft.length}/6</span>
              </div>
              <div className="relative h-56 w-full overflow-hidden rounded-2xl border-2 border-emerald-500/35 bg-gradient-to-r from-slate-950 via-[#0d241c] to-slate-900">
                {/* Glowing left intake suction chute */}
                <div className="pointer-events-none absolute inset-y-4 left-0 flex w-14 flex-col items-center justify-center rounded-r-2xl border-y-2 border-r-2 border-cyan-400/50 bg-cyan-950/50 font-mono text-[9px] font-black text-cyan-300">
                  <span>←</span>
                  <span>CHUTE</span>
                </div>
                {leavesLeft.map((lf) => (
                  <button
                    key={lf.id}
                    type="button"
                    onClick={() => handleVacuumLeaf(lf.id)}
                    style={{
                      left: `${lf.x}%`,
                      top: `${lf.y}%`,
                      transform: `translate(-50%, -50%) rotate(${lf.rot}deg)`,
                    }}
                    className="absolute cursor-pointer rounded-full border border-emerald-400/50 bg-emerald-500/20 p-2.5 text-2xl transition hover:scale-125 active:scale-50"
                  >
                    🍃
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TASK: WIRING (WITH REAL LIVE GLOWING SVG CABLES!) */}
          {!sabotageKind && task?.miniGame === "wiring" && (
            <div className="space-y-3">
              <p className="text-center text-xs text-slate-300">
                Select a wire on the left, then tap its matching color on the right (
                {connectedWires.length}/4).
              </p>
              <div
                className={`relative grid grid-cols-[110px_1fr_110px] items-center rounded-2xl border p-3 transition ${
                  wireError ? "border-rose-500 bg-rose-950/30" : "border-white/10 bg-slate-950/75"
                }`}
              >
                <div className="z-10 space-y-3">
                  {WIRE_COLORS.map((w) => {
                    const done = connectedWires.includes(w.id);
                    const picked = selectedWire === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        disabled={done}
                        onClick={() => {
                          setSelectedWire(w.id);
                          playTaskTone(muted, 440, 0.05, "sine", 0.07);
                        }}
                        className={`flex h-10 w-full cursor-pointer items-center justify-between rounded-xl border-2 px-3 text-xs font-black text-slate-950 transition ${w.cls} ${
                          done ? "opacity-60" : picked ? "scale-105 ring-4 ring-white" : ""
                        }`}
                      >
                        <span>{w.label}</span>
                        <span>{done ? "✓" : "●"}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Live Glowing SVG Cable Bridge */}
                <svg
                  className="pointer-events-none h-[196px] w-full"
                  viewBox="0 0 100 196"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  {connectedWires.map((cid) => {
                    const leftIdx = WIRE_COLORS.findIndex((w) => w.id === cid);
                    const rightIdx = rightOrder.findIndex((w) => w.id === cid);
                    const wireDef = WIRE_COLORS[leftIdx];
                    if (leftIdx === -1 || rightIdx === -1 || !wireDef) return null;
                    const y1 = 20 + leftIdx * 52;
                    const y2 = 20 + rightIdx * 52;
                    return (
                      <g key={cid}>
                        <path
                          d={`M 0 ${y1} C 42 ${y1}, 58 ${y2}, 100 ${y2}`}
                          fill="none"
                          stroke={wireDef.stroke}
                          strokeWidth="9"
                          strokeLinecap="round"
                          opacity="0.35"
                        />
                        <path
                          d={`M 0 ${y1} C 42 ${y1}, 58 ${y2}, 100 ${y2}`}
                          fill="none"
                          stroke={wireDef.stroke}
                          strokeWidth="4.5"
                          strokeLinecap="round"
                        />
                      </g>
                    );
                  })}
                </svg>

                <div className="z-10 space-y-3">
                  {rightOrder.map((w) => {
                    const done = connectedWires.includes(w.id);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        disabled={done}
                        onClick={() => handleConnectWire(w.id)}
                        className={`flex h-10 w-full cursor-pointer items-center justify-between rounded-xl border-2 px-3 text-xs font-black text-slate-950 transition ${w.cls} ${
                          done ? "opacity-60" : "hover:scale-105"
                        }`}
                      >
                        <span>{done ? "✓" : "●"}</span>
                        <span>{w.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TASK: MANIFOLDS 1..9 */}
          {!sabotageKind && task?.miniGame === "manifolds" && (
            <div className="space-y-3 text-center">
              <p className="text-xs text-slate-300">
                Tap numbers <strong className="text-cyan-300">1 → 9</strong> in order! Next:{" "}
                <strong className="text-amber-300">{Math.min(9, nextNum)}</strong>
              </p>
              <div
                className={`grid grid-cols-3 gap-2 rounded-2xl border p-2.5 transition ${
                  manifoldFlashErr
                    ? "border-rose-500 bg-rose-950/40"
                    : "border-cyan-500/25 bg-slate-950/75"
                }`}
              >
                {shuffledNums.map((n) => {
                  const done = n < nextNum;
                  return (
                    <button
                      key={n}
                      type="button"
                      disabled={done}
                      onClick={() => handleManifoldTap(n)}
                      className={`h-14 cursor-pointer rounded-2xl border-2 font-mono text-xl font-black transition active:scale-95 ${
                        done
                          ? "border-emerald-400/60 bg-emerald-500/25 text-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.3)]"
                          : "border-cyan-500/40 bg-slate-800/90 text-white hover:border-cyan-300 hover:bg-slate-700"
                      }`}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TASK: REAL DRAGGABLE ADMIN CARD SWIPE! */}
          {!sabotageKind && task?.miniGame === "card_swipe" && (
            <div className="space-y-4 text-center">
              <div className="rounded-xl border border-emerald-500/35 bg-slate-950 px-3 py-2 font-mono text-xs font-black text-emerald-300">
                {swipeStatus}
              </div>

              {/* Card Reader Slot */}
              <div
                ref={swipeTrackRef}
                onPointerDown={handleCardPointerDown}
                onPointerMove={handleCardPointerMove}
                onPointerUp={handleCardPointerUp}
                onPointerCancel={handleCardPointerUp}
                className="relative mx-auto flex h-28 w-full touch-none select-none items-center rounded-2xl border-2 border-slate-600 bg-gradient-to-b from-slate-800 via-slate-950 to-slate-900 px-3 shadow-inner"
              >
                {/* Magnetic stripe track line */}
                <div className="pointer-events-none absolute inset-x-4 top-1/2 h-2 -translate-y-1/2 rounded-full bg-slate-800 ring-1 ring-white/10" />
                <div className="pointer-events-none absolute right-3 top-2 flex gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                </div>

                {/* Draggable Crew Keycard */}
                <div
                  style={{ left: `calc(${swipePos * 0.72}% + 8px)` }}
                  className="absolute flex h-20 w-32 cursor-grab items-center justify-between rounded-xl border-2 border-emerald-300 bg-gradient-to-br from-emerald-800 via-teal-900 to-slate-900 px-3 shadow-xl active:cursor-grabbing"
                >
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-slate-950"
                    style={{ backgroundColor: playerColorHex }}
                  >
                    <span className="h-2.5 w-4 translate-x-0.5 rounded-full bg-sky-200" />
                  </span>
                  <div className="text-left">
                    <div className="font-mono text-[9px] font-black text-emerald-200">ID CARD</div>
                    <div className="max-w-[64px] truncate text-[9px] text-white">{playerName}</div>
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                Hold &amp; drag your Crew ID smoothly from left to right!
              </p>
            </div>
          )}

          {/* TASK: REAL TIMING-RING CALIBRATE DISTRIBUTOR! */}
          {!sabotageKind && task?.miniGame === "calibrate" && (
            <div className="space-y-4 text-center">
              <div className="rounded-xl border border-amber-400/35 bg-slate-950 px-3 py-1.5 font-mono text-[11px] font-black text-amber-300">
                {calStatus}
              </div>

              <div className="flex items-center justify-center gap-4 py-1">
                {[0, 1, 2].map((idx) => {
                  const locked = idx < calibrations;
                  const active = idx === calibrations;
                  return (
                    <div
                      key={idx}
                      className={`relative flex h-24 w-24 items-center justify-center rounded-full border-4 transition ${
                        locked
                          ? "border-emerald-400 bg-emerald-500/20 shadow-[0_0_20px_rgba(52,211,153,0.4)]"
                          : active
                            ? "border-cyan-400/70 bg-slate-900 shadow-[0_0_20px_rgba(34,211,238,0.25)]"
                            : "border-slate-700 bg-slate-950 opacity-50"
                      }`}
                    >
                      {/* Right-hand green target notch */}
                      <div className="absolute -right-2 h-6 w-3 rounded-r-md bg-emerald-400 shadow-[0_0_10px_#34d399]" />

                      {/* Spinning indicator needle */}
                      {active && (
                        <div
                          className="absolute inset-0 flex items-center justify-end pr-1"
                          style={{ transform: `rotate(${spinAngle}deg)` }}
                        >
                          <div className="h-2.5 w-8 rounded-full bg-amber-300 shadow-[0_0_12px_#fde047]" />
                        </div>
                      )}
                      <span className="font-mono text-sm font-black text-white">
                        {locked ? "✓" : `⚡${idx + 1}`}
                      </span>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleCalibrateLock}
                className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-300 py-3 font-mono text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110 active:scale-95"
              >
                ⚡ LOCK DISTRIBUTOR ({calibrations}/3)
              </button>
            </div>
          )}

          {/* TASK: HOLOGRAPHIC MEDBAY SCAN */}
          {!sabotageKind && task?.miniGame === "medbay_scan" && (
            <div className="space-y-4 text-center">
              <div className="relative mx-auto flex h-44 w-full items-center justify-around overflow-hidden rounded-2xl border-2 border-cyan-400/40 bg-[#041820] px-4">
                {/* Sweeping Holographic Laser Beam */}
                {scanning && (
                  <div
                    className="pointer-events-none absolute inset-x-0 h-1.5 bg-cyan-300 shadow-[0_0_20px_#22d3ee]"
                    style={{ top: `${12 + ((progress * 2.5) % 76)}%` }}
                  />
                )}
                {/* Crewmate Bean Hologram */}
                <div className="relative flex h-24 w-20 flex-col items-center justify-center">
                  <div
                    className="relative flex h-20 w-16 items-center justify-center rounded-2xl border-2 border-cyan-300/70 shadow-[0_0_25px_rgba(34,211,238,0.35)]"
                    style={{ backgroundColor: playerColorHex }}
                  >
                    <div className="h-5 w-10 translate-x-2 rounded-full border border-slate-950 bg-sky-200" />
                  </div>
                </div>
                <div className="space-y-1 text-left font-mono text-[11px]">
                  <div className="font-black text-cyan-300">BIOMETRIC SCAN</div>
                  <div className="text-slate-200">ID: {playerName}</div>
                  <div className="text-emerald-300">BLOOD: O-POSITIVE</div>
                  <div className="text-slate-300">HEIGHT: 3&apos;6&quot; • 92 LB</div>
                  <div className="text-amber-300">
                    STATUS: {scanning ? `${progress}% SCANNING` : "STANDBY"}
                  </div>
                </div>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full border border-cyan-500/40 bg-slate-900">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <button
                type="button"
                disabled={scanning}
                onClick={() => setScanning(true)}
                className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 py-3 font-mono text-xs font-black uppercase text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-65"
              >
                {scanning ? `SCANNING... ${progress}%` : "🧬 START MEDBAY SCAN"}
              </button>
            </div>
          )}

          {/* TASK: ANIMATED PACKET DOWNLOAD / UPLOAD */}
          {!sabotageKind && task?.miniGame === "download" && (
            <div className="space-y-4 text-center">
              <div className="relative flex items-center justify-between rounded-2xl border border-cyan-500/35 bg-slate-950/85 px-6 py-6">
                <div className="flex flex-col items-center gap-1">
                  <span className="text-3xl">📁</span>
                  <span className="font-mono text-[10px] font-black text-cyan-300">LOCAL</span>
                </div>
                <div className="relative mx-4 h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                  {scanning && (
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-emerald-300 to-cyan-400 transition-all"
                      style={{ width: `${progress}%` }}
                    />
                  )}
                </div>
                <div className="flex flex-col items-center gap-1">
                  <span className="text-3xl">🛰️</span>
                  <span className="font-mono text-[10px] font-black text-emerald-300">HQ</span>
                </div>
              </div>
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-300">
                <span>{scanning ? "Transferring encrypted packets..." : "Ready to transmit"}</span>
                <span className="font-black text-cyan-300">{progress}%</span>
              </div>
              <button
                type="button"
                disabled={scanning}
                onClick={() => setScanning(true)}
                className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 py-3 font-mono text-xs font-black uppercase text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-65"
              >
                {scanning ? `UPLOADING ${progress}%...` : "📡 BEGIN DATA TRANSFER"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import type { SabotageKind, TaskStationDef } from "@casino/game-impostor/map";
import { useEffect, useState } from "react";

interface ImpostorTaskModalProps {
  task: TaskStationDef | null;
  sabotageKind: SabotageKind | null;
  onComplete: () => void;
  onClose: () => void;
}

const WIRE_COLORS = [
  { id: "red", label: "RED", cls: "bg-rose-500 border-rose-300" },
  { id: "blue", label: "BLUE", cls: "bg-sky-500 border-sky-300" },
  { id: "yellow", label: "GOLD", cls: "bg-amber-400 border-amber-200" },
  { id: "pink", label: "PINK", cls: "bg-fuchsia-500 border-fuchsia-300" },
] as const;

interface AsteroidTarget {
  readonly id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
}

export function ImpostorTaskModal({
  task,
  sabotageKind,
  onComplete,
  onClose,
}: ImpostorTaskModalProps) {
  const taskId = task?.id ?? null;

  // Wiring
  const [selectedWire, setSelectedWire] = useState<string | null>(null);
  const [connectedWires, setConnectedWires] = useState<string[]>([]);
  const [rightOrder, setRightOrder] = useState<Array<(typeof WIRE_COLORS)[number]>>([
    ...WIRE_COLORS,
  ]);

  // Manifolds 1..9
  const [nextNum, setNextNum] = useState(1);
  const [shuffledNums, setShuffledNums] = useState<number[]>([1, 2, 3, 4, 5, 6, 7, 8, 9]);

  // Timed scan / download / card swipe / calibrate / lights / o2 keypad / asteroids / shields / leaves
  const [progress, setProgress] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [swipes, setSwipes] = useState(0);
  const [calibrations, setCalibrations] = useState(0);
  const [lightsSwitches, setLightsSwitches] = useState<boolean[]>([
    false,
    true,
    false,
    false,
    true,
  ]);
  const [o2Code, setO2Code] = useState("48219");
  const [o2Typed, setO2Typed] = useState("");
  const [asteroids, setAsteroids] = useState<AsteroidTarget[]>([]);
  const [asteroidsHit, setAsteroidsHit] = useState(0);
  const [shieldCells, setShieldCells] = useState<boolean[]>([
    false,
    true,
    false,
    false,
    true,
    false,
    false,
  ]);
  const [leavesLeft, setLeavesLeft] = useState<Array<{ id: number; x: number; y: number }>>([]);

  useEffect(() => {
    if (!taskId && !sabotageKind) return;
    setSelectedWire(null);
    setConnectedWires([]);
    setRightOrder([...WIRE_COLORS].sort(() => Math.random() - 0.5));
    setNextNum(1);
    setShuffledNums([1, 2, 3, 4, 5, 6, 7, 8, 9].sort(() => Math.random() - 0.5));
    setProgress(0);
    setScanning(false);
    setSwipes(0);
    setCalibrations(0);
    setLightsSwitches([false, Math.random() < 0.4, false, Math.random() < 0.4, false]);
    setO2Code(String(10000 + Math.floor(Math.random() * 89999)));
    setO2Typed("");
    setAsteroidsHit(0);
    setAsteroids(
      Array.from({ length: 6 }, (_, i) => ({
        id: i + 1,
        x: 15 + Math.random() * 70,
        y: 15 + Math.random() * 70,
        dx: (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random() * 1.1),
        dy: (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 1.0),
        size: 32 + Math.floor(Math.random() * 12),
      })),
    );
    setShieldCells([false, Math.random() < 0.5, false, false, Math.random() < 0.5, false, false]);
    setLeavesLeft(
      Array.from({ length: 6 }, (_, i) => ({
        id: i + 1,
        x: 14 + Math.random() * 70,
        y: 16 + Math.random() * 68,
      })),
    );
  }, [taskId, sabotageKind]);

  // Animated progress for medbay_scan, download, and reactor hold
  useEffect(() => {
    if (!scanning) return;
    const id = window.setInterval(() => {
      setProgress((p) => {
        const next = Math.min(100, p + 6);
        if (next >= 100) {
          window.clearInterval(id);
          window.setTimeout(() => onComplete(), 160);
        }
        return next;
      });
    }, 105);
    return () => window.clearInterval(id);
  }, [scanning, onComplete]);

  // Animate moving asteroids for Weapons task
  const isAsteroids = !sabotageKind && task?.miniGame === "asteroids";
  useEffect(() => {
    if (!isAsteroids) return;
    const id = window.setInterval(() => {
      setAsteroids((prev) =>
        prev.map((a) => {
          let nx = a.x + a.dx * 2.2;
          let ny = a.y + a.dy * 2.2;
          let ndx = a.dx;
          let ndy = a.dy;
          if (nx < 8 || nx > 88) {
            ndx = -ndx;
            nx = Math.max(8, Math.min(88, nx));
          }
          if (ny < 10 || ny > 86) {
            ndy = -ndy;
            ny = Math.max(10, Math.min(86, ny));
          }
          return { ...a, x: nx, y: ny, dx: ndx, dy: ndy };
        }),
      );
    }, 50);
    return () => window.clearInterval(id);
  }, [isAsteroids]);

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
    if (!selectedWire || connectedWires.includes(rightId)) return;
    if (selectedWire === rightId) {
      const next = [...connectedWires, rightId];
      setConnectedWires(next);
      setSelectedWire(null);
      if (next.length >= WIRE_COLORS.length) {
        window.setTimeout(() => onComplete(), 200);
      }
    } else {
      setSelectedWire(null);
    }
  };

  const handleManifoldTap = (n: number) => {
    if (n === nextNum) {
      if (n === 9) {
        setNextNum(10);
        window.setTimeout(() => onComplete(), 160);
      } else {
        setNextNum(n + 1);
      }
    } else {
      setNextNum(1);
    }
  };

  const handleToggleLight = (idx: number) => {
    setLightsSwitches((prev) => {
      const next = [...prev];
      next[idx] = !next[idx];
      if (next.every(Boolean)) {
        window.setTimeout(() => onComplete(), 180);
      }
      return next;
    });
  };

  const handleO2Digit = (d: string) => {
    const next = (o2Typed + d).slice(0, 5);
    setO2Typed(next);
    if (next === o2Code) {
      window.setTimeout(() => onComplete(), 180);
    } else if (next.length === 5) {
      window.setTimeout(() => setO2Typed(""), 300);
    }
  };

  const handleShootAsteroid = (aid: number) => {
    setAsteroids((prev) => prev.filter((a) => a.id !== aid));
    setAsteroidsHit((c) => {
      const next = c + 1;
      if (next >= 6) {
        window.setTimeout(() => onComplete(), 180);
      }
      return next;
    });
  };

  const handlePrimeShield = (idx: number) => {
    setShieldCells((prev) => {
      const next = [...prev];
      next[idx] = true;
      if (next.every(Boolean)) {
        window.setTimeout(() => onComplete(), 180);
      }
      return next;
    });
  };

  const handleVacuumLeaf = (lid: number) => {
    setLeavesLeft((prev) => {
      const next = prev.filter((l) => l.id !== lid);
      if (next.length === 0) {
        window.setTimeout(() => onComplete(), 180);
      }
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-cyan-400/45 bg-gradient-to-b from-[#0f1930] to-[#090f1f] shadow-[0_0_60px_rgba(6,182,212,0.22)]">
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

        <div className="p-5">
          {/* SABOTAGE: FIX LIGHTS (5 switches) */}
          {sabotageKind === "lights" && (
            <div className="space-y-4 text-center">
              <p className="text-xs text-slate-300">
                Flip all 5 circuit breakers <strong className="text-emerald-300">ON</strong> to
                restore ship lighting!
              </p>
              <div className="grid grid-cols-5 gap-2.5">
                {lightsSwitches.map((on, i) => (
                  <button
                    key={`sw-${i + 1}`}
                    type="button"
                    onClick={() => handleToggleLight(i)}
                    className={`flex h-24 cursor-pointer flex-col items-center justify-between rounded-2xl border-2 p-2.5 transition active:scale-95 ${
                      on
                        ? "border-emerald-400 bg-emerald-500/25 shadow-[0_0_20px_rgba(52,211,153,0.3)]"
                        : "border-slate-700 bg-slate-900"
                    }`}
                  >
                    <span
                      className={`h-3 w-3 rounded-full ${on ? "bg-emerald-400 shadow" : "bg-rose-500"}`}
                    />
                    <span className="font-mono text-[10px] font-black text-white">
                      {on ? "ON" : "OFF"}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* SABOTAGE: REACTOR MELTDOWN */}
          {sabotageKind === "reactor" && (
            <div className="space-y-4 text-center">
              <p className="text-xs text-rose-200">
                Hold the palm scanner to stabilize the fusion reactor before meltdown!
              </p>
              <div className="h-3.5 w-full overflow-hidden rounded-full border border-rose-500/40 bg-slate-900">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <button
                type="button"
                onClick={() => setScanning(true)}
                disabled={scanning}
                className="mx-auto flex h-28 w-28 cursor-pointer flex-col items-center justify-center rounded-full border-4 border-cyan-400 bg-cyan-500/20 text-3xl shadow-[0_0_30px_rgba(34,211,238,0.35)] transition hover:scale-105 active:scale-95 disabled:opacity-75"
              >
                <span>🖐️</span>
                <span className="mt-1 font-mono text-[10px] font-black text-cyan-200">
                  {scanning ? `${progress}%` : "STABILIZE"}
                </span>
              </button>
            </div>
          )}

          {/* SABOTAGE: O2 EMERGENCY KEYPAD */}
          {sabotageKind === "o2" && (
            <div className="space-y-4 text-center">
              <div className="flex items-center justify-between rounded-2xl border border-amber-400/40 bg-amber-950/35 px-4 py-2.5">
                <span className="text-xs font-bold text-amber-200">TODAY&apos;S CODE:</span>
                <span className="font-mono text-xl font-black tracking-[0.25em] text-amber-300">
                  {o2Code}
                </span>
              </div>
              <div className="rounded-xl border border-emerald-500/30 bg-slate-950 py-2.5 font-mono text-2xl font-black tracking-[0.35em] text-emerald-300">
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
                        if (o2Typed === o2Code) onComplete();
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

          {/* TASK: CLEAR ASTEROIDS (WEAPONS ARCADE SHOOTER!) */}
          {!sabotageKind && task?.miniGame === "asteroids" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-rose-300">🎯 Tap all incoming asteroids to blast them!</span>
                <span className="font-mono text-emerald-300">{asteroidsHit}/6</span>
              </div>
              <div className="relative h-60 w-full overflow-hidden rounded-2xl border-2 border-emerald-500/40 bg-[#041410]">
                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.16),transparent_70%)]" />
                <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-emerald-500/25" />
                <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-emerald-500/25" />
                {asteroids.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => handleShootAsteroid(a.id)}
                    style={{
                      left: `${a.x}%`,
                      top: `${a.y}%`,
                      width: `${a.size}px`,
                      height: `${a.size}px`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 cursor-crosshair rounded-full border-2 border-amber-300 bg-gradient-to-br from-slate-500 to-slate-800 text-sm shadow-[0_0_15px_rgba(251,191,36,0.45)] transition hover:scale-110 active:scale-75"
                  >
                    ☄️
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TASK: PRIME SHIELDS (HEXAGONAL MATRIX!) */}
          {!sabotageKind && task?.miniGame === "prime_shields" && (
            <div className="space-y-4 text-center">
              <p className="text-xs text-slate-300">
                Tap every <strong className="text-rose-400">RED</strong> emitter cell to prime all
                Starship Shields!
              </p>
              <div className="grid grid-cols-4 gap-2.5">
                {shieldCells.map((primed, idx) => (
                  <button
                    key={`sh-${idx + 1}`}
                    type="button"
                    onClick={() => handlePrimeShield(idx)}
                    className={`flex h-16 cursor-pointer items-center justify-center rounded-2xl border-2 font-mono text-xs font-black transition active:scale-95 ${
                      primed
                        ? "border-amber-300 bg-amber-400/25 text-amber-200 shadow-[0_0_18px_rgba(251,191,36,0.35)]"
                        : "border-rose-400 bg-rose-500/30 text-white hover:bg-rose-500/50"
                    }`}
                  >
                    {primed ? "🛡️ ON" : "⚡ OFF"}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TASK: CLEAN O2 FILTER (VACUUM LEAVES!) */}
          {!sabotageKind && task?.miniGame === "o2_filter" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-emerald-300">
                  🍃 Tap all clogged leaves to clear O2 vent!
                </span>
                <span className="font-mono text-white">{6 - leavesLeft.length}/6</span>
              </div>
              <div className="relative h-56 w-full overflow-hidden rounded-2xl border-2 border-emerald-500/35 bg-gradient-to-r from-slate-950 via-[#0d241c] to-slate-900">
                {leavesLeft.map((lf) => (
                  <button
                    key={lf.id}
                    type="button"
                    onClick={() => handleVacuumLeaf(lf.id)}
                    style={{ left: `${lf.x}%`, top: `${lf.y}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full border border-emerald-400/50 bg-emerald-500/25 p-2.5 text-xl transition hover:scale-125 active:scale-50"
                  >
                    🍃
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TASK: WIRING */}
          {!sabotageKind && task?.miniGame === "wiring" && (
            <div className="space-y-4">
              <p className="text-center text-xs text-slate-300">
                Match each wire color on the left to its matching terminal on the right (
                {connectedWires.length}/4).
              </p>
              <div className="grid grid-cols-2 gap-8">
                <div className="space-y-2.5">
                  {WIRE_COLORS.map((w) => {
                    const done = connectedWires.includes(w.id);
                    const picked = selectedWire === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        disabled={done}
                        onClick={() => setSelectedWire(w.id)}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-xl border-2 px-3 py-2.5 text-xs font-black text-slate-950 transition ${w.cls} ${
                          done ? "opacity-35" : picked ? "scale-105 ring-4 ring-white" : ""
                        }`}
                      >
                        <span>{w.label}</span>
                        <span>{done ? "✓" : "●"}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="space-y-2.5">
                  {rightOrder.map((w) => {
                    const done = connectedWires.includes(w.id);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        disabled={done}
                        onClick={() => handleConnectWire(w.id)}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-xl border-2 px-3 py-2.5 text-xs font-black text-slate-950 transition ${w.cls} ${
                          done ? "opacity-35" : "hover:scale-105"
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
              <div className="grid grid-cols-3 gap-2">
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
                          ? "border-emerald-400/50 bg-emerald-500/25 text-emerald-300"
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

          {/* TASK: CARD SWIPE */}
          {!sabotageKind && task?.miniGame === "card_swipe" && (
            <div className="space-y-4 text-center">
              <p className="text-xs text-slate-300">
                Swipe your Starship Admin Keycard 3 times ({swipes}/3)
              </p>
              <div className="mx-auto flex h-24 w-64 items-center justify-between rounded-2xl border-2 border-emerald-400/50 bg-gradient-to-r from-emerald-950 to-slate-900 px-4">
                <span className="text-2xl">🪪</span>
                <div className="text-left">
                  <div className="font-mono text-xs font-black text-emerald-300">CREW ID CARD</div>
                  <div className="text-[10px] text-slate-400">CLEARANCE LEVEL 5</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = swipes + 1;
                  setSwipes(next);
                  if (next >= 3) window.setTimeout(() => onComplete(), 160);
                }}
                className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 py-3 font-mono text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110 active:scale-95"
              >
                Swipe Card ({swipes}/3) →
              </button>
            </div>
          )}

          {/* TASK: CALIBRATE */}
          {!sabotageKind && task?.miniGame === "calibrate" && (
            <div className="space-y-4 text-center">
              <p className="text-xs text-slate-300">
                Lock all 3 power distributors ({calibrations}/3)
              </p>
              <div className="flex justify-center gap-3">
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className={`flex h-16 w-16 items-center justify-center rounded-full border-4 font-mono text-lg font-black ${
                      idx < calibrations
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                        : "border-amber-400/60 bg-slate-900 text-amber-300 animate-pulse"
                    }`}
                  >
                    {idx < calibrations ? "✓" : `⚡${idx + 1}`}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = calibrations + 1;
                  setCalibrations(next);
                  if (next >= 3) window.setTimeout(() => onComplete(), 160);
                }}
                className="w-full cursor-pointer rounded-2xl bg-amber-400 py-3 font-mono text-xs font-black uppercase text-slate-950 hover:bg-amber-300 active:scale-95"
              >
                LOCK NODE ({calibrations}/3)
              </button>
            </div>
          )}

          {/* TASK: MEDBAY SCAN / DOWNLOAD */}
          {!sabotageKind && (task?.miniGame === "medbay_scan" || task?.miniGame === "download") && (
            <div className="space-y-4 text-center">
              <div className="text-4xl">{task.miniGame === "medbay_scan" ? "🧬" : "📡"}</div>
              <p className="text-xs text-slate-300">
                {task.miniGame === "medbay_scan"
                  ? "Run full biometric MedBay Scan to prove your innocence!"
                  : "Transferring encrypted Starship logs to HQ..."}
              </p>
              <div className="h-3.5 w-full overflow-hidden rounded-full border border-cyan-500/40 bg-slate-900">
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
                {scanning
                  ? `${progress}% COMPLETE...`
                  : task.miniGame === "medbay_scan"
                    ? "START MEDBAY SCAN"
                    : "BEGIN DOWNLOAD"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

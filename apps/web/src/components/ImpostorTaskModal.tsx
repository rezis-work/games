"use client";

import type { TaskStationDef } from "@casino/game-impostor/map";
import { useEffect, useState } from "react";

interface ImpostorTaskModalProps {
  task: TaskStationDef | null;
  sabotageKind: "lights" | "reactor" | null;
  onComplete: () => void;
  onClose: () => void;
}

const WIRE_COLORS = [
  { id: "red", label: "RED", cls: "bg-rose-500 border-rose-300" },
  { id: "blue", label: "BLUE", cls: "bg-sky-500 border-sky-300" },
  { id: "yellow", label: "GOLD", cls: "bg-amber-400 border-amber-200" },
  { id: "pink", label: "PINK", cls: "bg-fuchsia-500 border-fuchsia-300" },
] as const;

export function ImpostorTaskModal({
  task,
  sabotageKind,
  onComplete,
  onClose,
}: ImpostorTaskModalProps) {
  const taskId = task?.id ?? null;

  // Wiring state
  const [selectedWire, setSelectedWire] = useState<string | null>(null);
  const [connectedWires, setConnectedWires] = useState<string[]>([]);
  const [rightOrder, setRightOrder] = useState<Array<(typeof WIRE_COLORS)[number]>>([
    ...WIRE_COLORS,
  ]);

  // Manifolds 1..9 state
  const [nextNum, setNextNum] = useState(1);
  const [shuffledNums, setShuffledNums] = useState<number[]>([1, 2, 3, 4, 5, 6, 7, 8, 9]);

  // Timed scan / download / card swipe / calibrate / reactor state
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

  // Reset state whenever modal opens for a new task/sabotage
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
    }, 100);
    return () => window.clearInterval(id);
  }, [scanning, onComplete]);

  if (!task && !sabotageKind) return null;

  const title = sabotageKind
    ? sabotageKind === "lights"
      ? "⚡ FIX ELECTRICAL LIGHTS"
      : "☢️ STABILIZE REACTOR CORE"
    : `🔧 ${task!.title}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      role="presentation"
    >
      <section
        className="w-full max-w-md space-y-4 rounded-3xl border border-cyan-400/50 bg-[#0d1426] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        aria-label={title}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h3 className="text-sm font-black uppercase tracking-wider text-cyan-300">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-xs font-black text-slate-300 hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* SABOTAGE: FIX LIGHTS (5 Switches) */}
        {sabotageKind === "lights" && (
          <div className="space-y-4">
            <p className="text-xs text-slate-300">
              Flip all 5 electrical breakers ON (green) to restore Starship lighting!
            </p>
            <div className="grid grid-cols-5 gap-2">
              {lightsSwitches.map((on, idx) => (
                <button
                  // biome-ignore lint/suspicious/noArrayIndexKey: fixed 5 breaker slots
                  key={idx}
                  type="button"
                  onClick={() => {
                    const next = lightsSwitches.map((v, i) => (i === idx ? !v : v));
                    setLightsSwitches(next);
                    if (next.every(Boolean)) {
                      window.setTimeout(() => onComplete(), 160);
                    }
                  }}
                  className={`flex h-24 cursor-pointer flex-col items-center justify-between rounded-2xl border p-2.5 transition active:scale-95 ${
                    on
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                      : "border-slate-700 bg-slate-900 text-slate-400"
                  }`}
                >
                  <span
                    className={`h-3 w-3 rounded-full ${on ? "bg-emerald-400 shadow-[0_0_10px_#34d399]" : "bg-rose-500/60"}`}
                  />
                  <span className="font-mono text-xs font-black">{on ? "ON" : "OFF"}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* SABOTAGE: STABILIZE REACTOR */}
        {sabotageKind === "reactor" && (
          <div className="space-y-4 text-center">
            <p className="text-xs text-rose-200">
              Press and stabilize the biometric reactor scanner before meltdown!
            </p>
            <button
              type="button"
              onClick={() => setScanning(true)}
              className={`mx-auto flex h-32 w-32 cursor-pointer flex-col items-center justify-center rounded-full border-4 transition active:scale-95 ${
                scanning
                  ? "animate-pulse border-emerald-400 bg-emerald-500/25 text-emerald-200"
                  : "border-rose-400 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
              }`}
            >
              <span className="text-4xl">🖐️</span>
              <span className="mt-1 font-mono text-xs font-black">
                {scanning ? `${progress}%` : "STABILIZE"}
              </span>
            </button>
            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-rose-500 to-emerald-400 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {/* TASK: FIX WIRING */}
        {task?.miniGame === "wiring" && (
          <div className="space-y-3">
            <p className="text-xs text-slate-300">
              Tap a wire on the left, then tap the matching color on the right (
              {connectedWires.length}/4).
            </p>
            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-2.5">
                {WIRE_COLORS.map((w) => {
                  const done = connectedWires.includes(w.id);
                  const active = selectedWire === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      disabled={done}
                      onClick={() => setSelectedWire(w.id)}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-black text-white transition disabled:opacity-45 ${
                        w.cls
                      } ${active ? "ring-2 ring-white scale-[1.03]" : ""}`}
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
                      onClick={() => {
                        if (selectedWire === w.id) {
                          const next = [...connectedWires, w.id];
                          setConnectedWires(next);
                          setSelectedWire(null);
                          if (next.length >= 4) {
                            window.setTimeout(() => onComplete(), 180);
                          }
                        } else {
                          setSelectedWire(null);
                        }
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-black text-white transition disabled:opacity-45 ${w.cls}`}
                    >
                      <span>{done ? "✓" : "○"}</span>
                      <span>{w.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TASK: UNLOCK MANIFOLDS (1 to 9) */}
        {task?.miniGame === "manifolds" && (
          <div className="space-y-3">
            <p className="text-xs text-slate-300">
              Tap numbers <strong className="text-amber-300">1 → 9</strong> in order! Next:{" "}
              <span className="font-mono font-black text-emerald-300">{nextNum}</span>
            </p>
            <div className="grid grid-cols-3 gap-2">
              {shuffledNums.map((n) => {
                const done = n < nextNum;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={done}
                    onClick={() => {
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
                    }}
                    className={`cursor-pointer rounded-xl border py-4 font-mono text-xl font-black transition active:scale-95 ${
                      done
                        ? "border-emerald-400/50 bg-emerald-500/25 text-emerald-300"
                        : "border-slate-700 bg-slate-900 text-white hover:border-cyan-400"
                    }`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TASK: ADMIN CARD SWIPE */}
        {task?.miniGame === "card_swipe" && (
          <div className="space-y-4 text-center">
            <p className="text-xs text-slate-300">
              Tap the Admin Keycard reader cleanly 3 times to authenticate!
            </p>
            <div className="rounded-2xl border border-emerald-400/40 bg-emerald-950/30 p-4">
              <div className="font-mono text-xs font-black text-emerald-300">
                SWIPE PROGRESS: {swipes} / 3
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = swipes + 1;
                  setSwipes(next);
                  if (next >= 3) {
                    window.setTimeout(() => onComplete(), 160);
                  }
                }}
                className="mt-3 w-full cursor-pointer rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 py-3.5 text-sm font-black text-slate-950 shadow-lg active:scale-[0.98]"
              >
                🪪 SWIPE KEYCARD →
              </button>
            </div>
          </div>
        )}

        {/* TASK: CALIBRATE DISTRIBUTOR / ENGINE */}
        {task?.miniGame === "calibrate" && (
          <div className="space-y-4 text-center">
            <p className="text-xs text-slate-300">
              Lock in all 3 power relays to calibrate the engine ({calibrations}/3).
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              {[0, 1, 2].map((idx) => {
                const locked = idx < calibrations;
                const active = idx === calibrations;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!active}
                    onClick={() => {
                      const next = calibrations + 1;
                      setCalibrations(next);
                      if (next >= 3) {
                        window.setTimeout(() => onComplete(), 160);
                      }
                    }}
                    className={`cursor-pointer rounded-2xl border py-6 font-mono text-sm font-black transition active:scale-95 ${
                      locked
                        ? "border-emerald-400 bg-emerald-500/25 text-emerald-300"
                        : active
                          ? "animate-pulse border-amber-400 bg-amber-500/20 text-amber-200"
                          : "border-slate-800 bg-slate-900 text-slate-600"
                    }`}
                  >
                    {locked ? "✓ LOCKED" : `LOCK #${idx + 1}`}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TASK: MEDBAY SCAN OR DOWNLOAD DATA */}
        {(task?.miniGame === "medbay_scan" || task?.miniGame === "download") && (
          <div className="space-y-4 text-center">
            <p className="text-xs text-slate-300">
              {task.miniGame === "medbay_scan"
                ? "Run full Starship biometric MedBay scan."
                : "Transfer encrypted Starship flight telemetry."}
            </p>
            <div className="h-4 w-full overflow-hidden rounded-full border border-cyan-500/30 bg-slate-900">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="font-mono text-sm font-black text-cyan-300">{progress}%</div>
            {!scanning && (
              <button
                type="button"
                onClick={() => setScanning(true)}
                className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 py-3 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110"
              >
                {task.miniGame === "medbay_scan" ? "🧬 START MEDBAY SCAN" : "📡 START DOWNLOAD"}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

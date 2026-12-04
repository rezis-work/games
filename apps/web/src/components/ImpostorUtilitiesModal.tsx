"use client";

import {
  BEAN_COLOR_MAP,
  BEAN_HAT_MAP,
  type PublicImpostorState,
} from "@casino/game-impostor/logic";
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  SABOTAGE_CONSOLES,
  SHIP_CORRIDORS,
  SHIP_ROOMS,
  type SabotageKind,
  TASK_STATIONS,
} from "@casino/game-impostor/map";

export type ActiveUtilityModal = "admin_map" | "vitals" | "tactical_map" | null;

interface ImpostorUtilitiesModalProps {
  mode: ActiveUtilityModal;
  state: PublicImpostorState;
  onTriggerSabotage?: (kind: SabotageKind) => void;
  onClose: () => void;
}

export function ImpostorUtilitiesModal({
  mode,
  state,
  onTriggerSabotage,
  onClose,
}: ImpostorUtilitiesModalProps) {
  if (!mode) return null;

  const me = state.players.find((p) => p.id === state.myPlayerId);
  const canSabotage =
    state.myRole === "impostor" &&
    state.phase === "playing" &&
    !state.sabotage &&
    state.sabotageCooldownSec <= 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      {/* 1. MEDBAY VITALS ECG MONITOR */}
      {mode === "vitals" && (
        <div className="w-full max-w-2xl overflow-hidden rounded-3xl border border-emerald-400/50 bg-[#061314] shadow-[0_0_60px_rgba(16,185,129,0.22)]">
          <div className="flex items-center justify-between border-b border-emerald-500/25 bg-emerald-950/50 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-lg">
                💓
              </span>
              <div>
                <h3 className="font-mono text-sm font-black uppercase tracking-wider text-emerald-300">
                  MEDBAY BIOMETRIC VITALS
                </h3>
                <p className="text-[11px] text-emerald-200/70">
                  Real-time crew heartbeat telemetry
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-emerald-500/30 bg-slate-900 px-3 py-1 text-xs font-black text-emerald-200 hover:bg-slate-800"
            >
              ✕ ESC
            </button>
          </div>

          <div className="grid max-h-[65dvh] grid-cols-1 gap-2.5 overflow-y-auto p-4 sm:grid-cols-2 sm:p-5">
            {state.players.map((p) => {
              const col = BEAN_COLOR_MAP.get(p.color)?.cssHex ?? "#38bdf8";
              const hat = BEAN_HAT_MAP.get(p.hat);
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${
                    p.alive
                      ? "border-emerald-500/30 bg-emerald-950/25"
                      : "border-rose-500/45 bg-rose-950/30"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-slate-950 shadow"
                      style={{ backgroundColor: col }}
                    >
                      <span className="h-2.5 w-4 translate-x-0.5 rounded-full bg-sky-200/90" />
                      {hat && hat.id !== "none" && (
                        <span className="absolute -top-2.5 text-xs">{hat.icon}</span>
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-black text-white">{p.username}</div>
                      <div
                        className={`font-mono text-[10px] font-black ${
                          p.alive ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {p.alive ? "● PULSE OK" : "✕ FLATLINED / DEAD"}
                      </div>
                    </div>
                  </div>
                  <svg className="h-7 w-20 shrink-0" viewBox="0 0 80 28" aria-hidden="true">
                    {p.alive ? (
                      <polyline
                        fill="none"
                        stroke="#34d399"
                        strokeWidth="2.2"
                        points="0,15 16,15 22,5 28,24 34,11 40,15 56,15 62,6 68,23 74,15 80,15"
                      />
                    ) : (
                      <line x1="0" y1="15" x2="80" y2="15" stroke="#f43f5e" strokeWidth="2.2" />
                    )}
                  </svg>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. ADMIN CREW RADAR OR TACTICAL SHIP MAP */}
      {(mode === "admin_map" || mode === "tactical_map") && (
        <div
          className={`w-full max-w-4xl overflow-hidden rounded-3xl border shadow-2xl ${
            mode === "admin_map"
              ? "border-emerald-400/50 bg-[#051513] shadow-[0_0_60px_rgba(16,185,129,0.22)]"
              : "border-cyan-400/50 bg-[#071022] shadow-[0_0_60px_rgba(34,211,238,0.2)]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/70 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className="text-xl">{mode === "admin_map" ? "🗺️" : "🧭"}</span>
              <div>
                <h3
                  className={`font-mono text-sm font-black uppercase tracking-wider ${
                    mode === "admin_map" ? "text-emerald-300" : "text-cyan-200"
                  }`}
                >
                  {mode === "admin_map"
                    ? "ADMIN TABLE • LIVE ROOM RADAR"
                    : state.myRole === "impostor"
                      ? "TACTICAL SHIP MAP • SABOTAGE CONTROL"
                      : "STARSHIP VAULT • 14-ROOM MAP"}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {mode === "admin_map"
                    ? "Live anonymous crew signatures inside every room (spots vent jumps & bodies!)"
                    : "Green = You • Gold = Remaining Tasks • Red = Active Sabotage"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-black text-slate-200 hover:bg-slate-800"
            >
              ✕ ESC
            </button>
          </div>

          <div className="p-4 sm:p-5">
            <div className="relative mx-auto aspect-[3200/2050] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#040914]">
              <svg
                role="img"
                viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                className="h-full w-full"
                aria-label="Starship schematic map"
              >
                <title>Starship schematic map</title>
                {/* Corridors */}
                {SHIP_CORRIDORS.map((c, idx) => (
                  <rect
                    key={`cor-${idx + 1}`}
                    x={c.x}
                    y={c.y}
                    width={c.w}
                    height={c.h}
                    rx={12}
                    fill={mode === "admin_map" ? "#0d2b24" : "#1e293b"}
                    stroke={mode === "admin_map" ? "#10b98155" : "#47556988"}
                    strokeWidth={8}
                  />
                ))}

                {/* 14 Rooms */}
                {SHIP_ROOMS.map((r) => {
                  const count = state.roomCounts[r.id] ?? 0;
                  const hex = `#${r.accentColor.toString(16).padStart(6, "0")}`;
                  return (
                    <g key={r.id}>
                      <rect
                        x={r.rect.x}
                        y={r.rect.y}
                        width={r.rect.w}
                        height={r.rect.h}
                        rx={26}
                        fill={mode === "admin_map" ? "#0b2e26" : "#111c32"}
                        stroke={mode === "admin_map" ? "#34d399" : hex}
                        strokeWidth={10}
                      />
                      <text
                        x={r.rect.x + r.rect.w / 2}
                        y={r.rect.y + 52}
                        textAnchor="middle"
                        fill={mode === "admin_map" ? "#6ee7b7" : "#e2e8f0"}
                        fontSize={38}
                        fontWeight={900}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {r.name.toUpperCase()}
                      </text>

                      {/* Admin Radar Anonymous Crew Icons! */}
                      {mode === "admin_map" && count > 0 && (
                        <g>
                          {Array.from({ length: Math.min(8, count) }, (_, i) => {
                            const cols = Math.min(4, count);
                            const row = Math.floor(i / 4);
                            const colIdx = i % 4;
                            const ix = r.rect.x + r.rect.w / 2 + (colIdx - (cols - 1) / 2) * 56;
                            const iy = r.rect.y + r.rect.h / 2 + 24 + row * 56;
                            return (
                              <g key={`sig-${r.id}-${i + 1}`}>
                                <rect
                                  x={ix - 18}
                                  y={iy - 22}
                                  width={36}
                                  height={44}
                                  rx={14}
                                  fill="#facc15"
                                  stroke="#051513"
                                  strokeWidth={5}
                                />
                                <rect
                                  x={ix - 4}
                                  y={iy - 14}
                                  width={20}
                                  height={12}
                                  rx={6}
                                  fill="#bae6fd"
                                />
                              </g>
                            );
                          })}
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* Tactical Map Mode: Remaining Yellow Tasks + Active Sabotage + Player Location */}
                {mode === "tactical_map" && (
                  <>
                    {state.myAssignedTaskIds
                      .filter((id) => !state.myCompletedTaskIds.includes(id))
                      .map((tid) => {
                        const st = TASK_STATIONS.find((t) => t.id === tid);
                        if (!st) return null;
                        return (
                          <g key={tid}>
                            <circle
                              cx={st.x}
                              cy={st.y}
                              r={34}
                              fill="#facc1544"
                              stroke="#facc15"
                              strokeWidth={8}
                            />
                            <text
                              x={st.x}
                              y={st.y + 13}
                              textAnchor="middle"
                              fill="#fef08a"
                              fontSize={38}
                              fontWeight={900}
                            >
                              !
                            </text>
                          </g>
                        );
                      })}

                    {state.sabotage &&
                      (() => {
                        const sc = SABOTAGE_CONSOLES.find((c) => c.id === state.sabotage!.kind);
                        if (!sc) return null;
                        return (
                          <circle
                            cx={sc.x}
                            cy={sc.y}
                            r={52}
                            fill="#ef444455"
                            stroke="#ef4444"
                            strokeWidth={12}
                          />
                        );
                      })()}

                    {me && (
                      <g>
                        <circle
                          cx={me.x}
                          cy={me.y}
                          r={42}
                          fill="#34d39955"
                          stroke="#34d399"
                          strokeWidth={10}
                        />
                        <circle cx={me.x} cy={me.y} r={20} fill="#ffffff" />
                      </g>
                    )}
                  </>
                )}
              </svg>
            </div>

            {/* Impostor Direct Sabotage Launch Bar inside Tactical Map! */}
            {mode === "tactical_map" &&
              state.myRole === "impostor" &&
              state.phase === "playing" && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-500/35 bg-rose-950/30 p-3">
                  <div className="text-xs font-black text-rose-200">
                    🔪 IMPOSTOR SABOTAGE DECK{" "}
                    {state.sabotageCooldownSec > 0 && (
                      <span className="font-mono text-amber-300">
                        (Cooldown: {state.sabotageCooldownSec}s)
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        {
                          kind: "lights",
                          label: "⚡ Cut Lights (Electrical)",
                          cls: "bg-amber-500/25 border-amber-400/50 text-amber-200",
                        },
                        {
                          kind: "reactor",
                          label: "☢️ Melt Reactor (42s)",
                          cls: "bg-rose-500/25 border-rose-400/50 text-rose-200",
                        },
                        {
                          kind: "o2",
                          label: "🫁 Cut Oxygen O2 (45s)",
                          cls: "bg-emerald-500/25 border-emerald-400/50 text-emerald-200",
                        },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.kind}
                        type="button"
                        disabled={!canSabotage}
                        onClick={() => {
                          onTriggerSabotage?.(s.kind);
                          onClose();
                        }}
                        className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-black transition hover:brightness-125 disabled:cursor-not-allowed disabled:opacity-40 ${s.cls}`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
          </div>
        </div>
      )}
    </div>
  );
}

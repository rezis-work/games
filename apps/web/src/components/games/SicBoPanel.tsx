"use client";

import { type GameTransport, type RoundOutcome, formatMoney } from "@casino/game-sdk";
import {
  SIC_BO_TOTAL_MULTIPLIERS,
  type SicBoBet,
  type SicBoBetType,
  type SicBoConfig,
  type SicBoOutcome,
  type SicBoRendererHandle,
  mountSicBoRenderer,
} from "@casino/game-sic-bo";
import { useEffect, useRef, useState } from "react";

interface SicBoPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<SicBoOutcome>) => void;
}

const CHIPS = [
  { label: "$1", value: 100, color: "bg-slate-600 border-slate-400" },
  { label: "$5", value: 500, color: "bg-rose-600 border-rose-300" },
  { label: "$25", value: 2500, color: "bg-emerald-600 border-emerald-300" },
  { label: "$100", value: 10000, color: "bg-amber-600 border-amber-300" },
] as const;

const TOTALS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17] as const;
const FACES = [1, 2, 3, 4, 5, 6] as const;

function betKey(type: SicBoBetType, value?: number): string {
  return value === undefined ? type : `${type}:${value}`;
}

export function SicBoPanel({ transport, muted, onRoundComplete }: SicBoPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<SicBoRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [chip, setChip] = useState<number>(500);
  const [betMap, setBetMap] = useState<Record<string, SicBoBet>>({
    big: { type: "big", amount: 1000 },
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountSicBoRenderer({
      container: host,
      signal: controller.signal,
    }).then((handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      handle.setMuted(mutedRef.current);
    });

    return () => {
      controller.abort();
      rendererRef.current?.destroy();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    mutedRef.current = muted;
    rendererRef.current?.setMuted(muted);
  }, [muted]);

  const bets = Object.values(betMap);
  const totalWager = bets.reduce((sum, b) => sum + b.amount, 0);

  const addBet = (type: SicBoBetType, value?: number) => {
    if (busy) return;
    const key = betKey(type, value);
    setBetMap((prev) => {
      const existing = prev[key];
      return {
        ...prev,
        [key]: {
          type,
          ...(value !== undefined ? { value } : {}),
          amount: (existing?.amount ?? 0) + chip,
        },
      };
    });
  };

  const clearBets = () => {
    if (busy) return;
    setBetMap({});
  };

  const amountFor = (type: SicBoBetType, value?: number): number =>
    betMap[betKey(type, value)]?.amount ?? 0;

  const handleRoll = async () => {
    if (busy || totalWager <= 0) return;
    setError(null);
    setBusy(true);
    try {
      const round = await transport.placeBet<SicBoConfig, SicBoOutcome>("sic-bo", totalWager, {
        bets,
      });
      await rendererRef.current?.playShake(round.state);
      onRoundComplete(round);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to roll Sic Bo");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative h-[430px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#120912] shadow-2xl">
        <div ref={hostRef} className="h-full w-full" />
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0f172a] p-4">
        {/* Main Row: Small / Any Triple / Big */}
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => addBet("small")}
            className={`cursor-pointer rounded-xl border p-2.5 text-center transition disabled:opacity-50 ${
              amountFor("small") > 0
                ? "border-sky-400 bg-sky-950/60 ring-1 ring-sky-400/50"
                : "border-sky-500/30 bg-sky-950/20 hover:bg-sky-950/40"
            }`}
          >
            <div className="text-xs font-black uppercase tracking-wider text-sky-300">
              Small (4–10)
            </div>
            <div className="font-mono text-[10px] text-slate-400">2x • Excl. Triples</div>
            <div className="mt-1 font-mono text-xs font-black text-white">
              {amountFor("small") > 0 ? formatMoney(amountFor("small")) : "—"}
            </div>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => addBet("any_triple")}
            className={`cursor-pointer rounded-xl border p-2.5 text-center transition disabled:opacity-50 ${
              amountFor("any_triple") > 0
                ? "border-amber-400 bg-amber-950/60 ring-1 ring-amber-400/50"
                : "border-amber-500/30 bg-amber-950/20 hover:bg-amber-950/40"
            }`}
          >
            <div className="text-xs font-black uppercase tracking-wider text-amber-300">
              Any Triple
            </div>
            <div className="font-mono text-[10px] text-slate-400">Pays 31x</div>
            <div className="mt-1 font-mono text-xs font-black text-white">
              {amountFor("any_triple") > 0 ? formatMoney(amountFor("any_triple")) : "—"}
            </div>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => addBet("big")}
            className={`cursor-pointer rounded-xl border p-2.5 text-center transition disabled:opacity-50 ${
              amountFor("big") > 0
                ? "border-rose-400 bg-rose-950/60 ring-1 ring-rose-400/50"
                : "border-rose-500/30 bg-rose-950/20 hover:bg-rose-950/40"
            }`}
          >
            <div className="text-xs font-black uppercase tracking-wider text-rose-300">
              Big (11–17)
            </div>
            <div className="font-mono text-[10px] text-slate-400">2x • Excl. Triples</div>
            <div className="mt-1 font-mono text-xs font-black text-white">
              {amountFor("big") > 0 ? formatMoney(amountFor("big")) : "—"}
            </div>
          </button>
        </div>

        {/* Exact Totals 4..17 */}
        <div>
          <div className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Exact Sum Totals
          </div>
          <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-14">
            {TOTALS.map((t) => {
              const amt = amountFor("total", t);
              return (
                <button
                  key={t}
                  type="button"
                  disabled={busy}
                  onClick={() => addBet("total", t)}
                  className={`cursor-pointer rounded-lg border py-1.5 text-center transition disabled:opacity-50 ${
                    amt > 0
                      ? "border-emerald-400 bg-emerald-950/60 text-white"
                      : "border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-slate-500"
                  }`}
                >
                  <div className="font-mono text-xs font-black">{t}</div>
                  <div className="font-mono text-[9px] text-amber-300">
                    {SIC_BO_TOTAL_MULTIPLIERS[t]}x
                  </div>
                  {amt > 0 && (
                    <div className="mt-0.5 truncate px-0.5 font-mono text-[9px] text-emerald-300">
                      ${(amt / 100).toFixed(0)}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Specific Doubles (11x) & Specific Triples (181x) */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          <div>
            <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Specific Doubles (11x)
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {FACES.map((f) => {
                const amt = amountFor("specific_double", f);
                return (
                  <button
                    key={f}
                    type="button"
                    disabled={busy}
                    onClick={() => addBet("specific_double", f)}
                    className={`cursor-pointer rounded-lg border py-1.5 text-center font-mono text-xs font-bold transition disabled:opacity-50 ${
                      amt > 0
                        ? "border-violet-400 bg-violet-950/60 text-white"
                        : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    <div>
                      {f}-{f}
                    </div>
                    {amt > 0 && (
                      <div className="text-[9px] text-violet-300">${(amt / 100).toFixed(0)}</div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Specific Triples (181x)
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {FACES.map((f) => {
                const amt = amountFor("specific_triple", f);
                return (
                  <button
                    key={f}
                    type="button"
                    disabled={busy}
                    onClick={() => addBet("specific_triple", f)}
                    className={`cursor-pointer rounded-lg border py-1.5 text-center font-mono text-xs font-bold transition disabled:opacity-50 ${
                      amt > 0
                        ? "border-amber-400 bg-amber-950/60 text-amber-200"
                        : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    <div>
                      {f}-{f}-{f}
                    </div>
                    {amt > 0 && (
                      <div className="text-[9px] text-amber-300">${(amt / 100).toFixed(0)}</div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Chip Selector & Shake CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Chip
            </span>
            {CHIPS.map((c) => {
              const active = chip === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  disabled={busy}
                  onClick={() => setChip(c.value)}
                  className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-2 font-mono text-[11px] font-black text-white transition disabled:opacity-40 ${c.color} ${
                    active ? "scale-110 ring-2 ring-amber-300" : "opacity-75 hover:opacity-100"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
            <button
              type="button"
              disabled={busy}
              onClick={clearBets}
              className="ml-1 cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800 disabled:opacity-40"
            >
              Clear
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Total Bet</div>
              <div className="font-mono text-sm font-black text-amber-300">
                {formatMoney(totalWager)}
              </div>
            </div>
            <button
              type="button"
              disabled={busy || totalWager <= 0}
              onClick={() => void handleRoll()}
              className="cursor-pointer rounded-xl bg-rose-500 px-7 py-3 text-sm font-black uppercase tracking-wider text-white transition hover:bg-rose-400 disabled:opacity-50"
            >
              {busy ? "Shaking Dome..." : "Shake 3 Dice"}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}
    </div>
  );
}

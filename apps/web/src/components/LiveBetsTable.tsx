"use client";

import { type LiveBetRecord, casinoApi } from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import { formatMoney } from "@casino/game-sdk";
import Link from "next/link";
import { useEffect, useState } from "react";

function resolveWsUrl(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) {
    return process.env.NEXT_PUBLIC_WS_URL;
  }
  if (typeof window !== "undefined" && window.location.protocol === "https:") {
    return "wss://neon-vault-api.fly.dev/ws";
  }
  return "ws://localhost:4000/ws";
}

export function LiveBetsTable() {
  const { t, gameInfo } = useI18n();
  const [bets, setBets] = useState<LiveBetRecord[]>([]);
  const [tab, setTab] = useState<"all" | "high">("all");
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    void casinoApi
      .getRecentBets()
      .then((res) => setBets(res.bets))
      .catch(() => {});

    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(resolveWsUrl());
      ws.onopen = () => setConnected(true);
      ws.onclose = () => setConnected(false);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as
            | { type: "snapshot"; bets: LiveBetRecord[] }
            | { type: "bet"; data: LiveBetRecord };
          if (msg.type === "snapshot" && msg.bets.length > 0) {
            setBets(msg.bets);
          } else if (msg.type === "bet") {
            setBets((prev) => [msg.data, ...prev].slice(0, 25));
          }
        } catch {
          // ignore malformed messages
        }
      };
    } catch {
      setConnected(false);
    }

    return () => {
      ws?.close();
    };
  }, []);

  const visibleBets =
    tab === "high"
      ? bets.filter((b) => b.wager >= 2500 || b.payout >= 5000 || b.multiplier >= 3)
      : bets;

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-[#0d1424] p-5 shadow-xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-black uppercase tracking-wider text-white">
            {t.liveFeed.title}
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
            <span
              className={`h-2 w-2 rounded-full ${connected ? "animate-pulse bg-emerald-400" : "bg-slate-500"}`}
            />
            {connected ? t.liveFeed.liveWs : t.liveFeed.synced}
          </span>
        </div>

        <div className="flex rounded-xl bg-slate-900 p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab("all")}
            className={`cursor-pointer rounded-lg px-3 py-1 font-bold transition ${
              tab === "all" ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            {t.liveFeed.allBets}
          </button>
          <button
            type="button"
            onClick={() => setTab("high")}
            className={`cursor-pointer rounded-lg px-3 py-1 font-bold transition ${
              tab === "high" ? "bg-amber-500/20 text-amber-300" : "text-slate-400 hover:text-white"
            }`}
          >
            {t.liveFeed.highRollers}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <th className="pb-2.5">{t.liveFeed.colGame}</th>
              <th className="pb-2.5">{t.liveFeed.colPlayer}</th>
              <th className="pb-2.5 text-right">{t.liveFeed.colWager}</th>
              <th className="pb-2.5 text-right">{t.liveFeed.colMultiplier}</th>
              <th className="pb-2.5 text-right">{t.liveFeed.colPayout}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 font-mono">
            {visibleBets.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center font-sans text-slate-500">
                  {t.liveFeed.empty}
                </td>
              </tr>
            ) : (
              visibleBets.slice(0, 12).map((b) => {
                const win = b.payout > 0;
                const href =
                  b.gameSlug === "durak"
                    ? "/durak"
                    : b.gameSlug === "backgammon"
                      ? "/backgammon"
                      : `/games/${b.gameSlug}`;
                const displayName = gameInfo(b.gameSlug, b.gameSlug.replace("-", " ")).name;
                return (
                  <tr key={b.roundId} className="transition hover:bg-slate-800/30">
                    <td className="py-2.5 font-sans font-semibold capitalize">
                      <Link href={href} className="text-slate-200 hover:text-emerald-300">
                        {displayName}
                      </Link>
                    </td>
                    <td className="py-2.5 text-slate-400">{b.username}</td>
                    <td className="py-2.5 text-right text-slate-300">{formatMoney(b.wager)}</td>
                    <td className="py-2.5 text-right">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                          b.multiplier >= 2
                            ? "bg-emerald-500/15 text-emerald-300"
                            : b.multiplier > 0
                              ? "bg-slate-800 text-slate-200"
                              : "text-slate-500"
                        }`}
                      >
                        {b.multiplier.toFixed(2)}x
                      </span>
                    </td>
                    <td
                      className={`py-2.5 text-right font-bold ${win ? "text-emerald-400" : "text-slate-500"}`}
                    >
                      {win ? `+${formatMoney(b.payout)}` : formatMoney(0)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

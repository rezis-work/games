"use client";

import type { JokerMatchSeatInfo } from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import {
  JOKER_SUIT_SYMBOL,
  type JokerHandRow,
  type JokerPulkaSummary,
} from "@casino/game-joker/logic";

interface JokerScoreSheetProps {
  readonly seats: [JokerMatchSeatInfo, JokerMatchSeatInfo, JokerMatchSeatInfo, JokerMatchSeatInfo];
  readonly history: JokerHandRow[];
  readonly pulkaSummaries: JokerPulkaSummary[];
  readonly totals: [number, number, number, number];
  readonly currentHandIndex: number;
  readonly currentCardsDealt: number;
  readonly currentBids: [number | null, number | null, number | null, number | null];
  readonly currentTricks: [number, number, number, number];
  readonly isFinished: boolean;
}

export function JokerScoreSheet({
  seats,
  history,
  pulkaSummaries,
  totals,
  currentHandIndex,
  currentCardsDealt,
  currentBids,
  currentTricks,
  isFinished,
}: JokerScoreSheetProps) {
  const { t } = useI18n();

  // Group rows by Pulka (0..3)
  const pulkas = [0, 1, 2, 3].map((pIdx) => ({
    pulkaIndex: pIdx,
    rows: history.filter((r) => r.pulkaIndex === pIdx),
    summary: pulkaSummaries.find((s) => s.pulkaIndex === pIdx) ?? null,
  }));

  const hasAnyRows = history.length > 0 || !isFinished;

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-purple-500/25 bg-[#0e1222]/95 shadow-xl">
      <div className="flex items-center justify-between border-b border-slate-800 bg-purple-950/40 px-3.5 py-2.5">
        <span className="text-xs font-black uppercase tracking-wider text-purple-200">
          📋 {t.joker.scoreSheetTitle}
        </span>
        <span className="rounded-md bg-slate-900/80 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
          {history.length} {t.joker.sheetHand}
        </span>
      </div>

      {!hasAnyRows ? (
        <div className="p-6 text-center text-xs text-slate-400">{t.joker.sheetEmpty}</div>
      ) : (
        <div className="max-h-[420px] overflow-x-auto overflow-y-auto">
          <table className="w-full table-fixed border-collapse text-left text-[11px]">
            <thead className="sticky top-0 z-10 bg-slate-950/95 text-[10px] uppercase tracking-wider text-slate-400">
              <tr className="border-b border-slate-800">
                <th className="w-11 px-1.5 py-2 font-bold">#</th>
                {seats.map((s) => (
                  <th key={s.seat} className="border-l border-slate-800/80 px-1 py-2 text-center">
                    <div className="truncate font-black text-slate-200" title={s.username}>
                      {s.type === "bot" ? "🤖" : ""}
                      {s.username.replace(" Bot", "").slice(0, 7)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-800/60">
              {pulkas.map(({ pulkaIndex, rows, summary }) => {
                if (rows.length === 0 && !summary) return null;
                return (
                  <PulkaSection
                    key={pulkaIndex}
                    pulkaIndex={pulkaIndex}
                    rows={rows}
                    summary={summary}
                    pulkaLabel={t.joker.sheetPulka}
                    pulkaTotalLabel={t.joker.sheetPulkaTotal}
                    premiumBadge={t.joker.sheetPremiumBadge}
                  />
                );
              })}

              {/* Active in-progress hand preview row */}
              {!isFinished && (
                <tr className="bg-purple-500/10">
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono font-bold text-purple-300">
                    {currentHandIndex + 1}
                    <span className="ml-0.5 text-[9px] text-slate-400">({currentCardsDealt})</span>
                  </td>
                  {[0, 1, 2, 3].map((s) => {
                    const b = currentBids[s];
                    const tk = currentTricks[s];
                    return (
                      <td
                        key={s}
                        className="border-l border-slate-800/80 px-2 py-1.5 text-center font-mono"
                      >
                        <span className="font-bold text-amber-300">{b === null ? "·" : b}</span>
                        <span className="mx-1 text-slate-600">|</span>
                        <span className="text-slate-300">{tk}</span>
                      </td>
                    );
                  })}
                </tr>
              )}
            </tbody>

            <tfoot className="sticky bottom-0 z-10 border-t-2 border-amber-400/40 bg-slate-950/95">
              <tr>
                <td className="px-2 py-2 text-[10px] font-black uppercase text-amber-300">
                  {t.joker.sheetGrandTotal}
                </td>
                {[0, 1, 2, 3].map((s) => {
                  const val = totals[s] ?? 0;
                  return (
                    <td
                      key={s}
                      className={`border-l border-slate-800/80 px-2 py-2 text-center font-mono text-xs font-black ${
                        val > 0 ? "text-emerald-400" : val < 0 ? "text-rose-400" : "text-slate-200"
                      }`}
                    >
                      {val > 0 ? `+${val}` : val}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

function PulkaSection({
  pulkaIndex,
  rows,
  summary,
  pulkaLabel,
  pulkaTotalLabel,
  premiumBadge,
}: {
  readonly pulkaIndex: number;
  readonly rows: JokerHandRow[];
  readonly summary: JokerPulkaSummary | null;
  readonly pulkaLabel: string;
  readonly pulkaTotalLabel: string;
  readonly premiumBadge: string;
}) {
  return (
    <>
      <tr className="bg-slate-900/70">
        <td
          colSpan={5}
          className="px-2 py-1 text-[10px] font-black uppercase tracking-widest text-purple-300"
        >
          {pulkaLabel} {pulkaIndex + 1}
        </td>
      </tr>
      {rows.map((row) => (
        <tr key={row.handIndex} className="hover:bg-slate-900/40">
          <td className="whitespace-nowrap px-2 py-1.5 font-mono text-[10px] text-slate-400">
            <span className="font-bold text-slate-200">{row.cardsDealt}</span>
            <span className="ml-1">{row.trumpSuit ? JOKER_SUIT_SYMBOL[row.trumpSuit] : "NT"}</span>
          </td>
          {[0, 1, 2, 3].map((s) => {
            const bid = row.bids[s]!;
            const taken = row.taken[s]!;
            const score = row.scores[s]!;
            const cut = row.cutByPremium[s]!;
            const exact = bid === taken;
            const khishti = taken < bid;
            return (
              <td
                key={s}
                className="border-l border-slate-800/80 px-1.5 py-1.5 text-center font-mono"
              >
                <span className="text-[10px] text-slate-400">{bid === 0 ? "–" : bid}</span>
                <span className="mx-1 text-slate-700">|</span>
                <span
                  className={
                    cut
                      ? "font-bold text-rose-400/80 line-through decoration-rose-400 decoration-2"
                      : exact
                        ? "font-bold text-emerald-400"
                        : khishti
                          ? "font-bold text-rose-400"
                          : "font-semibold text-amber-300"
                  }
                  title={
                    cut ? "Crossed out by neighbor Pulka Premium" : `Bid ${bid}, took ${taken}`
                  }
                >
                  {score}
                </span>
              </td>
            );
          })}
        </tr>
      ))}
      {summary && (
        <tr className="border-t border-amber-400/30 bg-amber-500/10">
          <td className="px-2 py-1.5 text-[9.5px] font-black uppercase text-amber-300">
            {pulkaTotalLabel}
          </td>
          {[0, 1, 2, 3].map((s) => {
            const tot = summary.pulkaTotals[s]!;
            const prem = summary.hasPremium[s]!;
            const bonus = summary.premiumBonus[s]!;
            const cut = summary.premiumCut[s]!;
            return (
              <td
                key={s}
                className="border-l border-slate-800/80 px-1.5 py-1.5 text-center font-mono"
              >
                <div className="font-black text-white">{tot}</div>
                {prem && (
                  <div className="text-[9px] font-black text-amber-300">
                    {premiumBadge} +{bonus}
                  </div>
                )}
                {cut > 0 && <div className="text-[9px] font-bold text-rose-400">-{cut} ✂</div>}
              </td>
            );
          })}
        </tr>
      )}
    </>
  );
}

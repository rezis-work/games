"use client";

import { useCasino } from "@/components/CasinoProvider";
import { type LedgerTransaction, casinoApi } from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import { type RoundOutcome, formatMoney } from "@casino/game-sdk";
import Link from "next/link";
import { useEffect, useState } from "react";

export default function AccountPage() {
  const { user, balance, claimFaucet, loginAsGuest, setAuthModalOpen } = useCasino();
  const { t, gameInfo } = useI18n();
  const [tab, setTab] = useState<"history" | "ledger">("history");
  const [rounds, setRounds] = useState<RoundOutcome[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [loading, setLoading] = useState(false);

  const loadAccountData = () => {
    if (!user) return;
    setLoading(true);
    void Promise.all([casinoApi.getHistory(50), casinoApi.getTransactions(50)])
      .then(([h, tRes]) => {
        setRounds(h.rounds);
        setTransactions(tRes.transactions);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    void Promise.all([casinoApi.getHistory(50), casinoApi.getTransactions(50)])
      .then(([h, tRes]) => {
        setRounds(h.rounds);
        setTransactions(tRes.transactions);
      })
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-slate-800 bg-[#0d1424] p-10">
          <h1 className="text-2xl font-black text-white">{t.account.title}</h1>
          <p className="mt-2 text-sm text-slate-400">{t.account.guestSubtitle}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void loginAsGuest()}
              className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-black text-slate-950 hover:bg-emerald-400"
            >
              {t.account.guestBtn}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
            >
              {t.common.signInRegister}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-[#0d1424] p-6">
        <div>
          <div className="text-xs font-bold uppercase tracking-widest text-emerald-400">
            {user.isGuest ? t.account.guestLabel : t.account.playerLabel}
          </div>
          <h1 className="mt-1 text-2xl font-black text-white">{user.username}</h1>
          {user.email && <p className="text-xs text-slate-400">{user.email}</p>}
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t.account.availableBalance}
            </div>
            <div className="font-mono text-2xl font-black text-emerald-400">
              {formatMoney(balance)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void claimFaucet().then(() => loadAccountData())}
            className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-emerald-400"
          >
            {t.account.claimBtn}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab("history")}
              className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-bold transition ${
                tab === "history"
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {t.account.betHistoryTab} ({rounds.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("ledger")}
              className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-bold transition ${
                tab === "ledger"
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {t.account.transactionsTab} ({transactions.length})
            </button>
          </div>
          <Link href="/" className="text-xs font-bold text-emerald-400 hover:underline">
            {t.common.backToLobby}
          </Link>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-400">{t.account.loadingRecords}</div>
        ) : tab === "history" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="pb-2.5">{t.account.colGame}</th>
                  <th className="pb-2.5">{t.account.colStatus}</th>
                  <th className="pb-2.5 text-right">{t.account.colWager}</th>
                  <th className="pb-2.5 text-right">{t.account.colMultiplier}</th>
                  <th className="pb-2.5 text-right">{t.account.colPayout}</th>
                  <th className="pb-2.5 text-right">{t.account.colTime}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {rounds.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center font-sans text-slate-500">
                      {t.account.noBets}
                    </td>
                  </tr>
                ) : (
                  rounds.map((r) => (
                    <tr key={r.roundId} className="hover:bg-slate-800/25">
                      <td className="py-2.5 font-sans font-semibold capitalize text-white">
                        <Link href={`/games/${r.gameSlug}`} className="hover:text-emerald-300">
                          {gameInfo(r.gameSlug, r.gameSlug.replace("-", " ")).name}
                        </Link>
                      </td>
                      <td className="py-2.5 uppercase text-slate-400">{r.status}</td>
                      <td className="py-2.5 text-right text-slate-300">{formatMoney(r.wager)}</td>
                      <td className="py-2.5 text-right text-amber-300">
                        {r.multiplier.toFixed(2)}x
                      </td>
                      <td
                        className={`py-2.5 text-right font-bold ${
                          r.payout > 0 ? "text-emerald-400" : "text-slate-500"
                        }`}
                      >
                        {formatMoney(r.payout)}
                      </td>
                      <td className="py-2.5 text-right text-slate-400">
                        {new Date(r.createdAt).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="pb-2.5">{t.account.colType}</th>
                  <th className="pb-2.5">{t.account.colTime}</th>
                  <th className="pb-2.5 text-right">{t.account.colAmount}</th>
                  <th className="pb-2.5 text-right">{t.account.colBalanceAfter}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-800/25">
                    <td className="py-2.5 font-bold text-slate-200">{tx.type}</td>
                    <td className="py-2.5 text-slate-400">
                      {new Date(tx.createdAt).toLocaleTimeString()}
                    </td>
                    <td
                      className={`py-2.5 text-right font-bold ${
                        tx.amount >= 0 ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {tx.amount >= 0 ? `+${formatMoney(tx.amount)}` : formatMoney(tx.amount)}
                    </td>
                    <td className="py-2.5 text-right text-slate-200">
                      {formatMoney(tx.balanceAfter)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

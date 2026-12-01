"use client";

import { backgammonApi, durakApi, friendsApi } from "@/lib/apiTransport";
import { formatMoney } from "@casino/game-sdk";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";

export function ChallengeToast() {
  const router = useRouter();
  const {
    incomingInvite,
    dismissIncomingInvite,
    incomingDurakInvite,
    dismissIncomingDurakInvite,
    incomingFriendNotice,
    dismissIncomingFriendNotice,
    refreshPendingCounts,
  } = useCasino();
  const [busy, setBusy] = useState(false);

  if (!incomingInvite && !incomingDurakInvite && !incomingFriendNotice) return null;

  const handleAcceptBackgammon = async () => {
    if (!incomingInvite || busy) return;
    setBusy(true);
    try {
      await backgammonApi.accept(incomingInvite.id);
      dismissIncomingInvite();
      void refreshPendingCounts();
      router.push(`/backgammon?match=${incomingInvite.id}`);
    } catch {
      dismissIncomingInvite();
    } finally {
      setBusy(false);
    }
  };

  const handleDeclineBackgammon = async () => {
    if (!incomingInvite || busy) return;
    setBusy(true);
    try {
      await backgammonApi.decline(incomingInvite.id);
    } finally {
      dismissIncomingInvite();
      void refreshPendingCounts();
      setBusy(false);
    }
  };

  const handleAcceptDurak = async () => {
    if (!incomingDurakInvite || busy) return;
    setBusy(true);
    try {
      await durakApi.accept(incomingDurakInvite.id);
      dismissIncomingDurakInvite();
      void refreshPendingCounts();
      router.push(`/durak?match=${incomingDurakInvite.id}`);
    } catch {
      dismissIncomingDurakInvite();
    } finally {
      setBusy(false);
    }
  };

  const handleDeclineDurak = async () => {
    if (!incomingDurakInvite || busy) return;
    setBusy(true);
    try {
      await durakApi.decline(incomingDurakInvite.id);
    } finally {
      dismissIncomingDurakInvite();
      void refreshPendingCounts();
      setBusy(false);
    }
  };

  const handleAcceptFriend = async () => {
    if (!incomingFriendNotice || busy) return;
    setBusy(true);
    try {
      await friendsApi.accept(incomingFriendNotice.friendshipId);
      dismissIncomingFriendNotice();
      void refreshPendingCounts();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex w-80 flex-col gap-3">
      {incomingDurakInvite && (
        <div className="rounded-2xl border border-rose-400/50 bg-[#111827]/95 p-4 shadow-2xl shadow-rose-500/20 backdrop-blur-md">
          <div className="flex items-start gap-3">
            <GameIcon slug="durak" className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-black uppercase tracking-widest text-rose-400">
                Durak PvP Challenge (
                {incomingDurakInvite.variant === "perevodnoy" ? "Perevodnoy" : "Podkidnoy"})
              </div>
              <div className="mt-0.5 truncate text-sm font-black text-white">
                {incomingDurakInvite.p1.username} challenged you!
              </div>
              <div className="text-xs text-slate-300">
                Proposed Stake:{" "}
                <span className="font-mono font-bold text-emerald-400">
                  {formatMoney(incomingDurakInvite.wager)}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAcceptDurak()}
              className="flex-1 cursor-pointer rounded-xl bg-rose-500 py-2 text-xs font-black text-white transition hover:bg-rose-400 disabled:opacity-50"
            >
              Accept & Join
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDeclineDurak()}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {incomingInvite && (
        <div className="rounded-2xl border border-amber-400/50 bg-[#111827]/95 p-4 shadow-2xl shadow-amber-500/20 backdrop-blur-md">
          <div className="flex items-start gap-3">
            <GameIcon slug="backgammon" className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                Backgammon Challenge
              </div>
              <div className="mt-0.5 truncate text-sm font-black text-white">
                {incomingInvite.white.username} challenged you!
              </div>
              <div className="text-xs text-slate-300">
                Proposed Stake:{" "}
                <span className="font-mono font-bold text-emerald-400">
                  {formatMoney(incomingInvite.wager)}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAcceptBackgammon()}
              className="flex-1 cursor-pointer rounded-xl bg-emerald-500 py-2 text-xs font-black text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              Accept & Join
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDeclineBackgammon()}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {incomingFriendNotice && (
        <div className="rounded-2xl border border-emerald-400/40 bg-[#111827]/95 p-4 shadow-2xl backdrop-blur-md">
          <div className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
            New Friend Request
          </div>
          <div className="mt-0.5 text-sm font-bold text-white">
            {incomingFriendNotice.fromUsername} wants to be friends
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAcceptFriend()}
              className="flex-1 cursor-pointer rounded-xl bg-emerald-500 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={dismissIncomingFriendNotice}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-700"
            >
              Later
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

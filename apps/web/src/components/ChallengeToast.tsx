"use client";

import {
  backgammonApi,
  buraApi,
  chessApi,
  dominoApi,
  durakApi,
  friendsApi,
  jokerApi,
} from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import { formatMoney } from "@casino/game-sdk";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";

export function ChallengeToast() {
  const router = useRouter();
  const { t } = useI18n();
  const {
    incomingInvite,
    dismissIncomingInvite,
    incomingBuraInvite,
    dismissIncomingBuraInvite,
    incomingChessInvite,
    dismissIncomingChessInvite,
    incomingDominoInvite,
    dismissIncomingDominoInvite,
    incomingDurakInvite,
    dismissIncomingDurakInvite,
    incomingJokerInvite,
    dismissIncomingJokerInvite,
    incomingFriendNotice,
    dismissIncomingFriendNotice,
    refreshPendingCounts,
  } = useCasino();
  const [busy, setBusy] = useState(false);

  if (
    !incomingInvite &&
    !incomingBuraInvite &&
    !incomingChessInvite &&
    !incomingDominoInvite &&
    !incomingDurakInvite &&
    !incomingJokerInvite &&
    !incomingFriendNotice
  ) {
    return null;
  }

  const handleAcceptDomino = async () => {
    if (!incomingDominoInvite || busy) return;
    setBusy(true);
    try {
      await dominoApi.accept(incomingDominoInvite.id);
      dismissIncomingDominoInvite();
      void refreshPendingCounts();
      router.push(`/domino?match=${incomingDominoInvite.id}`);
    } catch {
      dismissIncomingDominoInvite();
    } finally {
      setBusy(false);
    }
  };

  const handleDeclineDomino = async () => {
    if (!incomingDominoInvite || busy) return;
    setBusy(true);
    try {
      await dominoApi.decline(incomingDominoInvite.id);
    } finally {
      dismissIncomingDominoInvite();
      void refreshPendingCounts();
      setBusy(false);
    }
  };

  const handleAcceptBura = async () => {
    if (!incomingBuraInvite || busy) return;
    setBusy(true);
    try {
      await buraApi.accept(incomingBuraInvite.id);
      dismissIncomingBuraInvite();
      void refreshPendingCounts();
      router.push(`/bura?match=${incomingBuraInvite.id}`);
    } catch {
      dismissIncomingBuraInvite();
    } finally {
      setBusy(false);
    }
  };

  const handleDeclineBura = async () => {
    if (!incomingBuraInvite || busy) return;
    setBusy(true);
    try {
      await buraApi.decline(incomingBuraInvite.id);
    } finally {
      dismissIncomingBuraInvite();
      void refreshPendingCounts();
      setBusy(false);
    }
  };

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

  const handleAcceptChess = async () => {
    if (!incomingChessInvite || busy) return;
    setBusy(true);
    try {
      await chessApi.accept(incomingChessInvite.id);
      dismissIncomingChessInvite();
      void refreshPendingCounts();
      router.push(`/chess?match=${incomingChessInvite.id}`);
    } catch {
      dismissIncomingChessInvite();
    } finally {
      setBusy(false);
    }
  };

  const handleDeclineChess = async () => {
    if (!incomingChessInvite || busy) return;
    setBusy(true);
    try {
      await chessApi.decline(incomingChessInvite.id);
    } finally {
      dismissIncomingChessInvite();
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

  const handleAcceptJoker = async () => {
    if (!incomingJokerInvite || busy) return;
    setBusy(true);
    try {
      await jokerApi.join(incomingJokerInvite.id);
      dismissIncomingJokerInvite();
      void refreshPendingCounts();
      router.push(`/joker?match=${incomingJokerInvite.id}`);
    } catch {
      dismissIncomingJokerInvite();
    } finally {
      setBusy(false);
    }
  };

  const handleDeclineJoker = async () => {
    if (!incomingJokerInvite || busy) return;
    setBusy(true);
    try {
      await jokerApi.decline(incomingJokerInvite.id);
    } finally {
      dismissIncomingJokerInvite();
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
    <div className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 sm:bottom-5 sm:right-5">
      {incomingDominoInvite && (
        <div className="rounded-2xl border border-emerald-400/60 bg-[#091c17]/95 p-4 shadow-2xl shadow-emerald-500/25 backdrop-blur-md">
          <div className="flex items-start gap-3">
            <GameIcon slug="domino" className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
                {t.toast.dominoTitle} ({incomingDominoInvite.variant === "draw" ? "Draw" : "Block"}{" "}
                • {incomingDominoInvite.targetScore})
              </div>
              <div className="mt-0.5 truncate text-sm font-black text-white">
                {incomingDominoInvite.p1.username} {t.toast.challengedYou}
              </div>
              <div className="text-xs text-slate-300">
                {t.toast.proposedStake}{" "}
                <span className="font-mono font-bold text-emerald-400">
                  {formatMoney(incomingDominoInvite.wager)}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAcceptDomino()}
              className="flex-1 cursor-pointer rounded-xl bg-emerald-400 py-2 text-xs font-black text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
            >
              {t.toast.acceptJoin}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDeclineDomino()}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700"
            >
              {t.common.decline}
            </button>
          </div>
        </div>
      )}

      {incomingBuraInvite && (
        <div className="rounded-2xl border border-amber-400/60 bg-[#1a0b11]/95 p-4 shadow-2xl shadow-amber-500/25 backdrop-blur-md">
          <div className="flex items-start gap-3">
            <GameIcon slug="bura" className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                {t.toast.buraTitle} ({incomingBuraInvite.targetScore} pts)
              </div>
              <div className="mt-0.5 truncate text-sm font-black text-white">
                {incomingBuraInvite.p1.username} {t.toast.challengedYou}
              </div>
              <div className="text-xs text-slate-300">
                {t.toast.proposedStake}{" "}
                <span className="font-mono font-bold text-emerald-400">
                  {formatMoney(incomingBuraInvite.wager)}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAcceptBura()}
              className="flex-1 cursor-pointer rounded-xl bg-amber-400 py-2 text-xs font-black text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              {t.toast.acceptJoin}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDeclineBura()}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700"
            >
              {t.common.decline}
            </button>
          </div>
        </div>
      )}

      {incomingChessInvite && (
        <div className="rounded-2xl border border-amber-400/60 bg-[#111827]/95 p-4 shadow-2xl shadow-amber-500/25 backdrop-blur-md">
          <div className="flex items-start gap-3">
            <GameIcon slug="chess" className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                {t.toast.chessTitle}
              </div>
              <div className="mt-0.5 truncate text-sm font-black text-white">
                {incomingChessInvite.white.username} {t.toast.challengedYou}
              </div>
              <div className="text-xs text-slate-300">
                {t.toast.proposedStake}{" "}
                <span className="font-mono font-bold text-emerald-400">
                  {formatMoney(incomingChessInvite.wager)}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAcceptChess()}
              className="flex-1 cursor-pointer rounded-xl bg-amber-400 py-2 text-xs font-black text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              {t.toast.acceptJoin}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDeclineChess()}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700"
            >
              {t.common.decline}
            </button>
          </div>
        </div>
      )}

      {incomingJokerInvite && (
        <div className="rounded-2xl border border-purple-400/50 bg-[#111827]/95 p-4 shadow-2xl shadow-purple-500/25 backdrop-blur-md">
          <div className="flex items-start gap-3">
            <GameIcon slug="joker" className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-black uppercase tracking-widest text-purple-300">
                {t.toast.jokerTitle} ({incomingJokerInvite.variant === "nines" ? "9s" : "24h"})
              </div>
              <div className="mt-0.5 truncate text-sm font-black text-white">
                {incomingJokerInvite.seats[0].username} {t.toast.invitedTable}
              </div>
              <div className="text-xs text-slate-300">
                {t.toast.proposedStake}{" "}
                <span className="font-mono font-bold text-emerald-400">
                  {formatMoney(incomingJokerInvite.wager)}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAcceptJoker()}
              className="flex-1 cursor-pointer rounded-xl bg-purple-500 py-2 text-xs font-black text-white transition hover:bg-purple-400 disabled:opacity-50"
            >
              {t.toast.acceptJoin}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDeclineJoker()}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700"
            >
              {t.common.decline}
            </button>
          </div>
        </div>
      )}

      {incomingDurakInvite && (
        <div className="rounded-2xl border border-rose-400/50 bg-[#111827]/95 p-4 shadow-2xl shadow-rose-500/20 backdrop-blur-md">
          <div className="flex items-start gap-3">
            <GameIcon slug="durak" className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-black uppercase tracking-widest text-rose-400">
                {t.toast.durakTitle} (
                {incomingDurakInvite.variant === "perevodnoy"
                  ? t.durak.perevodnoyTitle.split(" ")[0]
                  : t.durak.podkidnoyTitle.split(" ")[0]}
                )
              </div>
              <div className="mt-0.5 truncate text-sm font-black text-white">
                {incomingDurakInvite.p1.username} {t.toast.challengedYou}
              </div>
              <div className="text-xs text-slate-300">
                {t.toast.proposedStake}{" "}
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
              {t.toast.acceptJoin}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDeclineDurak()}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700"
            >
              {t.common.decline}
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
                {t.toast.bgTitle}
              </div>
              <div className="mt-0.5 truncate text-sm font-black text-white">
                {incomingInvite.white.username} {t.toast.challengedYou}
              </div>
              <div className="text-xs text-slate-300">
                {t.toast.proposedStake}{" "}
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
              {t.toast.acceptJoin}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDeclineBackgammon()}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-700"
            >
              {t.common.decline}
            </button>
          </div>
        </div>
      )}

      {incomingFriendNotice && (
        <div className="rounded-2xl border border-emerald-400/40 bg-[#111827]/95 p-4 shadow-2xl backdrop-blur-md">
          <div className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
            {t.toast.newFriendReq}
          </div>
          <div className="mt-0.5 text-sm font-bold text-white">
            {incomingFriendNotice.fromUsername} {t.toast.wantsFriends}
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAcceptFriend()}
              className="flex-1 cursor-pointer rounded-xl bg-emerald-500 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
            >
              {t.common.accept}
            </button>
            <button
              type="button"
              onClick={dismissIncomingFriendNotice}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-700"
            >
              {t.common.later}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

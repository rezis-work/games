"use client";

import { formatMoney } from "@casino/game-sdk";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NeonVaultLogo, NeonVaultMark } from "./BrandLogo";
import { useCasino } from "./CasinoProvider";

export function Navbar() {
  const pathname = usePathname();
  const {
    user,
    balance,
    loadingAuth,
    muted,
    toggleMuted,
    setAuthModalOpen,
    loginAsGuest,
    logout,
    claimFaucet,
    faucetMessage,
    pendingNoticeCount,
    pendingDurakCount,
  } = useCasino();

  const navLinkClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
      active
        ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
        : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0b1120]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3">
        <div className="flex min-w-0 items-center gap-4 sm:gap-6">
          <Link href="/" className="group flex shrink-0 items-center transition hover:opacity-95">
            <span className="flex items-center gap-1.5 sm:hidden">
              <NeonVaultMark className="h-9 w-9" />
              <span className="text-xs font-black tracking-tight text-white">NV</span>
            </span>
            <span className="hidden sm:inline-flex">
              <NeonVaultLogo size="md" />
            </span>
          </Link>

          <nav className="hidden items-center gap-1.5 md:flex">
            <Link href="/" className={navLinkClass(pathname === "/")}>
              Lobby
            </Link>
            <Link href="/durak" className={navLinkClass(pathname === "/durak")}>
              <span>Durak PvP</span>
              {pendingDurakCount > 0 ? (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-black text-white">
                  {pendingDurakCount}
                </span>
              ) : (
                <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-rose-300">
                  NEW
                </span>
              )}
            </Link>
            <Link href="/backgammon" className={navLinkClass(pathname === "/backgammon")}>
              <span>Backgammon PvP</span>
              {pendingNoticeCount > 0 ? (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[10px] font-black text-slate-950">
                  {pendingNoticeCount}
                </span>
              ) : (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300">
                  1v1
                </span>
              )}
            </Link>
            <Link href="/account" className={navLinkClass(pathname === "/account")}>
              Wallet & History
            </Link>
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          {faucetMessage && (
            <span className="hidden rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-1 text-xs font-semibold text-emerald-300 sm:inline">
              {faucetMessage}
            </span>
          )}

          {loadingAuth ? (
            <div className="h-9 w-28 animate-pulse rounded-xl bg-slate-800/80 sm:w-36" />
          ) : user ? (
            <>
              <div className="flex items-center overflow-hidden rounded-xl border border-slate-700/80 bg-slate-900/95">
                <div className="px-2 py-1.5 font-mono text-xs font-bold text-emerald-400 sm:px-3 sm:text-sm">
                  {formatMoney(balance)}
                </div>
                <button
                  type="button"
                  onClick={() => void claimFaucet()}
                  className="cursor-pointer bg-emerald-500 px-2 py-1.5 text-[11px] font-black text-slate-950 transition hover:bg-emerald-400 sm:px-3 sm:text-xs"
                >
                  +$1K
                </button>
              </div>

              <Link
                href="/account"
                className="hidden items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 sm:inline-flex"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {user.username}
              </Link>

              <button
                type="button"
                onClick={() => void logout()}
                className="cursor-pointer rounded-xl border border-slate-800 px-2 py-1.5 text-[11px] font-semibold text-slate-400 hover:bg-slate-800 hover:text-white sm:px-2.5 sm:text-xs"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void loginAsGuest()}
                className="cursor-pointer rounded-xl bg-emerald-500 px-2.5 py-2 text-[11px] font-black text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 sm:px-3.5 sm:text-xs"
              >
                <span className="sm:hidden">Play ($1K)</span>
                <span className="hidden sm:inline">Instant Play ($1,000)</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-[11px] font-bold text-white transition hover:bg-slate-800 sm:px-3.5 sm:text-xs"
              >
                Sign In
              </button>
            </>
          )}

          <button
            type="button"
            onClick={toggleMuted}
            title={muted ? "Unmute sound effects" : "Mute sound effects"}
            className="cursor-pointer rounded-xl border border-slate-700/80 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 sm:px-2.5"
          >
            {muted ? "🔇" : "🔊"}
          </button>
        </div>
      </div>

      {/* Compact mobile navigation */}
      <nav className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-800/60 px-4 py-2 md:hidden">
        <Link href="/" className={navLinkClass(pathname === "/")}>
          Lobby
        </Link>
        <Link href="/durak" className={navLinkClass(pathname === "/durak")}>
          <span>Durak PvP</span>
          {pendingDurakCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-black text-white">
              {pendingDurakCount}
            </span>
          )}
        </Link>
        <Link href="/backgammon" className={navLinkClass(pathname === "/backgammon")}>
          <span>Backgammon PvP</span>
          {pendingNoticeCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[10px] font-black text-slate-950">
              {pendingNoticeCount}
            </span>
          )}
        </Link>
        <Link href="/account" className={navLinkClass(pathname === "/account")}>
          Wallet
        </Link>
      </nav>
    </header>
  );
}

"use client";

import { useI18n } from "@/lib/i18n";
import { formatMoney } from "@casino/game-sdk";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NeonVaultLogo, NeonVaultMark } from "./BrandLogo";
import { useCasino } from "./CasinoProvider";
import { usePwa } from "./PwaInstallPrompt";

export function Navbar() {
  const pathname = usePathname();
  const { locale, toggleLocale, t } = useI18n();
  const { isStandalone, openInstallPrompt } = usePwa();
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
    pendingChessCount,
    pendingDurakCount,
    pendingJokerCount,
  } = useCasino();

  const navLinkClass = (active: boolean) =>
    `inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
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
              <NeonVaultMark className="h-8 w-8" />
              <span className="text-xs font-black tracking-tight text-white">NV</span>
            </span>
            <span className="hidden sm:inline-flex">
              <NeonVaultLogo size="md" />
            </span>
          </Link>

          <nav className="hidden items-center gap-1.5 md:flex">
            <Link href="/" className={navLinkClass(pathname === "/")}>
              {t.common.lobby}
            </Link>
            <Link href="/joker" className={navLinkClass(pathname === "/joker")}>
              <span>{t.common.jokerPvp}</span>
              {pendingJokerCount > 0 ? (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-purple-500 px-1 font-mono text-[10px] font-black text-white">
                  {pendingJokerCount}
                </span>
              ) : (
                <span className="rounded bg-purple-500/25 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-purple-300">
                  {t.common.newBadge}
                </span>
              )}
            </Link>
            <Link href="/durak" className={navLinkClass(pathname === "/durak")}>
              <span>{t.common.durakPvp}</span>
              {pendingDurakCount > 0 ? (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-black text-white">
                  {pendingDurakCount}
                </span>
              ) : (
                <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-rose-300">
                  {t.common.pvpBadge}
                </span>
              )}
            </Link>
            <Link href="/backgammon" className={navLinkClass(pathname === "/backgammon")}>
              <span>{t.common.backgammonPvp}</span>
              {pendingNoticeCount > 0 ? (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[10px] font-black text-slate-950">
                  {pendingNoticeCount}
                </span>
              ) : (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300">
                  {t.common.pvpBadge}
                </span>
              )}
            </Link>
            <Link href="/chess" className={navLinkClass(pathname === "/chess")}>
              <span>{t.common.chessPvp}</span>
              {pendingChessCount > 0 ? (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[10px] font-black text-slate-950">
                  {pendingChessCount}
                </span>
              ) : (
                <span className="rounded bg-amber-400/25 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-200">
                  {t.common.newBadge}
                </span>
              )}
            </Link>
            <Link href="/account" className={navLinkClass(pathname === "/account")}>
              <span className="xl:hidden">{t.common.walletShort}</span>
              <span className="hidden xl:inline">{t.common.walletHistory}</span>
            </Link>
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {faucetMessage && (
            <span className="hidden rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-1 text-xs font-semibold text-emerald-300 2xl:inline">
              {faucetMessage}
            </span>
          )}

          {/* Language Switcher (English / ქართული) */}
          <button
            type="button"
            onClick={toggleLocale}
            title={locale === "en" ? "გადართე ქართულზე" : "Switch to English"}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900 px-2 py-1.5 text-[11px] font-black text-slate-200 transition hover:border-emerald-400/50 hover:bg-slate-800 sm:px-2.5 sm:text-xs"
          >
            <span>{locale === "en" ? "🇬🇪" : "🇬🇧"}</span>
            <span>{locale === "en" ? "ქარ" : "EN"}</span>
          </button>

          {/* Install PWA Trigger (Desktop) */}
          {!isStandalone && (
            <button
              type="button"
              onClick={openInstallPrompt}
              title={t.common.installApp}
              className="hidden cursor-pointer items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20 xl:inline-flex"
            >
              <span>📲</span>
              <span>{t.common.installShort}</span>
            </button>
          )}

          {loadingAuth ? (
            <div className="h-9 w-24 animate-pulse rounded-xl bg-slate-800/80 sm:w-36" />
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
                  {t.common.faucetClaim}
                </button>
              </div>

              <Link
                href="/account"
                className="hidden items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 2xl:inline-flex"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {user.username}
              </Link>

              <button
                type="button"
                onClick={() => void logout()}
                className="cursor-pointer rounded-xl border border-slate-800 px-2 py-1.5 text-[11px] font-semibold text-slate-400 hover:bg-slate-800 hover:text-white sm:px-2.5 sm:text-xs"
              >
                {t.common.logout}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void loginAsGuest()}
                className="cursor-pointer rounded-xl bg-emerald-500 px-2.5 py-2 text-[11px] font-black text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 sm:px-3.5 sm:text-xs"
              >
                <span className="sm:hidden">{t.common.instantPlayShort}</span>
                <span className="hidden sm:inline">{t.common.instantPlay}</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-[11px] font-bold text-white transition hover:bg-slate-800 sm:px-3.5 sm:text-xs"
              >
                {t.common.signIn}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={toggleMuted}
            title={muted ? t.common.unmuteTitle : t.common.muteTitle}
            className="cursor-pointer rounded-xl border border-slate-700/80 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 sm:px-2.5"
          >
            {muted ? "🔇" : "🔊"}
          </button>
        </div>
      </div>

      {/* Compact mobile navigation */}
      <nav className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-800/60 px-3 py-2 md:hidden">
        <Link href="/" className={navLinkClass(pathname === "/")}>
          {t.common.lobby}
        </Link>
        <Link href="/joker" className={navLinkClass(pathname === "/joker")}>
          <span>{t.common.jokerPvp}</span>
          {pendingJokerCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-purple-500 px-1 font-mono text-[10px] font-black text-white">
              {pendingJokerCount}
            </span>
          )}
        </Link>
        <Link href="/durak" className={navLinkClass(pathname === "/durak")}>
          <span>{t.common.durakPvp}</span>
          {pendingDurakCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-black text-white">
              {pendingDurakCount}
            </span>
          )}
        </Link>
        <Link href="/backgammon" className={navLinkClass(pathname === "/backgammon")}>
          <span>{t.common.backgammonPvp}</span>
          {pendingNoticeCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[10px] font-black text-slate-950">
              {pendingNoticeCount}
            </span>
          )}
        </Link>
        <Link href="/chess" className={navLinkClass(pathname === "/chess")}>
          <span>{t.common.chessPvp}</span>
          {pendingChessCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[10px] font-black text-slate-950">
              {pendingChessCount}
            </span>
          )}
        </Link>
        <Link href="/account" className={navLinkClass(pathname === "/account")}>
          {t.common.walletShort}
        </Link>
        {!isStandalone && (
          <button
            type="button"
            onClick={openInstallPrompt}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-bold text-emerald-300"
          >
            <span>📲</span>
            <span>{t.common.installShort}</span>
          </button>
        )}
      </nav>
    </header>
  );
}

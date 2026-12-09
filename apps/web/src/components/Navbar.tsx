"use client";

import { useI18n } from "@/lib/i18n";
import { formatMoney } from "@casino/game-sdk";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NeonVaultLogo, NeonVaultMark } from "./BrandLogo";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";
import { usePwa } from "./PwaInstallPrompt";

interface ArenaNavItem {
  readonly href: string;
  readonly slug:
    | "checkers"
    | "word-battle"
    | "feud"
    | "billiards"
    | "impostor"
    | "domino"
    | "bura"
    | "joker"
    | "durak"
    | "backgammon"
    | "chess";
  readonly label: string;
  readonly sub: string;
  readonly pending: number;
  readonly activePill: string;
  readonly badgeBg: string;
}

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
    pendingBuraCount,
    pendingChessCount,
    pendingDominoCount,
    pendingDurakCount,
    pendingJokerCount,
  } = useCasino();

  const [arenasOpen, setArenasOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [balanceDelta, setBalanceDelta] = useState<number | null>(null);
  const arenasRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);
  const prevBalanceRef = useRef<{ userId: string | null; value: number }>({
    userId: null,
    value: 0,
  });

  // Live win/bet balance pulse & delta feedback in the Navbar wallet pill
  useEffect(() => {
    const uid = user?.id ?? null;
    if (!uid) {
      prevBalanceRef.current = { userId: null, value: 0 };
      setBalanceDelta(null);
      return;
    }
    if (prevBalanceRef.current.userId !== uid) {
      prevBalanceRef.current = { userId: uid, value: balance };
      return;
    }
    const diff = balance - prevBalanceRef.current.value;
    prevBalanceRef.current = { userId: uid, value: balance };
    if (diff === 0) return;

    setBalanceDelta(diff);
    const timer = window.setTimeout(() => {
      setBalanceDelta((cur) => (cur === diff ? null : cur));
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [balance, user?.id]);

  // Close menus on route navigation
  useEffect(() => {
    void pathname;
    setArenasOpen(false);
    setProfileOpen(false);
  }, [pathname]);

  // Close popovers on outside click or Escape
  useEffect(() => {
    if (!arenasOpen && !profileOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (arenasOpen && arenasRef.current && !arenasRef.current.contains(target)) {
        setArenasOpen(false);
      }
      if (profileOpen && profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setArenasOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [arenasOpen, profileOpen]);

  const arenas: ArenaNavItem[] = [
    {
      href: "/checkers",
      slug: "checkers",
      label: t.common.checkersShort,
      sub: "American 8×8 • Intl 10×10 • Ranked",
      pending: 0,
      activePill:
        "bg-gradient-to-r from-red-500/25 to-amber-500/25 text-amber-200 ring-1 ring-red-400/60 shadow-[0_0_18px_rgba(239,68,68,0.28)]",
      badgeBg: "bg-red-500 text-white",
    },
    {
      href: "/word-battle",
      slug: "word-battle",
      label: t.common.wordBattleShort,
      sub: "2–8P • EN/KA/RU/ES • Daily",
      pending: 0,
      activePill:
        "bg-gradient-to-r from-emerald-500/25 to-cyan-500/25 text-emerald-200 ring-1 ring-emerald-400/60 shadow-[0_0_18px_rgba(16,185,129,0.28)]",
      badgeBg: "bg-emerald-400 text-slate-950",
    },
    {
      href: "/feud",
      slug: "feud",
      label: t.common.feudShort,
      sub: "1v1 • 5v5 • Fast Money",
      pending: 0,
      activePill:
        "bg-gradient-to-r from-amber-500/25 to-blue-500/25 text-amber-200 ring-1 ring-amber-400/60 shadow-[0_0_18px_rgba(251,191,36,0.28)]",
      badgeBg: "bg-amber-400 text-slate-950",
    },
    {
      href: "/billiards",
      slug: "billiards",
      label: t.common.billiardsShort,
      sub: "8-Ball • 9-Ball • Pyramid • Snooker",
      pending: 0,
      activePill:
        "bg-gradient-to-r from-emerald-500/25 to-amber-500/20 text-emerald-200 ring-1 ring-emerald-400/55 shadow-[0_0_18px_rgba(16,185,129,0.24)]",
      badgeBg: "bg-emerald-400 text-slate-950",
    },
    {
      href: "/impostor",
      slug: "impostor",
      label: t.common.impostorShort,
      sub: "4–12P Sidemen • Bots",
      pending: 0,
      activePill:
        "bg-gradient-to-r from-rose-500/25 to-cyan-500/20 text-rose-200 ring-1 ring-rose-400/50 shadow-[0_0_18px_rgba(244,63,94,0.22)]",
      badgeBg: "bg-rose-500 text-white",
    },
    {
      href: "/domino",
      slug: "domino",
      label: t.common.dominoShort,
      sub: "Double-Six • Draw & Block",
      pending: pendingDominoCount,
      activePill:
        "bg-gradient-to-r from-emerald-500/25 to-teal-500/15 text-emerald-200 ring-1 ring-emerald-400/50 shadow-[0_0_18px_rgba(16,185,129,0.2)]",
      badgeBg: "bg-emerald-400 text-slate-950",
    },
    {
      href: "/bura",
      slug: "bura",
      label: t.common.buraShort,
      sub: "3-Card • Davi/Se & NPC",
      pending: pendingBuraCount,
      activePill:
        "bg-gradient-to-r from-red-500/25 to-amber-500/20 text-amber-200 ring-1 ring-amber-400/50 shadow-[0_0_18px_rgba(245,158,11,0.2)]",
      badgeBg: "bg-amber-400 text-slate-950",
    },
    {
      href: "/chess",
      slug: "chess",
      label: t.common.chessShort,
      sub: "8×8 FIDE • 1v1 & NPC",
      pending: pendingChessCount,
      activePill:
        "bg-gradient-to-r from-amber-500/25 to-yellow-500/15 text-amber-200 ring-1 ring-amber-400/45 shadow-[0_0_18px_rgba(251,191,36,0.16)]",
      badgeBg: "bg-amber-400 text-slate-950",
    },
    {
      href: "/joker",
      slug: "joker",
      label: t.common.jokerShort,
      sub: "4P Solo & 2v2 Pairs",
      pending: pendingJokerCount,
      activePill:
        "bg-gradient-to-r from-purple-500/25 to-fuchsia-500/15 text-purple-200 ring-1 ring-purple-400/45 shadow-[0_0_18px_rgba(168,85,247,0.18)]",
      badgeBg: "bg-purple-500 text-white",
    },
    {
      href: "/durak",
      slug: "durak",
      label: t.common.durakShort,
      sub: "36-Card • 1v1 & NPC",
      pending: pendingDurakCount,
      activePill:
        "bg-gradient-to-r from-rose-500/25 to-pink-500/15 text-rose-200 ring-1 ring-rose-400/45 shadow-[0_0_18px_rgba(244,63,94,0.18)]",
      badgeBg: "bg-rose-500 text-white",
    },
    {
      href: "/backgammon",
      slug: "backgammon",
      label: t.common.backgammonShort,
      sub: "Classic Board • 1v1 & NPC",
      pending: pendingNoticeCount,
      activePill:
        "bg-gradient-to-r from-orange-500/25 to-amber-500/15 text-amber-200 ring-1 ring-amber-500/45 shadow-[0_0_18px_rgba(245,158,11,0.18)]",
      badgeBg: "bg-amber-400 text-slate-950",
    },
  ];

  const activeArena = arenas.find((a) => pathname === a.href) ?? null;
  const totalArenaPending =
    pendingDominoCount +
    pendingBuraCount +
    pendingChessCount +
    pendingJokerCount +
    pendingDurakCount +
    pendingNoticeCount;
  const userInitial = (user?.username?.[0] ?? "P").toUpperCase();

  return (
    <header className="pt-safe px-safe sticky top-0 z-40 border-b border-white/[0.07] bg-[#070c18]/92 shadow-[0_8px_30px_rgba(0,0,0,0.45)] backdrop-blur-xl">
      {/* Subtle luminous top edge */}
      <div className="pointer-events-none h-[1.5px] w-full bg-gradient-to-r from-transparent via-emerald-400/60 to-transparent" />

      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-3 sm:px-5 2xl:max-w-[1520px]">
        {/* LEFT: Brand Mark */}
        <Link
          href="/"
          className="group flex shrink-0 items-center gap-2 transition hover:opacity-95"
        >
          <span className="flex items-center gap-1.5 sm:hidden">
            <NeonVaultMark className="h-8 w-8 drop-shadow-[0_0_10px_rgba(16,185,129,0.4)]" />
            <span className="text-xs font-black tracking-[0.14em] text-white">NV</span>
          </span>
          <span className="hidden sm:inline-flex 2xl:hidden">
            <NeonVaultLogo size="sm" showSubtitle={false} />
          </span>
          <span className="hidden 2xl:inline-flex">
            <NeonVaultLogo size="md" />
          </span>
        </Link>

        {/* CENTER (Ultrawide Desktop 2xl+): Sleek Floating Frosted Glass Full Nav Dock */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 rounded-2xl border border-white/[0.08] bg-slate-900/70 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] 2xl:flex"
        >
          <Link
            href="/"
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              pathname === "/"
                ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40 shadow-[0_0_16px_rgba(16,185,129,0.18)]"
                : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            <svg
              className="h-3.5 w-3.5 opacity-90"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
            </svg>
            <span>{t.common.lobby}</span>
          </Link>

          <Link
            href="/sports"
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              pathname === "/sports"
                ? "bg-gradient-to-r from-emerald-500/25 to-lime-500/20 text-emerald-200 ring-1 ring-emerald-400/50 shadow-[0_0_16px_rgba(16,185,129,0.2)]"
                : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            <span>⚽</span>
            <span>{t.common.sportsShort}</span>
          </Link>

          <span className="mx-0.5 h-4 w-px bg-white/10" aria-hidden="true" />

          {arenas.map((arena) => {
            const active = pathname === arena.href;
            return (
              <Link
                key={arena.href}
                href={arena.href}
                className={`group inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-bold transition ${
                  active
                    ? arena.activePill
                    : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <GameIcon
                  slug={arena.slug}
                  className="h-4 w-4 shrink-0 transition-transform group-hover:scale-110"
                />
                <span>{arena.label}</span>
                {arena.pending > 0 && (
                  <span
                    className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] font-black ${arena.badgeBg}`}
                  >
                    {arena.pending}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* CENTER (Tablet & Standard Desktop md..xl): Compact Lobby + Football + PvP Arenas Mega-Dropdown */}
        <nav
          aria-label="Compact desktop navigation"
          className="hidden items-center gap-1 rounded-2xl border border-white/[0.08] bg-slate-900/70 p-1 md:flex 2xl:hidden"
        >
          <Link
            href="/"
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              pathname === "/"
                ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40"
                : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            {t.common.lobby}
          </Link>

          <Link
            href="/sports"
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              pathname === "/sports"
                ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50"
                : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            <span>⚽</span>
            <span>{t.common.sportsShort}</span>
          </Link>

          <div ref={arenasRef} className="relative">
            <button
              type="button"
              onClick={() => setArenasOpen((v) => !v)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                activeArena
                  ? activeArena.activePill
                  : "text-slate-200 hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              {activeArena && <GameIcon slug={activeArena.slug} className="h-4 w-4" />}
              <span>{activeArena ? activeArena.label : t.common.arenas}</span>
              {totalArenaPending > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[10px] font-black text-slate-950">
                  {totalArenaPending}
                </span>
              )}
              <svg
                className={`h-3.5 w-3.5 opacity-70 transition-transform ${arenasOpen ? "rotate-180" : ""}`}
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                  clipRule="evenodd"
                />
              </svg>
            </button>

            {arenasOpen && (
              <div className="absolute left-1/2 top-full z-50 mt-2.5 w-[340px] max-w-[calc(100vw-1.5rem)] -translate-x-1/2 rounded-2xl border border-white/10 bg-[#0b1222]/95 p-2 shadow-2xl shadow-black/70 backdrop-blur-xl">
                <div className="grid grid-cols-2 gap-1.5">
                  {arenas.map((arena) => {
                    const active = pathname === arena.href;
                    return (
                      <Link
                        key={arena.href}
                        href={arena.href}
                        className={`flex items-center gap-2.5 rounded-xl p-2.5 transition ${
                          active
                            ? arena.activePill
                            : "bg-white/[0.03] text-slate-200 hover:bg-white/[0.08]"
                        }`}
                      >
                        <GameIcon slug={arena.slug} className="h-8 w-8 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-xs font-black text-white">
                              {arena.label}
                            </span>
                            {arena.pending > 0 && (
                              <span
                                className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] font-black ${arena.badgeBg}`}
                              >
                                {arena.pending}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[10px] text-slate-400">{arena.sub}</div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </nav>

        {/* RIGHT: Wallet Capsule, Compact Utility Capsule & Profile Popover */}
        <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Faucet toast floats cleanly below right controls without widening navbar */}
          {faucetMessage && (
            <div className="pointer-events-none absolute right-0 top-full mt-2 whitespace-nowrap rounded-xl border border-emerald-400/40 bg-emerald-950/95 px-3 py-1.5 text-xs font-bold text-emerald-200 shadow-xl backdrop-blur-md">
              {faucetMessage}
            </div>
          )}

          {/* Unified Quick-Controls Capsule (Language + Sound) */}
          <div className="hidden items-center rounded-xl border border-white/[0.08] bg-slate-900/75 p-0.5 sm:inline-flex">
            <button
              type="button"
              onClick={toggleLocale}
              title={locale === "en" ? "გადართე ქართულზე" : "Switch to English"}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-black text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
            >
              <span>{locale === "en" ? "🇬🇪" : "🇬🇧"}</span>
              <span>{locale === "en" ? "ქარ" : "EN"}</span>
            </button>
            <span className="h-3.5 w-px bg-white/10" aria-hidden="true" />
            <button
              type="button"
              onClick={toggleMuted}
              title={muted ? t.common.unmuteTitle : t.common.muteTitle}
              className="cursor-pointer rounded-lg px-2 py-1 text-xs text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
            >
              {muted ? "🔇" : "🔊"}
            </button>
          </div>

          {loadingAuth ? (
            <div className="h-9 w-28 animate-pulse rounded-xl bg-slate-800/80 sm:w-36" />
          ) : user ? (
            <>
              {/* Unified Wallet Pill (Clicking balance opens Wallet & History directly!) */}
              <div className="relative">
                <div
                  className={`flex items-center overflow-hidden rounded-xl border bg-slate-900/90 transition-all duration-300 ${
                    balanceDelta !== null && balanceDelta > 0
                      ? "border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.45)]"
                      : "border-emerald-500/25 shadow-[0_0_20px_rgba(16,185,129,0.08)]"
                  }`}
                >
                  <Link
                    href="/account"
                    title={t.common.walletHistory}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 font-mono text-xs font-extrabold transition sm:px-3 sm:text-[13px] ${
                      pathname === "/account"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : balanceDelta !== null && balanceDelta > 0
                          ? "bg-emerald-500/20 text-emerald-200"
                          : "text-emerald-400 hover:bg-white/[0.05] hover:text-emerald-300"
                    }`}
                  >
                    <span className="hidden h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] sm:inline-block" />
                    <span>{formatMoney(balance)}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void claimFaucet()}
                    className="cursor-pointer bg-gradient-to-r from-emerald-500 to-teal-400 px-2.5 py-1.5 text-[11px] font-black text-slate-950 transition hover:brightness-110 sm:px-3 sm:text-xs"
                  >
                    {t.common.faucetClaim}
                  </button>
                </div>

                {balanceDelta !== null && balanceDelta > 0 && (
                  <span className="nv-fade-slide pointer-events-none absolute -bottom-6 left-1 z-50 rounded-full border border-emerald-400/50 bg-emerald-950/95 px-2 py-0.5 font-mono text-[10px] font-black text-emerald-300 shadow-lg">
                    +{formatMoney(balanceDelta)}
                  </span>
                )}
              </div>

              {/* Sleek User Profile Popover Trigger */}
              <div ref={profileRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  aria-expanded={profileOpen}
                  aria-label="Account menu"
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-1.5 py-1 transition sm:px-2 ${
                    profileOpen
                      ? "border-emerald-400/50 bg-slate-800/90 text-white"
                      : "border-white/[0.09] bg-slate-900/80 text-slate-200 hover:border-white/20 hover:bg-slate-800/80"
                  }`}
                >
                  <span className="relative flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-cyan-500 text-[11px] font-black text-slate-950 shadow-inner">
                    {userInitial}
                    <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-slate-950 bg-emerald-400" />
                  </span>
                  <span className="hidden max-w-[84px] truncate text-xs font-bold xl:inline">
                    {user.username}
                  </span>
                  <svg
                    className={`h-3.5 w-3.5 text-slate-400 transition-transform ${profileOpen ? "rotate-180" : ""}`}
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path
                      fillRule="evenodd"
                      d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                      clipRule="evenodd"
                    />
                  </svg>
                </button>

                {profileOpen && (
                  <div className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-2xl border border-white/10 bg-[#0b1222]/95 p-1.5 shadow-2xl shadow-black/75 backdrop-blur-xl">
                    {/* User Identity Summary */}
                    <div className="mb-1 rounded-xl bg-white/[0.04] px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-black text-white">
                          @{user.username}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          {t.common.online}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-sm font-black text-emerald-400">
                        {formatMoney(balance)}
                      </div>
                    </div>

                    <Link
                      href="/account"
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/[0.07] hover:text-white"
                    >
                      <span className="flex items-center gap-2">
                        <span>💳</span>
                        <span>{t.common.walletHistory}</span>
                      </span>
                      <span className="text-slate-500">→</span>
                    </Link>

                    {/* Mobile quick controls (Language + Sound) */}
                    <div className="my-1 grid grid-cols-2 gap-1 sm:hidden">
                      <button
                        type="button"
                        onClick={toggleLocale}
                        className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white/[0.04] px-2.5 py-2 text-xs font-bold text-slate-200 hover:bg-white/[0.08]"
                      >
                        <span>{locale === "en" ? "🇬🇪" : "🇬🇧"}</span>
                        <span>{locale === "en" ? "ქართული" : "English"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={toggleMuted}
                        className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white/[0.04] px-2.5 py-2 text-xs font-bold text-slate-200 hover:bg-white/[0.08]"
                      >
                        <span>{muted ? "🔇" : "🔊"}</span>
                        <span>{muted ? t.common.soundOff : t.common.soundOn}</span>
                      </button>
                    </div>

                    {!isStandalone && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          openInstallPrompt();
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/10"
                      >
                        <span>📲</span>
                        <span>{t.common.installApp}</span>
                      </button>
                    )}

                    <div className="my-1 h-px bg-white/[0.07]" />

                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void logout();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/15 hover:text-rose-200"
                    >
                      <span>🚪</span>
                      <span>{t.common.logout}</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Mobile Language & Sound quick icons when signed out */}
              <button
                type="button"
                onClick={toggleLocale}
                title={locale === "en" ? "გადართე ქართულზე" : "Switch to English"}
                className="inline-flex cursor-pointer items-center rounded-xl border border-white/[0.08] bg-slate-900/80 px-2 py-1.5 text-xs font-black text-slate-200 sm:hidden"
              >
                {locale === "en" ? "🇬🇪" : "🇬🇧"}
              </button>
              <button
                type="button"
                onClick={() => void loginAsGuest()}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-3 py-1.5 text-[11px] font-black text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110 sm:px-3.5 sm:py-2 sm:text-xs"
              >
                <span className="sm:hidden">{t.common.instantPlayShort}</span>
                <span className="hidden sm:inline">{t.common.instantPlay}</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="cursor-pointer rounded-xl border border-white/10 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-slate-800 sm:px-3.5 sm:py-2 sm:text-xs"
              >
                {t.common.signIn}
              </button>
            </>
          )}
        </div>
      </div>

      {/* MOBILE (< md): Sleek Scroll-Hidden Glass Arena Dock */}
      <nav
        aria-label="Mobile navigation"
        className="flex items-center gap-1.5 overflow-x-auto border-t border-white/[0.05] bg-[#060a14]/70 px-3 py-1.5 [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden"
      >
        <Link
          href="/"
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
            pathname === "/"
              ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40"
              : "bg-white/[0.03] text-slate-300 hover:text-white"
          }`}
        >
          <span>{t.common.lobby}</span>
        </Link>

        <Link
          href="/sports"
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
            pathname.startsWith("/sports")
              ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50"
              : "bg-white/[0.03] text-slate-300 hover:text-white"
          }`}
        >
          <span>⚽</span>
          <span>{t.common.sportsShort}</span>
        </Link>

        {arenas.map((arena) => {
          const active = pathname === arena.href;
          return (
            <Link
              key={arena.href}
              href={arena.href}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                active ? arena.activePill : "bg-white/[0.03] text-slate-300 hover:text-white"
              }`}
            >
              <GameIcon slug={arena.slug} className="h-4 w-4 shrink-0" />
              <span>{arena.label}</span>
              {arena.pending > 0 && (
                <span
                  className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] font-black ${arena.badgeBg}`}
                >
                  {arena.pending}
                </span>
              )}
            </Link>
          );
        })}

        <Link
          href="/account"
          className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
            pathname === "/account"
              ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40"
              : "bg-white/[0.03] text-slate-300 hover:text-white"
          }`}
        >
          <span>💳</span>
          <span>{t.common.walletShort}</span>
        </Link>
      </nav>
    </header>
  );
}

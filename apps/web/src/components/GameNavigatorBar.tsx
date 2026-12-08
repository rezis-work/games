"use client";

import { CASINO_CATALOG } from "@/lib/catalog";
import { useI18n } from "@/lib/i18n";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";

export type NavPvpSlug =
  | "checkers"
  | "word-battle"
  | "feud"
  | "billiards"
  | "impostor"
  | "domino"
  | "bura"
  | "chess"
  | "joker"
  | "durak"
  | "backgammon";

interface GameNavigatorBarProps {
  /** Whether we're on a PvP Arena page or a Solo Casino Game page */
  readonly mode: "pvp" | "solo";
  /** Active game slug (e.g. "bura", "domino", or "crash", "blackjack") */
  readonly currentSlug: string;
  /** Optional category label for solo breadcrumb */
  readonly categoryLabel?: string;
}

interface PvpNavMeta {
  readonly slug: NavPvpSlug;
  readonly href: string;
  readonly badge: string;
  readonly accentBorder: string;
  readonly activeClass: string;
}

const PVP_ITEMS: readonly PvpNavMeta[] = [
  {
    slug: "checkers",
    href: "/checkers",
    badge: "8×8 • 10×10 • ELO",
    accentBorder: "border-red-400/55",
    activeClass:
      "border-red-400/75 bg-gradient-to-r from-red-500/25 to-amber-500/25 text-amber-200 shadow-[0_0_16px_rgba(239,68,68,0.28)]",
  },
  {
    slug: "word-battle",
    href: "/word-battle",
    badge: "2–8P • 4 Langs",
    accentBorder: "border-emerald-400/55",
    activeClass:
      "border-emerald-400/75 bg-gradient-to-r from-emerald-500/25 to-cyan-500/25 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.28)]",
  },
  {
    slug: "feud",
    href: "/feud",
    badge: "TV Show • 2–10P",
    accentBorder: "border-amber-400/55",
    activeClass:
      "border-amber-400/75 bg-gradient-to-r from-amber-500/25 to-blue-500/25 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.28)]",
  },
  {
    slug: "billiards",
    href: "/billiards",
    badge: "Pool • Pyramid • Snooker",
    accentBorder: "border-emerald-400/50",
    activeClass:
      "border-emerald-400/70 bg-gradient-to-r from-emerald-500/25 to-amber-500/20 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.28)]",
  },
  {
    slug: "impostor",
    href: "/impostor",
    badge: "4–12P • Bots",
    accentBorder: "border-rose-400/45",
    activeClass:
      "border-rose-400/65 bg-gradient-to-r from-rose-500/25 to-cyan-500/20 text-rose-200 shadow-[0_0_16px_rgba(244,63,94,0.25)]",
  },
  {
    slug: "domino",
    href: "/domino",
    badge: "1v1 • Bots",
    accentBorder: "border-emerald-400/40",
    activeClass:
      "border-emerald-400/60 bg-gradient-to-r from-emerald-500/25 to-teal-500/15 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.25)]",
  },
  {
    slug: "bura",
    href: "/bura",
    badge: "20-Card • 1v1",
    accentBorder: "border-amber-400/40",
    activeClass:
      "border-amber-400/60 bg-gradient-to-r from-red-500/25 to-amber-500/20 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.25)]",
  },
  {
    slug: "chess",
    href: "/chess",
    badge: "8×8 • FIDE",
    accentBorder: "border-yellow-400/40",
    activeClass:
      "border-amber-400/60 bg-gradient-to-r from-amber-500/25 to-yellow-500/15 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.22)]",
  },
  {
    slug: "joker",
    href: "/joker",
    badge: "4P • 2v2",
    accentBorder: "border-purple-400/40",
    activeClass:
      "border-purple-400/60 bg-gradient-to-r from-purple-500/25 to-fuchsia-500/15 text-purple-200 shadow-[0_0_16px_rgba(168,85,247,0.25)]",
  },
  {
    slug: "durak",
    href: "/durak",
    badge: "36-Card • 1v1",
    accentBorder: "border-rose-400/40",
    activeClass:
      "border-rose-400/60 bg-gradient-to-r from-rose-500/25 to-pink-500/15 text-rose-200 shadow-[0_0_16px_rgba(244,63,94,0.25)]",
  },
  {
    slug: "backgammon",
    href: "/backgammon",
    badge: "Board • 1v1",
    accentBorder: "border-cyan-400/40",
    activeClass:
      "border-cyan-400/60 bg-gradient-to-r from-cyan-500/25 to-sky-500/15 text-cyan-200 shadow-[0_0_16px_rgba(6,182,212,0.22)]",
  },
];

export function GameNavigatorBar({ mode, currentSlug, categoryLabel }: GameNavigatorBarProps) {
  const { t, gameInfo } = useI18n();
  const {
    pendingDominoCount,
    pendingBuraCount,
    pendingChessCount,
    pendingJokerCount,
    pendingDurakCount,
    pendingNoticeCount,
  } = useCasino();

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [modalTab, setModalTab] = useState<"all" | "pvp" | "originals" | "slots" | "table">("all");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const pendingBySlug: Record<NavPvpSlug, number> = {
    checkers: 0,
    "word-battle": 0,
    feud: 0,
    billiards: 0,
    impostor: 0,
    domino: pendingDominoCount,
    bura: pendingBuraCount,
    chess: pendingChessCount,
    joker: pendingJokerCount,
    durak: pendingDurakCount,
    backgammon: pendingNoticeCount,
  };

  const pvpLabel = useCallback(
    (slug: NavPvpSlug): string => {
      switch (slug) {
        case "checkers":
          return t.common.checkersShort;
        case "word-battle":
          return t.common.wordBattleShort;
        case "feud":
          return t.common.feudShort;
        case "billiards":
          return t.common.billiardsShort;
        case "impostor":
          return t.common.impostorShort;
        case "domino":
          return t.common.dominoShort;
        case "bura":
          return t.common.buraShort;
        case "chess":
          return t.common.chessShort;
        case "joker":
          return t.common.jokerShort;
        case "durak":
          return t.common.durakShort;
        case "backgammon":
          return t.common.backgammonShort;
      }
    },
    [t.common],
  );

  // Prev / Next solo games for instant 1-tap cycling on solo game pages
  const soloIndex = useMemo(
    () => (mode === "solo" ? CASINO_CATALOG.findIndex((g) => g.slug === currentSlug) : -1),
    [mode, currentSlug],
  );
  const prevSolo =
    soloIndex >= 0
      ? CASINO_CATALOG[(soloIndex - 1 + CASINO_CATALOG.length) % CASINO_CATALOG.length]
      : null;
  const nextSolo = soloIndex >= 0 ? CASINO_CATALOG[(soloIndex + 1) % CASINO_CATALOG.length] : null;

  // Keyboard shortcut: press `/` outside inputs to open quick switcher, Escape to close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && switcherOpen) {
        setSwitcherOpen(false);
        return;
      }
      if (e.key === "/" && !switcherOpen) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        setSwitcherOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [switcherOpen]);

  useEffect(() => {
    if (switcherOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setQuery("");
    }
  }, [switcherOpen]);

  const normalizedQ = query.trim().toLowerCase();

  const filteredPvp = useMemo(() => {
    if (modalTab !== "all" && modalTab !== "pvp") return [];
    return PVP_ITEMS.filter((item) => {
      if (!normalizedQ) return true;
      const label = pvpLabel(item.slug).toLowerCase();
      return (
        label.includes(normalizedQ) ||
        item.slug.includes(normalizedQ) ||
        item.badge.toLowerCase().includes(normalizedQ)
      );
    });
  }, [modalTab, normalizedQ, pvpLabel]);

  const filteredSolo = useMemo(() => {
    if (modalTab === "pvp") return [];
    return CASINO_CATALOG.filter((g) => {
      if (modalTab !== "all" && g.category !== modalTab) return false;
      if (!normalizedQ) return true;
      const loc = gameInfo(g.slug, g.name, g.tagline);
      return (
        loc.name.toLowerCase().includes(normalizedQ) ||
        g.name.toLowerCase().includes(normalizedQ) ||
        g.slug.includes(normalizedQ) ||
        loc.tagline.toLowerCase().includes(normalizedQ)
      );
    });
  }, [modalTab, normalizedQ, gameInfo]);

  return (
    <>
      <nav
        aria-label="Game Quick Navigator"
        className="flex flex-col gap-2 rounded-2xl border border-white/[0.08] bg-[#0b1222]/85 p-2 shadow-lg backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-3"
      >
        {/* Left: Home Breadcrumb + Prev/Next (Solo) OR Live PvP Pill Rail */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 transition hover:border-emerald-400/50 hover:bg-slate-800 hover:text-white"
          >
            <span>←</span>
            <span>{t.gameStage.lobbyLink}</span>
          </Link>

          {mode === "solo" && categoryLabel && (
            <span className="hidden shrink-0 items-center gap-1.5 text-[11px] font-bold text-slate-400 md:inline-flex">
              <span className="text-slate-600">/</span>
              <span className="rounded-lg bg-white/[0.05] px-2 py-0.5 uppercase tracking-wider text-slate-300">
                {categoryLabel}
              </span>
            </span>
          )}

          {/* Horizontal Quick-Switch Rail */}
          <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
            {mode === "pvp"
              ? PVP_ITEMS.map((item) => {
                  const active = item.slug === currentSlug;
                  const pending = pendingBySlug[item.slug];
                  return (
                    <Link
                      key={item.slug}
                      href={item.href}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                        active
                          ? item.activeClass
                          : "border-slate-800/90 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:bg-slate-800/90 hover:text-white"
                      }`}
                    >
                      <GameIcon slug={item.slug} className="h-4 w-4 shrink-0" />
                      <span>{pvpLabel(item.slug)}</span>
                      {pending > 0 && (
                        <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white">
                          {pending}
                        </span>
                      )}
                    </Link>
                  );
                })
              : CASINO_CATALOG.slice(0, 12).map((item) => {
                  const active = item.slug === currentSlug;
                  const loc = gameInfo(item.slug, item.name, item.tagline);
                  return (
                    <Link
                      key={item.slug}
                      href={`/games/${item.slug}`}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition lg:hidden ${
                        active
                          ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200 shadow-[0_0_14px_rgba(16,185,129,0.2)]"
                          : "border-slate-800/90 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white"
                      }`}
                    >
                      <GameIcon slug={item.slug} className="h-4 w-4 shrink-0" />
                      <span>{loc.name}</span>
                    </Link>
                  );
                })}

            {/* On desktop Solo pages, show quick PvP jump pills inside the top rail */}
            {mode === "solo" && (
              <div className="hidden items-center gap-1.5 lg:flex">
                <span className="mx-1 text-slate-700">|</span>
                {PVP_ITEMS.map((item) => {
                  const pending = pendingBySlug[item.slug];
                  return (
                    <Link
                      key={item.slug}
                      href={item.href}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-800/80 bg-slate-900/60 px-2.5 py-1 text-[11px] font-bold text-slate-300 transition hover:border-amber-400/50 hover:bg-slate-800 hover:text-white"
                    >
                      <GameIcon slug={item.slug} className="h-3.5 w-3.5 shrink-0" />
                      <span>{pvpLabel(item.slug)}</span>
                      {pending > 0 && (
                        <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white">
                          {pending}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Prev/Next (Solo) + Search All 27 Games Button */}
        <div className="flex shrink-0 items-center justify-between gap-1.5 sm:justify-end">
          {mode === "solo" && prevSolo && nextSolo && (
            <div className="flex items-center gap-1">
              <Link
                href={`/games/${prevSolo.slug}`}
                title={`${t.gameStage.prevGame}: ${gameInfo(prevSolo.slug, prevSolo.name, prevSolo.tagline).name}`}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 transition hover:border-emerald-400/50 hover:text-white"
              >
                <span>‹</span>
                <span className="hidden sm:inline">{t.gameStage.prevGame}</span>
              </Link>
              <Link
                href={`/games/${nextSolo.slug}`}
                title={`${t.gameStage.nextGame}: ${gameInfo(nextSolo.slug, nextSolo.name, nextSolo.tagline).name}`}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 transition hover:border-emerald-400/50 hover:text-white"
              >
                <span className="hidden sm:inline">{t.gameStage.nextGame}</span>
                <span>›</span>
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setSwitcherOpen(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-gradient-to-r from-emerald-500/15 via-cyan-500/15 to-amber-500/15 px-3 py-1.5 text-[11px] font-black text-emerald-200 transition hover:border-emerald-400/65 hover:brightness-110"
          >
            <span>🎮</span>
            <span>{t.gameStage.switchGame}</span>
            <kbd className="hidden rounded border border-white/15 bg-slate-950/70 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-400 sm:inline">
              /
            </kbd>
          </button>
        </div>
      </nav>

      {/* Instant All-27-Games Quick Switcher Modal */}
      {switcherOpen && (
        <dialog
          open
          aria-label={t.gameStage.all27Title}
          className="fixed inset-0 z-[70] m-0 flex h-screen w-screen max-h-none max-w-none items-start justify-center overflow-y-auto border-0 bg-transparent p-3 pt-12 text-inherit sm:p-6 sm:pt-16"
        >
          <button
            type="button"
            aria-label="Close switcher"
            onClick={() => setSwitcherOpen(false)}
            className="fixed inset-0 cursor-default bg-slate-950/80 backdrop-blur-md"
          />
          <div className="nv-fade-slide relative z-10 w-full max-w-2xl overflow-hidden rounded-3xl border border-emerald-400/35 bg-[#0a1020] shadow-2xl shadow-emerald-500/10">
            {/* Modal Header + Live Search */}
            <div className="border-b border-white/[0.08] bg-gradient-to-r from-emerald-950/40 via-[#0d1528] to-amber-950/30 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm font-black text-white">{t.gameStage.all27Title}</div>
                <button
                  type="button"
                  onClick={() => setSwitcherOpen(false)}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  ✕
                </button>
              </div>
              <div className="mt-3">
                <input
                  ref={searchInputRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.gameStage.all27Search}
                  className="w-full rounded-2xl border border-slate-700/80 bg-slate-950/90 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "all", label: t.gameStage.filterAll },
                    { id: "pvp", label: t.gameStage.pvpArenasTab },
                    { id: "originals", label: t.gameStage.filterOriginals },
                    { id: "slots", label: t.gameStage.filterSlots },
                    { id: "table", label: t.gameStage.filterTable },
                  ] as const
                ).map((tabItem) => (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => setModalTab(tabItem.id)}
                    className={`cursor-pointer rounded-xl px-3 py-1 text-[11px] font-bold transition ${
                      modalTab === tabItem.id
                        ? "bg-emerald-400 text-slate-950"
                        : "border border-slate-800 bg-slate-900/80 text-slate-300 hover:text-white"
                    }`}
                  >
                    {tabItem.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Results Body */}
            <div className="max-h-[64dvh] space-y-5 overflow-y-auto p-4 sm:p-5">
              {filteredPvp.length > 0 && (
                <div>
                  <div className="mb-2 text-[10px] font-black uppercase tracking-widest text-amber-300">
                    🏆 {t.gameStage.pvpArenasTab}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {filteredPvp.map((item) => {
                      const active = item.slug === currentSlug;
                      const pending = pendingBySlug[item.slug];
                      return (
                        <Link
                          key={item.slug}
                          href={item.href}
                          onClick={() => setSwitcherOpen(false)}
                          className={`flex items-center justify-between gap-2 rounded-2xl border p-3 transition hover:-translate-y-0.5 ${
                            active
                              ? item.activeClass
                              : "border-slate-800 bg-slate-900/75 text-slate-200 hover:border-amber-400/50 hover:bg-slate-800/90"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-slate-950/80 p-1">
                              <GameIcon slug={item.slug} className="h-8 w-8" />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-black text-white">
                                {pvpLabel(item.slug)}
                              </div>
                              <div className="text-[10px] font-semibold text-amber-300/85">
                                {item.badge}
                              </div>
                            </div>
                          </div>
                          {pending > 0 ? (
                            <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-black text-white">
                              {pending}
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-slate-400">→</span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredSolo.length > 0 && (
                <div>
                  <div className="mb-2 text-[10px] font-black uppercase tracking-widest text-emerald-300">
                    ⚡ {t.gameStage.instantGamesTab}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {filteredSolo.map((item) => {
                      const active = item.slug === currentSlug;
                      const loc = gameInfo(item.slug, item.name, item.tagline);
                      return (
                        <Link
                          key={item.slug}
                          href={`/games/${item.slug}`}
                          onClick={() => setSwitcherOpen(false)}
                          className={`flex items-center justify-between gap-2 rounded-2xl border p-2.5 transition hover:-translate-y-0.5 ${
                            active
                              ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                              : "border-slate-800 bg-slate-900/75 text-slate-200 hover:border-emerald-400/45 hover:bg-slate-800/90"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-slate-950/80 p-1">
                              <GameIcon slug={item.slug} className="h-7 w-7" />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-black text-white">
                                {loc.name}
                              </div>
                              <div className="truncate text-[10px] text-slate-400">
                                {loc.tagline}
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] font-bold text-emerald-300">
                            {(item.rtp * 100).toFixed(1)}%
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredPvp.length === 0 && filteredSolo.length === 0 && (
                <div className="py-10 text-center text-sm text-slate-400">
                  {t.gameStage.noMatchSearch}
                </div>
              )}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}

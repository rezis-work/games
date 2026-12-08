"use client";

import { NeonVaultMark } from "@/components/BrandLogo";
import { useCasino } from "@/components/CasinoProvider";
import { GameIcon } from "@/components/GameIcon";
import { LiveBetsTable } from "@/components/LiveBetsTable";
import { QuickPlayLinkCard } from "@/components/QuickPlayLinkCard";
import { type PlayLinkGame, playLinksApi } from "@/lib/apiTransport";
import { CASINO_CATALOG } from "@/lib/catalog";
import { useI18n } from "@/lib/i18n";
import type { GameCategory } from "@casino/game-sdk";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

type CategoryFilter = "all" | GameCategory;

interface PvpArenaShowcase {
  readonly slug: PlayLinkGame;
  readonly href: string;
  readonly leaderboardHref?: string;
  readonly badge: string;
  readonly stakeBadge: string;
  readonly title: string;
  readonly desc: string;
  readonly cta: string;
  readonly cardBg: string;
  readonly border: string;
  readonly glow: string;
  readonly ctaClass: string;
  readonly badgeClass: string;
}

const TRENDING_SLUGS = [
  "crash",
  "triple-777",
  "gem-cascade",
  "blackjack",
  "plinko",
  "mines",
  "roulette",
  "dragon-tower",
  "video-poker",
  "wheel",
] as const;

export default function CasinoLobbyPage() {
  const router = useRouter();
  const { user, loginAsGuest, claimFaucet } = useCasino();
  const { t, gameInfo, categoryLabel } = useI18n();
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [search, setSearch] = useState("");
  const [catalogMode, setCatalogMode] = useState<"grid" | "carousel">("grid");

  // Hero Spotlight Carousel state
  const [heroIdx, setHeroIdx] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);

  // Instant 1-click quick share feedback for any PvP card
  const [sharingGame, setSharingGame] = useState<PlayLinkGame | null>(null);
  const [quickLinkToast, setQuickLinkToast] = useState<{
    game: PlayLinkGame;
    url: string;
    roomPath: string;
  } | null>(null);

  const pvpTrackRef = useRef<HTMLDivElement | null>(null);
  const trendingTrackRef = useRef<HTMLDivElement | null>(null);
  const catalogTrackRef = useRef<HTMLDivElement | null>(null);

  const pvpArenas: readonly PvpArenaShowcase[] = [
    {
      slug: "checkers",
      href: "/checkers",
      leaderboardHref: "/checkers?tab=leaderboard",
      badge: "NEW • 8×8 & 10×10",
      stakeBadge: "RANKED ELO • BOTS",
      title: "Checkers & Draughts",
      desc: "American Checkers & International 10×10 Flying Kings with Ranked ELO, 5 clocks, AI bots, Tournaments & Daily Puzzles.",
      cta: "Play Checkers",
      cardBg: "from-[#2c0e0e] via-[#1c1317] to-[#121222]",
      border: "border-red-400/55 hover:border-amber-300/90",
      glow: "bg-red-500/25",
      ctaClass: "bg-gradient-to-r from-red-500 to-amber-400 text-slate-950 shadow-red-500/25",
      badgeClass: "border-red-400/50 bg-red-500/20 text-amber-200",
    },
    {
      slug: "word-battle",
      href: "/word-battle",
      leaderboardHref: "/word-battle?tab=leaderboard",
      badge: "NEW • 2–8P",
      stakeBadge: "EN • KA • RU • ES",
      title: "Word Battle Arena",
      desc: "Real-time multiplayer word duels with 8 modes, 6 hints, Daily Challenge, AI bots, Teams & Spectator Mode.",
      cta: "Play Word Battle",
      cardBg: "from-[#072a28] via-[#0d1c2e] to-[#0a1322]",
      border: "border-emerald-400/55 hover:border-emerald-300/90",
      glow: "bg-emerald-400/25",
      ctaClass:
        "bg-gradient-to-r from-emerald-400 to-cyan-300 text-slate-950 shadow-emerald-500/25",
      badgeClass: "border-emerald-400/50 bg-emerald-500/20 text-emerald-200",
    },
    {
      slug: "domino",
      href: "/domino",
      leaderboardHref: "/domino?tab=leaderboard",
      badge: t.lobby.dominoBadge,
      stakeBadge: t.lobby.dominoStakeBadge,
      title: t.lobby.dominoTitle,
      desc: t.lobby.dominoDesc,
      cta: t.lobby.dominoCta,
      cardBg: "from-[#0a2b22] via-[#0e1928] to-[#0a1320]",
      border: "border-emerald-400/45 hover:border-emerald-300/80",
      glow: "bg-emerald-400/20",
      ctaClass:
        "bg-gradient-to-r from-emerald-400 to-teal-300 text-slate-950 shadow-emerald-500/25",
      badgeClass: "border-emerald-400/45 bg-emerald-500/20 text-emerald-200",
    },
    {
      slug: "bura",
      href: "/bura",
      leaderboardHref: "/bura?tab=leaderboard",
      badge: t.lobby.buraBadge,
      stakeBadge: t.lobby.buraStakeBadge,
      title: t.lobby.buraTitle,
      desc: t.lobby.buraDesc,
      cta: t.lobby.buraCta,
      cardBg: "from-[#300d1a] via-[#171022] to-[#101322]",
      border: "border-amber-400/45 hover:border-amber-300/80",
      glow: "bg-amber-400/20",
      ctaClass: "bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 shadow-amber-500/25",
      badgeClass: "border-amber-400/45 bg-amber-500/20 text-amber-200",
    },
    {
      slug: "chess",
      href: "/chess",
      leaderboardHref: "/chess?tab=leaderboard",
      badge: t.lobby.chessBadge,
      stakeBadge: t.lobby.chessStakeBadge,
      title: t.lobby.chessTitle,
      desc: t.lobby.chessDesc,
      cta: t.lobby.chessCta,
      cardBg: "from-[#271a0c] via-[#131829] to-[#0d1421]",
      border: "border-yellow-400/40 hover:border-yellow-300/80",
      glow: "bg-yellow-400/20",
      ctaClass: "bg-gradient-to-r from-yellow-400 to-amber-300 text-slate-950 shadow-yellow-500/25",
      badgeClass: "border-yellow-400/40 bg-yellow-500/20 text-yellow-200",
    },
    {
      slug: "joker",
      href: "/joker",
      leaderboardHref: "/joker?tab=leaderboard",
      badge: t.lobby.jokerBadge,
      stakeBadge: t.lobby.jokerStakeBadge,
      title: t.lobby.jokerTitle,
      desc: t.lobby.jokerDesc,
      cta: t.lobby.jokerCta,
      cardBg: "from-[#241140] via-[#13172b] to-[#110e24]",
      border: "border-purple-400/45 hover:border-purple-300/80",
      glow: "bg-purple-500/25",
      ctaClass: "bg-gradient-to-r from-purple-500 to-fuchsia-500 text-white shadow-purple-500/25",
      badgeClass: "border-purple-400/45 bg-purple-500/20 text-purple-200",
    },
    {
      slug: "durak",
      href: "/durak",
      leaderboardHref: "/durak?tab=leaderboard",
      badge: t.lobby.durakBadge,
      stakeBadge: t.lobby.durakStakeBadge,
      title: t.lobby.durakTitle,
      desc: t.lobby.durakDesc,
      cta: t.lobby.durakCta,
      cardBg: "from-[#290d19] via-[#131727] to-[#0b1f1c]",
      border: "border-rose-400/40 hover:border-rose-300/80",
      glow: "bg-rose-500/20",
      ctaClass: "bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-rose-500/25",
      badgeClass: "border-rose-400/40 bg-rose-500/20 text-rose-200",
    },
    {
      slug: "backgammon",
      href: "/backgammon",
      leaderboardHref: "/backgammon?tab=leaderboard",
      badge: t.lobby.bgBadge,
      stakeBadge: t.lobby.bgStakeBadge,
      title: t.lobby.bgTitle,
      desc: t.lobby.bgDesc,
      cta: t.lobby.bgCta,
      cardBg: "from-[#20150a] via-[#131a29] to-[#0a1d19]",
      border: "border-orange-400/40 hover:border-orange-300/80",
      glow: "bg-orange-400/20",
      ctaClass: "bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 shadow-amber-500/25",
      badgeClass: "border-orange-400/40 bg-orange-500/20 text-amber-200",
    },
  ];

  // Auto-advance hero spotlight carousel every 5.5s (pauses on hover!)
  useEffect(() => {
    if (heroPaused) return;
    const timer = window.setInterval(() => {
      setHeroIdx((i) => (i + 1) % 6);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [heroPaused]);

  const scrollTrack = useCallback((el: HTMLDivElement | null, dir: -1 | 1) => {
    if (!el) return;
    const step = Math.max(280, Math.round(el.clientWidth * 0.78));
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  }, []);

  const handleQuickShareLink = async (game: PlayLinkGame) => {
    if (sharingGame) return;
    setSharingGame(game);
    try {
      if (!user) {
        await loginAsGuest();
      }
      const res = await playLinksApi.create({ game, wager: 5000 });
      const origin =
        typeof window !== "undefined" && window.location?.origin
          ? window.location.origin
          : "https://rezis-games.vercel.app";
      const url = `${origin}${res.sharePath}`;
      try {
        await navigator.clipboard?.writeText(url);
      } catch {
        // ignore clipboard permissions
      }
      setQuickLinkToast({ game, url, roomPath: res.roomPath });
    } catch {
      // fallback to hub
      document.getElementById("play-link-hub")?.scrollIntoView({ behavior: "smooth" });
    } finally {
      setSharingGame(null);
    }
  };

  const activeSpotlight = pvpArenas[heroIdx] ?? pvpArenas[0]!;

  const categories: Array<{ id: CategoryFilter; label: string }> = [
    { id: "all", label: `${categoryLabel("all")} (${CASINO_CATALOG.length})` },
    {
      id: "originals",
      label: `${categoryLabel("originals")} (${CASINO_CATALOG.filter((g) => g.category === "originals").length})`,
    },
    {
      id: "slots",
      label: `${categoryLabel("slots")} (${CASINO_CATALOG.filter((g) => g.category === "slots").length})`,
    },
    {
      id: "table",
      label: `${categoryLabel("table")} (${CASINO_CATALOG.filter((g) => g.category === "table").length})`,
    },
  ];

  const trendingGames = TRENDING_SLUGS.map((s) => CASINO_CATALOG.find((g) => g.slug === s)).filter(
    (g): g is (typeof CASINO_CATALOG)[number] => Boolean(g),
  );

  const filteredGames = CASINO_CATALOG.filter((game) => {
    const matchesCat = category === "all" || game.category === category;
    const q = search.trim().toLowerCase();
    const localized = gameInfo(game.slug, game.name, game.tagline);
    const matchesSearch =
      !q ||
      game.name.toLowerCase().includes(q) ||
      game.tagline.toLowerCase().includes(q) ||
      localized.name.toLowerCase().includes(q) ||
      localized.tagline.toLowerCase().includes(q) ||
      game.slug.includes(q);
    return matchesCat && matchesSearch;
  });

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-6 sm:px-6 sm:py-8">
      {/* Quick-Copied Share Link Toast Banner */}
      {quickLinkToast && (
        <div className="animate-nv-fade-slide fixed bottom-20 left-1/2 z-50 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 rounded-2xl border border-emerald-400/60 bg-[#0b1f1c]/95 p-4 shadow-2xl shadow-emerald-500/25 backdrop-blur-xl sm:bottom-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <GameIcon slug={quickLinkToast.game} className="h-9 w-9 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-black text-emerald-300">{t.playLink.copied}</div>
                <div className="truncate font-mono text-[11px] text-cyan-200">
                  {quickLinkToast.url}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setQuickLinkToast(null)}
              className="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              ✕
            </button>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(quickLinkToast.url);
              }}
              className="cursor-pointer rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs font-black text-cyan-200 hover:bg-cyan-500/25"
            >
              {t.playLink.copyLink}
            </button>
            <button
              type="button"
              onClick={() => {
                const target = quickLinkToast.roomPath;
                setQuickLinkToast(null);
                router.push(target);
              }}
              className="flex-1 cursor-pointer rounded-xl bg-emerald-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-300"
            >
              {t.playLink.openRoom}
            </button>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* 1. CINEMATIC ANIMATED HERO + INTERACTIVE SPOTLIGHT CAROUSEL            */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#0c1a34] via-[#0c1222] to-[#081b1a] p-5 shadow-2xl sm:p-8 lg:p-10">
        {/* Animated Aurora Orbs */}
        <div className="pointer-events-none absolute -left-20 -top-24 h-80 w-80 rounded-full bg-emerald-500/20 blur-3xl animate-nv-aurora" />
        <div className="pointer-events-none absolute -bottom-28 right-1/4 h-80 w-80 rounded-full bg-cyan-500/15 blur-3xl animate-nv-aurora" />
        <div className="pointer-events-none absolute -right-16 top-12 h-64 w-64 rounded-full bg-purple-500/15 blur-3xl" />

        <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          {/* Left Hero Copy & Effortless CTAs */}
          <div className="space-y-5 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-1 text-[11px] font-black uppercase tracking-widest text-emerald-300 backdrop-blur-sm">
              <NeonVaultMark className="h-4 w-4" />
              <span>{t.home.eyebrow}</span>
            </div>

            <h1 className="text-3xl font-black leading-[1.08] tracking-tight text-white sm:text-5xl">
              {t.lobby.heroTitlePrefix}{" "}
              <span className="animate-nv-shimmer bg-gradient-to-r from-emerald-300 via-cyan-300 to-amber-300 bg-clip-text text-transparent">
                {t.lobby.heroTitleAccent}
              </span>
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
              {t.lobby.heroDesc}
            </p>

            {/* Primary Effortless CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById("play-link-hub")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" })
                }
                className="cursor-pointer rounded-2xl bg-gradient-to-r from-cyan-400 via-emerald-400 to-teal-300 px-5 py-3.5 text-sm font-black text-slate-950 shadow-xl shadow-emerald-500/25 transition hover:scale-[1.02] hover:brightness-110"
              >
                {t.home.heroCtaPlayLink}
              </button>

              {user ? (
                <button
                  type="button"
                  onClick={() => void claimFaucet()}
                  className="cursor-pointer rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-5 py-3.5 text-sm font-black text-emerald-200 transition hover:bg-emerald-500/25"
                >
                  {t.home.heroCtaFaucet}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void loginAsGuest()}
                  className="cursor-pointer rounded-2xl border border-amber-400/45 bg-amber-500/15 px-5 py-3.5 text-sm font-black text-amber-200 transition hover:bg-amber-500/25"
                >
                  {t.home.heroCtaDemo}
                </button>
              )}
            </div>

            {/* Compact Live Trust Metrics */}
            <div className="grid grid-cols-3 gap-2.5 pt-2 sm:max-w-md">
              <div className="rounded-2xl border border-white/[0.08] bg-slate-950/60 px-3 py-2.5 backdrop-blur-sm">
                <div className="font-mono text-lg font-black text-emerald-400">6 PvP</div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {t.common.arenas}
                </div>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-slate-950/60 px-3 py-2.5 backdrop-blur-sm">
                <div className="font-mono text-lg font-black text-amber-300">0% Rake</div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {t.lobby.statPayouts}
                </div>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-slate-950/60 px-3 py-2.5 backdrop-blur-sm">
                <div className="font-mono text-lg font-black text-cyan-300">21 Live</div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {t.lobby.statOriginalsRtp} 99%
                </div>
              </div>
            </div>
          </div>

          {/* Right: Interactive Auto-Advancing Featured Arena Spotlight Carousel */}
          <div
            className="lg:col-span-6"
            onMouseEnter={() => setHeroPaused(true)}
            onMouseLeave={() => setHeroPaused(false)}
          >
            <div
              key={activeSpotlight.slug}
              className={`animate-nv-fade-slide relative overflow-hidden rounded-3xl border bg-gradient-to-br p-6 shadow-2xl ${activeSpotlight.cardBg} ${activeSpotlight.border}`}
            >
              <div
                className={`pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full blur-3xl ${activeSpotlight.glow}`}
              />

              {/* Top Carousel Controls */}
              <div className="relative flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-widest ${activeSpotlight.badgeClass}`}
                >
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  {activeSpotlight.badge}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Previous featured arena"
                    onClick={() => setHeroIdx((i) => (i - 1 + pvpArenas.length) % pvpArenas.length)}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-slate-950/70 text-xs font-black text-slate-200 transition hover:border-white/30 hover:bg-slate-900"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    aria-label="Next featured arena"
                    onClick={() => setHeroIdx((i) => (i + 1) % pvpArenas.length)}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-slate-950/70 text-xs font-black text-slate-200 transition hover:border-white/30 hover:bg-slate-900"
                  >
                    ›
                  </button>
                </div>
              </div>

              {/* Spotlight Content */}
              <div className="relative mt-5 flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                <div className="animate-nv-float flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl border border-white/15 bg-slate-950/80 p-2 shadow-2xl">
                  <GameIcon slug={activeSpotlight.slug} className="h-20 w-20" />
                </div>
                <div className="space-y-2">
                  <div className="inline-block rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    {activeSpotlight.stakeBadge}
                  </div>
                  <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                    {activeSpotlight.title}
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-300">{activeSpotlight.desc}</p>
                </div>
              </div>

              {/* Spotlight CTAs */}
              <div className="relative mt-6 flex flex-wrap items-center gap-2.5">
                <Link
                  href={activeSpotlight.href}
                  className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs font-black shadow-lg transition hover:scale-[1.01] hover:brightness-110 sm:flex-none ${activeSpotlight.ctaClass}`}
                >
                  <span>{t.home.spotlightPlay}</span>
                </Link>
                <button
                  type="button"
                  disabled={sharingGame !== null}
                  onClick={() => void handleQuickShareLink(activeSpotlight.slug)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/15 px-4 py-3 text-xs font-black text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
                >
                  {sharingGame === activeSpotlight.slug
                    ? t.playLink.generatingBtn
                    : t.home.spotlightLink}
                </button>
              </div>

              {/* Interactive Dots + Auto-Play Progress Bar */}
              <div className="relative mt-5 space-y-2">
                <div className="flex items-center gap-1.5">
                  {pvpArenas.map((a, idx) => (
                    <button
                      key={a.slug}
                      type="button"
                      onClick={() => setHeroIdx(idx)}
                      className={`h-1.5 cursor-pointer rounded-full transition-all ${
                        idx === heroIdx ? "w-8 bg-emerald-400" : "w-2 bg-white/20 hover:bg-white/40"
                      }`}
                      aria-label={a.title}
                    />
                  ))}
                </div>
                {!heroPaused && (
                  <div className="h-0.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      key={`prog-${heroIdx}`}
                      className="animate-nv-progress h-full w-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-300"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* 2. ULTRA-CLEAR "HOW IT WORKS IN 3 STEPS" GUIDE                         */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      <section className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        {[
          {
            icon: "🎮",
            title: t.home.step1Title,
            desc: t.home.step1Desc,
            accent: "border-emerald-500/25 from-emerald-500/10",
          },
          {
            icon: "🔗",
            title: t.home.step2Title,
            desc: t.home.step2Desc,
            accent: "border-cyan-500/25 from-cyan-500/10",
          },
          {
            icon: "⚡",
            title: t.home.step3Title,
            desc: t.home.step3Desc,
            accent: "border-amber-500/25 from-amber-500/10",
          },
        ].map((step) => (
          <div
            key={step.title}
            className={`rounded-2xl border bg-gradient-to-br via-slate-950/80 to-slate-950/90 p-4 shadow-lg transition hover:-translate-y-0.5 ${step.accent}`}
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-slate-900 text-lg">
                {step.icon}
              </span>
              <div>
                <h3 className="text-sm font-black text-white">{step.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{step.desc}</p>
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* 3. INSTANT SHAREABLE PLAY LINK STUDIO (HOMEPAGE HUB)                   */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      <QuickPlayLinkCard />

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* 3A0. BILLIARDS & POOL CHAMPIONSHIP HALL (8-BALL, 9-BALL & PYRAMID)     */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      <Link
        href="/billiards"
        className="group relative block overflow-hidden rounded-3xl border border-emerald-400/50 bg-gradient-to-r from-[#07261f] via-[#0d1c2e] to-[#23190b] p-5 shadow-2xl transition hover:-translate-y-0.5 hover:border-emerald-300/85 sm:p-6"
      >
        <div
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-emerald-400/20 blur-3xl transition group-hover:bg-emerald-400/35"
          aria-hidden="true"
        />
        <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4 sm:items-center">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/45 bg-slate-950/85 p-1 shadow-lg shadow-emerald-500/20 transition group-hover:scale-105">
              <GameIcon slug="billiards" className="h-12 w-12" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-emerald-200">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                NEW • 8-BALL • 9-BALL • RUSSIAN PYRAMID • 60FPS PHYSICS + SPIN
              </div>
              <h2 className="mt-1.5 text-lg font-black text-white sm:text-xl">
                Billiards &amp; Pool Championship Hall — WPA Pool &amp; IPC Russian Pyramid
              </h2>
              <p className="mt-0.5 text-xs text-slate-300">
                Real 120Hz table physics, cue-tip English spin, Ghost-Ball laser sight, crisp
                acoustic audio, 3-tier AI bots ($0) &amp; 1v1 Friend PvP with ELO!
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-300 px-5 py-3 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-emerald-500/25 transition group-hover:brightness-110">
            <span>🎱 {t.common.billiardsShort}</span>
            <span>→</span>
          </span>
        </div>
      </Link>

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* 3A. AMONG US: SIDEMEN CHAOS (4–12P PIXIJS + TALKING NPC BOTS)          */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      <Link
        href="/impostor"
        className="group relative block overflow-hidden rounded-3xl border border-rose-400/45 bg-gradient-to-r from-[#240b1e] via-[#101830] to-[#081d26] p-5 shadow-2xl transition hover:-translate-y-0.5 hover:border-rose-300/80 sm:p-6"
      >
        <div
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-rose-500/20 blur-3xl transition group-hover:bg-rose-500/30"
          aria-hidden="true"
        />
        <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4 sm:items-center">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-rose-400/40 bg-slate-950/80 p-1 shadow-lg shadow-rose-500/20 transition group-hover:scale-105">
              <GameIcon slug="impostor" className="h-12 w-12" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/45 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-200">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
                NEW • 4–12 PLAYERS • PIXIJS REAL-TIME • SMART NPC BOTS
              </div>
              <h2 className="mt-1.5 text-lg font-black text-white sm:text-xl">
                Among Us: Sidemen Chaos Edition — Sheriff, Jester, Vents &amp; Sabotages
              </h2>
              <p className="mt-0.5 text-xs text-slate-300">
                Launch an instant 10P or 12P Starship filled with talking Sidemen NPC Bots, or share
                a live lobby link with up to 12 friends!
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-500 via-amber-400 to-cyan-400 px-5 py-3 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-rose-500/25 transition group-hover:brightness-110">
            <span>🚀 {t.common.impostorShort}</span>
            <span>→</span>
          </span>
        </div>
      </Link>

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* 3B. LIVE FOOTBALL BOOKMAKER BANNER                                     */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      <Link
        href="/sports"
        className="group relative block overflow-hidden rounded-3xl border border-emerald-400/40 bg-gradient-to-r from-[#092419] via-[#0b182a] to-[#0a231c] p-5 shadow-2xl transition hover:-translate-y-0.5 hover:border-emerald-300/75 sm:p-6"
      >
        <div
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-emerald-400/20 blur-3xl transition group-hover:bg-emerald-400/30"
          aria-hidden="true"
        />
        <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4 sm:items-center">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/15 text-3xl shadow-lg shadow-emerald-500/15 transition group-hover:scale-105">
              ⚽
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-emerald-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                {t.sports.eyebrow}
              </div>
              <h2 className="mt-1.5 text-lg font-black text-white sm:text-xl">
                {t.sports.title} — 1X2, Double Chance, O/U 2.5, BTTS &amp; Express
              </h2>
              <p className="mt-0.5 text-xs text-slate-300">{t.sports.subtitle}</p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-300 px-5 py-3 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-emerald-500/25 transition group-hover:brightness-110">
            <span>⚽ {t.common.sportsShort}</span>
            <span>→</span>
          </span>
        </div>
      </Link>

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* 4. MULTIPLAYER PvP ARENAS — INTERACTIVE HORIZONTAL CAROUSEL            */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
              {t.home.pvpCarouselTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">{t.home.pvpCarouselSub}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Scroll PvP arenas left"
              onClick={() => scrollTrack(pvpTrackRef.current, -1)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-sm font-black text-white transition hover:border-emerald-400/60 hover:bg-slate-800"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Scroll PvP arenas right"
              onClick={() => scrollTrack(pvpTrackRef.current, 1)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-sm font-black text-white transition hover:border-emerald-400/60 hover:bg-slate-800"
            >
              ›
            </button>
          </div>
        </div>

        <div
          ref={pvpTrackRef}
          className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 pt-1"
        >
          {pvpArenas.map((arena) => (
            <div
              key={arena.slug}
              className={`group relative flex w-[300px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-3xl border bg-gradient-to-br p-5 shadow-xl transition-all duration-300 hover:-translate-y-1.5 sm:w-[355px] ${arena.cardBg} ${arena.border}`}
            >
              <div
                className={`pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full blur-3xl transition-opacity group-hover:opacity-100 ${arena.glow}`}
              />
              <div className="relative space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-slate-950/80 p-1.5 shadow-lg transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3">
                    <GameIcon slug={arena.slug} className="h-14 w-14" />
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${arena.badgeClass}`}
                    >
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                      {arena.badge}
                    </span>
                    <span className="rounded-full border border-white/10 bg-slate-950/70 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                      {arena.stakeBadge}
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="text-lg font-black text-white">{arena.title}</h3>
                  <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-slate-300">
                    {arena.desc}
                  </p>
                </div>
              </div>

              <div className="relative mt-5 flex flex-wrap items-center gap-2">
                <Link
                  href={arena.href}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-black shadow-lg transition hover:brightness-110 ${arena.ctaClass}`}
                >
                  <span>{arena.cta}</span>
                  <span>→</span>
                </Link>
                <button
                  type="button"
                  disabled={sharingGame !== null}
                  onClick={() => void handleQuickShareLink(arena.slug)}
                  title={t.playLink.generateBtn}
                  className="cursor-pointer rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-2.5 text-xs font-black text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
                >
                  {sharingGame === arena.slug ? "..." : t.playLink.shareBtnShort}
                </button>
                {arena.leaderboardHref && (
                  <Link
                    href={arena.leaderboardHref}
                    title={t.common.leaderboard}
                    className="inline-flex items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-2.5 text-xs font-bold text-amber-300 transition hover:bg-slate-800"
                  >
                    🏆
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* 5. TRENDING INSTANT ORIGINALS CAROUSEL                                 */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
              🔥 {t.home.trendingTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">{t.home.trendingSub}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Scroll trending left"
              onClick={() => scrollTrack(trendingTrackRef.current, -1)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-sm font-black text-white transition hover:border-cyan-400/60 hover:bg-slate-800"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Scroll trending right"
              onClick={() => scrollTrack(trendingTrackRef.current, 1)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-sm font-black text-white transition hover:border-cyan-400/60 hover:bg-slate-800"
            >
              ›
            </button>
          </div>
        </div>

        <div
          ref={trendingTrackRef}
          className="no-scrollbar flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-2 pt-1"
        >
          {trendingGames.map((game) => {
            const loc = gameInfo(game.slug, game.name, game.tagline);
            return (
              <Link
                key={game.slug}
                href={`/games/${game.slug}`}
                className={`group relative flex w-[215px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl border border-slate-800/90 bg-gradient-to-br p-4 shadow-lg transition-all duration-300 hover:-translate-y-1.5 hover:border-cyan-400/60 ${game.gradient}`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/15 bg-slate-950/75 p-1 transition-transform duration-300 group-hover:scale-110">
                    <GameIcon slug={game.slug} className="h-10 w-10" />
                  </div>
                  <span className="rounded-full bg-slate-950/75 px-2 py-0.5 font-mono text-[10px] font-black text-amber-300">
                    {game.maxPayoutMultiplier.toLocaleString()}x
                  </span>
                </div>
                <div className="mt-4">
                  <div className="text-sm font-black text-white">{loc.name}</div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-300">
                    {loc.tagline}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px] font-black text-emerald-300">
                  <span>{t.common.playNow}</span>
                  <span className="font-mono text-[10px] text-slate-400">
                    RTP {(game.rtp * 100).toFixed(1)}%
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* 6. ALL 21 INSTANT CASINO GAMES (FILTERABLE GRID OR CAROUSEL)           */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-2 text-lg font-black text-white">{t.home.allCatalogTitle}</h2>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  category === cat.id
                    ? "bg-emerald-400 text-slate-950 shadow-md"
                    : "border border-slate-800 bg-slate-900/80 text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.lobby.searchPlaceholder}
              className="w-full rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none sm:w-56"
            />
            <div className="hidden items-center rounded-xl border border-slate-800 bg-slate-950/75 p-0.5 sm:flex">
              <button
                type="button"
                onClick={() => setCatalogMode("grid")}
                className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                  catalogMode === "grid"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {t.home.viewGrid}
              </button>
              <button
                type="button"
                onClick={() => setCatalogMode("carousel")}
                className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                  catalogMode === "carousel"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {t.home.viewCarousel}
              </button>
            </div>
          </div>
        </div>

        {catalogMode === "carousel" ? (
          <div className="relative">
            <div
              ref={catalogTrackRef}
              className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 pt-1"
            >
              {filteredGames.map((game) => {
                const loc = gameInfo(game.slug, game.name, game.tagline);
                return (
                  <Link
                    key={game.slug}
                    href={`/games/${game.slug}`}
                    className={`group relative flex w-[250px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl border border-slate-800/90 bg-gradient-to-br p-5 shadow-lg transition-all duration-300 hover:-translate-y-1 hover:border-emerald-400/60 ${game.gradient}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-slate-950/75 p-1.5 transition-transform group-hover:scale-110">
                        <GameIcon slug={game.slug} className="h-12 w-12" />
                      </div>
                      <span className="rounded-full border border-white/10 bg-slate-950/70 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                        {game.maxPayoutMultiplier.toLocaleString()}x
                      </span>
                    </div>
                    <div className="mt-4 space-y-1">
                      <h3 className="text-base font-black text-white">{loc.name}</h3>
                      <p className="line-clamp-2 text-xs text-slate-300">{loc.tagline}</p>
                    </div>
                    <div className="mt-4 flex items-center justify-between text-xs font-black text-emerald-300">
                      <span>{t.common.playNow}</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        RTP {(game.rtp * 100).toFixed(1)}%
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredGames.map((game) => {
              const loc = gameInfo(game.slug, game.name, game.tagline);
              return (
                <Link
                  key={game.slug}
                  href={`/games/${game.slug}`}
                  className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800/90 bg-gradient-to-br p-5 shadow-lg transition-all duration-300 hover:-translate-y-1 hover:border-emerald-400/55 hover:shadow-emerald-500/10 ${game.gradient}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-slate-950/75 p-1.5 transition-transform duration-300 group-hover:scale-110">
                      <GameIcon slug={game.slug} className="h-12 w-12" />
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="rounded-full border border-white/10 bg-slate-950/70 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                        {game.maxPayoutMultiplier.toLocaleString()}x
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        RTP {(game.rtp * 100).toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="mt-4 space-y-1">
                    <h3 className="text-base font-black text-white">{loc.name}</h3>
                    <p className="line-clamp-2 text-xs leading-relaxed text-slate-300">
                      {loc.tagline}
                    </p>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-black text-emerald-300 transition-transform group-hover:translate-x-1">
                    <span>{t.common.playNow}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Live Casino Feed */}
      <LiveBetsTable />
    </div>
  );
}

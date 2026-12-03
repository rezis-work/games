"use client";

import { NeonVaultMark } from "@/components/BrandLogo";
import { useCasino } from "@/components/CasinoProvider";
import { GameIcon } from "@/components/GameIcon";
import { LiveBetsTable } from "@/components/LiveBetsTable";
import { CASINO_CATALOG } from "@/lib/catalog";
import { useI18n } from "@/lib/i18n";
import type { GameCategory } from "@casino/game-sdk";
import Link from "next/link";
import { useState } from "react";

type CategoryFilter = "all" | GameCategory;

export default function CasinoLobbyPage() {
  const { user, loginAsGuest, claimFaucet } = useCasino();
  const { t, gameInfo, categoryLabel } = useI18n();
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [search, setSearch] = useState("");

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
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-800/90 bg-gradient-to-br from-[#0f1c36] via-[#0d1424] to-[#091a1c] p-6 shadow-2xl sm:p-10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-emerald-300">
              <NeonVaultMark className="h-4 w-4" />
              <span>
                {CASINO_CATALOG.length} {t.lobby.badgeGames}
              </span>
              <span>•</span>
              <span>{t.lobby.badgeInstant}</span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-5xl">
              {t.lobby.heroTitlePrefix}{" "}
              <span className="bg-gradient-to-r from-emerald-400 to-cyan-300 bg-clip-text text-transparent">
                {t.lobby.heroTitleAccent}
              </span>
            </h1>
            <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
              {t.lobby.heroDesc}
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              {user ? (
                <button
                  type="button"
                  onClick={() => void claimFaucet()}
                  className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-3 text-sm font-black text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400"
                >
                  {t.lobby.claimCreditsBtn}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void loginAsGuest()}
                  className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-3 text-sm font-black text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400"
                >
                  {t.lobby.startInstantBtn}
                </button>
              )}
              <Link
                href="/games/crash"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-5 py-3 text-sm font-bold text-white transition hover:border-amber-500/50 hover:bg-slate-800"
              >
                <GameIcon slug="crash" className="h-5 w-5" />
                <span>{t.lobby.launchCrash}</span>
              </Link>
              <Link
                href="/games/triple-777"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-5 py-3 text-sm font-semibold text-slate-300 transition hover:text-white"
              >
                <GameIcon slug="triple-777" className="h-5 w-5" />
                <span>{t.lobby.playTriple777}</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t.lobby.statOriginalsRtp}
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-emerald-400">99.0%</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t.lobby.statMaxMult}
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-amber-400">1,000x+</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t.lobby.statPayouts}
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-cyan-300">
                {t.lobby.statInstant}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t.lobby.statTotalGames}
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-white">
                {CASINO_CATALOG.length} {t.lobby.statLiveSuffix}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Multiplayer PvP Arenas (Dominoes, 3-Card Bura, Chess, Georgian Joker 4P, Durak & Backgammon) */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Dominoes PvP & NPC Spotlight */}
        <div className="relative overflow-hidden rounded-3xl border border-emerald-400/45 bg-gradient-to-br from-[#0a2720] via-[#101926] to-[#0b1320] p-6 shadow-xl">
          <div className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-emerald-400/20 blur-3xl" />
          <div className="relative flex h-full flex-col justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/45 bg-slate-950/75 p-1.5 shadow-lg">
                <GameIcon slug="domino" className="h-14 w-14" />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-emerald-200">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
                    {t.lobby.dominoBadge}
                  </span>
                  <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                    {t.lobby.dominoStakeBadge}
                  </span>
                </div>
                <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
                  {t.lobby.dominoTitle}
                </h2>
                <p className="text-xs leading-relaxed text-slate-300">{t.lobby.dominoDesc}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/domino"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110"
              >
                <span>{t.lobby.dominoCta}</span>
                <span>→</span>
              </Link>
              <Link
                href="/domino?tab=leaderboard"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-900/90 px-3.5 py-2.5 text-xs font-bold text-slate-200 transition hover:border-emerald-400/50 hover:bg-slate-800 hover:text-white"
              >
                <span>🏆</span>
                <span>{t.common.leaderboard}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* 3-Card Bura PvP & NPC Spotlight */}
        <div className="relative overflow-hidden rounded-3xl border border-amber-400/45 bg-gradient-to-br from-[#2d0c18] via-[#170f1d] to-[#111422] p-6 shadow-xl">
          <div className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-amber-400/20 blur-3xl" />
          <div className="relative flex h-full flex-col justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-amber-400/45 bg-slate-950/75 p-1.5 shadow-lg">
                <GameIcon slug="bura" className="h-14 w-14" />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-amber-200">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    {t.lobby.buraBadge}
                  </span>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    {t.lobby.buraStakeBadge}
                  </span>
                </div>
                <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
                  {t.lobby.buraTitle}
                </h2>
                <p className="text-xs leading-relaxed text-slate-300">{t.lobby.buraDesc}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/bura"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-amber-500/25 transition hover:brightness-110"
              >
                <span>{t.lobby.buraCta}</span>
                <span>→</span>
              </Link>
              <Link
                href="/bura?tab=leaderboard"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-900/90 px-3.5 py-2.5 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:bg-slate-800 hover:text-white"
              >
                <span>🏆</span>
                <span>{t.common.leaderboard}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Chess PvP & NPC Spotlight */}
        <div className="relative overflow-hidden rounded-3xl border border-amber-400/40 bg-gradient-to-br from-[#23180c] via-[#131829] to-[#0d1421] p-6 shadow-xl">
          <div className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-amber-400/20 blur-3xl" />
          <div className="relative flex h-full flex-col justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-slate-950/75 p-1.5 shadow-lg">
                <GameIcon slug="chess" className="h-14 w-14" />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-amber-200">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    {t.lobby.chessBadge}
                  </span>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    {t.lobby.chessStakeBadge}
                  </span>
                </div>
                <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
                  {t.lobby.chessTitle}
                </h2>
                <p className="text-xs leading-relaxed text-slate-300">{t.lobby.chessDesc}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/chess"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-amber-500/25 transition hover:brightness-110"
              >
                <span>{t.lobby.chessCta}</span>
                <span>→</span>
              </Link>
              <Link
                href="/chess?tab=leaderboard"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-900/90 px-3.5 py-2.5 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:bg-slate-800 hover:text-white"
              >
                <span>🏆</span>
                <span>{t.common.leaderboard}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Georgian Joker 4P Spotlight */}
        <div className="relative overflow-hidden rounded-3xl border border-purple-500/40 bg-gradient-to-br from-[#21103a] via-[#13172b] to-[#110e24] p-6 shadow-xl">
          <div className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-purple-500/20 blur-3xl" />
          <div className="relative flex h-full flex-col justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-purple-400/40 bg-slate-950/75 p-1.5 shadow-lg">
                <GameIcon slug="joker" className="h-14 w-14" />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-400/40 bg-purple-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-purple-200">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
                    {t.lobby.jokerBadge}
                  </span>
                  <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                    {t.lobby.jokerStakeBadge}
                  </span>
                </div>
                <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
                  {t.lobby.jokerTitle}
                </h2>
                <p className="text-xs leading-relaxed text-slate-300">{t.lobby.jokerDesc}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/joker"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-500 to-fuchsia-500 px-4 py-2.5 text-xs font-black text-white shadow-lg shadow-purple-500/25 transition hover:brightness-110"
              >
                <span>{t.lobby.jokerCta}</span>
                <span>→</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Durak PvP Spotlight */}
        <div className="relative overflow-hidden rounded-3xl border border-rose-500/35 bg-gradient-to-br from-[#230c17] via-[#131727] to-[#0b1f1c] p-6 shadow-xl">
          <div className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-rose-500/15 blur-3xl" />
          <div className="relative flex h-full flex-col justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-rose-400/35 bg-slate-950/75 p-1.5 shadow-lg">
                <GameIcon slug="durak" className="h-14 w-14" />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    {t.lobby.durakBadge}
                  </span>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    {t.lobby.durakStakeBadge}
                  </span>
                </div>
                <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
                  {t.lobby.durakTitle}
                </h2>
                <p className="text-xs leading-relaxed text-slate-300">{t.lobby.durakDesc}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/durak"
                className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-xs font-black text-white shadow-lg shadow-rose-500/20 transition hover:bg-rose-400"
              >
                <span>{t.lobby.durakCta}</span>
                <span>→</span>
              </Link>
              <Link
                href="/durak?tab=leaderboard"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-900/90 px-3.5 py-2.5 text-xs font-bold text-slate-200 transition hover:border-rose-400/50 hover:bg-slate-800 hover:text-white"
              >
                <span>🏆</span>
                <span>{t.common.leaderboard}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Backgammon PvP Spotlight */}
        <div className="relative overflow-hidden rounded-3xl border border-amber-500/30 bg-gradient-to-br from-[#1c130b] via-[#131a29] to-[#0a1d19] p-6 shadow-xl">
          <div className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-amber-500/15 blur-3xl" />
          <div className="relative flex h-full flex-col justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-amber-400/30 bg-slate-950/75 p-1.5 shadow-lg">
                <GameIcon slug="backgammon" className="h-14 w-14" />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-amber-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    {t.lobby.bgBadge}
                  </span>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    {t.lobby.bgStakeBadge}
                  </span>
                </div>
                <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
                  {t.lobby.bgTitle}
                </h2>
                <p className="text-xs leading-relaxed text-slate-300">{t.lobby.bgDesc}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/backgammon"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300"
              >
                <span>{t.lobby.bgCta}</span>
                <span>→</span>
              </Link>
              <Link
                href="/backgammon?tab=leaderboard"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-900/90 px-3.5 py-2.5 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:bg-slate-800 hover:text-white"
              >
                <span>🏆</span>
                <span>{t.common.leaderboard}</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-bold transition ${
                  category === cat.id
                    ? "bg-emerald-500 text-slate-950"
                    : "border border-slate-800 bg-[#0d1424] text-slate-300 hover:border-slate-700 hover:text-white"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.lobby.searchPlaceholder}
            className="w-full rounded-xl border border-slate-800 bg-[#0d1424] px-4 py-2 text-xs text-white outline-none focus:border-emerald-500 sm:w-64"
          />
        </div>

        {/* 21 Casino Game Cards Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {filteredGames.map((game) => {
            const loc = gameInfo(game.slug, game.name, game.tagline);
            return (
              <Link
                key={game.slug}
                href={`/games/${game.slug}`}
                className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0d1424] transition duration-200 hover:-translate-y-1 hover:border-emerald-500/50 hover:shadow-xl hover:shadow-emerald-500/10"
              >
                <div
                  className={`relative flex h-36 flex-col items-center justify-center bg-gradient-to-br ${game.gradient} p-4`}
                >
                  <span className="absolute right-2.5 top-2.5 rounded-md bg-slate-950/75 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300 backdrop-blur">
                    {(game.rtp * 100).toFixed(1)}% RTP
                  </span>
                  <span className="transition duration-200 group-hover:scale-110">
                    <GameIcon
                      slug={game.slug}
                      className="h-16 w-16 drop-shadow-[0_6px_18px_rgba(0,0,0,0.55)]"
                    />
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-black text-white group-hover:text-emerald-300">
                        {loc.name}
                      </h3>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                      {loc.tagline}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-[10px]">
                    <span className="font-bold uppercase tracking-wider text-slate-500">
                      {categoryLabel(game.category)}
                    </span>
                    <span className="font-mono font-bold text-amber-300">{t.common.playNow}</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Live WebSocket Casino Feed */}
      <LiveBetsTable />
    </div>
  );
}

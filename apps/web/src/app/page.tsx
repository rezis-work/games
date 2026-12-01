"use client";

import { NeonVaultMark } from "@/components/BrandLogo";
import { useCasino } from "@/components/CasinoProvider";
import { GameIcon } from "@/components/GameIcon";
import { LiveBetsTable } from "@/components/LiveBetsTable";
import { CASINO_CATALOG } from "@/lib/catalog";
import type { GameCategory } from "@casino/game-sdk";
import Link from "next/link";
import { useState } from "react";

type CategoryFilter = "all" | GameCategory;

const CATEGORIES: Array<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: `All Games (${CASINO_CATALOG.length})` },
  {
    id: "originals",
    label: `Originals (${CASINO_CATALOG.filter((g) => g.category === "originals").length})`,
  },
  { id: "slots", label: `Slots (${CASINO_CATALOG.filter((g) => g.category === "slots").length})` },
  {
    id: "table",
    label: `Table & Cards (${CASINO_CATALOG.filter((g) => g.category === "table").length})`,
  },
];

export default function CasinoLobbyPage() {
  const { user, loginAsGuest, claimFaucet } = useCasino();
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [search, setSearch] = useState("");

  const filteredGames = CASINO_CATALOG.filter((game) => {
    const matchesCat = category === "all" || game.category === category;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      game.name.toLowerCase().includes(q) ||
      game.tagline.toLowerCase().includes(q) ||
      game.slug.includes(q);
    return matchesCat && matchesSearch;
  });

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-800/90 bg-gradient-to-br from-[#0f1c36] via-[#0d1424] to-[#091a1c] p-8 shadow-2xl sm:p-10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-emerald-300">
              <NeonVaultMark className="h-4 w-4" />
              <span>{CASINO_CATALOG.length} Exclusive Casino Games</span>
              <span>•</span>
              <span>Instant Play</span>
            </div>
            <h1 className="text-3xl font-black tracking-tight text-white sm:text-5xl">
              Originals, Video Slots & Classic Tables —{" "}
              <span className="bg-gradient-to-r from-emerald-400 to-cyan-300 bg-clip-text text-transparent">
                All In One Vault
              </span>
            </h1>
            <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
              Spin 20-line Neon Vault Slots, tumble 6×5 Gem Cascade, ride the Crash rocket, or hit
              the Baccarat, Blackjack, Sic Bo, and European Roulette tables with smooth 60fps
              gameplay.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              {user ? (
                <button
                  type="button"
                  onClick={() => void claimFaucet()}
                  className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-3 text-sm font-black text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400"
                >
                  Claim +$1,000 Credits
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void loginAsGuest()}
                  className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-3 text-sm font-black text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400"
                >
                  Start Instant Play ($1,000 Credits)
                </button>
              )}
              <Link
                href="/games/crash"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-5 py-3 text-sm font-bold text-white transition hover:border-amber-500/50 hover:bg-slate-800"
              >
                <GameIcon slug="crash" className="h-5 w-5" />
                <span>Launch Crash</span>
              </Link>
              <Link
                href="/games/triple-777"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-5 py-3 text-sm font-semibold text-slate-300 transition hover:text-white"
              >
                <GameIcon slug="triple-777" className="h-5 w-5" />
                <span>Play Triple 777</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Originals RTP
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-emerald-400">99.0%</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Max Multiplier
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-amber-400">1,000x+</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Payouts
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-cyan-300">Instant</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Games
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-white">
                {CASINO_CATALOG.length} Live
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live 1v1 Multiplayer PvP Arenas (Durak & Backgammon) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
                    New • 1v1 Card PvP
                  </span>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    $50 Default • 0% Rake
                  </span>
                </div>
                <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
                  Durak PvP Arena (36-Card)
                </h2>
                <p className="text-xs leading-relaxed text-slate-300">
                  Classic Russian Durak — Podkidnoy (Throw-in) & Perevodnoy (Transfer). Challenge
                  friends, agree on stakes, empty your hand first, and climb ELO!
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/durak"
                className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-xs font-black text-white shadow-lg shadow-rose-500/20 transition hover:bg-rose-400"
              >
                <span>Play Durak PvP</span>
                <span>→</span>
              </Link>
              <Link
                href="/durak?tab=leaderboard"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-900/90 px-3.5 py-2.5 text-xs font-bold text-slate-200 transition hover:border-rose-400/50 hover:bg-slate-800 hover:text-white"
              >
                <span>🏆</span>
                <span>Leaderboard</span>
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
                    Live 1v1 Board PvP
                  </span>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    $50 Default • 0% Rake
                  </span>
                </div>
                <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
                  Backgammon PvP Arena
                </h2>
                <p className="text-xs leading-relaxed text-slate-300">
                  Add friends, agree on match stakes, play on a live walnut & emerald board, retry
                  for instant rematches, and compete on the ELO leaderboard.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/backgammon"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300"
              >
                <span>Play Backgammon PvP</span>
                <span>→</span>
              </Link>
              <Link
                href="/backgammon?tab=leaderboard"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-900/90 px-3.5 py-2.5 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:bg-slate-800 hover:text-white"
              >
                <span>🏆</span>
                <span>Leaderboard</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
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
            placeholder="Search games (e.g. Blackjack, Slots)..."
            className="w-full rounded-xl border border-slate-800 bg-[#0d1424] px-4 py-2 text-xs text-white outline-none focus:border-emerald-500 sm:w-64"
          />
        </div>

        {/* 10 Casino Game Cards Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {filteredGames.map((game) => (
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
                      {game.name}
                    </h3>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                    {game.tagline}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-[10px]">
                  <span className="font-bold uppercase tracking-wider text-slate-500">
                    {game.category}
                  </span>
                  <span className="font-mono font-bold text-amber-300">Play Now →</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Live WebSocket Casino Feed */}
      <LiveBetsTable />
    </div>
  );
}

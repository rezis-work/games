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

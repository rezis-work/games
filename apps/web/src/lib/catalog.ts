import { BACCARAT_MANIFEST } from "@casino/game-baccarat/manifest";
import { BLACKJACK_MANIFEST } from "@casino/game-blackjack/manifest";
import { COIN_FLIP_MANIFEST } from "@casino/game-coin-flip/manifest";
import { CRASH_MANIFEST } from "@casino/game-crash/manifest";
import { DICE_MANIFEST } from "@casino/game-dice/manifest";
import { DRAGON_TIGER_MANIFEST } from "@casino/game-dragon-tiger/manifest";
import { DRAGON_TOWER_MANIFEST } from "@casino/game-dragon-tower/manifest";
import { GEM_CASCADE_MANIFEST } from "@casino/game-gem-cascade/manifest";
import { HILO_MANIFEST } from "@casino/game-hilo/manifest";
import { KENO_MANIFEST } from "@casino/game-keno/manifest";
import { LIMBO_MANIFEST } from "@casino/game-limbo/manifest";
import { MINES_MANIFEST } from "@casino/game-mines/manifest";
import { PLINKO_MANIFEST } from "@casino/game-plinko/manifest";
import { ROULETTE_MANIFEST } from "@casino/game-roulette/manifest";
import { SCRATCH_CARD_MANIFEST } from "@casino/game-scratch-card/manifest";
import type { GameManifest } from "@casino/game-sdk";
import { SIC_BO_MANIFEST } from "@casino/game-sic-bo/manifest";
import { SLIDE_MANIFEST } from "@casino/game-slide/manifest";
import { SLOTS_MANIFEST } from "@casino/game-slots/manifest";
import { TRIPLE_777_MANIFEST } from "@casino/game-triple-777/manifest";
import { VIDEO_POKER_MANIFEST } from "@casino/game-video-poker/manifest";
import { WHEEL_MANIFEST } from "@casino/game-wheel/manifest";

export interface CatalogGame extends GameManifest {
  readonly glyph: string;
  readonly gradient: string;
  readonly featured?: boolean;
}

export const CASINO_CATALOG: readonly CatalogGame[] = [
  {
    ...CRASH_MANIFEST,
    glyph: "🚀",
    gradient: "from-amber-500/30 via-orange-600/20 to-slate-900",
    featured: true,
  },
  {
    ...SLOTS_MANIFEST,
    glyph: "🎰",
    gradient: "from-yellow-500/30 via-amber-600/20 to-slate-900",
    featured: true,
  },
  {
    ...GEM_CASCADE_MANIFEST,
    glyph: "💠",
    gradient: "from-purple-500/30 via-fuchsia-700/20 to-slate-900",
  },
  {
    ...TRIPLE_777_MANIFEST,
    glyph: "7️⃣",
    gradient: "from-amber-500/30 via-red-700/20 to-slate-900",
  },
  {
    ...BLACKJACK_MANIFEST,
    glyph: "🂡",
    gradient: "from-emerald-500/30 via-teal-600/20 to-slate-900",
    featured: true,
  },
  {
    ...ROULETTE_MANIFEST,
    glyph: "🎡",
    gradient: "from-rose-500/30 via-red-700/20 to-slate-900",
    featured: true,
  },
  {
    ...PLINKO_MANIFEST,
    glyph: "🔻",
    gradient: "from-violet-500/30 via-purple-600/20 to-slate-900",
  },
  {
    ...MINES_MANIFEST,
    glyph: "💎",
    gradient: "from-cyan-500/30 via-sky-600/20 to-slate-900",
  },
  {
    ...DRAGON_TOWER_MANIFEST,
    glyph: "🐉",
    gradient: "from-orange-500/30 via-red-600/20 to-slate-900",
  },
  {
    ...COIN_FLIP_MANIFEST,
    glyph: "🪙",
    gradient: "from-yellow-400/30 via-amber-500/20 to-slate-900",
  },
  {
    ...LIMBO_MANIFEST,
    glyph: "⚡",
    gradient: "from-cyan-400/30 via-blue-600/20 to-slate-900",
  },
  {
    ...SLIDE_MANIFEST,
    glyph: "🎞️",
    gradient: "from-amber-400/30 via-yellow-600/20 to-slate-900",
  },
  {
    ...SCRATCH_CARD_MANIFEST,
    glyph: "🎫",
    gradient: "from-yellow-500/30 via-amber-700/20 to-slate-900",
  },
  {
    ...DICE_MANIFEST,
    glyph: "🎲",
    gradient: "from-emerald-400/30 via-green-600/20 to-slate-900",
  },
  {
    ...WHEEL_MANIFEST,
    glyph: "🎯",
    gradient: "from-pink-500/30 via-fuchsia-600/20 to-slate-900",
  },
  {
    ...KENO_MANIFEST,
    glyph: "🔢",
    gradient: "from-teal-500/30 via-emerald-700/20 to-slate-900",
  },
  {
    ...VIDEO_POKER_MANIFEST,
    glyph: "🃏",
    gradient: "from-blue-500/30 via-indigo-600/20 to-slate-900",
  },
  {
    ...BACCARAT_MANIFEST,
    glyph: "🎴",
    gradient: "from-emerald-600/30 via-teal-700/20 to-slate-900",
  },
  {
    ...HILO_MANIFEST,
    glyph: "↕️",
    gradient: "from-indigo-500/30 via-violet-700/20 to-slate-900",
  },
  {
    ...SIC_BO_MANIFEST,
    glyph: "🎲",
    gradient: "from-rose-600/30 via-red-800/20 to-slate-900",
  },
  {
    ...DRAGON_TIGER_MANIFEST,
    glyph: "🐯",
    gradient: "from-orange-500/30 via-rose-700/20 to-slate-900",
  },
];

export function getCatalogGame(slug: string): CatalogGame | undefined {
  return CASINO_CATALOG.find((g) => g.slug === slug);
}

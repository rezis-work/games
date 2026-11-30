import type { GameManifest } from "@casino/game-sdk";

export const ROULETTE_MANIFEST: GameManifest = {
  slug: "roulette",
  name: "European Roulette",
  tagline: "Single-zero wheel & full casino felt betting table",
  description:
    "Authentic 37-pocket European Roulette supporting straight, split, corner, dozen, column, red/black, even/odd, and high/low bets at 97.30% RTP.",
  category: "table",
  mode: "single-step",
  rtp: 36 / 37,
  houseEdge: 1 / 37,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 36,
  accentColor: "#ef4444",
};

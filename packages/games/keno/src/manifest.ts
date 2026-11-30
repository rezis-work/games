import type { GameManifest } from "@casino/game-sdk";

export const KENO_MANIFEST: GameManifest = {
  slug: "keno",
  name: "Neon Keno",
  tagline: "Pick 1–10 lucky numbers on a 40-tile board",
  description:
    "Select up to 10 numbers from 1 to 40, choose Low, Medium, or High volatility, and watch 10 winning numbers draw sequentially at 98.0% RTP.",
  category: "originals",
  mode: "single-step",
  rtp: 0.98,
  houseEdge: 0.02,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 1000,
  accentColor: "#14b8a6",
};

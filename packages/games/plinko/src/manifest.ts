import type { GameManifest } from "@casino/game-sdk";

export const PLINKO_MANIFEST: GameManifest = {
  slug: "plinko",
  name: "Plinko",
  tagline: "Drop balls down a peg pyramid into high-multiplier buckets",
  description:
    "Choose 8 to 16 peg rows and Low, Medium, or High risk. Every bounce is provably fair and calibrated to a 99.0% RTP.",
  category: "originals",
  mode: "single-step",
  rtp: 0.99,
  houseEdge: 0.01,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 1000,
  accentColor: "#8b5cf6",
};

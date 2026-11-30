import type { GameManifest } from "@casino/game-sdk";

export const TRIPLE_777_MANIFEST: GameManifest = {
  slug: "triple-777",
  name: "Triple 777 Retro",
  tagline: "High-volatility Vegas 3×3 mechanical stepper with stacking 2x/3x/5x Multiplier Wilds",
  description:
    "Classic 3-reel, 5-payline Las Vegas stepper featuring Triple 777s, Double/Triple BARs, Cherries, and stacking 2x/3x/5x Multiplier Wilds up to 2,500x (~96.5% RTP).",
  category: "slots",
  mode: "single-step",
  rtp: 0.965,
  houseEdge: 0.035,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 2_500,
  accentColor: "#f59e0b",
};

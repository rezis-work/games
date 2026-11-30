import type { GameManifest } from "@casino/game-sdk";

export const SLOTS_MANIFEST: GameManifest = {
  slug: "slots",
  name: "Neon Vault Slots",
  tagline: "5×3 video slot with 20 paylines, Wilds & Scatters",
  description:
    "Classic 5-reel, 3-row video slot featuring 20 fixed paylines, Crown Wild substitutes, and Bonus Star Scatters tuned to ~96.0% RTP.",
  category: "slots",
  mode: "single-step",
  rtp: 0.96,
  houseEdge: 0.04,
  minBet: 20, // $0.20 (1 cent per line across 20 lines)
  maxBet: 10_000_000,
  maxPayoutMultiplier: 500,
  accentColor: "#f59e0b",
};

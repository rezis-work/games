import type { GameManifest } from "@casino/game-sdk";

export const DRAGON_TIGER_MANIFEST: GameManifest = {
  slug: "dragon-tiger",
  name: "Dragon Tiger",
  tagline: "Ultra-fast 1-card VIP showdown — Dragon vs. Tiger vs. 51x Suited Tie",
  description:
    "8-deck instant high-card duel between Dragon and Tiger (Ace low, King high). Pays 2x on Dragon/Tiger (half-stake returned on Tie), 12x on Tie, and 51x on Suited Tie.",
  category: "table",
  mode: "single-step",
  rtp: 0.9627,
  houseEdge: 0.0373,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 51,
  accentColor: "#f97316",
};

import type { GameManifest } from "@casino/game-sdk";

export const DICE_MANIFEST: GameManifest = {
  slug: "dice",
  name: "Dice",
  tagline: "Classic 0.00–99.99 instant roll with adjustable win chance",
  description:
    "Set your Roll Over or Roll Under target to dial in exact win probability and multiplier with a 1% house edge.",
  category: "originals",
  mode: "single-step",
  rtp: 0.99,
  houseEdge: 0.01,
  minBet: 10, // $0.10
  maxBet: 10_000_000, // $100,000
  maxPayoutMultiplier: 49.5,
  accentColor: "#10b981",
};

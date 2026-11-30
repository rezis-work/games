import type { GameManifest } from "@casino/game-sdk";

export const HILO_MANIFEST: GameManifest = {
  slug: "hilo",
  name: "Hi-Lo Cards",
  tagline: "Predict Higher or Lower on a live card streak — skip cards or cash out anytime",
  description:
    "Guess whether the next card is Higher or Lower than the active card, chain dynamic multipliers up to 10,000x, skip tricky cards, and cash out anytime at 99.0% RTP.",
  category: "table",
  mode: "stateful",
  rtp: 0.99,
  houseEdge: 0.01,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 10_000,
  accentColor: "#818cf8",
};

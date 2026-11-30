import type { GameManifest } from "@casino/game-sdk";

export const DRAGON_TOWER_MANIFEST: GameManifest = {
  slug: "dragon-tower",
  name: "Dragon Tower",
  tagline: "Climb 9 treacherous floors and cash out before hitting a skull",
  description:
    "Choose Easy, Medium, Hard, or Expert difficulty and pick safe dragon eggs floor by floor across a 9-story tower. Cash out anytime at 99.0% RTP.",
  category: "originals",
  mode: "stateful",
  rtp: 0.99,
  houseEdge: 0.01,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 19_486.17,
  accentColor: "#f97316",
};

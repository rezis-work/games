import type { GameManifest } from "@casino/game-sdk";

export const SIC_BO_MANIFEST: GameManifest = {
  slug: "sic-bo",
  name: "Sic Bo",
  tagline: "Shake 3 dice in a glass dome — bet Big/Small, Doubles, Triples & Exact Totals",
  description:
    "Authentic Macau 3-dice Sic Bo table with Small/Big (2x, 97.22% RTP), Exact Totals up to 61x, Doubles (11x), Any Triple (31x), and Specific Triples (181x).",
  category: "table",
  mode: "single-step",
  rtp: 0.9722,
  houseEdge: 0.0278,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 181,
  accentColor: "#f43f5e",
};

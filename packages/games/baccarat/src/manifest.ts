import type { GameManifest } from "@casino/game-sdk";

export const BACCARAT_MANIFEST: GameManifest = {
  slug: "baccarat",
  name: "Baccarat",
  tagline: "Classic VIP Punto Banco — Player, Banker & Tie with authentic 3rd-card rules",
  description:
    "8-deck Punto Banco Baccarat with authentic casino third-card drawing rules, 1.95x Banker, 2x Player, 9x Tie payouts, and a live Bead Road scoreboard.",
  category: "table",
  mode: "single-step",
  rtp: 0.9894,
  houseEdge: 0.0106,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 9,
  accentColor: "#10b981",
};

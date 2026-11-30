import type { GameManifest } from "@casino/game-sdk";

export const GEM_CASCADE_MANIFEST: GameManifest = {
  slug: "gem-cascade",
  name: "Gem Cascade",
  tagline: "6×5 scatter-pays tumble slot — match 8+ gems anywhere with stacking combo multipliers",
  description:
    "Land 8 or more matching jewels anywhere on the 6×5 vault board to trigger explosive tumbles and escalating cascade multipliers up to 12x per chain (~96.2% RTP).",
  category: "slots",
  mode: "single-step",
  rtp: 0.962,
  houseEdge: 0.038,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 2_500,
  accentColor: "#c084fc",
};

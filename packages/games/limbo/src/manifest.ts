import type { GameManifest } from "@casino/game-sdk";

export const LIMBO_MANIFEST: GameManifest = {
  slug: "limbo",
  name: "Limbo",
  tagline: "Pick any target from 1.01x to 1,000,000x for instant thrills",
  description:
    "Choose your target multiplier and hit Launch. If the rolled multiplier reaches or exceeds your target, you win instantly at 99.0% RTP.",
  category: "originals",
  mode: "single-step",
  rtp: 0.99,
  houseEdge: 0.01,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 1_000_000,
  accentColor: "#22d3ee",
};

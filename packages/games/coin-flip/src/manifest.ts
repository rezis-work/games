import type { GameManifest } from "@casino/game-sdk";

export const COIN_FLIP_MANIFEST: GameManifest = {
  slug: "coin-flip",
  name: "Coin Flip Streak",
  tagline: "Double-or-nothing metallic coin streak — cash out anytime",
  description:
    "Call Heads or Tails and chain consecutive wins from 1.98x up to 20 straight flips. Cash out after any win at an exact 99.0% RTP.",
  category: "originals",
  mode: "stateful",
  rtp: 0.99,
  houseEdge: 0.01,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 1_038_090.24,
  accentColor: "#eab308",
};

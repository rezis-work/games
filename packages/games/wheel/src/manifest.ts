import type { GameManifest } from "@casino/game-sdk";

export const WHEEL_MANIFEST: GameManifest = {
  slug: "wheel",
  name: "Wheel",
  tagline: "Spin the neon fortune wheel with 10–50 segments",
  description:
    "Select your segment count and risk tier. Low risk pays frequently, Medium balances thrill and multipliers, and High puts a massive jackpot on one golden wedge.",
  category: "originals",
  mode: "single-step",
  rtp: 0.99,
  houseEdge: 0.01,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 49.5,
  accentColor: "#ec4899",
};

import type { GameManifest } from "@casino/game-sdk";

export const CRASH_MANIFEST: GameManifest = {
  slug: "crash",
  name: "Crash",
  tagline: "Ride the exponential multiplier curve and eject before it blows",
  description:
    "Set your target cashout multiplier and watch the rocket climb from 1.00x. Survive past your target to lock in the payout before the curve crashes.",
  category: "originals",
  mode: "realtime",
  rtp: 0.99,
  houseEdge: 0.01,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 1000,
  accentColor: "#f59e0b",
};

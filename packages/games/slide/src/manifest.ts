import type { GameManifest } from "@casino/game-sdk";

export const SLIDE_MANIFEST: GameManifest = {
  slug: "slide",
  name: "Prize Slide",
  tagline: "Spin the neon case ribbon past rare 25x, 100x & 250x vault tiles",
  description:
    "Select Classic, Standard, or High Vault volatility and spin the decelerating neon prize ribbon. Land on rare gold and vault tiles for up to 250x at exact 99.0% RTP.",
  category: "originals",
  mode: "single-step",
  rtp: 0.99,
  houseEdge: 0.01,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 250,
  accentColor: "#fbbf24",
};

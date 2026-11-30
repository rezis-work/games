import type { GameManifest } from "@casino/game-sdk";

export const MINES_MANIFEST: GameManifest = {
  slug: "mines",
  name: "Mines",
  tagline: "Uncover hidden gems on a 5×5 grid and cash out anytime",
  description:
    "Pick 1 to 24 hidden mines on a 25-tile board. Every safe gem increases your multiplier—cash out whenever you want before hitting a mine.",
  category: "originals",
  mode: "stateful",
  rtp: 0.99,
  houseEdge: 0.01,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 5_148_297,
  accentColor: "#06b6d4",
};

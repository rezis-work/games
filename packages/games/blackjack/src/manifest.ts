import type { GameManifest } from "@casino/game-sdk";

export const BLACKJACK_MANIFEST: GameManifest = {
  slug: "blackjack",
  name: "Vegas Blackjack",
  tagline: "6-deck S17 Blackjack paying 3:2 with Double & Split",
  description:
    "Classic 6-deck Blackjack where Dealer stands on all 17s, natural Blackjack pays 3:2, and Double Down & Split Pairs are supported (~99.5% basic strategy RTP).",
  category: "table",
  mode: "stateful",
  rtp: 0.995,
  houseEdge: 0.005,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 2.5,
  accentColor: "#10b981",
};

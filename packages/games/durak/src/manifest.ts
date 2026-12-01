import type { GameManifest } from "@casino/game-sdk";

export const DURAK_MANIFEST: GameManifest = {
  slug: "durak",
  name: "Durak PvP",
  tagline: "1v1 36-card Durak (Podkidnoy & Perevodnoy) — agree stakes, rematch & climb ELO",
  description:
    "Authentic 36-card Russian Durak (6 through Ace). Attack, defend with higher same-suit or Trump cards, throw in matching ranks (Podkidnoy) or pass attacks (Perevodnoy), agree on stakes ($50 default, 0% rake), and climb the ELO leaderboard.",
  category: "table",
  mode: "stateful",
  rtp: 1.0,
  houseEdge: 0,
  minBet: 100,
  maxBet: 1_000_000,
  maxPayoutMultiplier: 2,
  accentColor: "#f43f5e",
};

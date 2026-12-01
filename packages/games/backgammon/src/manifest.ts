import type { GameManifest } from "@casino/game-sdk";

export const BACKGAMMON_MANIFEST: GameManifest = {
  slug: "backgammon",
  name: "Backgammon PvP",
  tagline: "Challenge friends to real-time 1v1 Backgammon, agree on stakes & climb the leaderboard",
  description:
    "Authentic 24-point multiplayer Backgammon with friend challenges, negotiated match stakes ($50 default), live WebSocket play, instant rematches, and an ELO leaderboard.",
  category: "table",
  mode: "stateful",
  rtp: 1.0,
  houseEdge: 0,
  minBet: 100,
  maxBet: 1_000_000,
  maxPayoutMultiplier: 2,
  accentColor: "#f59e0b",
};

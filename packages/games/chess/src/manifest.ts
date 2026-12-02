import type { GameManifest } from "@casino/game-sdk";

export const CHESS_MANIFEST: GameManifest = {
  slug: "chess",
  name: "Chess PvP",
  tagline: "Classic 8×8 Chess — challenge friends or play 3-tier NPC bots with drag-and-drop",
  description:
    "Full FIDE-rules 8×8 Chess featuring Castling, En Passant, Pawn Promotion, Checkmate & Draw detection, 3-tier AI bots (Beginner, Professional, Guru), live 1v1 PvP with $50 default stakes (0% rake), and ELO leaderboard.",
  category: "table",
  mode: "stateful",
  rtp: 1.0,
  houseEdge: 0,
  minBet: 100,
  maxBet: 1_000_000,
  maxPayoutMultiplier: 2,
  accentColor: "#d97706",
};

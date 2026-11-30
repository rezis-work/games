import type { GameManifest } from "@casino/game-sdk";

export const VIDEO_POKER_MANIFEST: GameManifest = {
  slug: "video-poker",
  name: "Jacks or Better",
  tagline: "9/6 Full-Pay 5-card draw Video Poker (up to 800x Royal Flush)",
  description:
    "Classic 9/6 Jacks or Better Video Poker. Deal 5 cards, hold your best prospects, and redraw for up to an 800x Royal Flush (~99.54% optimal RTP).",
  category: "table",
  mode: "stateful",
  rtp: 0.9954,
  houseEdge: 0.0046,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 800,
  accentColor: "#3b82f6",
};

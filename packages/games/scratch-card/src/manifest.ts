import type { GameManifest } from "@casino/game-sdk";

export const SCRATCH_CARD_MANIFEST: GameManifest = {
  slug: "scratch-card",
  name: "Gold Scratch Card",
  tagline: "Scratch gold foil off a 3×3 ticket — match 3 symbols for up to 500x",
  description:
    "Drag your pointer or tap across the gleaming 3×3 gold foil ticket to reveal hidden vault prizes. Match 3 identical symbols anywhere on the card to win up to 500x at 97.0% RTP.",
  category: "originals",
  mode: "single-step",
  rtp: 0.97,
  houseEdge: 0.03,
  minBet: 10,
  maxBet: 10_000_000,
  maxPayoutMultiplier: 500,
  accentColor: "#f59e0b",
};

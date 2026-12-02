import type { GameManifest } from "@casino/game-sdk";

export const JOKER_MANIFEST: GameManifest = {
  slug: "joker",
  name: "Georgian Joker (4P)",
  tagline: "4-player Georgian trick-taking classic — 4 Pulkas, Premiums, Jokers & ELO",
  description:
    "Authentic 4-player Georgian Joker (ჯოკერი) with 36-card deck (6♠ & 6♣ Jokers), Standard 24-hand or 9s Only (ცხრიანები), Dealer Restriction, High/Low Jokers, Pulka Premiums (პრემია), and 4-player live chat.",
  category: "table",
  mode: "stateful",
  rtp: 1.0,
  houseEdge: 0,
  minBet: 100,
  maxBet: 1_000_000,
  maxPayoutMultiplier: 4,
  accentColor: "#a855f7",
};

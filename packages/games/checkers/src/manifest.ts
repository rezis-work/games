export const CHECKERS_MANIFEST = {
  slug: "checkers",
  name: "Checkers & Draughts Arena",
  tagline: "American 8×8 & International 10×10 • Ranked ELO, AI Bots, Tournaments & Puzzles",
  category: "pvp" as const,
  minPlayers: 1,
  maxPlayers: 2,
  minBet: 0,
  maxBet: 1_000_000,
  modes: ["classic", "international", "ranked", "casual", "blitz", "tournament"] as const,
  description:
    "Master both American Checkers (8×8) and International Draughts (10×10 flying kings & majority captures). Compete in Ranked ELO matchmaking, Private Rooms, 3-tier AI Bots, Knockout Tournaments, Daily Puzzles, and 5 time controls.",
} as const;

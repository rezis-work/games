export const WORD_BATTLE_MANIFEST = {
  slug: "word-battle",
  name: "Word Battle Arena",
  tagline: "2–8P Real-Time Word Duel • 4 Languages, 8 Modes, 6 Hints & Daily Challenge",
  category: "pvp" as const,
  minPlayers: 1,
  maxPlayers: 8,
  minBet: 0,
  maxBet: 1_000_000,
  modes: [
    "classic",
    "head_to_head",
    "speed",
    "hint_battle",
    "daily",
    "survival",
    "team",
    "sudden_death",
  ] as const,
  description:
    "Race against friends or AI bots to crack the secret word! Supports English, Georgian, Russian, and Spanish across 8 modes — Classic, Head-to-Head, 30s Speed Round, Hint Battle, Daily Challenge, Survival, Team Battle, and Sudden Death.",
} as const;

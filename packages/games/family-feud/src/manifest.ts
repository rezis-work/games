export const FAMILY_FEUD_MANIFEST = {
  slug: "feud",
  name: "Family Feud Studio",
  tagline: "100-Person Survey Showdown • Face-Off, 3 Strikes, Steals & Fast Money",
  category: "pvp" as const,
  minPlayers: 1,
  maxPlayers: 10,
  minBet: 100, // $1.00
  maxBet: 1_000_000, // $10,000.00
  modes: ["classic_4", "tv_300"] as const,
  description:
    "Step onto the neon TV game show stage! Compete 1v1, in teams up to 5v5, or solo vs 3-tier AI bots across 4 escalating rounds (1x, 1x, 2x, 3x), buzzer face-offs, Play or Pass, dramatic 3-strike steals, Sudden Death, and the 200-point Fast Money bonus round!",
} as const;

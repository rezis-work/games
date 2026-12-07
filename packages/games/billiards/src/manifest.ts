export const billiardsManifest = {
  slug: "billiards",
  name: "Billiards & Pool",
  shortName: "Billiards",
  category: "pvp",
  minPlayers: 2,
  maxPlayers: 2,
  variants: ["eight_ball", "nine_ball", "pyramid", "snooker"] as const,
  description:
    "Championship 8-Ball Pool, 9-Ball Rotation, Russian Free Pyramid & Official WPBSA Snooker with 3D ball spin physics, cue-tip English, ghost-ball aiming & 3-tier AI bots.",
} as const;

export const billiardsManifest = {
  slug: "billiards",
  name: "Billiards & Pool",
  shortName: "Billiards",
  category: "pvp",
  minPlayers: 2,
  maxPlayers: 2,
  variants: ["eight_ball", "nine_ball", "pyramid"] as const,
  description:
    "Championship 8-Ball Pool, 9-Ball Rotation Pool & Russian Free Pyramid Billiards with rigid-body physics, spin English, ghost-ball aiming & 3-tier AI bots.",
} as const;

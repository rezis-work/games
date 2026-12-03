import type { NextConfig } from "next";

const apiTarget = (
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.VERCEL ? "https://neon-vault-api.fly.dev" : "http://127.0.0.1:4000")
).replace(/\/+$/, "");

const nextConfig: NextConfig = {
  transpilePackages: [
    "@casino/engine",
    "@casino/game-sdk",
    "@casino/rng",
    "@casino/game-dice",
    "@casino/game-coin-flip",
    "@casino/game-dragon-tower",
    "@casino/game-mines",
    "@casino/game-crash",
    "@casino/game-plinko",
    "@casino/game-wheel",
    "@casino/game-slots",
    "@casino/game-gem-cascade",
    "@casino/game-triple-777",
    "@casino/game-keno",
    "@casino/game-limbo",
    "@casino/game-slide",
    "@casino/game-scratch-card",
    "@casino/game-roulette",
    "@casino/game-baccarat",
    "@casino/game-backgammon",
    "@casino/game-bura",
    "@casino/game-chess",
    "@casino/game-domino",
    "@casino/game-durak",
    "@casino/game-joker",
    "@casino/game-hilo",
    "@casino/game-sic-bo",
    "@casino/game-dragon-tiger",
    "@casino/game-blackjack",
    "@casino/game-video-poker",
  ],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiTarget}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;

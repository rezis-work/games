# Neon Vault — TypeScript Casino Games Monorepo & Full-Stack Platform

A production-ready **TypeScript monorepo** powered by **PixiJS v8** (WebGL/Canvas rendering + procedural WebAudio SFX), **pure headless deterministic game math**, **HMAC-SHA256 Provably Fair RNG**, **Fastify 5 + WebSockets**, **PostgreSQL 16 + Drizzle ORM** (versioned SQL migrations + double-entry atomic ledger), and a **Next.js 15 App Router** casino website.

> **Play-Money Notice:** All balances use integer minor units (`100 = $1.00`) representing virtual play-money credits with a built-in demo faucet.

---

## Monorepo Architecture

```text
├── packages/
│   ├── rng/                 # @casino/rng — Pure TS FIPS 180-4 SHA-256 & HMAC-SHA256 byte-cursor RNG
│   ├── game-sdk/            # @casino/game-sdk — Money math, round contracts, GameTransport & GameRegistry
│   ├── engine/              # @casino/engine — PixiJS v8 PixiStage, TweenManager, ParticleSystem, WebAudio SFX, cards/chips
│   ├── db/                  # @casino/db — Drizzle ORM PostgreSQL schema, versioned SQL migrations & migrator
│   └── games/               # 21 self-contained game packages (headless ./logic + PixiJS renderer + RTP tests)
│       ├── dice/            # Originals (11): dice, mines, crash, plinko, wheel, keno,
│       ├── dragon-tower/    #                 dragon-tower, coin-flip, limbo, slide, scratch-card
│       ├── baccarat/        # Table & Cards (7): roulette, blackjack, video-poker, baccarat, hilo, sic-bo, dragon-tiger
│       └── triple-777/      # Slots (3): slots (5×3), gem-cascade (6×5 tumble), triple-777 (3×3 stepper)
└── apps/
    ├── api/                 # @casino/api — Fastify 5 REST + WebSocket casino server (port 4000)
    └── web/                 # @casino/web — Next.js 15 full-stack casino website (port 3000)
```

---

## The 21 Casino Games

| # | Game | Package | Category | Mode | Verified Theoretical RTP | Max Multiplier |
| :- | :--- | :--- | :--- | :--- | :-: | :-: |
| 1 | **Dice** | `@casino/game-dice` | Originals | Single-step | `99.00%` | `49.5x` |
| 2 | **Mines** | `@casino/game-mines` | Originals | Stateful (resumable) | `99.00%` | `5,148,297x` |
| 3 | **Crash** | `@casino/game-crash` | Originals | Real-time curve | `99.00%` | `1,000x` |
| 4 | **Plinko** | `@casino/game-plinko` | Originals | Single-step (multi-ball) | `99.00%` (15 configs) | `1,000x` |
| 5 | **Wheel** | `@casino/game-wheel` | Originals | Single-step | `99.00%` (15 configs) | `49.5x` |
| 6 | **Neon Vault 5×3 Slots** | `@casino/game-slots` | Slots | Single-step (20 lines) | `~96.00%` | `500x` |
| 7 | **Neon Keno** | `@casino/game-keno` | Originals | Single-step (40-tile) | `98.00%` (30 configs) | `1,000x` |
| 8 | **European Roulette** | `@casino/game-roulette` | Table & Cards | Single-step (multi-bet) | `97.30%` (`36/37`) | `36x` |
| 9 | **Vegas Blackjack** | `@casino/game-blackjack` | Table & Cards | Stateful (Double & Split) | `~99.50%` (S17) | `2.5x` (3:2 BJ) |
| 10 | **Jacks or Better** | `@casino/game-video-poker` | Table & Cards | Stateful (9/6 Full-Pay) | `~99.54%` (optimal) | `800x` |
| 11 | **Dragon Tower** | `@casino/game-dragon-tower` | Originals | Stateful (9-floor climb) | `99.00%` (4 modes) | `1,945,000x` |
| 12 | **Coin Flip Streak** | `@casino/game-coin-flip` | Originals | Stateful (streak) | `99.00%` | `1,038,090x` |
| 13 | **Limbo** | `@casino/game-limbo` | Originals | Single-step | `99.00%` | `1,000,000x` |
| 14 | **Prize Slide** | `@casino/game-slide` | Originals | Single-step (case ribbon) | `99.00%` (3 modes) | `250x` |
| 15 | **Gold Scratch Card** | `@casino/game-scratch-card` | Originals | Single-step (3×3 foil) | `97.00%` | `500x` |
| 16 | **Baccarat (Punto Banco)** | `@casino/game-baccarat` | Table & Cards | Single-step (8-deck) | `98.94%` (Banker) | `9x` (Tie) |
| 17 | **Hi-Lo Cards** | `@casino/game-hilo` | Table & Cards | Stateful (streak + skips) | `99.00%` | `10,000x` |
| 18 | **Sic Bo** | `@casino/game-sic-bo` | Table & Cards | Single-step (3-dice dome) | `97.22%` (Small/Big) | `181x` |
| 19 | **Dragon Tiger** | `@casino/game-dragon-tiger` | Table & Cards | Single-step (8-deck) | `96.27%` (D/T) | `51x` (Suited Tie) |
| 20 | **Gem Cascade** | `@casino/game-gem-cascade` | Slots | Single-step (6×5 tumble) | `~96.20%` | `2,500x` |
| 21 | **Triple 777 Retro** | `@casino/game-triple-777` | Slots | Single-step (3×3 stepper) | `~96.50%` | `2,500x` |

---

## Local Development Quickstart

### Prerequisites
- Node.js `>= 22`
- `pnpm` (`12.x`)
- Docker (for PostgreSQL 16)

### 1. Install, Start PostgreSQL & Run Migrations
```bash
cp .env.example .env
pnpm install
pnpm db:up
pnpm build
pnpm db:migrate
```

### 2. Run Full-Stack Casino
```bash
pnpm dev:api   # Fastify REST + WebSockets at http://localhost:4000
pnpm dev:web   # Next.js Casino Website at http://localhost:3000
```

### 3. Quality, Migration & Statistical Verification Suite
```bash
pnpm lint       # Biome lint & formatting
pnpm build      # Turborepo full build across all 27 packages
pnpm typecheck  # Strict TypeScript check across all 27 packages
pnpm test       # 92 unit, exact-state & Monte Carlo RTP, env validation & PostgreSQL integration tests
```

---

## Production Hardening Highlights

- **Strict Env Validation (`apps/api/src/env.ts`):** Validates all environment variables with Zod on boot; fails fast if `DATABASE_URL` is missing or malformed when `NODE_ENV=production`, and defaults `COOKIE_SECURE=true` and `TRUST_PROXY=true` in production.
- **Versioned SQL Migrations (`packages/db/drizzle/`):** Managed via `drizzle-kit generate` and applied via `pnpm db:migrate` or automatic startup migration (`AUTO_MIGRATE=true`).
- **Rate Limiting & Security Headers:** `@fastify/helmet`, global API rate limit (`RATE_LIMIT_MAX=240/min`), strict per-route auth rate limit (`AUTH_RATE_LIMIT_MAX=20/min` on login/register/guest), `64 KiB` body limit, and Next.js security headers.
- **Atomic Double-Entry Ledger:** PostgreSQL `SELECT ... FOR UPDATE` row locks, `CHECK (balance >= 0)` DB constraint, and UUID idempotency keys preventing double-spends.
- **Graceful Shutdown:** Handles `SIGINT`/`SIGTERM`, closes active WebSocket clients with `1001 Going Away`, drains HTTP requests, and closes the PostgreSQL connection pool cleanly.

---

## Production Deployment

### Option A: Single-Command Docker Compose Stack
```bash
POSTGRES_PASSWORD="strong_random_password" \
WEB_ORIGIN="https://casino.yourdomain.com" \
NEXT_PUBLIC_WS_URL="wss://api.yourdomain.com/ws" \
COOKIE_SECURE=true \
docker-compose -f docker-compose.prod.yml up -d --build
```

### Option B: Cloud Platforms (Railway / Render / Fly.io / VPS)
1. Provision a managed **PostgreSQL 16** database and set `DATABASE_URL`.
2. Deploy **API** using `Dockerfile.api` (exposes port `4000`, health check `/api/health`, set `NODE_ENV=production`, `DATABASE_URL`, `WEB_ORIGIN=https://<your-web-domain>`, `COOKIE_SECURE=true`, `TRUST_PROXY=true`).
3. Deploy **Web** using `Dockerfile.web` (exposes port `3000`, set `API_INTERNAL_URL=https://<your-api-domain>` and `NEXT_PUBLIC_WS_URL=wss://<your-api-domain>/ws`).

import { createDbConnection, eq, ledgerEntries, runMigrations, wallets } from "@casino/db";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadApiEnv } from "../src/env.js";

const DB_URL =
  process.env.DATABASE_URL ?? "postgresql://casino:casino_dev_password@localhost:5439/neon_vault";

describe("@casino/api production env validation", () => {
  it("requires DATABASE_URL in production and defaults secure production flags", () => {
    expect(() => loadApiEnv({ NODE_ENV: "production" })).toThrow(/DATABASE_URL/);
    expect(() => loadApiEnv({ NODE_ENV: "production", DATABASE_URL: "mysql://bad/db" })).toThrow(
      /PostgreSQL/,
    );

    const prodEnv = loadApiEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:pass@db.internal:5432/casino",
      WEB_ORIGIN: "https://casino.example.com, https://www.casino.example.com",
    });
    expect(prodEnv.cookieSecure).toBe(true);
    expect(prodEnv.trustProxy).toBe(true);
    expect(prodEnv.webOrigins).toEqual([
      "https://casino.example.com",
      "https://www.casino.example.com",
    ]);
  });
});

describe("@casino/api integration (PostgreSQL + Fastify)", () => {
  let conn: ReturnType<typeof createDbConnection>;
  let app: FastifyInstance;

  beforeAll(async () => {
    conn = createDbConnection(DB_URL);
    await runMigrations(conn.db);
    app = await buildApp({
      db: conn.db,
      faucetCooldownSeconds: 5,
      authRateLimitMax: 100,
      logger: false,
    });
  });

  afterAll(async () => {
    await app.close();
    await conn.close();
  });

  async function createGuestToken(): Promise<{ token: string; userId: string }> {
    const res = await app.inject({ method: "POST", url: "/api/auth/guest" });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    return { token: body.token as string, userId: body.user.id as string };
  }

  it("reports healthy status with DB connectivity, security headers, and lists all 10 casino games", async () => {
    const health = await app.inject({ method: "GET", url: "/api/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json().games).toBe(21);
    expect(health.json().db).toBe("connected");
    expect(health.headers["x-content-type-options"]).toBe("nosniff");
    expect(health.headers["x-ratelimit-limit"]).toBeDefined();

    const catalog = await app.inject({ method: "GET", url: "/api/games" });
    expect(catalog.statusCode).toBe(200);
    const slugs = catalog.json().games.map((g: { slug: string }) => g.slug);
    expect(slugs).toEqual([
      "dice",
      "mines",
      "crash",
      "plinko",
      "wheel",
      "slots",
      "keno",
      "roulette",
      "blackjack",
      "video-poker",
      "dragon-tower",
      "coin-flip",
      "limbo",
      "slide",
      "scratch-card",
      "baccarat",
      "hilo",
      "sic-bo",
      "dragon-tiger",
      "gem-cascade",
      "triple-777",
    ]);
  });

  it("registers, logs in, reads profile, and handles faucet + cooldown", async () => {
    const suffix = Date.now().toString(36);
    const reg = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: {
        username: `player_${suffix}`,
        email: `player_${suffix}@example.com`,
        password: "supersecretpassword",
      },
    });
    expect(reg.statusCode).toBe(201);
    expect(reg.json().balance).toBe(100_000);

    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { identifier: `player_${suffix}`, password: "supersecretpassword" },
    });
    expect(login.statusCode).toBe(200);
    const token = login.json().token as string;

    const me = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.username).toBe(`player_${suffix}`);

    // Faucet top-up succeeds then respects cooldown
    const faucet1 = await app.inject({
      method: "POST",
      url: "/api/wallet/faucet",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(faucet1.statusCode).toBe(200);
    expect(faucet1.json().balance).toBe(200_000);

    const faucet2 = await app.inject({
      method: "POST",
      url: "/api/wallet/faucet",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(faucet2.statusCode).toBe(429);
  });

  it("executes all 10 games (single-step + stateful recovery) with exact ledger reconciliation", async () => {
    const { token, userId } = await createGuestToken();
    const auth = { authorization: `Bearer ${token}` };

    // 1. Dice with idempotency key
    const idemKey = `idem-dice-${Date.now()}`;
    const dice1 = await app.inject({
      method: "POST",
      url: "/api/games/dice/bet",
      headers: auth,
      payload: { wager: 1000, config: { target: 50, direction: "over" }, idempotencyKey: idemKey },
    });
    expect(dice1.statusCode).toBe(200);
    const dice2 = await app.inject({
      method: "POST",
      url: "/api/games/dice/bet",
      headers: auth,
      payload: { wager: 1000, config: { target: 50, direction: "over" }, idempotencyKey: idemKey },
    });
    expect(dice2.statusCode).toBe(200);
    expect(dice2.json().round.roundId).toBe(dice1.json().round.roundId);

    // 2. Crash
    const crash = await app.inject({
      method: "POST",
      url: "/api/games/crash/bet",
      headers: auth,
      payload: { wager: 500, config: { targetMultiplier: 1.5 } },
    });
    expect(crash.statusCode).toBe(200);

    // 3. Plinko
    const plinko = await app.inject({
      method: "POST",
      url: "/api/games/plinko/bet",
      headers: auth,
      payload: { wager: 500, config: { rows: 12, risk: "medium" } },
    });
    expect(plinko.statusCode).toBe(200);

    // 4. Wheel
    const wheel = await app.inject({
      method: "POST",
      url: "/api/games/wheel/bet",
      headers: auth,
      payload: { wager: 500, config: { segments: 20, risk: "low" } },
    });
    expect(wheel.statusCode).toBe(200);

    // 5. Slots
    const slots = await app.inject({
      method: "POST",
      url: "/api/games/slots/bet",
      headers: auth,
      payload: { wager: 1000, config: { lines: 20 } },
    });
    expect(slots.statusCode).toBe(200);

    // 6. Keno
    const keno = await app.inject({
      method: "POST",
      url: "/api/games/keno/bet",
      headers: auth,
      payload: { wager: 500, config: { picks: [1, 7, 14, 21, 35], risk: "medium" } },
    });
    expect(keno.statusCode).toBe(200);

    // 7. Roulette
    const roulette = await app.inject({
      method: "POST",
      url: "/api/games/roulette/bet",
      headers: auth,
      payload: { wager: 500, config: { bets: [{ type: "red", amount: 500 }] } },
    });
    expect(roulette.statusCode).toBe(200);

    // 8. Mines (stateful + active round recovery)
    const minesStart = await app.inject({
      method: "POST",
      url: "/api/games/mines/bet",
      headers: auth,
      payload: { wager: 500, config: { mineCount: 1 } },
    });
    expect(minesStart.statusCode).toBe(200);
    const minesRoundId = minesStart.json().round.roundId as string;

    const minesActive = await app.inject({
      method: "GET",
      url: "/api/games/mines/active",
      headers: auth,
    });
    expect(minesActive.json().activeRound.roundId).toBe(minesRoundId);

    const minesReveal = await app.inject({
      method: "POST",
      url: "/api/games/mines/action",
      headers: auth,
      payload: { roundId: minesRoundId, action: { type: "reveal", tile: 12 } },
    });
    expect(minesReveal.statusCode).toBe(200);
    if (minesReveal.json().round.status === "active") {
      const cashout = await app.inject({
        method: "POST",
        url: "/api/games/mines/action",
        headers: auth,
        payload: { roundId: minesRoundId, action: { type: "cashout" } },
      });
      expect(cashout.statusCode).toBe(200);
      expect(cashout.json().round.status).toBe("cashed_out");
    }

    // 9. Blackjack (stateful)
    const bjStart = await app.inject({
      method: "POST",
      url: "/api/games/blackjack/bet",
      headers: auth,
      payload: { wager: 1000, config: { decks: 6 } },
    });
    expect(bjStart.statusCode).toBe(200);
    if (bjStart.json().round.status === "active") {
      const stand = await app.inject({
        method: "POST",
        url: "/api/games/blackjack/action",
        headers: auth,
        payload: { roundId: bjStart.json().round.roundId, action: { type: "stand" } },
      });
      expect(stand.statusCode).toBe(200);
      expect(stand.json().round.status).not.toBe("active");
    }

    // 10. Video Poker (stateful 2-step)
    const vpStart = await app.inject({
      method: "POST",
      url: "/api/games/video-poker/bet",
      headers: auth,
      payload: { wager: 500, config: {} },
    });
    expect(vpStart.statusCode).toBe(200);
    const vpDraw = await app.inject({
      method: "POST",
      url: "/api/games/video-poker/action",
      headers: auth,
      payload: {
        roundId: vpStart.json().round.roundId,
        action: { type: "draw", holds: [true, false, true, false, false] },
      },
    });
    expect(vpDraw.statusCode).toBe(200);
    expect(vpDraw.json().round.status).not.toBe("active");

    // Verify immutable double-entry ledger sum === wallet.balance
    const [walletRow] = await conn.db.select().from(wallets).where(eq(wallets.userId, userId));
    const entries = await conn.db
      .select()
      .from(ledgerEntries)
      .where(eq(ledgerEntries.userId, userId));
    const ledgerSum = entries.reduce((sum, e) => sum + e.amount, 0);
    expect(walletRow!.balance).toBe(ledgerSum);
  });

  it("blocks concurrent double-spend attempts via row-level wallet locks", async () => {
    const { token, userId } = await createGuestToken();
    const auth = { authorization: `Bearer ${token}` };

    // Starting balance is 100,000 ($1,000). Fire 6 parallel bets of 60,000 ($600) each on 98-over (2% win chance).
    const responses = await Promise.all(
      Array.from({ length: 6 }, () =>
        app.inject({
          method: "POST",
          url: "/api/games/dice/bet",
          headers: auth,
          payload: { wager: 60_000, config: { target: 98, direction: "over" } },
        }),
      ),
    );

    const successes = responses.filter((r) => r.statusCode === 200);
    const rejected = responses.filter((r) => r.statusCode === 400);
    expect(successes.length).toBeGreaterThanOrEqual(1);
    expect(rejected.length).toBeGreaterThanOrEqual(1);

    const [walletRow] = await conn.db.select().from(wallets).where(eq(wallets.userId, userId));
    expect(walletRow!.balance).toBeGreaterThanOrEqual(0);

    const entries = await conn.db
      .select()
      .from(ledgerEntries)
      .where(eq(ledgerEntries.userId, userId));
    const ledgerSum = entries.reduce((sum, e) => sum + e.amount, 0);
    expect(walletRow!.balance).toBe(ledgerSum);
  });

  it("rotates provably fair seeds and independently verifies historical rounds", async () => {
    const { token } = await createGuestToken();
    const auth = { authorization: `Bearer ${token}` };

    const bet = await app.inject({
      method: "POST",
      url: "/api/games/dice/bet",
      headers: auth,
      payload: { wager: 1000, config: { target: 50, direction: "under" } },
    });
    expect(bet.statusCode).toBe(200);
    const settledRound = bet.json().round;

    const rotated = await app.inject({
      method: "POST",
      url: "/api/fairness/rotate",
      headers: auth,
      payload: {},
    });
    expect(rotated.statusCode).toBe(200);
    const { previousServerSeed, previousServerSeedHash } = rotated.json();
    expect(previousServerSeedHash).toBe(settledRound.proof.serverSeedHash);

    const verified = await app.inject({
      method: "POST",
      url: "/api/fairness/verify",
      payload: {
        gameSlug: "dice",
        serverSeed: previousServerSeed,
        serverSeedHash: previousServerSeedHash,
        clientSeed: settledRound.proof.clientSeed,
        nonce: settledRound.proof.nonce,
        wager: 1000,
        config: { target: 50, direction: "under" },
      },
    });
    expect(verified.statusCode).toBe(200);
    expect(verified.json().verified).toBe(true);
    expect(verified.json().result.outcome.roll).toBe(settledRound.state.roll);
    expect(verified.json().result.payout).toBe(settledRound.payout);
  });

  it("enforces strict per-route auth rate limiting independently of global quota", async () => {
    const limitedApp = await buildApp({
      db: conn.db,
      rateLimitMax: 100,
      authRateLimitMax: 2,
      logger: false,
    });
    try {
      const a1 = await limitedApp.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { identifier: "nobody", password: "wrong" },
      });
      const a2 = await limitedApp.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { identifier: "nobody", password: "wrong" },
      });
      const a3 = await limitedApp.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { identifier: "nobody", password: "wrong" },
      });
      const health = await limitedApp.inject({ method: "GET", url: "/api/health" });

      expect(a1.statusCode).toBe(401);
      expect(a2.statusCode).toBe(401);
      expect(a3.statusCode).toBe(429);
      expect(health.statusCode).toBe(200);
    } finally {
      await limitedApp.close();
    }
  });
});

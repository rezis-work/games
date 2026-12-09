import {
  createDbConnection,
  eq,
  ledgerEntries,
  runMigrations,
  sportsEvents,
  wallets,
} from "@casino/db";
import {
  applyStagedBackgammonMove,
  getLegalMoves,
  isBackgammonTurnComplete,
} from "@casino/game-backgammon/logic";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadApiEnv } from "../src/env.js";
import { settlePendingSportsBets } from "../src/sports/sync.js";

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

  it("runs complete Friends + Multiplayer Backgammon ($50 default, stake agreement, moves, forfeit, rematch, finish & leaderboard) with exact ledger reconciliation", async () => {
    const p1 = await createGuestToken();
    const p2 = await createGuestToken();
    const auth1 = { authorization: `Bearer ${p1.token}` };
    const auth2 = { authorization: `Bearer ${p2.token}` };

    const me1 = await app.inject({ method: "GET", url: "/api/auth/me", headers: auth1 });
    const me2 = await app.inject({ method: "GET", url: "/api/auth/me", headers: auth2 });
    const p2Username = me2.json().user.username as string;
    expect(me1.json().wsToken).toBe(p1.token);

    // 1. Challenging a non-friend must be rejected (403)
    const blockedInvite = await app.inject({
      method: "POST",
      url: "/api/backgammon/matches",
      headers: auth1,
      payload: { friendUserId: p2.userId },
    });
    expect(blockedInvite.statusCode).toBe(403);

    // 2. Player 1 sends friend request to Player 2, Player 2 accepts
    const fr = await app.inject({
      method: "POST",
      url: "/api/friends/request",
      headers: auth1,
      payload: { username: p2Username },
    });
    expect(fr.statusCode).toBe(201);
    const friendshipId = fr.json().friendship.id as string;

    const acceptFr = await app.inject({
      method: "POST",
      url: `/api/friends/${friendshipId}/accept`,
      headers: auth2,
    });
    expect(acceptFr.statusCode).toBe(200);

    // 3. Player 1 challenges Player 2 with default wager ($50.00 = 5000 minor units)
    const invite = await app.inject({
      method: "POST",
      url: "/api/backgammon/matches",
      headers: auth1,
      payload: { friendUserId: p2.userId },
    });
    expect(invite.statusCode).toBe(201);
    expect(invite.json().match.wager).toBe(5000);
    expect(invite.json().match.status).toBe("invited");
    const matchId = invite.json().match.id as string;

    // 4. Player 2 accepts invite -> both enter stake negotiation room
    const acceptMatch = await app.inject({
      method: "POST",
      url: `/api/backgammon/matches/${matchId}/accept`,
      headers: auth2,
    });
    expect(acceptMatch.statusCode).toBe(200);
    expect(acceptMatch.json().match.status).toBe("negotiating");

    // 5. Player 1 readies, then Player 2 changes stake to $75 (7500) -> resets ready!
    const r1 = await app.inject({
      method: "POST",
      url: `/api/backgammon/matches/${matchId}/ready`,
      headers: auth1,
      payload: { ready: true },
    });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().match.whiteReady).toBe(true);

    const restake = await app.inject({
      method: "POST",
      url: `/api/backgammon/matches/${matchId}/stake`,
      headers: auth2,
      payload: { wager: 7500 },
    });
    expect(restake.statusCode).toBe(200);
    expect(restake.json().match.wager).toBe(7500);
    expect(restake.json().match.whiteReady).toBe(false);
    expect(restake.json().match.blackReady).toBe(false);

    // 6. Both agree & ready -> atomically debits $75 from both and starts match!
    await app.inject({
      method: "POST",
      url: `/api/backgammon/matches/${matchId}/ready`,
      headers: auth1,
      payload: { ready: true },
    });
    const startRes = await app.inject({
      method: "POST",
      url: `/api/backgammon/matches/${matchId}/ready`,
      headers: auth2,
      payload: { ready: true },
    });
    expect(startRes.statusCode).toBe(200);
    const liveMatch = startRes.json().match;
    expect(liveMatch.status).toBe("playing");
    expect(liveMatch.boardState).toBeTruthy();
    expect(liveMatch.legalMoves.length).toBeGreaterThan(0);

    // 7. Active turn player makes a legal move
    const starterAuth = liveMatch.boardState.turn === "white" ? auth1 : auth2;
    const firstLegal = liveMatch.legalMoves[0];
    const moveRes = await app.inject({
      method: "POST",
      url: `/api/backgammon/matches/${matchId}/move`,
      headers: starterAuth,
      payload: { from: firstLegal.from, to: firstLegal.to, die: firstLegal.die },
    });
    expect(moveRes.statusCode).toBe(200);
    expect(moveRes.json().match.boardState.moveCount).toBe(1);

    // 8. Player 2 forfeits -> Player 1 wins $150 pot (net +$75), ELO & leaderboard updated!
    const forfeitRes = await app.inject({
      method: "POST",
      url: `/api/backgammon/matches/${matchId}/forfeit`,
      headers: auth2,
    });
    expect(forfeitRes.statusCode).toBe(200);
    expect(forfeitRes.json().match.status).toBe("finished");
    expect(forfeitRes.json().match.winnerUserId).toBe(p1.userId);
    expect(forfeitRes.json().match.whiteScore).toBe(1);

    // 9. Verify double-entry wallet ledger reconciliation for both players
    for (const [uid, expectedBal] of [
      [p1.userId, 107_500],
      [p2.userId, 92_500],
    ] as const) {
      const [wRow] = await conn.db.select().from(wallets).where(eq(wallets.userId, uid));
      const entries = await conn.db
        .select()
        .from(ledgerEntries)
        .where(eq(ledgerEntries.userId, uid));
      const sum = entries.reduce((acc, e) => acc + e.amount, 0);
      expect(wRow!.balance).toBe(expectedBal);
      expect(wRow!.balance).toBe(sum);
    }

    // 10. Both players vote Rematch -> returns cleanly to stake negotiation with score preserved!
    const rem1 = await app.inject({
      method: "POST",
      url: `/api/backgammon/matches/${matchId}/rematch`,
      headers: auth1,
    });
    expect(rem1.json().match.whiteRematch).toBe(true);
    const rem2 = await app.inject({
      method: "POST",
      url: `/api/backgammon/matches/${matchId}/rematch`,
      headers: auth2,
    });
    expect(rem2.json().match.status).toBe("negotiating");
    expect(rem2.json().match.whiteScore).toBe(1);
    expect(rem2.json().match.wager).toBe(7500);

    // 11. Finish & close match series
    const fin = await app.inject({
      method: "POST",
      url: `/api/backgammon/matches/${matchId}/finish`,
      headers: auth1,
    });
    expect(fin.statusCode).toBe(200);
    expect(fin.json().match.status).toBe("closed");

    // 12. Leaderboard reflects Player 1's win & updated ELO > 1200
    const lb = await app.inject({ method: "GET", url: "/api/backgammon/leaderboard" });
    expect(lb.statusCode).toBe(200);
    const p1Entry = lb.json().leaderboard.find((e: { userId: string }) => e.userId === p1.userId);
    expect(p1Entry).toBeDefined();
    expect(p1Entry.wins).toBe(1);
    expect(p1Entry.elo).toBeGreaterThan(1200);
    expect(p1Entry.netProfit).toBe(7500);

    // 13. Instant $0 Backgammon vs NPC Bot (Beginner / Professional / Guru) + auto bot turns + 1-click rematch
    const bgBotCreate = await app.inject({
      method: "POST",
      url: "/api/backgammon/matches/bot",
      headers: auth1,
      payload: { botProfile: "guru" },
    });
    expect(bgBotCreate.statusCode).toBe(201);
    let bgBotMatch = bgBotCreate.json().match;
    expect(bgBotMatch.isBotMatch).toBe(true);
    expect(bgBotMatch.botProfile).toBe("guru");
    expect(bgBotMatch.status).toBe("playing");
    expect(bgBotMatch.wager).toBe(0);
    expect(bgBotMatch.boardState.turn).toBe("white");

    // If White needs to roll (because Black bot won the opening roll & already moved!), roll dice first
    if (bgBotMatch.boardState.phase === "rolling") {
      const rollRes = await app.inject({
        method: "POST",
        url: `/api/backgammon/matches/${bgBotMatch.id}/roll`,
        headers: auth1,
      });
      expect(rollRes.statusCode).toBe(200);
      bgBotMatch = rollRes.json().match;
    }

    // Play White's moves until turn completes and Black Bot automatically replies!
    let guard = 0;
    while (
      bgBotMatch.status === "playing" &&
      bgBotMatch.boardState.phase === "moving" &&
      bgBotMatch.legalMoves.length > 0 &&
      guard < 4
    ) {
      guard += 1;
      const m = bgBotMatch.legalMoves[0];
      const moveRes2 = await app.inject({
        method: "POST",
        url: `/api/backgammon/matches/${bgBotMatch.id}/move`,
        headers: auth1,
        payload: { from: m.from, to: m.to, die: m.die },
      });
      expect(moveRes2.statusCode).toBe(200);
      bgBotMatch = moveRes2.json().match;
    }
    expect(bgBotMatch.boardState.turn).toBe("white");

    // Test atomic staged-turn commit (/turn) — supports client Undo before confirming!
    if (bgBotMatch.status === "playing" && bgBotMatch.boardState.phase === "rolling") {
      const rollRes2 = await app.inject({
        method: "POST",
        url: `/api/backgammon/matches/${bgBotMatch.id}/roll`,
        headers: auth1,
      });
      expect(rollRes2.statusCode).toBe(200);
      bgBotMatch = rollRes2.json().match;
    }
    if (bgBotMatch.status === "playing" && bgBotMatch.boardState.phase === "moving") {
      let staged = bgBotMatch.boardState;
      const plannedMoves: Array<{ from: number | "bar"; to: number | "off"; die: number }> = [];
      let safety = 0;
      while (!isBackgammonTurnComplete(staged) && safety < 4) {
        safety += 1;
        const nextLegal = getLegalMoves(staged);
        if (nextLegal.length === 0) break;
        const pick = nextLegal[0]!;
        plannedMoves.push({ from: pick.from, to: pick.to, die: pick.die });
        staged = applyStagedBackgammonMove(staged, pick);
      }
      if (plannedMoves.length > 1) {
        // Submitting only a partial turn must be rejected with 400
        const partialRes = await app.inject({
          method: "POST",
          url: `/api/backgammon/matches/${bgBotMatch.id}/turn`,
          headers: auth1,
          payload: { moves: [plannedMoves[0]] },
        });
        expect(partialRes.statusCode).toBe(400);
      }
      if (plannedMoves.length > 0) {
        const turnCommitRes = await app.inject({
          method: "POST",
          url: `/api/backgammon/matches/${bgBotMatch.id}/turn`,
          headers: auth1,
          payload: { moves: plannedMoves },
        });
        expect(turnCommitRes.statusCode).toBe(200);
        bgBotMatch = turnCommitRes.json().match;
        expect(bgBotMatch.boardState.turn).toBe("white");
      }
    }

    // Forfeit -> finished -> 1-click instant rematch back to "playing"
    const bgBotForfeit = await app.inject({
      method: "POST",
      url: `/api/backgammon/matches/${bgBotMatch.id}/forfeit`,
      headers: auth1,
    });
    expect(bgBotForfeit.statusCode).toBe(200);
    expect(bgBotForfeit.json().match.status).toBe("finished");

    const bgBotRematch = await app.inject({
      method: "POST",
      url: `/api/backgammon/matches/${bgBotMatch.id}/rematch`,
      headers: auth1,
    });
    expect(bgBotRematch.statusCode).toBe(200);
    expect(bgBotRematch.json().match.status).toBe("playing");
  });

  it("runs complete Friends + Multiplayer Durak PvP ($50 default, stake & variant negotiation, hidden-hand view, attack, forfeit, rematch, finish & ELO leaderboard) with exact ledger reconciliation", async () => {
    const g1 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const g2 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    expect(g1.statusCode).toBe(201);
    expect(g2.statusCode).toBe(201);
    const p1 = g1.json() as { token: string; user: { id: string; username: string } };
    const p2 = g2.json() as { token: string; user: { id: string; username: string } };
    const auth1 = { authorization: `Bearer ${p1.token}` };
    const auth2 = { authorization: `Bearer ${p2.token}` };

    // 1. Challenging a non-friend is blocked
    const blocked = await app.inject({
      method: "POST",
      url: "/api/durak/matches",
      headers: auth1,
      payload: { friendUserId: p2.user.id },
    });
    expect(blocked.statusCode).toBe(403);

    // 2. Become friends
    const reqFriend = await app.inject({
      method: "POST",
      url: "/api/friends/request",
      headers: auth1,
      payload: { username: p2.user.username },
    });
    expect(reqFriend.statusCode).toBe(201);
    const acceptFriend = await app.inject({
      method: "POST",
      url: `/api/friends/${reqFriend.json().friendship.id}/accept`,
      headers: auth2,
    });
    expect(acceptFriend.statusCode).toBe(200);

    // 3. Challenge friend with default $50 (5000) stake & Podkidnoy
    const createRes = await app.inject({
      method: "POST",
      url: "/api/durak/matches",
      headers: auth1,
      payload: { friendUserId: p2.user.id },
    });
    expect(createRes.statusCode).toBe(201);
    const matchId = createRes.json().match.id as string;
    expect(createRes.json().match.wager).toBe(5_000);
    expect(createRes.json().match.variant).toBe("podkidnoy");
    expect(createRes.json().match.status).toBe("pending_invite");

    // 4. Friend accepts invite -> negotiating
    const acceptRes = await app.inject({
      method: "POST",
      url: `/api/durak/matches/${matchId}/accept`,
      headers: auth2,
    });
    expect(acceptRes.statusCode).toBe(200);
    expect(acceptRes.json().match.status).toBe("negotiating");

    // 5. P1 readies, then P2 changes stake to $60 + Perevodnoy -> resets ready flags!
    await app.inject({
      method: "POST",
      url: `/api/durak/matches/${matchId}/ready`,
      headers: auth1,
    });
    const configRes = await app.inject({
      method: "POST",
      url: `/api/durak/matches/${matchId}/stake`,
      headers: auth2,
      payload: { wager: 6_000, variant: "perevodnoy" },
    });
    expect(configRes.statusCode).toBe(200);
    expect(configRes.json().match.wager).toBe(6_000);
    expect(configRes.json().match.variant).toBe("perevodnoy");
    expect(configRes.json().match.p1.ready).toBe(false);
    expect(configRes.json().match.p2.ready).toBe(false);

    // 6. Both ready -> atomic escrow ($60 each) & live 36-card deal!
    await app.inject({
      method: "POST",
      url: `/api/durak/matches/${matchId}/ready`,
      headers: auth1,
    });
    const startRes = await app.inject({
      method: "POST",
      url: `/api/durak/matches/${matchId}/ready`,
      headers: auth2,
    });
    expect(startRes.statusCode).toBe(200);
    const liveMatch = startRes.json().match;
    expect(liveMatch.status).toBe("playing");
    expect(liveMatch.view.myHand).toHaveLength(6);
    expect(liveMatch.view.opponentHandCount).toBe(6);
    expect(liveMatch.view.deckCount).toBe(24);
    expect(liveMatch.view.hands).toBeUndefined(); // secret cards never leaked!

    // 7. Opening attacker plays their first legal attack card
    const attackerSeat = liveMatch.view.attacker as "p1" | "p2";
    const attackerAuth = attackerSeat === "p1" ? auth1 : auth2;
    const defenderAuth = attackerSeat === "p1" ? auth2 : auth1;
    const attackerViewRes = await app.inject({
      method: "GET",
      url: `/api/durak/matches/${matchId}`,
      headers: attackerAuth,
    });
    const firstCardId = attackerViewRes.json().match.view.legalActions
      .canAttackCardIds[0] as string;
    const atkRes = await app.inject({
      method: "POST",
      url: `/api/durak/matches/${matchId}/action`,
      headers: attackerAuth,
      payload: { type: "attack", cardId: firstCardId },
    });
    expect(atkRes.statusCode).toBe(200);
    expect(atkRes.json().match.view.table).toHaveLength(1);
    expect(atkRes.json().match.view.myHand).toHaveLength(5);

    // 8. Defender forfeits -> attacker wins $120 pot (net +$60), ELO & ledger reconciled!
    const forfeitRes = await app.inject({
      method: "POST",
      url: `/api/durak/matches/${matchId}/forfeit`,
      headers: defenderAuth,
    });
    expect(forfeitRes.statusCode).toBe(200);
    expect(forfeitRes.json().match.status).toBe("game_over");
    const winnerId = attackerSeat === "p1" ? p1.user.id : p2.user.id;
    const loserId = attackerSeat === "p1" ? p2.user.id : p1.user.id;
    expect(forfeitRes.json().match.winnerUserId).toBe(winnerId);

    for (const [uid, expectedBal] of [
      [winnerId, 106_000],
      [loserId, 94_000],
    ] as const) {
      const [wRow] = await conn.db.select().from(wallets).where(eq(wallets.userId, uid));
      const entries = await conn.db
        .select()
        .from(ledgerEntries)
        .where(eq(ledgerEntries.userId, uid));
      const sum = entries.reduce((acc, e) => acc + e.amount, 0);
      expect(wRow!.balance).toBe(expectedBal);
      expect(wRow!.balance).toBe(sum);
    }

    // 9. Both vote Retry (Rematch) -> returns cleanly to negotiating with score preserved
    await app.inject({
      method: "POST",
      url: `/api/durak/matches/${matchId}/rematch`,
      headers: auth1,
    });
    const rem2 = await app.inject({
      method: "POST",
      url: `/api/durak/matches/${matchId}/rematch`,
      headers: auth2,
    });
    expect(rem2.statusCode).toBe(200);
    expect(rem2.json().match.status).toBe("negotiating");
    expect(rem2.json().match.gamesPlayed).toBe(1);

    // 10. Finish match series
    const fin = await app.inject({
      method: "POST",
      url: `/api/durak/matches/${matchId}/finish`,
      headers: auth1,
    });
    expect(fin.statusCode).toBe(200);
    expect(fin.json().match.status).toBe("finished");

    // 11. Durak ELO leaderboard reflects winner
    const lb = await app.inject({ method: "GET", url: "/api/durak/leaderboard" });
    expect(lb.statusCode).toBe(200);
    const winEntry = lb.json().leaderboard.find((e: { userId: string }) => e.userId === winnerId);
    expect(winEntry).toBeDefined();
    expect(winEntry.wins).toBe(1);
    expect(winEntry.elo).toBeGreaterThan(1200);
    expect(winEntry.netProfit).toBe(6_000);

    // 12. Match Chat Room: participants can text each other, outsiders are blocked (403)
    const outsider = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const outsiderAuth = { authorization: `Bearer ${outsider.json().token}` };

    const msg1 = await app.inject({
      method: "POST",
      url: `/api/matches/durak/${matchId}/chat`,
      headers: auth1,
      payload: { body: "GG! Rematch?" },
    });
    expect(msg1.statusCode).toBe(201);
    expect(msg1.json().message.body).toBe("GG! Rematch?");

    const msg2 = await app.inject({
      method: "POST",
      url: `/api/matches/durak/${matchId}/chat`,
      headers: auth2,
      payload: { body: "You're on!" },
    });
    expect(msg2.statusCode).toBe(201);

    const historyRes = await app.inject({
      method: "GET",
      url: `/api/matches/durak/${matchId}/chat`,
      headers: auth1,
    });
    expect(historyRes.statusCode).toBe(200);
    expect(historyRes.json().messages).toHaveLength(2);
    expect(historyRes.json().messages[0].body).toBe("GG! Rematch?");
    expect(historyRes.json().messages[1].body).toBe("You're on!");

    const forbiddenChat = await app.inject({
      method: "GET",
      url: `/api/matches/durak/${matchId}/chat`,
      headers: outsiderAuth,
    });
    expect(forbiddenChat.statusCode).toBe(403);

    // 14. Instant $0 Durak vs NPC Bot (Beginner / Professional / Guru) + auto bot reply + 1-click rematch
    const botCreate = await app.inject({
      method: "POST",
      url: "/api/durak/matches/bot",
      headers: auth1,
      payload: { botProfile: "guru", variant: "perevodnoy" },
    });
    expect(botCreate.statusCode).toBe(201);
    const botMatch = botCreate.json().match;
    expect(botMatch.isBotMatch).toBe(true);
    expect(botMatch.botProfile).toBe("guru");
    expect(botMatch.status).toBe("playing");
    expect(botMatch.wager).toBe(0);
    expect(botMatch.view).toBeTruthy();

    // Execute 1 legal human move and verify bot responds automatically
    const legal = botMatch.view.legalActions;
    const humanAction =
      legal.canAttackCardIds.length > 0
        ? { type: "attack", cardId: legal.canAttackCardIds[0] }
        : legal.canDefendPairs.length > 0
          ? {
              type: "defend",
              cardId: legal.canDefendPairs[0].cardId,
              attackIndex: legal.canDefendPairs[0].attackIndex,
            }
          : { type: "take" };
    const botTurnRes = await app.inject({
      method: "POST",
      url: `/api/durak/matches/${botMatch.id}/action`,
      headers: auth1,
      payload: humanAction,
    });
    expect(botTurnRes.statusCode).toBe(200);
    expect(botTurnRes.json().match.view.turnNumber).toBeGreaterThan(botMatch.view.turnNumber);

    // Forfeit -> game_over ($0 balance unchanged) -> 1-click rematch immediately returns to "playing"
    const botForfeit = await app.inject({
      method: "POST",
      url: `/api/durak/matches/${botMatch.id}/forfeit`,
      headers: auth1,
    });
    expect(botForfeit.statusCode).toBe(200);
    expect(botForfeit.json().match.status).toBe("game_over");

    const botRematch = await app.inject({
      method: "POST",
      url: `/api/durak/matches/${botMatch.id}/rematch`,
      headers: auth1,
    });
    expect(botRematch.statusCode).toBe(200);
    expect(botRematch.json().match.status).toBe("playing");
  });

  it("supports full 4-Player Georgian Joker (ჯოკერი) flow: friend invite, bots, config, escrow, trump/bid/play, chat, settle & leaderboard", async () => {
    const u1 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const u2 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    expect(u1.statusCode).toBe(201);
    expect(u2.statusCode).toBe(201);

    const p1 = u1.json();
    const p2 = u2.json();
    const auth1 = { authorization: `Bearer ${p1.token}` };
    const auth2 = { authorization: `Bearer ${p2.token}` };

    // Become friends
    const fr = await app.inject({
      method: "POST",
      url: "/api/friends/request",
      headers: auth1,
      payload: { username: p2.user.username },
    });
    expect(fr.statusCode).toBe(201);
    const acceptFr = await app.inject({
      method: "POST",
      url: `/api/friends/${fr.json().friendship.id}/accept`,
      headers: auth2,
    });
    expect(acceptFr.statusCode).toBe(200);

    // 1. Host creates 4P Joker table inviting friend + filling remaining 2 seats with Smart Bots (default $50 = 5000)
    const created = await app.inject({
      method: "POST",
      url: "/api/joker/matches",
      headers: auth1,
      payload: {
        friendUserIds: [p2.user.id],
        fillBots: true,
        botProfile: "hammer",
        variant: "nines",
        khishtiMode: "fixed",
      },
    });
    expect(created.statusCode).toBe(201);
    const matchId = created.json().match.id as string;
    expect(created.json().match.wager).toBe(5000);
    expect(created.json().match.seats[1].type).toBe("invited");
    expect(created.json().match.seats[2].type).toBe("bot");
    expect(created.json().match.seats[2].botProfile).toBe("hammer");
    expect(created.json().match.seats[3].type).toBe("bot");
    expect(created.json().match.seats[3].botProfile).toBe("hammer");

    // Host switches Seat 3 NPC personality to Selfish Guru
    const switchNpc = await app.inject({
      method: "POST",
      url: `/api/joker/matches/${matchId}/bot`,
      headers: auth1,
      payload: { action: "set_profile", seatIndex: 3, profile: "selfish" },
    });
    expect(switchNpc.statusCode).toBe(200);
    expect(switchNpc.json().match.seats[3].botProfile).toBe("selfish");

    // 2. Friend joins seat 1
    const joined = await app.inject({
      method: "POST",
      url: `/api/joker/matches/${matchId}/join`,
      headers: auth2,
    });
    expect(joined.statusCode).toBe(200);
    expect(joined.json().match.seats[1].type).toBe("human");

    // 3. Negotiate stake ($40 = 4000) & Khishti mode
    const cfg = await app.inject({
      method: "POST",
      url: `/api/joker/matches/${matchId}/config`,
      headers: auth2,
      payload: { wager: 4000, variant: "nines", khishtiMode: "per_trick" },
    });
    expect(cfg.statusCode).toBe(200);
    expect(cfg.json().match.wager).toBe(4000);
    expect(cfg.json().match.khishtiMode).toBe("per_trick");

    // 4. Both humans ready -> escrows $40 each ($80 pot) & deals 9-card hand (3+6 trump calling!)
    const r1 = await app.inject({
      method: "POST",
      url: `/api/joker/matches/${matchId}/ready`,
      headers: auth1,
    });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().match.status).toBe("lobby");

    const r2 = await app.inject({
      method: "POST",
      url: `/api/joker/matches/${matchId}/ready`,
      headers: auth2,
    });
    expect(r2.statusCode).toBe(200);
    const live = r2.json().match;
    expect(live.status).toBe("playing");
    expect(live.escrowPot).toBe(8000);
    expect(live.view.phase).toBe("calling_trump");
    expect(live.view.activeSeat).toBe(1); // seat 1 is to dealer (seat 0)'s left!
    expect(live.view.myHand).toHaveLength(3); // 3 cards dealt before calling trump!
    expect("hands" in live.view).toBe(false); // hidden hands never leaked

    // 5. Seat 1 calls Hearts trump -> receives all 9 cards & transitions to bidding
    const trumpRes = await app.inject({
      method: "POST",
      url: `/api/joker/matches/${matchId}/trump`,
      headers: auth2,
      payload: { trumpSuit: "hearts" },
    });
    expect(trumpRes.statusCode).toBe(200);
    expect(trumpRes.json().match.view.phase).toBe("bidding");
    expect(trumpRes.json().match.view.trumpSuit).toBe("hearts");
    expect(trumpRes.json().match.view.myHand).toHaveLength(9);

    // 6. Seat 1 bids -> Bots at seats 2 & 3 auto-bid immediately -> turn reaches Dealer (seat 0)
    const bid1 = await app.inject({
      method: "POST",
      url: `/api/joker/matches/${matchId}/bid`,
      headers: auth2,
      payload: { bid: 2 },
    });
    expect(bid1.statusCode).toBe(200);
    expect(bid1.json().match.view.activeSeat).toBe(0);
    expect(bid1.json().match.view.bids[2]).not.toBeNull();
    expect(bid1.json().match.view.bids[3]).not.toBeNull();

    // Seat 0 checks forbidden dealer bid & places a legal bid -> enters playing phase!
    const p1ViewRes = await app.inject({
      method: "GET",
      url: `/api/joker/matches/${matchId}`,
      headers: auth1,
    });
    const forbidden = p1ViewRes.json().match.view.forbiddenDealerBid as number | null;
    const legalDealerBid = forbidden === 2 ? 1 : 2;
    const bid0 = await app.inject({
      method: "POST",
      url: `/api/joker/matches/${matchId}/bid`,
      headers: auth1,
      payload: { bid: legalDealerBid },
    });
    expect(bid0.statusCode).toBe(200);
    expect(bid0.json().match.view.phase).toBe("playing");

    // 7. Seat 1 plays a legal card
    const seat1View = (
      await app.inject({ method: "GET", url: `/api/joker/matches/${matchId}`, headers: auth2 })
    ).json().match.view;
    const firstLegalId = seat1View.legalCardIds[0] as string;
    const firstCard = seat1View.myHand.find((c: { id: string }) => c.id === firstLegalId);
    const playRes = await app.inject({
      method: "POST",
      url: `/api/joker/matches/${matchId}/play`,
      headers: auth2,
      payload: firstCard.isJoker
        ? { cardId: firstLegalId, jokerMode: "high", declaredSuit: "hearts" }
        : { cardId: firstLegalId },
    });
    expect(playRes.statusCode).toBe(200);
    expect(playRes.json().match.view.turnNumber).toBeGreaterThan(seat1View.turnNumber);

    // 8. 4-Player Match Chat Room works for Joker
    const chatPost = await app.inject({
      method: "POST",
      url: `/api/matches/joker/${matchId}/chat`,
      headers: auth1,
      payload: { body: "პრემია მოდის!" },
    });
    expect(chatPost.statusCode).toBe(201);
    const chatGet = await app.inject({
      method: "GET",
      url: `/api/matches/joker/${matchId}/chat`,
      headers: auth2,
    });
    expect(chatGet.statusCode).toBe(200);
    expect(chatGet.json().messages[0].body).toBe("პრემია მოდის!");

    // 9. Seat 1 forfeits -> Seat 0 receives full $80 escrow pot (+$40 net profit), leaderboard updated!
    const forfeit = await app.inject({
      method: "POST",
      url: `/api/joker/matches/${matchId}/forfeit`,
      headers: auth2,
    });
    expect(forfeit.statusCode).toBe(200);
    expect(forfeit.json().match.status).toBe("game_over");

    const lb = await app.inject({ method: "GET", url: "/api/joker/leaderboard" });
    expect(lb.statusCode).toBe(200);
    const p1Lb = lb.json().leaderboard.find((e: { userId: string }) => e.userId === p1.user.id);
    expect(p1Lb).toBeDefined();
    expect(p1Lb.wins).toBe(1);
    expect(p1Lb.netProfit).toBe(4000);

    // 10. Create & configure a 2v2 Pairs ("პარაში") table with +50/+100 Double-Pass toggle & bots
    const pairsCreate = await app.inject({
      method: "POST",
      url: "/api/joker/matches",
      headers: auth1,
      payload: {
        fillBots: true,
        botProfile: "guru",
        variant: "nines",
        teamMode: "pairs",
        doublePassBonus: 100,
      },
    });
    expect(pairsCreate.statusCode).toBe(201);
    const pairsId = pairsCreate.json().match.id as string;
    expect(pairsCreate.json().match.teamMode).toBe("pairs");
    expect(pairsCreate.json().match.doublePassBonus).toBe(100);

    const pairsCfg = await app.inject({
      method: "POST",
      url: `/api/joker/matches/${pairsId}/config`,
      headers: auth1,
      payload: { doublePassBonus: 50 },
    });
    expect(pairsCfg.statusCode).toBe(200);
    expect(pairsCfg.json().match.doublePassBonus).toBe(50);

    const pairsReady = await app.inject({
      method: "POST",
      url: `/api/joker/matches/${pairsId}/ready`,
      headers: auth1,
    });
    expect(pairsReady.statusCode).toBe(200);
    expect(pairsReady.json().match.status).toBe("playing");
    expect(pairsReady.json().match.view.teamMode).toBe("pairs");
    expect(pairsReady.json().match.view.doublePassBonus).toBe(50);
  });

  it("runs complete Chess PvP (friend invite, $50 stake, Scholar's Mate checkmate, chat, leaderboard) + instant $0 3-tier NPC Bot matches", async () => {
    const g1 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const g2 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    expect(g1.statusCode).toBe(201);
    expect(g2.statusCode).toBe(201);
    const p1 = g1.json();
    const p2 = g2.json();
    const auth1 = { authorization: `Bearer ${p1.token}` };
    const auth2 = { authorization: `Bearer ${p2.token}` };

    // Become friends
    const fr = await app.inject({
      method: "POST",
      url: "/api/friends/request",
      headers: auth1,
      payload: { username: p2.user.username },
    });
    await app.inject({
      method: "POST",
      url: `/api/friends/${fr.json().friendship.id}/accept`,
      headers: auth2,
    });

    // Challenge friend ($50 default)
    const ch = await app.inject({
      method: "POST",
      url: "/api/chess/matches",
      headers: auth1,
      payload: { friendUserId: p2.user.id },
    });
    expect(ch.statusCode).toBe(201);
    const matchId = ch.json().match.id as string;
    expect(ch.json().match.wager).toBe(5000);

    // Accept & both Ready -> escrows $50 each and starts game
    await app.inject({
      method: "POST",
      url: `/api/chess/matches/${matchId}/accept`,
      headers: auth2,
    });
    await app.inject({
      method: "POST",
      url: `/api/chess/matches/${matchId}/ready`,
      headers: auth1,
      payload: { ready: true },
    });
    const started = await app.inject({
      method: "POST",
      url: `/api/chess/matches/${matchId}/ready`,
      headers: auth2,
      payload: { ready: true },
    });
    expect(started.statusCode).toBe(200);
    expect(started.json().match.status).toBe("playing");

    // Play Scholar's Mate: 1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#
    const seq: Array<[typeof auth1, number, number]> = [
      [auth1, 52, 36], // e2->e4
      [auth2, 12, 28], // e7->e5
      [auth1, 59, 31], // d1->h5
      [auth2, 1, 18], // b8->c6
      [auth1, 61, 34], // f1->c4
      [auth2, 6, 21], // g8->f6
      [auth1, 31, 13], // h5->f7#
    ];
    let lastRes = started;
    for (const [hdr, from, to] of seq) {
      lastRes = await app.inject({
        method: "POST",
        url: `/api/chess/matches/${matchId}/move`,
        headers: hdr,
        payload: { from, to },
      });
      expect(lastRes.statusCode).toBe(200);
    }
    expect(lastRes.json().match.status).toBe("finished");
    expect(lastRes.json().match.winReason).toBe("checkmate");
    expect(lastRes.json().match.winnerUserId).toBe(p1.user.id);

    // Match chat works for chess
    const chatRes = await app.inject({
      method: "POST",
      url: `/api/matches/chess/${matchId}/chat`,
      headers: auth1,
      payload: { body: "Checkmate! GG!" },
    });
    expect(chatRes.statusCode).toBe(201);

    // Leaderboard reflects win & +$50 net profit
    const lb = await app.inject({ method: "GET", url: "/api/chess/leaderboard" });
    expect(lb.statusCode).toBe(200);
    const p1Lb = lb.json().leaderboard.find((e: { userId: string }) => e.userId === p1.user.id);
    expect(p1Lb).toBeDefined();
    expect(p1Lb.wins).toBe(1);
    expect(p1Lb.netProfit).toBe(5000);

    // Instant $0 Chess vs Guru NPC Bot (White + automatic Black reply + 1-click rematch)
    const botCreate = await app.inject({
      method: "POST",
      url: "/api/chess/matches/bot",
      headers: auth1,
      payload: { botProfile: "guru", playAs: "white" },
    });
    expect(botCreate.statusCode).toBe(201);
    const botMatch = botCreate.json().match;
    expect(botMatch.isBotMatch).toBe(true);
    expect(botMatch.botProfile).toBe("guru");
    expect(botMatch.wager).toBe(0);

    // Human plays 1. e4 -> Guru bot replies automatically -> history has 2 plies & turn back to white!
    const botTurn = await app.inject({
      method: "POST",
      url: `/api/chess/matches/${botMatch.id}/move`,
      headers: auth1,
      payload: { from: 52, to: 36 },
    });
    expect(botTurn.statusCode).toBe(200);
    expect(botTurn.json().match.boardState.history).toHaveLength(2);
    expect(botTurn.json().match.boardState.turn).toBe("white");

    // Playing as Black vs Professional NPC -> bot makes White's opening move immediately!
    const blackBot = await app.inject({
      method: "POST",
      url: "/api/chess/matches/bot",
      headers: auth1,
      payload: { botProfile: "professional", playAs: "black" },
    });
    expect(blackBot.statusCode).toBe(201);
    expect(blackBot.json().match.boardState.history).toHaveLength(1);
    expect(blackBot.json().match.boardState.turn).toBe("black");
  });

  it("runs complete 3-Card Bura PvP (friend invite, $50 stake, Davi/Accept, attack/defend, forfeit, chat & leaderboard) + $0 NPC Bot", async () => {
    const u1 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const u2 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const p1 = u1.json();
    const p2 = u2.json();
    const auth1 = { authorization: `Bearer ${p1.token}` };
    const auth2 = { authorization: `Bearer ${p2.token}` };

    // Become friends
    const fr = await app.inject({
      method: "POST",
      url: "/api/friends/request",
      headers: auth1,
      payload: { username: p2.user.username },
    });
    expect(fr.statusCode).toBe(201);
    await app.inject({
      method: "POST",
      url: `/api/friends/${fr.json().friendship.id}/accept`,
      headers: auth2,
    });

    // Challenge friend to 3-Card Bura ($50 default, target 11)
    const created = await app.inject({
      method: "POST",
      url: "/api/bura/matches",
      headers: auth1,
      payload: { friendUserId: p2.user.id, wager: 5000, targetScore: 11 },
    });
    expect(created.statusCode).toBe(201);
    const matchId = created.json().match.id as string;

    const accepted = await app.inject({
      method: "POST",
      url: `/api/bura/matches/${matchId}/accept`,
      headers: auth2,
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json().match.status).toBe("negotiating");

    await app.inject({ method: "POST", url: `/api/bura/matches/${matchId}/ready`, headers: auth1 });
    const started = await app.inject({
      method: "POST",
      url: `/api/bura/matches/${matchId}/ready`,
      headers: auth2,
    });
    expect(started.statusCode).toBe(200);
    expect(started.json().match.status).toBe("playing");

    // P1 says Davi (2 pts), P2 accepts -> cubeOwner becomes p2
    const davi = await app.inject({
      method: "POST",
      url: `/api/bura/matches/${matchId}/action`,
      headers: auth1,
      payload: { type: "raise" },
    });
    expect(davi.statusCode).toBe(200);
    expect(davi.json().match.view.phase).toBe("responding_raise");

    const accDavi = await app.inject({
      method: "POST",
      url: `/api/bura/matches/${matchId}/action`,
      headers: auth2,
      payload: { type: "accept_raise" },
    });
    expect(accDavi.statusCode).toBe(200);
    expect(accDavi.json().match.view.stakeLevel).toBe(2);
    expect(accDavi.json().match.view.cubeOwner).toBe("p2");

    // P1 leads 1 card -> P2 defends 1 card -> trick resolves cleanly!
    const p1Get = await app.inject({
      method: "GET",
      url: `/api/bura/matches/${matchId}`,
      headers: auth1,
    });
    const firstCard = p1Get.json().match.view.myHand[0].id as string;
    const atkRes = await app.inject({
      method: "POST",
      url: `/api/bura/matches/${matchId}/action`,
      headers: auth1,
      payload: { type: "attack", cardIds: [firstCard] },
    });
    expect(atkRes.statusCode).toBe(200);
    expect(atkRes.json().match.view.phase).toBe("defend");

    const p2Get = await app.inject({
      method: "GET",
      url: `/api/bura/matches/${matchId}`,
      headers: auth2,
    });
    const defCard = p2Get.json().match.view.myHand[0].id as string;
    const defRes = await app.inject({
      method: "POST",
      url: `/api/bura/matches/${matchId}/action`,
      headers: auth2,
      payload: { type: "defend", cardIds: [defCard] },
    });
    expect(defRes.statusCode).toBe(200);
    expect(defRes.json().match.view.phase).toBe("lead");

    // Match chat works for Bura
    const chatRes = await app.inject({
      method: "POST",
      url: `/api/matches/bura/${matchId}/chat`,
      headers: auth1,
      payload: { body: "დავი! Good game!" },
    });
    expect(chatRes.statusCode).toBe(201);

    // P2 forfeits -> P1 wins $100 pot (+$50 net profit) and appears on leaderboard
    const ff = await app.inject({
      method: "POST",
      url: `/api/bura/matches/${matchId}/forfeit`,
      headers: auth2,
    });
    expect(ff.statusCode).toBe(200);
    expect(ff.json().match.status).toBe("game_over");
    expect(ff.json().match.winnerUserId).toBe(p1.user.id);

    const lb = await app.inject({ method: "GET", url: "/api/bura/leaderboard" });
    expect(lb.statusCode).toBe(200);
    const p1Lb = lb.json().leaderboard.find((e: { userId: string }) => e.userId === p1.user.id);
    expect(p1Lb).toBeDefined();
    expect(p1Lb.wins).toBe(1);
    expect(p1Lb.netProfit).toBe(5000);

    // Instant $0 Free Practice vs Guru NPC Bot + 1-click rematch
    const botCreate = await app.inject({
      method: "POST",
      url: "/api/bura/matches/bot",
      headers: auth1,
      payload: { botProfile: "guru", targetScore: 11 },
    });
    expect(botCreate.statusCode).toBe(201);
    const botMatch = botCreate.json().match;
    expect(botMatch.isBotMatch).toBe(true);
    expect(botMatch.botProfile).toBe("guru");
    expect(botMatch.wager).toBe(0);

    const botCard = botMatch.view.myHand[0].id as string;
    const botPlay = await app.inject({
      method: "POST",
      url: `/api/bura/matches/${botMatch.id}/action`,
      headers: auth1,
      payload: { type: "attack", cardIds: [botCard] },
    });
    expect(botPlay.statusCode).toBe(200);
    expect(botPlay.json().match.view.turnNumber).toBeGreaterThanOrEqual(2);
  });

  it("runs complete Dominoes PvP (friend invite, $50 stake, Draw/Block, play, chat, forfeit & ELO leaderboard) + $0 NPC Bot", async () => {
    const g1 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const g2 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const p1 = g1.json();
    const p2 = g2.json();
    const auth1 = { authorization: `Bearer ${p1.token}` };
    const auth2 = { authorization: `Bearer ${p2.token}` };

    const fr = await app.inject({
      method: "POST",
      url: "/api/friends/request",
      headers: auth1,
      payload: { username: p2.user.username },
    });
    expect(fr.statusCode).toBe(201);
    const frAccept = await app.inject({
      method: "POST",
      url: `/api/friends/${fr.json().friendship.id}/accept`,
      headers: auth2,
    });
    expect(frAccept.statusCode).toBe(200);

    // P1 challenges P2 to Draw Dominoes ($50 default, to 100 pts)
    const ch = await app.inject({
      method: "POST",
      url: "/api/domino/matches",
      headers: auth1,
      payload: { friendUserId: p2.user.id, wager: 5000, variant: "draw", targetScore: 100 },
    });
    expect(ch.statusCode).toBe(201);
    const matchId = ch.json().match.id as string;

    const acc = await app.inject({
      method: "POST",
      url: `/api/domino/matches/${matchId}/accept`,
      headers: auth2,
    });
    expect(acc.statusCode).toBe(200);
    expect(acc.json().match.status).toBe("negotiating");

    // Both ready -> escrows $50 each & deals 7 tiles each + 14 boneyard
    await app.inject({
      method: "POST",
      url: `/api/domino/matches/${matchId}/ready`,
      headers: auth1,
    });
    const ready2 = await app.inject({
      method: "POST",
      url: `/api/domino/matches/${matchId}/ready`,
      headers: auth2,
    });
    expect(ready2.statusCode).toBe(200);
    const live = ready2.json().match;
    expect(live.status).toBe("playing");
    expect(live.view.myHand).toHaveLength(7);
    expect(live.view.boneyardCount).toBe(14);
    expect(live.view.boneyardDrawableCount).toBe(12); // leaves 2-tile reserve!

    // Whoever has the opening turn plays the required highest double/tile
    const starterAuth = live.view.turn === "p1" ? auth1 : auth2;
    const starterGet = await app.inject({
      method: "GET",
      url: `/api/domino/matches/${matchId}`,
      headers: starterAuth,
    });
    const firstPlay = starterGet.json().match.view.legalActions.plays[0];
    expect(firstPlay).toBeDefined();
    const playRes = await app.inject({
      method: "POST",
      url: `/api/domino/matches/${matchId}/action`,
      headers: starterAuth,
      payload: { type: "play", tileId: firstPlay.tileId, end: firstPlay.ends[0] },
    });
    expect(playRes.statusCode).toBe(200);
    expect(playRes.json().match.view.chain).toHaveLength(1);

    // Match chat works for Dominoes
    const chatRes = await app.inject({
      method: "POST",
      url: `/api/matches/domino/${matchId}/chat`,
      headers: auth1,
      payload: { body: "დომინო! Nice move!" },
    });
    expect(chatRes.statusCode).toBe(201);

    // P2 forfeits -> P1 wins $100 pot (+$50 profit) & appears on ELO leaderboard
    const ff = await app.inject({
      method: "POST",
      url: `/api/domino/matches/${matchId}/forfeit`,
      headers: auth2,
    });
    expect(ff.statusCode).toBe(200);
    expect(ff.json().match.status).toBe("game_over");
    expect(ff.json().match.winnerUserId).toBe(p1.user.id);

    const lb = await app.inject({ method: "GET", url: "/api/domino/leaderboard" });
    expect(lb.statusCode).toBe(200);
    const p1Lb = lb.json().leaderboard.find((e: { userId: string }) => e.userId === p1.user.id);
    expect(p1Lb).toBeDefined();
    expect(p1Lb.wins).toBe(1);
    expect(p1Lb.netProfit).toBe(5000);

    // Instant $0 Free Practice vs Guru NPC Bot (Block mode)
    const botCreate = await app.inject({
      method: "POST",
      url: "/api/domino/matches/bot",
      headers: auth1,
      payload: { botProfile: "guru", variant: "block", targetScore: 150 },
    });
    expect(botCreate.statusCode).toBe(201);
    const botMatch = botCreate.json().match;
    expect(botMatch.isBotMatch).toBe(true);
    expect(botMatch.botProfile).toBe("guru");
    expect(botMatch.variant).toBe("block");
    expect(botMatch.targetScore).toBe(150);
    expect(botMatch.wager).toBe(0);

    const legal = botMatch.view.legalActions;
    const nextAction =
      legal.plays.length > 0
        ? { type: "play", tileId: legal.plays[0].tileId, end: legal.plays[0].ends[0] }
        : { type: "pass" };
    const botPlay = await app.inject({
      method: "POST",
      url: `/api/domino/matches/${botMatch.id}/action`,
      headers: auth1,
      payload: nextAction,
    });
    expect(botPlay.statusCode).toBe(200);
    expect(botPlay.json().match.view.turnNumber).toBeGreaterThanOrEqual(1);
  });

  it("creates shareable Play Links for all 6 PvP games and lets a brand-new Demo/Guest join with 1 click without friend requests", async () => {
    const hostGuest = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const joinerGuest = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const hostAuth = { authorization: `Bearer ${hostGuest.json().token}` };
    const joinerAuth = { authorization: `Bearer ${joinerGuest.json().token}` };

    for (const game of ["domino", "bura", "chess", "joker", "durak", "backgammon"] as const) {
      // 1. Host creates instant share link
      const created = await app.inject({
        method: "POST",
        url: "/api/play-links",
        headers: hostAuth,
        payload: { game, wager: 5000 },
      });
      expect(created.statusCode).toBe(201);
      const { matchId, sharePath, roomPath } = created.json();
      expect(sharePath).toBe(`/join/${game}/${matchId}`);
      expect(roomPath).toBe(`/${game}?match=${matchId}`);

      // 2. Public preview works while logged out (no Authorization header!)
      const preview = await app.inject({
        method: "GET",
        url: `/api/play-links/${game}/${matchId}`,
      });
      expect(preview.statusCode).toBe(200);
      expect(preview.json().link.canJoin).toBe(true);
      expect(preview.json().link.hostUsername).toBe(hostGuest.json().user.username);

      // 3. Brand-new Demo Guest joins instantly (no friendship required!)
      const joined = await app.inject({
        method: "POST",
        url: `/api/play-links/${game}/${matchId}/join`,
        headers: joinerAuth,
      });
      expect(joined.statusCode).toBe(200);
      expect(joined.json().roomPath).toBe(`/${game}?match=${matchId}`);

      // 4. Verify match is now in negotiating (1v1) or lobby with 2 humans (joker)
      const afterPreview = await app.inject({
        method: "GET",
        url: `/api/play-links/${game}/${matchId}`,
        headers: joinerAuth,
      });
      expect(afterPreview.statusCode).toBe(200);
      expect(afterPreview.json().link.alreadyJoined).toBe(true);
      if (game === "joker") {
        expect(afterPreview.json().link.openSeats).toBe(2);
      } else {
        expect(afterPreview.json().link.status).toBe("negotiating");
        expect(afterPreview.json().link.openSeats).toBe(0);
      }
    }
  });

  it("runs complete Football Bookmaker flow: cached events, Single & Express Parlay bets, past-kickoff/duplicate guards, and idempotent auto-settlement with exact wallet ledger reconciliation", async () => {
    const bettor = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const bettorAuth = { authorization: `Bearer ${bettor.json().token}` };
    const startBal = bettor.json().balance as number;

    const futureKickoff = new Date(Date.now() + 4 * 3_600_000);
    const pastKickoff = new Date(Date.now() - 3_600_000);

    const [ev1, ev2, evPast] = await conn.db
      .insert(sportsEvents)
      .values([
        {
          leagueCode: "CL",
          leagueName: "UEFA Champions League",
          oddsSportKey: "soccer_uefa_champs_league",
          homeTeam: "Real Madrid CF",
          awayTeam: "FC Bayern München",
          homeShortName: "Real Madrid",
          awayShortName: "Bayern",
          commenceTime: futureKickoff,
          status: "upcoming",
          oddsJson: {
            source: "odds-api",
            bookmaker: "Pinnacle",
            updatedAt: new Date().toISOString(),
            h2h: { home: 2.0, draw: 3.5, away: 3.6 },
            doubleChance: { homeDraw: 1.3, drawAway: 1.75, homeAway: 1.25 },
            totals: { line: 2.5, over: 1.8, under: 2.0 },
            btts: { yes: 1.65, no: 2.2 },
          },
        },
        {
          leagueCode: "PL",
          leagueName: "Premier League",
          oddsSportKey: "soccer_epl",
          homeTeam: "Arsenal FC",
          awayTeam: "Liverpool FC",
          homeShortName: "Arsenal",
          awayShortName: "Liverpool",
          commenceTime: futureKickoff,
          status: "upcoming",
          oddsJson: {
            source: "odds-api",
            bookmaker: "Pinnacle",
            updatedAt: new Date().toISOString(),
            h2h: { home: 2.2, draw: 3.4, away: 3.2 },
            doubleChance: { homeDraw: 1.35, drawAway: 1.65, homeAway: 1.28 },
            totals: { line: 2.5, over: 1.75, under: 2.05 },
            btts: { yes: 1.6, no: 2.3 },
          },
        },
        {
          leagueCode: "PL",
          leagueName: "Premier League",
          homeTeam: "Chelsea FC",
          awayTeam: "Everton FC",
          commenceTime: pastKickoff,
          status: "upcoming",
        },
      ])
      .returning();

    // 1. Cached events endpoint returns upcoming fixtures with odds
    const listRes = await app.inject({
      method: "GET",
      url: "/api/sports/football/events?status=upcoming",
    });
    expect(listRes.statusCode).toBe(200);
    const listedIds = (listRes.json().events as Array<{ id: string }>).map((e) => e.id);
    expect(listedIds).toContain(ev1!.id);
    expect(listedIds).toContain(ev2!.id);

    // 2. Reject past-kickoff bet (prevents past-posting!)
    const pastRes = await app.inject({
      method: "POST",
      url: "/api/sports/football/bets",
      headers: bettorAuth,
      payload: {
        stake: 1000,
        legs: [{ eventId: evPast!.id, market: "h2h", selection: "home" }],
      },
    });
    expect(pastRes.statusCode).toBe(409);

    // 3. Reject duplicate match in same Express ticket
    const dupRes = await app.inject({
      method: "POST",
      url: "/api/sports/football/bets",
      headers: bettorAuth,
      payload: {
        stake: 1000,
        legs: [
          { eventId: ev1!.id, market: "h2h", selection: "home" },
          { eventId: ev1!.id, market: "totals", selection: "over_2.5" },
        ],
      },
    });
    expect(dupRes.statusCode).toBe(400);

    // 4. Place 2-leg Express Parlay: Real Madrid win (2.00) × Arsenal/Liverpool Over 2.5 (1.75) = 3.50x on $20 ($70 payout!)
    const parlayRes = await app.inject({
      method: "POST",
      url: "/api/sports/football/bets",
      headers: bettorAuth,
      payload: {
        stake: 2000,
        legs: [
          { eventId: ev1!.id, market: "h2h", selection: "home" },
          { eventId: ev2!.id, market: "totals", selection: "over_2.5" },
        ],
      },
    });
    expect(parlayRes.statusCode).toBe(201);
    expect(parlayRes.json().bet.ticketType).toBe("parlay");
    expect(parlayRes.json().bet.totalOdds).toBe(3.5);
    expect(parlayRes.json().bet.potentialPayout).toBe(7000);
    expect(parlayRes.json().balance).toBe(startBal - 2000);

    // 5. Simulate both matches finishing (Real Madrid 2-1 Bayern, Arsenal 2-2 Liverpool) -> auto-settle!
    await conn.db
      .update(sportsEvents)
      .set({ status: "finished", homeScore: 2, awayScore: 1 })
      .where(eq(sportsEvents.id, ev1!.id));
    await conn.db
      .update(sportsEvents)
      .set({ status: "finished", homeScore: 2, awayScore: 2 })
      .where(eq(sportsEvents.id, ev2!.id));

    const settled1 = await settlePendingSportsBets(conn.db);
    expect(settled1).toBeGreaterThanOrEqual(1);

    // Re-running settlement MUST be 100% idempotent (0 double payouts!)
    const settled2 = await settlePendingSportsBets(conn.db);
    expect(settled2).toBe(0);

    // 6. Verify ticket marked WON and wallet credited exact +$70.00!
    const myBetsRes = await app.inject({
      method: "GET",
      url: "/api/sports/football/bets",
      headers: bettorAuth,
    });
    expect(myBetsRes.statusCode).toBe(200);
    const settledTicket = myBetsRes.json().bets[0];
    expect(settledTicket.status).toBe("won");
    expect(settledTicket.payout).toBe(7000);

    const meRes = await app.inject({ method: "GET", url: "/api/auth/me", headers: bettorAuth });
    expect(meRes.json().balance).toBe(startBal - 2000 + 7000);

    // 7. Public (unauthenticated!) All-Users Bets pagination, Bet Detail Modal API & Top Bettors Leaderboard!
    const publicBetsRes = await app.inject({
      method: "GET",
      url: "/api/sports/football/bets/public?page=1&pageSize=10&status=won",
    });
    expect(publicBetsRes.statusCode).toBe(200);
    expect(publicBetsRes.json().pagination.page).toBe(1);
    const foundPublic = publicBetsRes
      .json()
      .bets.find((b: { id: string }) => b.id === settledTicket.id);
    expect(foundPublic).toBeDefined();
    expect(foundPublic.username).toBe(bettor.json().user.username);
    expect(foundPublic.legs.length).toBe(2);

    const detailRes = await app.inject({
      method: "GET",
      url: `/api/sports/football/bets/${settledTicket.id}`,
    });
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.json().bet.id).toBe(settledTicket.id);
    expect(detailRes.json().bettorStats).toBeDefined();
    expect(detailRes.json().bettorStats.wonBets).toBeGreaterThanOrEqual(1);

    const lbRes = await app.inject({
      method: "GET",
      url: "/api/sports/football/leaderboard?page=1&pageSize=10&sort=profit",
    });
    expect(lbRes.statusCode).toBe(200);
    expect(lbRes.json().pagination.totalItems).toBeGreaterThanOrEqual(1);
    const lbEntry = lbRes
      .json()
      .leaderboard.find((e: { userId: string }) => e.userId === bettor.json().user.id);
    expect(lbEntry).toBeDefined();
    expect(lbEntry.netProfit).toBe(5000);

    // Cleanup test events so local DB stays clean
    await conn.db.delete(sportsEvents).where(eq(sportsEvents.id, ev1!.id));
    await conn.db.delete(sportsEvents).where(eq(sportsEvents.id, ev2!.id));
    await conn.db.delete(sportsEvents).where(eq(sportsEvents.id, evPast!.id));
  });

  it("runs Sidemen Among Us (4-12P lobby, NPC bot fill & human auto-swap, role-safe state, actions & leaderboard)", async () => {
    const g1 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const g2 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    expect(g1.statusCode).toBe(201);
    expect(g2.statusCode).toBe(201);
    const p1 = g1.json() as { token: string; user: { id: string; username: string } };
    const p2 = g2.json() as { token: string; user: { id: string; username: string } };
    const auth1 = { authorization: `Bearer ${p1.token}` };
    const auth2 = { authorization: `Bearer ${p2.token}` };

    // 1. Host creates a 12-player public lobby prefilled with 11 Sidemen NPC bots (12/12)
    const createRes = await app.inject({
      method: "POST",
      url: "/api/impostor/rooms",
      headers: auth1,
      payload: { settings: { maxPlayers: 12 }, autoFillBots: true, isPublic: true },
    });
    expect(createRes.statusCode).toBe(201);
    const createdState = createRes.json().state;
    const roomId = createdState.id as string;
    const roomCode = createdState.code as string;
    expect(createdState.phase).toBe("lobby");
    expect(createdState.players).toHaveLength(12);
    expect(createdState.players.filter((p: { isBot: boolean }) => p.isBot)).toHaveLength(11);

    // 2. Public lobby listing includes the room
    const listRes = await app.inject({ method: "GET", url: "/api/impostor/rooms" });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().rooms.some((r: { id: string }) => r.id === roomId)).toBe(true);

    // 3. Second human joins via room code -> automatically swaps out 1 NPC bot to stay at 12/12!
    const joinRes = await app.inject({
      method: "POST",
      url: `/api/impostor/rooms/${roomCode}/join`,
      headers: auth2,
    });
    expect(joinRes.statusCode).toBe(200);
    const joinedState = joinRes.json().state;
    expect(joinedState.players).toHaveLength(12);
    expect(joinedState.players.filter((p: { isBot: boolean }) => p.isBot)).toHaveLength(10);
    expect(joinedState.players.some((p: { id: string }) => p.id === p2.user.id)).toBe(true);

    // 4. Host updates Chaos settings (2 impostors, Sheriff + Jester + Engineer + Detective)
    const settingsRes = await app.inject({
      method: "POST",
      url: `/api/impostor/rooms/${roomId}/settings`,
      headers: auth1,
      payload: {
        impostorCount: 2,
        enableSheriff: true,
        enableJester: true,
        enableEngineer: true,
        enableDetective: true,
      },
    });
    expect(settingsRes.statusCode).toBe(200);
    expect(settingsRes.json().state.settings.impostorCount).toBe(2);

    // 5. Player 2 picks an unused color
    const takenColors = new Set(
      joinedState.players.map((p: { color: string }) => p.color) as string[],
    );
    const unusedOrOwn = joinedState.players.find((p: { id: string }) => p.id === p2.user.id)
      .color as string;
    const colorRes = await app.inject({
      method: "POST",
      url: `/api/impostor/rooms/${roomId}/color`,
      headers: auth2,
      payload: { color: unusedOrOwn },
    });
    expect(colorRes.statusCode).toBe(200);
    expect(takenColors.size).toBe(12);

    // 6. Start the 12-player match -> transitions to role_reveal and hides other players' roles!
    const startRes = await app.inject({
      method: "POST",
      url: `/api/impostor/rooms/${roomId}/start`,
      headers: auth1,
    });
    expect(startRes.statusCode).toBe(200);
    const startedState = startRes.json().state;
    expect(startedState.phase).toBe("role_reveal");
    expect(startedState.myRole).toBeTruthy();

    // Non-impostor player must never see other players' roles in public snapshot
    const p2ViewRes = await app.inject({
      method: "GET",
      url: `/api/impostor/rooms/${roomId}`,
      headers: auth2,
    });
    expect(p2ViewRes.statusCode).toBe(200);
    const p2View = p2ViewRes.json().state;
    expect(p2View.myRole).toBeTruthy();
    if (p2View.myRole !== "impostor") {
      const leakedOthers = p2View.players.filter(
        (p: { id: string; role: string | null }) => p.id !== p2.user.id && p.role !== null,
      );
      expect(leakedOthers).toHaveLength(0);
    }

    // 7. Leaderboard endpoint works cleanly
    const lbRes = await app.inject({ method: "GET", url: "/api/impostor/leaderboard" });
    expect(lbRes.statusCode).toBe(200);
    expect(Array.isArray(lbRes.json().leaderboard)).toBe(true);

    // 8. Leave room cleanly
    const leave1 = await app.inject({
      method: "POST",
      url: `/api/impostor/rooms/${roomId}/leave`,
      headers: auth1,
    });
    const leave2 = await app.inject({
      method: "POST",
      url: `/api/impostor/rooms/${roomId}/leave`,
      headers: auth2,
    });
    expect(leave1.statusCode).toBe(200);
    expect(leave2.statusCode).toBe(200);
  });

  it("supports Billiards & Pool (8-Ball, 9-Ball & Russian Free Pyramid): $0 NPC bot shots + 1v1 Friend PvP escrow, chat, forfeit & ELO leaderboard", async () => {
    const u1 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const u2 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    expect(u1.statusCode).toBe(201);
    expect(u2.statusCode).toBe(201);

    const p1 = u1.json();
    const p2 = u2.json();
    const auth1 = { authorization: `Bearer ${p1.token}` };
    const auth2 = { authorization: `Bearer ${p2.token}` };

    // 1. Instant $0 Russian Free Pyramid match vs Professional NPC Bot
    const botCreate = await app.inject({
      method: "POST",
      url: "/api/billiards/matches/bot",
      headers: auth1,
      payload: { variant: "pyramid", botProfile: "professional" },
    });
    expect(botCreate.statusCode).toBe(201);
    const botMatch = botCreate.json().match;
    expect(botMatch.isBotMatch).toBe(true);
    expect(botMatch.variant).toBe("pyramid");
    expect(botMatch.status).toBe("playing");
    expect(botMatch.wager).toBe(0);
    expect(botMatch.state.balls).toHaveLength(16); // 15 white + 1 crimson cue ball

    // Execute human break shot with top spin
    const breakRes = await app.inject({
      method: "POST",
      url: `/api/billiards/matches/${botMatch.id}/action`,
      headers: auth1,
      payload: { type: "shoot", angle: 0, power: 0.92, spinX: 0, spinY: 0.2 },
    });
    expect(breakRes.statusCode).toBe(200);
    const afterBreak = breakRes.json().match;
    expect(afterBreak.state.shotCount).toBe(1);
    expect(afterBreak.state.lastShot).toBeTruthy();
    expect(afterBreak.state.lastShot.keyframes.length).toBeGreaterThan(2);
    expect(
      afterBreak.state.lastShot.audioEvents.some((e: { kind: string }) => e.kind === "strike"),
    ).toBe(true);

    // If turn passed to bot (p2), verify step-by-step animated /bot-turn executes cleanly
    if (afterBreak.state.turn === "p2" && afterBreak.status === "playing") {
      const botStep = await app.inject({
        method: "POST",
        url: `/api/billiards/matches/${botMatch.id}/bot-turn`,
        headers: auth1,
      });
      expect(botStep.statusCode).toBe(200);
      expect(botStep.json().match.state.shotCount).toBe(2);
    }

    // 2. Friend 1v1 8-Ball Pool match with $50 agreed stake, escrow, shot, chat, forfeit & ELO
    const fr = await app.inject({
      method: "POST",
      url: "/api/friends/request",
      headers: auth1,
      payload: { username: p2.user.username },
    });
    expect(fr.statusCode).toBe(201);
    const frAccept = await app.inject({
      method: "POST",
      url: `/api/friends/${fr.json().friendship.id}/accept`,
      headers: auth2,
    });
    expect(frAccept.statusCode).toBe(200);

    const pvpCreate = await app.inject({
      method: "POST",
      url: "/api/billiards/matches",
      headers: auth1,
      payload: { friendUserId: p2.user.id, variant: "eight_ball", wager: 5000 },
    });
    expect(pvpCreate.statusCode).toBe(201);
    const pvpId = pvpCreate.json().match.id as string;
    expect(pvpCreate.json().match.status).toBe("pending_invite");

    const pvpAccept = await app.inject({
      method: "POST",
      url: `/api/billiards/matches/${pvpId}/accept`,
      headers: auth2,
    });
    expect(pvpAccept.statusCode).toBe(200);
    expect(pvpAccept.json().match.status).toBe("negotiating");

    // Ready up both players -> atomic $50 escrow ($100 pot)
    const r1 = await app.inject({
      method: "POST",
      url: `/api/billiards/matches/${pvpId}/ready`,
      headers: auth1,
    });
    expect(r1.statusCode).toBe(200);
    const r2 = await app.inject({
      method: "POST",
      url: `/api/billiards/matches/${pvpId}/ready`,
      headers: auth2,
    });
    expect(r2.statusCode).toBe(200);
    expect(r2.json().match.status).toBe("playing");
    expect(r2.json().match.wager).toBe(5000);

    // Match Chat works for billiards
    const chatPost = await app.inject({
      method: "POST",
      url: `/api/matches/billiards/${pvpId}/chat`,
      headers: auth1,
      payload: { body: "Nice break! 🎱" },
    });
    expect(chatPost.statusCode).toBe(201);
    const chatGet = await app.inject({
      method: "GET",
      url: `/api/matches/billiards/${pvpId}/chat`,
      headers: auth2,
    });
    expect(chatGet.statusCode).toBe(200);
    expect(chatGet.json().messages[0].body).toBe("Nice break! 🎱");

    // Player 1 breaks 8-ball rack
    const p1Break = await app.inject({
      method: "POST",
      url: `/api/billiards/matches/${pvpId}/action`,
      headers: auth1,
      payload: { type: "shoot", angle: 0.01, power: 0.9, spinX: 0, spinY: 0 },
    });
    expect(p1Break.statusCode).toBe(200);
    expect(p1Break.json().match.state.shotCount).toBe(1);

    // Player 2 forfeits -> Player 1 receives full $100 pot (+$50 net profit) & ELO leaderboard updates
    const forfeit = await app.inject({
      method: "POST",
      url: `/api/billiards/matches/${pvpId}/forfeit`,
      headers: auth2,
    });
    expect(forfeit.statusCode).toBe(200);
    expect(forfeit.json().match.status).toBe("game_over");
    expect(forfeit.json().match.winnerUserId).toBe(p1.user.id);

    const me1 = await app.inject({ method: "GET", url: "/api/auth/me", headers: auth1 });
    const me2 = await app.inject({ method: "GET", url: "/api/auth/me", headers: auth2 });
    expect(me1.json().balance).toBe(105000); // $1,000 + $50 profit
    expect(me2.json().balance).toBe(95000); // $1,000 - $50 stake

    const lb = await app.inject({ method: "GET", url: "/api/billiards/leaderboard" });
    expect(lb.statusCode).toBe(200);
    const p1Entry = lb.json().leaderboard.find((e: { userId: string }) => e.userId === p1.user.id);
    expect(p1Entry).toBeDefined();
    expect(p1Entry.wins).toBe(1);
    expect(p1Entry.netProfit).toBe(5000);
    expect(p1Entry.elo).toBeGreaterThan(1200);

    // 3. Instant Play Link for Billiards (Snooker) — stranger joins with 1 click, no friendship required!
    const guest3 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    expect(guest3.statusCode).toBe(201);
    const auth3 = { authorization: `Bearer ${guest3.json().token}` };

    const linkCreate = await app.inject({
      method: "POST",
      url: "/api/play-links",
      headers: auth1,
      payload: { game: "billiards", variant: "snooker", wager: 2500 },
    });
    expect(linkCreate.statusCode).toBe(201);
    const linkData = linkCreate.json();
    expect(linkData.game).toBe("billiards");
    expect(linkData.sharePath).toBe(`/join/billiards/${linkData.matchId}`);
    expect(linkData.roomPath).toBe(`/billiards?match=${linkData.matchId}`);

    const linkPreview = await app.inject({
      method: "GET",
      url: `/api/play-links/billiards/${linkData.matchId}`,
    });
    expect(linkPreview.statusCode).toBe(200);
    expect(linkPreview.json().link.canJoin).toBe(true);
    expect(linkPreview.json().link.meta).toBe("WPBSA 15-Red Snooker");

    const linkJoin = await app.inject({
      method: "POST",
      url: `/api/play-links/billiards/${linkData.matchId}/join`,
      headers: auth3,
    });
    expect(linkJoin.statusCode).toBe(200);
    expect(linkJoin.json().ok).toBe(true);

    const joinedMatch = await app.inject({
      method: "GET",
      url: `/api/billiards/matches/${linkData.matchId}`,
      headers: auth3,
    });
    expect(joinedMatch.statusCode).toBe(200);
    expect(joinedMatch.json().match.status).toBe("negotiating");
    expect(joinedMatch.json().match.variant).toBe("snooker");
    expect(joinedMatch.json().match.mySeat).toBe("p2");
  });

  it("runs Family Feud TV Studio: Solo vs AI Bot, Instant Play Link 2–10P team join, buzz/answer, forfeit & ELO leaderboard", async () => {
    const u1 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const u2 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    expect(u1.statusCode).toBe(201);
    expect(u2.statusCode).toBe(201);
    const auth1 = { authorization: `Bearer ${u1.json().token}` };
    const auth2 = { authorization: `Bearer ${u2.json().token}` };

    // 1. Instant $0 Solo vs AI Bot show
    const botRes = await app.inject({
      method: "POST",
      url: "/api/feud/matches/bot",
      headers: auth1,
      payload: { botProfile: "professional", mode: "classic_4", team1Name: "The Smiths" },
    });
    expect(botRes.statusCode).toBe(201);
    const botMatch = botRes.json().match;
    expect(botMatch.status).toBe("playing");
    expect(botMatch.isBotMatch).toBe(true);
    expect(botMatch.view.phase).toBe("face_off_buzz");
    // Unrevealed answers must NEVER leak to client!
    expect(botMatch.view.round.slots.every((s: { label: string | null }) => s.label === null)).toBe(
      true,
    );

    // Human buzzes in first
    const buzzRes = await app.inject({
      method: "POST",
      url: `/api/feud/matches/${botMatch.id}/action`,
      headers: auth1,
      payload: { type: "buzz" },
    });
    expect(buzzRes.statusCode).toBe(200);
    expect(buzzRes.json().match.view.phase).toBe("face_off_answer");

    // 2. Instant Play Link for 2–10P Family Feud show -> Player 2 joins with 1 click!
    const linkRes = await app.inject({
      method: "POST",
      url: "/api/play-links",
      headers: auth1,
      payload: { game: "feud", variant: "classic_4", wager: 2500 },
    });
    expect(linkRes.statusCode).toBe(201);
    const linkId = linkRes.json().matchId as string;
    expect(linkRes.json().sharePath).toBe(`/join/feud/${linkId}`);

    const joinRes = await app.inject({
      method: "POST",
      url: `/api/play-links/feud/${linkId}/join`,
      headers: auth2,
    });
    expect(joinRes.statusCode).toBe(200);

    // Both teams ready/start -> atomic $25 escrow ($50 pot) & live Round 1 Face-Off!
    const st1 = await app.inject({
      method: "POST",
      url: `/api/feud/matches/${linkId}/start`,
      headers: auth1,
    });
    expect(st1.statusCode).toBe(200);
    const st2 = await app.inject({
      method: "POST",
      url: `/api/feud/matches/${linkId}/start`,
      headers: auth2,
    });
    expect(st2.statusCode).toBe(200);
    expect(st2.json().match.status).toBe("playing");
    expect(st2.json().match.view.phase).toBe("face_off_buzz");

    // Live Match Chat works inside Family Feud rooms
    const chatRes = await app.inject({
      method: "POST",
      url: `/api/matches/feud/${linkId}/chat`,
      headers: auth2,
      payload: { body: "Good luck on the buzzer!" },
    });
    expect(chatRes.statusCode).toBe(201);

    // Team 2 forfeits -> Team 1 wins full $50 pot (+$25 net profit) & ELO leaderboard updates!
    const forfeitRes = await app.inject({
      method: "POST",
      url: `/api/feud/matches/${linkId}/forfeit`,
      headers: auth2,
    });
    expect(forfeitRes.statusCode).toBe(200);
    expect(forfeitRes.json().match.status).toBe("game_over");
    expect(forfeitRes.json().match.winnerTeam).toBe("team1");

    const lbRes = await app.inject({ method: "GET", url: "/api/feud/leaderboard" });
    expect(lbRes.statusCode).toBe(200);
    const p1Lb = lbRes
      .json()
      .leaderboard.find((r: { userId: string }) => r.userId === u1.json().user.id);
    expect(p1Lb).toBeDefined();
    expect(p1Lb.wins).toBe(1);
    expect(p1Lb.elo).toBeGreaterThan(1200);
    expect(p1Lb.netProfit).toBe(2500);

    // Verify per-user seen question tracking prevents repeats across consecutive rematches!
    const seenPrompts = new Set<string>([st2.json().match.view.round.prompt as string]);
    const bot1 = await app.inject({
      method: "POST",
      url: "/api/feud/matches/bot",
      headers: auth1,
      payload: { botProfile: "beginner", mode: "classic_4" },
    });
    expect(bot1.statusCode).toBe(201);
    const botMatchId = bot1.json().match.id as string;
    const p1Prompt = bot1.json().match.view.round.prompt as string;
    expect(seenPrompts.has(p1Prompt)).toBe(false);
    seenPrompts.add(p1Prompt);

    for (let i = 0; i < 4; i++) {
      const rem = await app.inject({
        method: "POST",
        url: `/api/feud/matches/${botMatchId}/rematch`,
        headers: auth1,
      });
      expect(rem.statusCode).toBe(200);
      const nextPrompt = rem.json().match.view.round.prompt as string;
      expect(seenPrompts.has(nextPrompt)).toBe(false);
      seenPrompts.add(nextPrompt);
    }
  });

  it("runs complete Word Battle Arena (Private Room by code, Georgian & English, 6 Hints + coin hint, Spectator, Daily Challenge, Play Links, Chat & Leaderboard)", async () => {
    const u1 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const u2 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const u3 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    expect(u1.statusCode).toBe(201);
    expect(u2.statusCode).toBe(201);
    expect(u3.statusCode).toBe(201);

    const auth1 = { authorization: `Bearer ${u1.json().token}` };
    const auth2 = { authorization: `Bearer ${u2.json().token}` };
    const auth3 = { authorization: `Bearer ${u3.json().token}` };

    // 1. Create a Private Classic Battle room (English, 5L, 2 hints)
    const createRes = await app.inject({
      method: "POST",
      url: "/api/word-battle/matches",
      headers: auth1,
      payload: {
        mode: "classic",
        language: "en",
        difficulty: "easy",
        wordLength: 5,
        hintsPerPlayer: 1,
        isPublic: false,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const matchId = createRes.json().match.id as string;
    const roomCode = createRes.json().match.roomCode as string;
    expect(roomCode).toHaveLength(6);

    // 2. Player 2 joins via 6-char Private Room code
    const joinCodeRes = await app.inject({
      method: "POST",
      url: "/api/word-battle/join-code",
      headers: auth2,
      payload: { code: roomCode },
    });
    expect(joinCodeRes.statusCode).toBe(200);
    expect(joinCodeRes.json().match.view.players.length).toBe(2);

    // 3. Host starts the match -> secretWord is hidden from active players!
    const startRes = await app.inject({
      method: "POST",
      url: `/api/word-battle/matches/${matchId}/start`,
      headers: auth1,
    });
    expect(startRes.statusCode).toBe(200);
    expect(startRes.json().match.status).toBe("playing");
    expect(startRes.json().match.view.secretWord).toBeNull();

    // 4. Player 3 joins as live Spectator!
    const specRes = await app.inject({
      method: "POST",
      url: `/api/word-battle/matches/${matchId}/spectate`,
      headers: auth3,
    });
    expect(specRes.statusCode).toBe(200);
    expect(specRes.json().match.isSpectator).toBe(true);
    expect(specRes.json().match.spectatorCount).toBe(1);

    // 5. Player 1 uses 1 free hint + 1 virtual-coin extra hint!
    const hint1 = await app.inject({
      method: "POST",
      url: `/api/word-battle/matches/${matchId}/hint`,
      headers: auth1,
      payload: { hintType: "first_letter", useCoins: false },
    });
    expect(hint1.statusCode).toBe(200);
    expect(hint1.json().usedCoins).toBe(false);

    const hint2 = await app.inject({
      method: "POST",
      url: `/api/word-battle/matches/${matchId}/hint`,
      headers: auth1,
      payload: { hintType: "definition", useCoins: true },
    });
    expect(hint2.statusCode).toBe(200);
    expect(hint2.json().usedCoins).toBe(true);

    // 6. Player 1 submits a valid guess, sends emoji reaction & chat message
    const guessRes = await app.inject({
      method: "POST",
      url: `/api/word-battle/matches/${matchId}/guess`,
      headers: auth1,
      payload: { word: "CRANE" },
    });
    expect(guessRes.statusCode).toBe(200);
    expect(guessRes.json().tiles).toHaveLength(5);

    const reactRes = await app.inject({
      method: "POST",
      url: `/api/word-battle/matches/${matchId}/react`,
      headers: auth2,
      payload: { emoji: "🔥" },
    });
    expect(reactRes.statusCode).toBe(200);

    const chatRes = await app.inject({
      method: "POST",
      url: `/api/matches/word-battle/${matchId}/chat`,
      headers: auth1,
      payload: { body: "Great word!" },
    });
    expect(chatRes.statusCode).toBe(201);

    // 7. Daily Challenge in Georgian (ქართული) works & Play Link works!
    const dailyKa = await app.inject({
      method: "POST",
      url: "/api/word-battle/daily",
      headers: auth1,
      payload: { language: "ka" },
    });
    expect(dailyKa.statusCode).toBe(201);
    expect(dailyKa.json().match.language).toBe("ka");
    expect(dailyKa.json().match.mode).toBe("daily");

    const linkRes = await app.inject({
      method: "POST",
      url: "/api/play-links",
      headers: auth1,
      payload: { game: "word-battle", variant: "speed", wager: 0 },
    });
    expect(linkRes.statusCode).toBe(201);
    expect(linkRes.json().sharePath).toContain("/join/word-battle/");

    // 8. Overview returns profile, leaderboard & history
    const ov = await app.inject({
      method: "GET",
      url: "/api/word-battle/overview?scope=global",
      headers: auth1,
    });
    expect(ov.statusCode).toBe(200);
    expect(ov.json().profile.userId).toBe(u1.json().user.id);
    expect(ov.json().matchHistory.length).toBeGreaterThanOrEqual(2);
  });

  it("runs complete Checkers & Draughts Arena (American 8x8 & International 10x10, Private Room by code, Casual Mutual Undo, Spectator, Play Links, AI Bot, Puzzles, Chat & ELO Leaderboard)", async () => {
    const u1 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const u2 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    const u3 = await app.inject({ method: "POST", url: "/api/auth/guest" });
    expect(u1.statusCode).toBe(201);
    expect(u2.statusCode).toBe(201);
    expect(u3.statusCode).toBe(201);

    const auth1 = { authorization: `Bearer ${u1.json().token}` };
    const auth2 = { authorization: `Bearer ${u2.json().token}` };
    const auth3 = { authorization: `Bearer ${u3.json().token}` };

    // 1. Create Private Casual 8x8 American Checkers room
    const createRes = await app.inject({
      method: "POST",
      url: "/api/checkers/matches",
      headers: auth1,
      payload: {
        ruleSet: "american",
        mode: "casual",
        boardSize: 8,
        isRanked: false,
        timeControl: "rapid",
        isPublic: false,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const matchId = createRes.json().match.id as string;
    const roomCode = createRes.json().match.roomCode as string;
    expect(roomCode).toHaveLength(6);

    // 2. Player 2 joins via 6-char room code -> match starts!
    const joinRes = await app.inject({
      method: "POST",
      url: "/api/checkers/join-code",
      headers: auth2,
      payload: { code: roomCode },
    });
    expect(joinRes.statusCode).toBe(200);
    expect(joinRes.json().match.status).toBe("playing");

    // 3. Player 3 joins as live Spectator!
    const specRes = await app.inject({
      method: "POST",
      url: `/api/checkers/matches/${matchId}/spectate`,
      headers: auth3,
    });
    expect(specRes.statusCode).toBe(200);
    expect(specRes.json().match.isSpectator).toBe(true);
    expect(specRes.json().match.spectatorCount).toBe(1);

    // 4. Red makes opening diagonal move (5,0) -> (4,1), then requests Mutual Undo in Casual!
    const mv1 = await app.inject({
      method: "POST",
      url: `/api/checkers/matches/${matchId}/move`,
      headers: auth1,
      payload: { from: { r: 5, c: 0 }, to: { r: 4, c: 1 } },
    });
    expect(mv1.statusCode).toBe(200);
    expect(mv1.json().match.state.turn).toBe("white");

    const undoReq = await app.inject({
      method: "POST",
      url: `/api/checkers/matches/${matchId}/undo`,
      headers: auth1,
      payload: { action: "request" },
    });
    expect(undoReq.statusCode).toBe(200);
    const undoAcc = await app.inject({
      method: "POST",
      url: `/api/checkers/matches/${matchId}/undo`,
      headers: auth2,
      payload: { action: "accept" },
    });
    expect(undoAcc.statusCode).toBe(200);
    expect(undoAcc.json().match.state.turn).toBe("red");
    expect(undoAcc.json().match.state.moveLog.length).toBe(0);

    // 5. Chat & Emoji reactions work inside Checkers rooms
    const chatRes = await app.inject({
      method: "POST",
      url: `/api/matches/checkers/${matchId}/chat`,
      headers: auth1,
      payload: { body: "Good game!" },
    });
    expect(chatRes.statusCode).toBe(201);
    const reactRes = await app.inject({
      method: "POST",
      url: `/api/checkers/matches/${matchId}/react`,
      headers: auth2,
      payload: { emoji: "👑" },
    });
    expect(reactRes.statusCode).toBe(200);

    // 6. Ranked 10x10 International Draughts vs AI Bot + Resign settles ELO & Leaderboard!
    const intlBot = await app.inject({
      method: "POST",
      url: "/api/checkers/matches",
      headers: auth1,
      payload: {
        ruleSet: "international",
        mode: "international",
        boardSize: 10,
        isRanked: true,
        timeControl: "blitz",
        vsBot: true,
        botDifficulty: "easy",
      },
    });
    expect(intlBot.statusCode).toBe(201);
    expect(intlBot.json().match.boardSize).toBe(10);
    const intlId = intlBot.json().match.id as string;

    // Red moves (6,1) -> (5,0) and AI automatically responds!
    const intlMove = await app.inject({
      method: "POST",
      url: `/api/checkers/matches/${intlId}/move`,
      headers: auth1,
      payload: { from: { r: 6, c: 1 }, to: { r: 5, c: 0 } },
    });
    expect(intlMove.statusCode).toBe(200);
    expect(intlMove.json().match.state.moveLog.length).toBe(2);

    // Solve Daily Checkers Puzzle + Create Instant Play Link!
    const puzRes = await app.inject({
      method: "POST",
      url: "/api/checkers/puzzles/solve",
      headers: auth1,
      payload: { puzzleId: "puz-double-sweep", isDaily: true },
    });
    expect(puzRes.statusCode).toBe(200);
    expect(puzRes.json().unlocked).toContain("puzzle_solver");

    const linkRes = await app.inject({
      method: "POST",
      url: "/api/play-links",
      headers: auth1,
      payload: { game: "checkers", variant: "international", wager: 0 },
    });
    expect(linkRes.statusCode).toBe(201);
    expect(linkRes.json().sharePath).toContain("/join/checkers/");

    const ov = await app.inject({
      method: "GET",
      url: "/api/checkers/overview?scope=global",
      headers: auth1,
    });
    expect(ov.statusCode).toBe(200);
    expect(ov.json().profile.puzzlesSolved).toContain("puz-double-sweep");
    expect(ov.json().matchHistory.length).toBeGreaterThanOrEqual(2);
  });
});

import {
  type CasinoDatabase,
  type GameRoundRow,
  type SeedPairRow,
  and,
  desc,
  eq,
  gameRounds,
  ledgerEntries,
  seedPairs,
  users,
  wallets,
} from "@casino/db";
import { type GameRegistry, type RoundOutcome, assertValidWager } from "@casino/game-sdk";
import { ProvablyFairRng } from "@casino/rng";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

const betBodySchema = z.object({
  wager: z.number().int().positive(),
  config: z.unknown().optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

const actionBodySchema = z.object({
  roundId: z.string().uuid(),
  action: z.unknown(),
});

function formatRoundResponse(
  row: GameRoundRow,
  seedPair: Pick<SeedPairRow, "serverSeedHash" | "clientSeed" | "serverSeed" | "active">,
): RoundOutcome {
  return {
    roundId: row.id,
    gameSlug: row.gameSlug,
    status: row.status as RoundOutcome["status"],
    wager: row.wager,
    payout: row.payout,
    multiplier: row.multiplier,
    state: row.publicState,
    proof: {
      serverSeedHash: seedPair.serverSeedHash,
      clientSeed: seedPair.clientSeed,
      nonce: row.nonce,
      ...(seedPair.active ? {} : { serverSeed: seedPair.serverSeed }),
    },
    createdAt: row.createdAt.toISOString(),
  };
}

export function registerGameRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  registry: GameRegistry,
  hub: LiveBetHub,
): void {
  app.get("/api/games", async () => {
    return { games: registry.listManifests() };
  });

  app.get("/api/games/recent", async () => {
    const rows = await db
      .select({
        roundId: gameRounds.id,
        username: users.username,
        gameSlug: gameRounds.gameSlug,
        wager: gameRounds.wager,
        payout: gameRounds.payout,
        multiplier: gameRounds.multiplier,
        status: gameRounds.status,
        createdAt: gameRounds.createdAt,
      })
      .from(gameRounds)
      .innerJoin(users, eq(gameRounds.userId, users.id))
      .orderBy(desc(gameRounds.createdAt))
      .limit(25);

    return {
      bets: rows
        .filter((r) => r.status !== "active")
        .map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    };
  });

  app.get("/api/games/history", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const limitRaw = Number((request.query as Record<string, unknown>).limit ?? 30);
    const limit = Math.max(1, Math.min(100, Number.isFinite(limitRaw) ? limitRaw : 30));

    const rows = await db
      .select({
        round: gameRounds,
        seedPair: seedPairs,
      })
      .from(gameRounds)
      .innerJoin(seedPairs, eq(gameRounds.seedPairId, seedPairs.id))
      .where(eq(gameRounds.userId, user.id))
      .orderBy(desc(gameRounds.createdAt))
      .limit(limit);

    return reply.send({
      rounds: rows.map((r) => formatRoundResponse(r.round, r.seedPair)),
    });
  });

  app.get<{ Params: { slug: string } }>("/api/games/:slug/active", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const { slug } = request.params;
    if (!registry.has(slug)) {
      return reply.code(404).send({ error: `Unknown game: ${slug}` });
    }

    const rows = await db
      .select({ round: gameRounds, seedPair: seedPairs })
      .from(gameRounds)
      .innerJoin(seedPairs, eq(gameRounds.seedPairId, seedPairs.id))
      .where(
        and(
          eq(gameRounds.userId, user.id),
          eq(gameRounds.gameSlug, slug),
          eq(gameRounds.status, "active"),
        ),
      )
      .limit(1);

    const match = rows[0];
    if (!match) {
      return reply.send({ activeRound: null });
    }

    return reply.send({ activeRound: formatRoundResponse(match.round, match.seedPair) });
  });

  app.post<{ Params: { slug: string } }>("/api/games/:slug/bet", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const { slug } = request.params;
    const game = registry.get(slug);
    if (!game) return reply.code(404).send({ error: `Unknown game: ${slug}` });

    const parsed = betBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: parsed.error.issues[0]?.message ?? "Invalid bet payload" });
    }

    const { wager, config: rawConfig, idempotencyKey } = parsed.data;

    let validatedConfig: unknown;
    try {
      assertValidWager(wager, game.manifest.minBet, game.manifest.maxBet);
      validatedConfig = game.validateConfig(rawConfig ?? {});
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : "Invalid bet config" });
    }

    // Check idempotency key upfront before locking
    if (idempotencyKey) {
      const existing = await db
        .select({ round: gameRounds, seedPair: seedPairs })
        .from(gameRounds)
        .innerJoin(seedPairs, eq(gameRounds.seedPairId, seedPairs.id))
        .where(and(eq(gameRounds.idempotencyKey, idempotencyKey), eq(gameRounds.userId, user.id)))
        .limit(1);
      if (existing[0]) {
        const [wallet] = await db
          .select()
          .from(wallets)
          .where(eq(wallets.userId, user.id))
          .limit(1);
        return reply.send({
          round: formatRoundResponse(existing[0].round, existing[0].seedPair),
          balance: wallet?.balance ?? 0,
        });
      }
    }

    try {
      const txResult = await db.transaction(async (tx) => {
        // Lock player wallet row to guarantee strict serializability & zero double-spend
        const [wallet] = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.userId, user.id))
          .for("update");

        if (!wallet) {
          throw Object.assign(new Error("Wallet not found"), { statusCode: 404 });
        }
        if (wallet.balance < wager) {
          throw Object.assign(new Error("Insufficient balance"), { statusCode: 400 });
        }

        // Prevent multiple concurrent active rounds for the same stateful game
        const existingActive = await tx
          .select({ id: gameRounds.id })
          .from(gameRounds)
          .where(
            and(
              eq(gameRounds.userId, user.id),
              eq(gameRounds.gameSlug, slug),
              eq(gameRounds.status, "active"),
            ),
          )
          .limit(1);

        if (existingActive.length > 0) {
          throw Object.assign(new Error(`Finish your active ${slug} round first`), {
            statusCode: 409,
          });
        }

        // Lock active provably fair seed pair
        const [seedPair] = await tx
          .select()
          .from(seedPairs)
          .where(and(eq(seedPairs.userId, user.id), eq(seedPairs.active, true)))
          .for("update");

        if (!seedPair) {
          throw Object.assign(new Error("Active seed pair missing"), { statusCode: 500 });
        }

        const roundNonce = seedPair.nonce;
        await tx
          .update(seedPairs)
          .set({ nonce: roundNonce + 1 })
          .where(eq(seedPairs.id, seedPair.id));

        const rng = new ProvablyFairRng({
          serverSeed: seedPair.serverSeed,
          clientSeed: seedPair.clientSeed,
          nonce: roundNonce,
        });

        // Debit wager
        let currentBalance = wallet.balance - wager;

        let status: RoundOutcome["status"];
        let payout = 0;
        let multiplier = 0;
        let serverState: unknown = null;
        let publicState: unknown;

        if (game.kind === "single-step") {
          const res = game.resolve({ wager, config: validatedConfig, rng });
          status = res.status;
          payout = res.payout;
          multiplier = res.multiplier;
          publicState = res.outcome;
        } else {
          const step = game.start({ wager, config: validatedConfig, rng });
          status = step.status;
          payout = step.payout;
          multiplier = step.multiplier;
          serverState = step.status === "active" ? step.serverState : null;
          publicState = step.publicState;
        }

        const isSettled = status !== "active";

        const [roundRow] = await tx
          .insert(gameRounds)
          .values({
            userId: user.id,
            gameSlug: slug,
            status,
            wager,
            payout,
            multiplier,
            seedPairId: seedPair.id,
            nonce: roundNonce,
            config: validatedConfig as Record<string, unknown>,
            serverState: serverState as Record<string, unknown> | null,
            publicState: publicState as Record<string, unknown>,
            idempotencyKey: idempotencyKey ?? null,
            settledAt: isSettled ? new Date() : null,
          })
          .returning();

        await tx.insert(ledgerEntries).values({
          walletId: wallet.id,
          userId: user.id,
          type: "BET",
          amount: -wager,
          balanceAfter: currentBalance,
          roundId: roundRow!.id,
          idempotencyKey: idempotencyKey ? `${idempotencyKey}:bet` : null,
        });

        if (isSettled && payout > 0) {
          currentBalance += payout;
          await tx.insert(ledgerEntries).values({
            walletId: wallet.id,
            userId: user.id,
            type: status === "push" ? "PUSH_REFUND" : "WIN",
            amount: payout,
            balanceAfter: currentBalance,
            roundId: roundRow!.id,
          });
        }

        await tx
          .update(wallets)
          .set({ balance: currentBalance, updatedAt: new Date() })
          .where(eq(wallets.id, wallet.id));

        return {
          round: formatRoundResponse(roundRow!, seedPair),
          balance: currentBalance,
          settled: isSettled,
        };
      });

      if (txResult.settled) {
        hub.publishBet({
          roundId: txResult.round.roundId,
          username: user.username,
          gameSlug: slug,
          wager: txResult.round.wager,
          payout: txResult.round.payout,
          multiplier: txResult.round.multiplier,
          status: txResult.round.status,
          createdAt: txResult.round.createdAt,
        });
      }

      return reply.send({ round: txResult.round, balance: txResult.balance });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status) return reply.code(status).send({ error: (err as Error).message });
      throw err;
    }
  });

  app.post<{ Params: { slug: string } }>("/api/games/:slug/action", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const { slug } = request.params;
    const game = registry.get(slug);
    if (!game) return reply.code(404).send({ error: `Unknown game: ${slug}` });
    if (game.kind !== "stateful") {
      return reply.code(400).send({ error: `Game "${slug}" does not accept stateful actions` });
    }

    const parsed = actionBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid action payload" });
    }

    let validatedAction: unknown;
    try {
      validatedAction = game.validateAction(parsed.data.action);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Invalid action" });
    }

    try {
      const txResult = await db.transaction(async (tx) => {
        // Lock wallet and round atomically
        const [wallet] = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.userId, user.id))
          .for("update");
        if (!wallet) throw Object.assign(new Error("Wallet not found"), { statusCode: 404 });

        const [roundRow] = await tx
          .select()
          .from(gameRounds)
          .where(
            and(
              eq(gameRounds.id, parsed.data.roundId),
              eq(gameRounds.userId, user.id),
              eq(gameRounds.gameSlug, slug),
            ),
          )
          .for("update");

        if (!roundRow || roundRow.status !== "active") {
          throw Object.assign(new Error("Active round not found"), { statusCode: 404 });
        }

        const [seedPair] = await tx
          .select()
          .from(seedPairs)
          .where(eq(seedPairs.id, roundRow.seedPairId))
          .limit(1);
        if (!seedPair) {
          throw Object.assign(new Error("Seed pair missing"), { statusCode: 500 });
        }

        const rng = new ProvablyFairRng({
          serverSeed: seedPair.serverSeed,
          clientSeed: seedPair.clientSeed,
          nonce: roundRow.nonce,
        });

        let step: ReturnType<typeof game.applyAction>;
        try {
          step = game.applyAction({
            wager: roundRow.wager,
            serverState: roundRow.serverState,
            action: validatedAction,
            rng,
          });
        } catch (err) {
          throw Object.assign(new Error(err instanceof Error ? err.message : "Action rejected"), {
            statusCode: 400,
          });
        }

        let currentBalance = wallet.balance;
        let updatedWager = roundRow.wager;

        if (step.additionalWager && step.additionalWager > 0) {
          if (currentBalance < step.additionalWager) {
            throw Object.assign(new Error("Insufficient balance for Double/Split"), {
              statusCode: 400,
            });
          }
          currentBalance -= step.additionalWager;
          updatedWager += step.additionalWager;
          await tx.insert(ledgerEntries).values({
            walletId: wallet.id,
            userId: user.id,
            type: "BET_ADDITIONAL",
            amount: -step.additionalWager,
            balanceAfter: currentBalance,
            roundId: roundRow.id,
          });
        }

        const isSettled = step.status !== "active";

        if (isSettled && step.payout > 0) {
          currentBalance += step.payout;
          await tx.insert(ledgerEntries).values({
            walletId: wallet.id,
            userId: user.id,
            type: step.status === "push" ? "PUSH_REFUND" : "WIN",
            amount: step.payout,
            balanceAfter: currentBalance,
            roundId: roundRow.id,
          });
        }

        if (currentBalance !== wallet.balance) {
          await tx
            .update(wallets)
            .set({ balance: currentBalance, updatedAt: new Date() })
            .where(eq(wallets.id, wallet.id));
        }

        const [updatedRow] = await tx
          .update(gameRounds)
          .set({
            status: step.status,
            wager: updatedWager,
            payout: step.payout,
            multiplier: step.multiplier,
            serverState: isSettled ? null : (step.serverState as Record<string, unknown>),
            publicState: step.publicState as Record<string, unknown>,
            settledAt: isSettled ? new Date() : null,
          })
          .where(eq(gameRounds.id, roundRow.id))
          .returning();

        return {
          round: formatRoundResponse(updatedRow!, seedPair),
          balance: currentBalance,
          settled: isSettled,
        };
      });

      if (txResult.settled) {
        hub.publishBet({
          roundId: txResult.round.roundId,
          username: user.username,
          gameSlug: slug,
          wager: txResult.round.wager,
          payout: txResult.round.payout,
          multiplier: txResult.round.multiplier,
          status: txResult.round.status,
          createdAt: txResult.round.createdAt,
        });
      }

      return reply.send({ round: txResult.round, balance: txResult.balance });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status) return reply.code(status).send({ error: (err as Error).message });
      throw err;
    }
  });
}

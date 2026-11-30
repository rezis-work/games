import { type CasinoDatabase, and, desc, eq, gameRounds, seedPairs } from "@casino/db";
import type { GameRegistry } from "@casino/game-sdk";
import { ProvablyFairRng, generateSeed, hashServerSeed, verifyServerSeed } from "@casino/rng";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";

const clientSeedSchema = z.object({
  clientSeed: z.string().trim().min(1).max(64),
});

const rotateSchema = z.object({
  nextClientSeed: z.string().trim().min(1).max(64).optional(),
});

const verifySchema = z.object({
  gameSlug: z.string().min(1),
  serverSeed: z.string().min(1),
  serverSeedHash: z.string().optional(),
  clientSeed: z.string().min(1),
  nonce: z.number().int().min(0),
  wager: z.number().int().min(10),
  config: z.unknown(),
});

export function registerFairnessRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  registry: GameRegistry,
): void {
  app.get("/api/fairness/seeds", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const [active] = await db
      .select()
      .from(seedPairs)
      .where(and(eq(seedPairs.userId, user.id), eq(seedPairs.active, true)))
      .limit(1);

    const history = await db
      .select()
      .from(seedPairs)
      .where(and(eq(seedPairs.userId, user.id), eq(seedPairs.active, false)))
      .orderBy(desc(seedPairs.revealedAt))
      .limit(15);

    return reply.send({
      active: active
        ? {
            serverSeedHash: active.serverSeedHash,
            clientSeed: active.clientSeed,
            nonce: active.nonce,
          }
        : null,
      revealed: history.map((s) => ({
        id: s.id,
        serverSeed: s.serverSeed,
        serverSeedHash: s.serverSeedHash,
        clientSeed: s.clientSeed,
        totalNonces: s.nonce,
        revealedAt: s.revealedAt?.toISOString() ?? null,
      })),
    });
  });

  app.post("/api/fairness/client-seed", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const parsed = clientSeedSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid clientSeed" });
    }

    const activeRounds = await db
      .select({ id: gameRounds.id })
      .from(gameRounds)
      .where(and(eq(gameRounds.userId, user.id), eq(gameRounds.status, "active")))
      .limit(1);
    if (activeRounds.length > 0) {
      return reply
        .code(409)
        .send({ error: "Finish active game rounds before changing client seed" });
    }

    const [updated] = await db
      .update(seedPairs)
      .set({ clientSeed: parsed.data.clientSeed })
      .where(and(eq(seedPairs.userId, user.id), eq(seedPairs.active, true)))
      .returning();

    if (!updated) return reply.code(404).send({ error: "No active seed pair found" });

    return reply.send({
      serverSeedHash: updated.serverSeedHash,
      clientSeed: updated.clientSeed,
      nonce: updated.nonce,
    });
  });

  app.post("/api/fairness/rotate", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const parsed = rotateSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid rotate request" });
    }

    try {
      const result = await db.transaction(async (tx) => {
        const activeRounds = await tx
          .select({ id: gameRounds.id })
          .from(gameRounds)
          .where(and(eq(gameRounds.userId, user.id), eq(gameRounds.status, "active")))
          .limit(1);

        if (activeRounds.length > 0) {
          throw Object.assign(new Error("Finish active game rounds before rotating seeds"), {
            statusCode: 409,
          });
        }

        const [current] = await tx
          .select()
          .from(seedPairs)
          .where(and(eq(seedPairs.userId, user.id), eq(seedPairs.active, true)))
          .for("update");

        if (!current) {
          throw Object.assign(new Error("Active seed pair not found"), { statusCode: 404 });
        }

        await tx
          .update(seedPairs)
          .set({ active: false, revealedAt: new Date() })
          .where(eq(seedPairs.id, current.id));

        const nextServerSeed = generateSeed(32);
        const nextHash = hashServerSeed(nextServerSeed);
        const nextClientSeed = parsed.data.nextClientSeed ?? current.clientSeed;

        const [nextPair] = await tx
          .insert(seedPairs)
          .values({
            userId: user.id,
            serverSeed: nextServerSeed,
            serverSeedHash: nextHash,
            clientSeed: nextClientSeed,
            nonce: 0,
            active: true,
          })
          .returning();

        return {
          previousServerSeed: current.serverSeed,
          previousServerSeedHash: current.serverSeedHash,
          next: {
            serverSeedHash: nextPair!.serverSeedHash,
            clientSeed: nextPair!.clientSeed,
            nonce: nextPair!.nonce,
          },
        };
      });

      return reply.send(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status) return reply.code(status).send({ error: (err as Error).message });
      throw err;
    }
  });

  app.post("/api/fairness/verify", async (request, reply) => {
    const parsed = verifySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? "Invalid payload" });
    }

    const { gameSlug, serverSeed, serverSeedHash, clientSeed, nonce, wager, config } = parsed.data;
    const game = registry.get(gameSlug);
    if (!game) {
      return reply.code(404).send({ error: `Unknown game: ${gameSlug}` });
    }

    const computedHash = hashServerSeed(serverSeed);
    const hashMatches = serverSeedHash ? verifyServerSeed(serverSeed, serverSeedHash) : true;
    const rng = new ProvablyFairRng({ serverSeed, clientSeed, nonce });

    try {
      const validatedConfig = game.validateConfig(config);
      if (game.kind === "single-step") {
        const res = game.resolve({ wager, config: validatedConfig, rng });
        return reply.send({
          verified: hashMatches,
          computedServerSeedHash: computedHash,
          gameSlug,
          result: res,
        });
      }

      const started = game.start({ wager, config: validatedConfig, rng });
      return reply.send({
        verified: hashMatches,
        computedServerSeedHash: computedHash,
        gameSlug,
        initialState: game.toPublicState(started.serverState, true),
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : "Verification failed",
      });
    }
  });
}

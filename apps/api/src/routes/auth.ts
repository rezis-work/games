import {
  type CasinoDatabase,
  eq,
  ledgerEntries,
  seedPairs,
  sessions,
  users,
  wallets,
} from "@casino/db";
import { generateSeed, hashServerSeed } from "@casino/rng";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  clearSessionCookie,
  createSession,
  extractSessionToken,
  hashPassword,
  hashSessionToken,
  resolveAuthenticatedUser,
  setSessionCookie,
  verifyPassword,
} from "../security.js";

const INITIAL_CREDITS = 100_000; // $1,000.00 play credits

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[a-zA-Z0-9_]+$/, "Username may only contain letters, numbers, and underscores"),
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(128),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1),
  password: z.string().min(1),
});

export interface AuthRouteOptions {
  readonly cookieSecure: boolean;
  readonly authRateLimitMax: number;
}

async function initializePlayerAccount(
  db: CasinoDatabase,
  params: { username: string; email: string | null; passwordHash: string | null; isGuest: boolean },
) {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({
        username: params.username,
        email: params.email,
        passwordHash: params.passwordHash,
        isGuest: params.isGuest,
      })
      .returning();

    const [wallet] = await tx
      .insert(wallets)
      .values({
        userId: user!.id,
        balance: INITIAL_CREDITS,
      })
      .returning();

    await tx.insert(ledgerEntries).values({
      walletId: wallet!.id,
      userId: user!.id,
      type: "INITIAL_GRANT",
      amount: INITIAL_CREDITS,
      balanceAfter: INITIAL_CREDITS,
    });

    const serverSeed = generateSeed(32);
    await tx.insert(seedPairs).values({
      userId: user!.id,
      serverSeed,
      serverSeedHash: hashServerSeed(serverSeed),
      clientSeed: generateSeed(12),
      nonce: 0,
      active: true,
    });

    return { user: user!, wallet: wallet! };
  });
}

export function registerAuthRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  options: AuthRouteOptions,
): void {
  const authRateConfig = {
    rateLimit: {
      max: options.authRateLimitMax,
      timeWindow: "1 minute",
    },
  };

  app.post("/api/auth/register", { config: authRateConfig }, async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    }

    const { username, email, password } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    try {
      const { user, wallet } = await initializePlayerAccount(db, {
        username,
        email: normalizedEmail,
        passwordHash: hashPassword(password),
        isGuest: false,
      });

      const { token, expiresAt } = await createSession(db, user.id);
      setSessionCookie(reply, token, expiresAt, options.cookieSecure);

      return reply.code(201).send({
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          isGuest: user.isGuest,
        },
        balance: wallet.balance,
        token,
      });
    } catch (err) {
      const pgCode =
        (err as { code?: string; cause?: { code?: string } })?.code ??
        (err as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === "23505") {
        return reply.code(409).send({ error: "Username or email is already registered" });
      }
      throw err;
    }
  });

  app.post("/api/auth/login", { config: authRateConfig }, async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Identifier and password are required" });
    }

    const { identifier, password } = parsed.data;
    const lookupByEmail = identifier.includes("@");

    const rows = await db
      .select()
      .from(users)
      .where(
        lookupByEmail ? eq(users.email, identifier.toLowerCase()) : eq(users.username, identifier),
      )
      .limit(1);

    const user = rows[0];
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      return reply.code(401).send({ error: "Invalid credentials" });
    }

    const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, user.id)).limit(1);
    const { token, expiresAt } = await createSession(db, user.id);
    setSessionCookie(reply, token, expiresAt, options.cookieSecure);

    return reply.send({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        isGuest: user.isGuest,
      },
      balance: wallet?.balance ?? 0,
      token,
    });
  });

  app.post("/api/auth/guest", { config: authRateConfig }, async (_request, reply) => {
    const suffix = generateSeed(8).slice(0, 8);
    const username = `guest_${suffix}`;

    const { user, wallet } = await initializePlayerAccount(db, {
      username,
      email: null,
      passwordHash: null,
      isGuest: true,
    });

    const { token, expiresAt } = await createSession(db, user.id);
    setSessionCookie(reply, token, expiresAt, options.cookieSecure);

    return reply.code(201).send({
      user: {
        id: user.id,
        username: user.username,
        email: null,
        isGuest: true,
      },
      balance: wallet.balance,
      token,
    });
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const token = extractSessionToken(request);
    if (token) {
      await db.delete(sessions).where(eq(sessions.tokenHash, hashSessionToken(token)));
    }
    clearSessionCookie(reply);
    return reply.send({ ok: true });
  });

  app.get("/api/auth/me", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) {
      return reply.code(401).send({ error: "Not authenticated" });
    }
    const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, user.id)).limit(1);
    return reply.send({
      user,
      balance: wallet?.balance ?? 0,
      wsToken: extractSessionToken(request),
    });
  });
}

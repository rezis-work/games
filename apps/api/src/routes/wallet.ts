import { type CasinoDatabase, desc, eq, ledgerEntries, wallets } from "@casino/db";
import type { FastifyInstance } from "fastify";
import { resolveAuthenticatedUser } from "../security.js";

const FAUCET_AMOUNT = 100_000; // $1,000.00 play credits

export function registerWalletRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  options: { faucetCooldownSeconds: number },
): void {
  app.get("/api/wallet", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, user.id)).limit(1);
    if (!wallet) return reply.code(404).send({ error: "Wallet not found" });

    const cooldownMs = options.faucetCooldownSeconds * 1000;
    const elapsedMs = wallet.lastFaucetAt ? Date.now() - wallet.lastFaucetAt.getTime() : cooldownMs;
    const nextFaucetInSeconds = Math.max(0, Math.ceil((cooldownMs - elapsedMs) / 1000));

    return reply.send({
      balance: wallet.balance,
      faucetAmount: FAUCET_AMOUNT,
      nextFaucetInSeconds,
    });
  });

  app.post("/api/wallet/faucet", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const cooldownMs = options.faucetCooldownSeconds * 1000;

    try {
      const result = await db.transaction(async (tx) => {
        const [wallet] = await tx
          .select()
          .from(wallets)
          .where(eq(wallets.userId, user.id))
          .for("update");

        if (!wallet) {
          throw Object.assign(new Error("Wallet not found"), { statusCode: 404 });
        }

        if (wallet.lastFaucetAt && Date.now() - wallet.lastFaucetAt.getTime() < cooldownMs) {
          const waitSec = Math.ceil(
            (cooldownMs - (Date.now() - wallet.lastFaucetAt.getTime())) / 1000,
          );
          throw Object.assign(new Error(`Faucet cooldown active — wait ${waitSec}s`), {
            statusCode: 429,
          });
        }

        const nextBalance = wallet.balance + FAUCET_AMOUNT;
        await tx
          .update(wallets)
          .set({ balance: nextBalance, lastFaucetAt: new Date(), updatedAt: new Date() })
          .where(eq(wallets.id, wallet.id));

        await tx.insert(ledgerEntries).values({
          walletId: wallet.id,
          userId: user.id,
          type: "FAUCET",
          amount: FAUCET_AMOUNT,
          balanceAfter: nextBalance,
        });

        return { balance: nextBalance, granted: FAUCET_AMOUNT };
      });

      return reply.send(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status) {
        return reply.code(status).send({ error: (err as Error).message });
      }
      throw err;
    }
  });

  app.get("/api/wallet/transactions", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const limitRaw = Number((request.query as Record<string, unknown>).limit ?? 50);
    const limit = Math.max(1, Math.min(100, Number.isFinite(limitRaw) ? limitRaw : 50));

    const entries = await db
      .select()
      .from(ledgerEntries)
      .where(eq(ledgerEntries.userId, user.id))
      .orderBy(desc(ledgerEntries.createdAt))
      .limit(limit);

    return reply.send({ transactions: entries });
  });
}

import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { type CasinoDatabase, and, eq, gt, sessions, users } from "@casino/db";
import type { FastifyReply, FastifyRequest } from "fastify";

export const SESSION_COOKIE_NAME = "nv_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  const derived = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return timingSafeEqual(derived, storedBuf);
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("hex");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export async function createSession(
  db: CasinoDatabase,
  userId: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    userId,
    tokenHash,
    expiresAt,
  });

  return { token, expiresAt };
}

export function setSessionCookie(
  reply: FastifyReply,
  token: string,
  expiresAt: Date,
  secure = false,
): void {
  reply.setCookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
}

export interface AuthenticatedUser {
  readonly id: string;
  readonly username: string;
  readonly email: string | null;
  readonly isGuest: boolean;
}

export function extractSessionToken(request: FastifyRequest): string | null {
  const cookieToken = request.cookies[SESSION_COOKIE_NAME];
  if (cookieToken) return cookieToken;

  const authHeader = request.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7).trim() || null;
  }
  return null;
}

export async function resolveAuthenticatedUser(
  db: CasinoDatabase,
  request: FastifyRequest,
): Promise<AuthenticatedUser | null> {
  const token = extractSessionToken(request);
  if (!token) return null;

  const tokenHash = hashSessionToken(token);
  const now = new Date();

  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      email: users.email,
      isGuest: users.isGuest,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  return rows[0] ?? null;
}

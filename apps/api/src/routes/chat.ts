import {
  type CasinoDatabase,
  and,
  asc,
  backgammonMatches,
  billiardsMatches,
  buraMatches,
  checkersMatches,
  chessMatches,
  dominoMatches,
  durakMatches,
  eq,
  feudMatches,
  jokerMatches,
  matchMessages,
  users,
  wordBattleMatches,
} from "@casino/db";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

const gameParamSchema = z.enum([
  "backgammon",
  "billiards",
  "bura",
  "checkers",
  "chess",
  "domino",
  "durak",
  "feud",
  "joker",
  "word-battle",
]);
const uuidSchema = z.string().uuid();
const sendChatSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(300, "Message must be 300 characters or fewer"),
});

async function resolveMatchParticipants(
  db: CasinoDatabase,
  gameSlug:
    | "backgammon"
    | "billiards"
    | "bura"
    | "checkers"
    | "chess"
    | "domino"
    | "durak"
    | "feud"
    | "joker"
    | "word-battle",
  matchId: string,
): Promise<string[] | null> {
  if (gameSlug === "checkers") {
    const [row] = await db
      .select({
        red: checkersMatches.redUserId,
        white: checkersMatches.whiteUserId,
        spectators: checkersMatches.spectatorUserIds,
      })
      .from(checkersMatches)
      .where(eq(checkersMatches.id, matchId))
      .limit(1);
    if (!row) return null;
    const ids = new Set<string>([row.red]);
    if (row.white) ids.add(row.white);
    for (const u of row.spectators ?? []) ids.add(u);
    return Array.from(ids);
  }

  if (gameSlug === "word-battle") {
    const [row] = await db
      .select({
        host: wordBattleMatches.hostUserId,
        players: wordBattleMatches.playerUserIds,
        spectators: wordBattleMatches.spectatorUserIds,
      })
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, matchId))
      .limit(1);
    if (!row) return null;
    const ids = new Set<string>([row.host]);
    for (const u of row.players ?? []) ids.add(u);
    for (const u of row.spectators ?? []) ids.add(u);
    return Array.from(ids);
  }

  if (gameSlug === "feud") {
    const [row] = await db
      .select({
        host: feudMatches.hostUserId,
        p2: feudMatches.p2UserId,
        t1: feudMatches.team1UserIds,
        t2: feudMatches.team2UserIds,
      })
      .from(feudMatches)
      .where(eq(feudMatches.id, matchId))
      .limit(1);
    if (!row) return null;
    const ids = new Set<string>([row.host]);
    if (row.p2) ids.add(row.p2);
    for (const u of row.t1 ?? []) ids.add(u);
    for (const u of row.t2 ?? []) ids.add(u);
    return Array.from(ids);
  }

  if (gameSlug === "billiards") {
    const [row] = await db
      .select({ p1: billiardsMatches.p1UserId, p2: billiardsMatches.p2UserId })
      .from(billiardsMatches)
      .where(eq(billiardsMatches.id, matchId))
      .limit(1);
    return row ? [row.p1, row.p2].filter((id): id is string => Boolean(id)) : null;
  }

  if (gameSlug === "backgammon") {
    const [row] = await db
      .select({ p1: backgammonMatches.whiteUserId, p2: backgammonMatches.blackUserId })
      .from(backgammonMatches)
      .where(eq(backgammonMatches.id, matchId))
      .limit(1);
    return row ? [row.p1, row.p2].filter((id): id is string => Boolean(id)) : null;
  }

  if (gameSlug === "bura") {
    const [row] = await db
      .select({ p1: buraMatches.p1UserId, p2: buraMatches.p2UserId })
      .from(buraMatches)
      .where(eq(buraMatches.id, matchId))
      .limit(1);
    return row ? [row.p1, row.p2].filter((id): id is string => Boolean(id)) : null;
  }

  if (gameSlug === "chess") {
    const [row] = await db
      .select({ p1: chessMatches.whiteUserId, p2: chessMatches.blackUserId })
      .from(chessMatches)
      .where(eq(chessMatches.id, matchId))
      .limit(1);
    return row ? [row.p1, row.p2].filter((id): id is string => Boolean(id)) : null;
  }

  if (gameSlug === "domino") {
    const [row] = await db
      .select({ p1: dominoMatches.p1UserId, p2: dominoMatches.p2UserId })
      .from(dominoMatches)
      .where(eq(dominoMatches.id, matchId))
      .limit(1);
    return row ? [row.p1, row.p2].filter((id): id is string => Boolean(id)) : null;
  }

  if (gameSlug === "durak") {
    const [row] = await db
      .select({ p1: durakMatches.p1UserId, p2: durakMatches.p2UserId })
      .from(durakMatches)
      .where(eq(durakMatches.id, matchId))
      .limit(1);
    return row ? [row.p1, row.p2].filter((id): id is string => Boolean(id)) : null;
  }

  const [row] = await db
    .select({
      s0: jokerMatches.seat0UserId,
      s1: jokerMatches.seat1UserId,
      s2: jokerMatches.seat2UserId,
      s3: jokerMatches.seat3UserId,
    })
    .from(jokerMatches)
    .where(eq(jokerMatches.id, matchId))
    .limit(1);
  if (!row) return null;
  return [row.s0, row.s1, row.s2, row.s3].filter((id): id is string => Boolean(id));
}

export function registerMatchChatRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  /** GET /api/matches/:game/:matchId/chat — load match chat history for participants */
  app.get("/api/matches/:game/:matchId/chat", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const params = request.params as { game: string; matchId: string };
    const gameParsed = gameParamSchema.safeParse(params.game);
    const idParsed = uuidSchema.safeParse(params.matchId);
    if (!gameParsed.success || !idParsed.success) {
      return reply.code(400).send({ error: "Invalid match chat room" });
    }

    const participants = await resolveMatchParticipants(db, gameParsed.data, idParsed.data);
    if (!participants) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (!participants.includes(user.id)) {
      return reply.code(403).send({ error: "Only match participants can view this chat" });
    }

    const rows = await db
      .select({
        id: matchMessages.id,
        gameSlug: matchMessages.gameSlug,
        matchId: matchMessages.matchId,
        senderUserId: matchMessages.senderUserId,
        senderUsername: users.username,
        body: matchMessages.body,
        createdAt: matchMessages.createdAt,
      })
      .from(matchMessages)
      .innerJoin(users, eq(matchMessages.senderUserId, users.id))
      .where(
        and(eq(matchMessages.gameSlug, gameParsed.data), eq(matchMessages.matchId, idParsed.data)),
      )
      .orderBy(asc(matchMessages.createdAt))
      .limit(100);

    return reply.send({
      messages: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  });

  /** POST /api/matches/:game/:matchId/chat — send a real-time chat message to match opponent */
  app.post("/api/matches/:game/:matchId/chat", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const params = request.params as { game: string; matchId: string };
    const gameParsed = gameParamSchema.safeParse(params.game);
    const idParsed = uuidSchema.safeParse(params.matchId);
    if (!gameParsed.success || !idParsed.success) {
      return reply.code(400).send({ error: "Invalid match chat room" });
    }

    const bodyParsed = sendChatSchema.safeParse(request.body);
    if (!bodyParsed.success) {
      return reply.code(400).send({
        error: bodyParsed.error.issues[0]?.message ?? "Invalid message",
      });
    }

    const participants = await resolveMatchParticipants(db, gameParsed.data, idParsed.data);
    if (!participants) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (!participants.includes(user.id)) {
      return reply.code(403).send({ error: "Only match participants can chat in this room" });
    }

    const [inserted] = await db
      .insert(matchMessages)
      .values({
        gameSlug: gameParsed.data,
        matchId: idParsed.data,
        senderUserId: user.id,
        body: bodyParsed.data.body,
      })
      .returning();

    const message = {
      id: inserted!.id,
      gameSlug: gameParsed.data,
      matchId: idParsed.data,
      senderUserId: user.id,
      senderUsername: user.username,
      body: inserted!.body,
      createdAt: inserted!.createdAt.toISOString(),
    };

    hub.sendToUsers(participants, { type: "match:chat", message });
    return reply.code(201).send({ message });
  });
}

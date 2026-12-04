import { type CasinoDatabase, desc, eq, impostorStats, users } from "@casino/db";
import {
  type BeanColorId,
  type BeanHatId,
  projectRoomForPlayer,
} from "@casino/game-impostor/logic";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { ImpostorRoomManager } from "../amongUs/manager.js";
import { resolveAuthenticatedUser } from "../security.js";

const settingsPatchSchema = z.object({
  maxPlayers: z.number().int().min(4).max(12).optional(),
  impostorCount: z.number().int().min(1).max(3).optional(),
  enableSheriff: z.boolean().optional(),
  enableJester: z.boolean().optional(),
  enableEngineer: z.boolean().optional(),
  enableDetective: z.boolean().optional(),
  killCooldownSec: z.number().int().min(12).max(45).optional(),
  meetingVoteSec: z.number().int().min(25).max(90).optional(),
  tasksPerPlayer: z.number().int().min(2).max(7).optional(),
  speedMultiplier: z.number().min(1).max(1.5).optional(),
});

const createRoomSchema = z.object({
  settings: settingsPatchSchema.optional(),
  isPublic: z.boolean().optional(),
  autoFillBots: z.boolean().optional(),
  autoStart: z.boolean().optional(),
});

const colorSchema = z.object({
  color: z.enum([
    "red",
    "blue",
    "green",
    "pink",
    "orange",
    "yellow",
    "black",
    "white",
    "purple",
    "cyan",
    "lime",
    "coral",
  ]),
});

const hatSchema = z.object({
  hat: z.enum([
    "none",
    "crown",
    "cap",
    "cowboy",
    "horns",
    "halo",
    "tophat",
    "banana",
    "sprout",
    "shades",
    "chef",
    "headphones",
  ]),
});

const botsSchema = z.object({
  mode: z.enum(["fill", "add", "remove", "clear"]),
});

const actionSchema = z.object({
  action: z.enum([
    "complete_task",
    "kill",
    "vent",
    "sabotage",
    "fix_sabotage",
    "report",
    "emergency",
    "vote",
    "chat",
    "cams",
  ]),
  taskId: z.string().optional(),
  targetId: z.string().optional(),
  targetVentId: z.string().optional(),
  kind: z.enum(["lights", "reactor", "o2"]).optional(),
  text: z.string().max(180).optional(),
  active: z.boolean().optional(),
});

export function registerImpostorRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  manager: ImpostorRoomManager,
): void {
  app.get("/api/impostor/rooms", async (_request, reply) => {
    return reply.send({ rooms: manager.listPublicRooms() });
  });

  app.post("/api/impostor/rooms", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = createRoomSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid lobby settings" });
    }

    const created = manager.createRoom({
      hostId: me.id,
      hostUsername: me.username,
      settings: parsed.data.settings,
      isPublic: parsed.data.isPublic,
      autoFillBots: parsed.data.autoFillBots,
      autoStart: parsed.data.autoStart,
    });
    return reply.code(201).send({ state: created.state });
  });

  app.get("/api/impostor/rooms/:id", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    const room = manager.getRoom(id);
    if (!room) return reply.code(404).send({ error: "Lobby not found" });
    if (!room.players.some((p) => p.id === me.id)) {
      return reply.code(403).send({ error: "Join the lobby first" });
    }
    return reply.send({ state: projectRoomForPlayer(room, me.id) });
  });

  app.post("/api/impostor/rooms/:id/join", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    try {
      const joined = manager.joinRoom(id, { id: me.id, username: me.username });
      return reply.send({ state: joined.state });
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : "Could not join lobby" });
    }
  });

  app.post("/api/impostor/rooms/:id/leave", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    manager.leaveRoom(id, me.id);
    return reply.send({ ok: true });
  });

  app.post("/api/impostor/rooms/:id/settings", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = settingsPatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid settings" });

    const { id } = request.params as { id: string };
    try {
      const state = manager.updateSettings(id, me.id, parsed.data);
      return reply.send({ state });
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : "Could not update settings" });
    }
  });

  app.post("/api/impostor/rooms/:id/color", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = colorSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid bean color" });

    const { id } = request.params as { id: string };
    try {
      const state = manager.changeColor(id, me.id, parsed.data.color as BeanColorId);
      return reply.send({ state });
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : "Color unavailable" });
    }
  });

  app.post("/api/impostor/rooms/:id/hat", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = hatSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid hat" });

    const { id } = request.params as { id: string };
    try {
      const state = manager.changeHat(id, me.id, parsed.data.hat as BeanHatId);
      return reply.send({ state });
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : "Hat unavailable" });
    }
  });

  app.post("/api/impostor/rooms/:id/bots", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = botsSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid bot action" });

    const { id } = request.params as { id: string };
    try {
      const state = manager.manageBots(id, me.id, parsed.data.mode);
      return reply.send({ state });
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : "Could not update bots" });
    }
  });

  app.post("/api/impostor/rooms/:id/start", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    try {
      const state = manager.startMatch(id, me.id);
      return reply.send({ state });
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : "Could not start match" });
    }
  });

  app.post("/api/impostor/rooms/:id/rematch", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    try {
      const state = manager.rematch(id, me.id);
      return reply.send({ state });
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : "Could not reset lobby" });
    }
  });

  app.post("/api/impostor/rooms/:id/action", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = actionSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid action payload" });

    const { id } = request.params as { id: string };
    const room = manager.getRoom(id);
    if (!room) return reply.code(404).send({ error: "Lobby not found" });
    if (!room.players.some((p) => p.id === me.id)) {
      return reply.code(403).send({ error: "Not in this lobby" });
    }

    try {
      manager.applyAction(room, me.id, parsed.data as unknown as Record<string, unknown>);
      manager.broadcastRoomState(room);
      return reply.send({ state: projectRoomForPlayer(room, me.id) });
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Action failed" });
    }
  });

  app.get("/api/impostor/leaderboard", async (_request, reply) => {
    const rows = await db
      .select({
        userId: impostorStats.userId,
        username: users.username,
        gamesPlayed: impostorStats.gamesPlayed,
        wins: impostorStats.wins,
        crewWins: impostorStats.crewWins,
        impostorWins: impostorStats.impostorWins,
        jesterWins: impostorStats.jesterWins,
        kills: impostorStats.kills,
        tasksCompleted: impostorStats.tasksCompleted,
      })
      .from(impostorStats)
      .innerJoin(users, eq(impostorStats.userId, users.id))
      .orderBy(desc(impostorStats.wins), desc(impostorStats.kills))
      .limit(30);

    return reply.send({
      leaderboard: rows.map((r, i) => ({
        rank: i + 1,
        ...r,
        winRate: r.gamesPlayed > 0 ? Math.round((r.wins / r.gamesPlayed) * 100) : 0,
      })),
    });
  });
}

import {
  type CasinoDatabase,
  and,
  backgammonStats,
  desc,
  eq,
  friendships,
  ilike,
  inArray,
  ne,
  or,
  users,
} from "@casino/db";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

const requestSchema = z.object({
  username: z.string().trim().min(2).max(32),
});

export interface FriendProfile {
  readonly friendshipId: string;
  readonly userId: string;
  readonly username: string;
  readonly online: boolean;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly createdAt: string;
}

export function registerFriendRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  // List accepted friends + pending incoming & outgoing requests
  app.get("/api/friends", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const rows = await db
      .select()
      .from(friendships)
      .where(
        and(
          or(eq(friendships.requesterId, me.id), eq(friendships.addresseeId, me.id)),
          inArray(friendships.status, ["accepted", "pending"]),
        ),
      )
      .orderBy(desc(friendships.updatedAt));

    const otherIds = Array.from(
      new Set(rows.map((r) => (r.requesterId === me.id ? r.addresseeId : r.requesterId))),
    );

    const userMap = new Map<string, string>();
    const statsMap = new Map<string, { elo: number; wins: number; losses: number }>();

    if (otherIds.length > 0) {
      const [otherUsers, otherStats] = await Promise.all([
        db
          .select({ id: users.id, username: users.username })
          .from(users)
          .where(inArray(users.id, otherIds)),
        db.select().from(backgammonStats).where(inArray(backgammonStats.userId, otherIds)),
      ]);
      for (const u of otherUsers) userMap.set(u.id, u.username);
      for (const s of otherStats) {
        statsMap.set(s.userId, { elo: s.elo, wins: s.wins, losses: s.losses });
      }
    }

    const friends: FriendProfile[] = [];
    const incoming: FriendProfile[] = [];
    const outgoing: FriendProfile[] = [];

    for (const row of rows) {
      const otherId = row.requesterId === me.id ? row.addresseeId : row.requesterId;
      const username = userMap.get(otherId);
      if (!username) continue;
      const st = statsMap.get(otherId) ?? { elo: 1200, wins: 0, losses: 0 };
      const profile: FriendProfile = {
        friendshipId: row.id,
        userId: otherId,
        username,
        online: hub.isOnline(otherId),
        elo: st.elo,
        wins: st.wins,
        losses: st.losses,
        createdAt: row.createdAt.toISOString(),
      };

      if (row.status === "accepted") {
        friends.push(profile);
      } else if (row.addresseeId === me.id) {
        incoming.push(profile);
      } else {
        outgoing.push(profile);
      }
    }

    // Sort online friends first
    friends.sort((a, b) => Number(b.online) - Number(a.online) || b.elo - a.elo);

    return reply.send({ friends, incoming, outgoing });
  });

  // Search players by username (or list recent active players when q is empty)
  app.get("/api/friends/search", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const q = String((request.query as { q?: string }).q ?? "").trim();
    const candidates = q
      ? await db
          .select({ id: users.id, username: users.username })
          .from(users)
          .where(and(ne(users.id, me.id), ilike(users.username, `%${q}%`)))
          .orderBy(desc(users.createdAt))
          .limit(12)
      : await db
          .select({ id: users.id, username: users.username })
          .from(users)
          .where(ne(users.id, me.id))
          .orderBy(desc(users.createdAt))
          .limit(12);

    if (candidates.length === 0) {
      return reply.send({ players: [] });
    }

    const candidateIds = candidates.map((c) => c.id);
    const [existingRels, statsRows] = await Promise.all([
      db
        .select()
        .from(friendships)
        .where(
          or(
            and(eq(friendships.requesterId, me.id), inArray(friendships.addresseeId, candidateIds)),
            and(eq(friendships.addresseeId, me.id), inArray(friendships.requesterId, candidateIds)),
          ),
        ),
      db.select().from(backgammonStats).where(inArray(backgammonStats.userId, candidateIds)),
    ]);

    const statsMap = new Map(statsRows.map((s) => [s.userId, s]));

    const players = candidates.map((c) => {
      const rel = existingRels.find(
        (r) =>
          (r.requesterId === me.id && r.addresseeId === c.id) ||
          (r.addresseeId === me.id && r.requesterId === c.id),
      );
      let relation: "none" | "friends" | "incoming" | "outgoing" = "none";
      if (rel?.status === "accepted") relation = "friends";
      else if (rel?.status === "pending") {
        relation = rel.addresseeId === me.id ? "incoming" : "outgoing";
      }
      const st = statsMap.get(c.id);
      return {
        userId: c.id,
        username: c.username,
        online: hub.isOnline(c.id),
        elo: st?.elo ?? 1200,
        wins: st?.wins ?? 0,
        losses: st?.losses ?? 0,
        relation,
        friendshipId: rel?.id ?? null,
      };
    });

    return reply.send({ players });
  });

  // Send a friend request by username (auto-accepts if reciprocal pending exists)
  app.post("/api/friends/request", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = requestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Enter a valid username" });
    }

    const [target] = await db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(ilike(users.username, parsed.data.username))
      .limit(1);

    if (!target) {
      return reply.code(404).send({ error: `Player "${parsed.data.username}" not found` });
    }
    if (target.id === me.id) {
      return reply.code(400).send({ error: "You cannot add yourself as a friend" });
    }

    const existing = await db
      .select()
      .from(friendships)
      .where(
        or(
          and(eq(friendships.requesterId, me.id), eq(friendships.addresseeId, target.id)),
          and(eq(friendships.requesterId, target.id), eq(friendships.addresseeId, me.id)),
        ),
      );

    const active = existing.find((r) => r.status === "accepted" || r.status === "pending");
    if (active) {
      if (active.status === "accepted") {
        return reply.code(409).send({ error: `You are already friends with ${target.username}` });
      }
      if (active.requesterId === me.id) {
        return reply.code(409).send({ error: `Friend request already sent to ${target.username}` });
      }
      // Reciprocal pending request exists — auto-accept!
      const [accepted] = await db
        .update(friendships)
        .set({ status: "accepted", updatedAt: new Date() })
        .where(eq(friendships.id, active.id))
        .returning();

      hub.sendToUsers([me.id, target.id], {
        type: "friend:updated",
        kind: "accepted",
        fromUsername: me.username,
      });
      return reply.send({ friendship: accepted, autoAccepted: true });
    }

    // Clean up any previously declined row between the pair
    for (const old of existing) {
      await db.delete(friendships).where(eq(friendships.id, old.id));
    }

    const [created] = await db
      .insert(friendships)
      .values({
        requesterId: me.id,
        addresseeId: target.id,
        status: "pending",
      })
      .returning();

    hub.sendToUser(target.id, {
      type: "friend:request",
      friendshipId: created!.id,
      fromUserId: me.id,
      fromUsername: me.username,
    });
    hub.sendToUsers([me.id, target.id], { type: "friend:updated" });

    return reply.code(201).send({ friendship: created, autoAccepted: false });
  });

  // Accept incoming friend request
  app.post("/api/friends/:id/accept", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    const [row] = await db.select().from(friendships).where(eq(friendships.id, id)).limit(1);
    if (!row || row.addresseeId !== me.id || row.status !== "pending") {
      return reply.code(404).send({ error: "Pending friend request not found" });
    }

    const [updated] = await db
      .update(friendships)
      .set({ status: "accepted", updatedAt: new Date() })
      .where(eq(friendships.id, id))
      .returning();

    hub.sendToUsers([row.requesterId, row.addresseeId], {
      type: "friend:updated",
      kind: "accepted",
      fromUsername: me.username,
    });
    return reply.send({ friendship: updated });
  });

  // Decline or cancel pending friend request
  app.post("/api/friends/:id/decline", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    const [row] = await db.select().from(friendships).where(eq(friendships.id, id)).limit(1);
    if (!row || (row.addresseeId !== me.id && row.requesterId !== me.id)) {
      return reply.code(404).send({ error: "Friend request not found" });
    }

    await db.delete(friendships).where(eq(friendships.id, id));
    hub.sendToUsers([row.requesterId, row.addresseeId], { type: "friend:updated" });
    return reply.send({ ok: true });
  });

  // Remove existing friend
  app.delete("/api/friends/:id", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    const [row] = await db.select().from(friendships).where(eq(friendships.id, id)).limit(1);
    if (!row || (row.addresseeId !== me.id && row.requesterId !== me.id)) {
      return reply.code(404).send({ error: "Friendship not found" });
    }

    await db.delete(friendships).where(eq(friendships.id, id));
    hub.sendToUsers([row.requesterId, row.addresseeId], { type: "friend:updated" });
    return reply.send({ ok: true });
  });
}

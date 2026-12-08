import { randomBytes } from "node:crypto";
import {
  type CasinoDatabase,
  backgammonMatches,
  backgammonStats,
  billiardsMatches,
  billiardsStats,
  buraMatches,
  buraStats,
  checkersMatches,
  checkersStats,
  chessMatches,
  chessStats,
  dominoMatches,
  dominoStats,
  durakMatches,
  durakStats,
  eq,
  feudMatches,
  feudStats,
  jokerMatches,
  jokerStats,
  users,
  wordBattleMatches,
  wordBattleStats,
} from "@casino/db";
import {
  type CheckersRuleSet,
  type CheckersTimeControl,
  TIME_CONTROL_MS,
  createInitialCheckersState,
} from "@casino/game-checkers/logic";
import {
  type WordBattleMode,
  type WordBattleState,
  createLobbyState,
  resolveModeDefaults,
} from "@casino/game-word-battle/logic";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

export type PlayLinkGame =
  | "checkers"
  | "word-battle"
  | "feud"
  | "billiards"
  | "domino"
  | "bura"
  | "chess"
  | "joker"
  | "durak"
  | "backgammon";

const gameSchema = z.enum([
  "checkers",
  "word-battle",
  "feud",
  "billiards",
  "domino",
  "bura",
  "chess",
  "joker",
  "durak",
  "backgammon",
]);
const uuidSchema = z.string().uuid();

function resolveBilliardsVariant(
  variant?: string,
): "eight_ball" | "nine_ball" | "pyramid" | "snooker" {
  if (variant === "nine_ball" || variant === "pyramid" || variant === "snooker") {
    return variant;
  }
  return "eight_ball";
}

function formatBilliardsMeta(variant: string): string {
  switch (variant) {
    case "nine_ball":
      return "9-Ball Rotation Pool";
    case "pyramid":
      return "Russian Free Pyramid";
    case "snooker":
      return "WPBSA 15-Red Snooker";
    default:
      return "8-Ball Pool";
  }
}

const createLinkSchema = z.object({
  game: gameSchema,
  wager: z.number().int().min(0).max(1_000_000).default(5_000),
  variant: z.string().max(24).optional(),
  targetScore: z.number().int().optional(),
  teamMode: z.enum(["solo", "pairs"]).optional(),
});

export interface PlayLinkInfo {
  readonly game: PlayLinkGame;
  readonly matchId: string;
  readonly status: string;
  readonly hostUsername: string;
  readonly hostOnline: boolean;
  readonly wager: number;
  readonly openSeats: number;
  readonly maxPlayers: number;
  readonly canJoin: boolean;
  readonly alreadyJoined: boolean;
  readonly isHost: boolean;
  readonly roomPath: string;
  readonly sharePath: string;
  readonly meta: string;
}

export function registerPlayLinkRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  /**
   * POST /api/play-links — Create an instant open shareable play link for ANY of the 6 PvP games.
   * No friend relationship required! Anyone who opens `/join/:game/:matchId` can join with 1 click
   * (even as a brand-new $1,000 Demo/Guest account).
   */
  app.post("/api/play-links", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const parsed = createLinkSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid play link options" });
    }

    const { game, wager: rawWager, variant, targetScore, teamMode } = parsed.data;
    const wager =
      game === "feud" || game === "word-battle" || game === "checkers"
        ? rawWager
        : Math.max(100, rawWager);
    let matchId: string;

    if (game === "checkers") {
      await db.insert(checkersStats).values({ userId: user.id }).onConflictDoNothing();
      const ruleSet: CheckersRuleSet = variant === "international" ? "international" : "american";
      const boardSize: 8 | 10 = ruleSet === "international" ? 10 : 8;
      const timeControl: CheckersTimeControl = "rapid";
      const state = createInitialCheckersState({
        ruleSet,
        boardSize,
        timeControl,
        isRanked: false,
      });
      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const bytes = randomBytes(6);
      let roomCode = "";
      for (let i = 0; i < 6; i++) roomCode += alphabet[bytes[i]! % alphabet.length];
      const [created] = await db
        .insert(checkersMatches)
        .values({
          roomCode,
          redUserId: user.id,
          whiteUserId: null,
          isPublic: false,
          isBotMatch: false,
          status: "lobby",
          ruleSet,
          mode: ruleSet === "international" ? "international" : "classic",
          boardSize,
          isRanked: false,
          timeControl,
          initialTimeMs: TIME_CONTROL_MS[timeControl],
          spectatorUserIds: [],
          gameState: state,
        })
        .returning({ id: checkersMatches.id });
      matchId = created!.id;
    } else if (game === "word-battle") {
      await db.insert(wordBattleStats).values({ userId: user.id }).onConflictDoNothing();
      const mode: WordBattleMode =
        variant === "head_to_head" ||
        variant === "speed" ||
        variant === "hint_battle" ||
        variant === "team" ||
        variant === "sudden_death" ||
        variant === "survival"
          ? variant
          : "classic";
      const settings = resolveModeDefaults(mode, { language: "en" });
      const state = createLobbyState(settings, { id: user.id, username: user.username });
      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const bytes = randomBytes(6);
      let roomCode = "";
      for (let i = 0; i < 6; i++) roomCode += alphabet[bytes[i]! % alphabet.length];
      const [created] = await db
        .insert(wordBattleMatches)
        .values({
          roomCode,
          hostUserId: user.id,
          isPublic: false,
          isBotMatch: false,
          status: "lobby",
          mode: settings.mode,
          language: settings.language,
          difficulty: settings.difficulty,
          category: settings.category,
          wordLength: settings.wordLength,
          maxAttempts: settings.maxAttempts,
          roundDurationSec: settings.roundDurationSec,
          hintsPerPlayer: settings.hintsPerPlayer,
          maxPlayers: settings.maxPlayers,
          wager: 0,
          playerUserIds: [user.id],
          spectatorUserIds: [],
          gameState: state,
        })
        .returning({ id: wordBattleMatches.id });
      matchId = created!.id;
    } else if (game === "feud") {
      await db.insert(feudStats).values({ userId: user.id }).onConflictDoNothing();
      const [created] = await db
        .insert(feudMatches)
        .values({
          hostUserId: user.id,
          p2UserId: null,
          isBotMatch: false,
          status: "lobby",
          mode: variant === "tv_300" ? "tv_300" : "classic_4",
          team1Name: "Team Blue",
          team2Name: "Team Gold",
          team1UserIds: [user.id],
          team2UserIds: [],
          wager,
          proposedByUserId: user.id,
        })
        .returning({ id: feudMatches.id });
      matchId = created!.id;
    } else if (game === "billiards") {
      await db.insert(billiardsStats).values({ userId: user.id }).onConflictDoNothing();
      const [created] = await db
        .insert(billiardsMatches)
        .values({
          p1UserId: user.id,
          p2UserId: null,
          isBotMatch: false,
          status: "pending_invite",
          variant: resolveBilliardsVariant(variant),
          wager,
          proposedByUserId: user.id,
        })
        .returning({ id: billiardsMatches.id });
      matchId = created!.id;
    } else if (game === "domino") {
      await db.insert(dominoStats).values({ userId: user.id }).onConflictDoNothing();
      const [created] = await db
        .insert(dominoMatches)
        .values({
          p1UserId: user.id,
          p2UserId: null,
          isBotMatch: false,
          status: "pending_invite",
          variant: variant === "block" ? "block" : "draw",
          targetScore: targetScore === 150 ? 150 : 100,
          wager,
          proposedByUserId: user.id,
        })
        .returning({ id: dominoMatches.id });
      matchId = created!.id;
    } else if (game === "bura") {
      await db.insert(buraStats).values({ userId: user.id }).onConflictDoNothing();
      const [created] = await db
        .insert(buraMatches)
        .values({
          p1UserId: user.id,
          p2UserId: null,
          isBotMatch: false,
          status: "pending_invite",
          targetScore: targetScore === 21 ? 21 : 11,
          wager,
          proposedByUserId: user.id,
        })
        .returning({ id: buraMatches.id });
      matchId = created!.id;
    } else if (game === "chess") {
      await db.insert(chessStats).values({ userId: user.id }).onConflictDoNothing();
      const [created] = await db
        .insert(chessMatches)
        .values({
          whiteUserId: user.id,
          blackUserId: null,
          isBotMatch: false,
          status: "invited",
          wager,
          proposedByUserId: user.id,
        })
        .returning({ id: chessMatches.id });
      matchId = created!.id;
    } else if (game === "durak") {
      await db.insert(durakStats).values({ userId: user.id }).onConflictDoNothing();
      const [created] = await db
        .insert(durakMatches)
        .values({
          p1UserId: user.id,
          p2UserId: null,
          isBotMatch: false,
          status: "pending_invite",
          variant: variant === "perevodnoy" ? "perevodnoy" : "podkidnoy",
          wager,
          proposedByUserId: user.id,
        })
        .returning({ id: durakMatches.id });
      matchId = created!.id;
    } else if (game === "backgammon") {
      await db.insert(backgammonStats).values({ userId: user.id }).onConflictDoNothing();
      const [created] = await db
        .insert(backgammonMatches)
        .values({
          whiteUserId: user.id,
          blackUserId: null,
          isBotMatch: false,
          status: "invited",
          wager,
          proposedByUserId: user.id,
        })
        .returning({ id: backgammonMatches.id });
      matchId = created!.id;
    } else {
      // Georgian Joker 4P: host at seat0, seats 1..3 open for anyone with link (or fill bots in lobby!)
      await db.insert(jokerStats).values({ userId: user.id }).onConflictDoNothing();
      const [created] = await db
        .insert(jokerMatches)
        .values({
          hostUserId: user.id,
          status: "lobby",
          variant: variant === "nines" ? "nines" : "standard",
          teamMode: teamMode === "pairs" ? "pairs" : "solo",
          wager,
          proposedByUserId: user.id,
          seat0UserId: user.id,
          seat0Type: "human",
          seat1Type: "open",
          seat2Type: "open",
          seat3Type: "open",
        })
        .returning({ id: jokerMatches.id });
      matchId = created!.id;
    }

    return reply.code(201).send({
      game,
      matchId,
      wager,
      hostUsername: user.username,
      sharePath: `/join/${game}/${matchId}`,
      roomPath: `/${game}?match=${matchId}`,
    });
  });

  /**
   * GET /api/play-links/:game/:matchId — Public preview of a shared invite link (works logged out!).
   */
  app.get("/api/play-links/:game/:matchId", async (request, reply) => {
    const params = request.params as { game: string; matchId: string };
    const gameParsed = gameSchema.safeParse(params.game);
    const idParsed = uuidSchema.safeParse(params.matchId);
    if (!gameParsed.success || !idParsed.success) {
      return reply.code(400).send({ error: "Invalid play link" });
    }

    const viewer = await resolveAuthenticatedUser(db, request);
    const game = gameParsed.data;
    const matchId = idParsed.data;

    const loadHost = async (hostId: string | null) => {
      if (!hostId) return { username: "Host", online: false };
      const [u] = await db
        .select({ username: users.username })
        .from(users)
        .where(eq(users.id, hostId))
        .limit(1);
      return { username: u?.username ?? "Host", online: hub.isOnline(hostId) };
    };

    let info: PlayLinkInfo | null = null;

    if (game === "checkers") {
      const [m] = await db
        .select()
        .from(checkersMatches)
        .where(eq(checkersMatches.id, matchId))
        .limit(1);
      if (m) {
        const host = await loadHost(m.redUserId);
        const isHost = viewer?.id === m.redUserId;
        const alreadyJoined = Boolean(
          viewer && (viewer.id === m.redUserId || viewer.id === m.whiteUserId),
        );
        const openSeats = m.status === "lobby" && !m.whiteUserId && !m.isBotMatch ? 1 : 0;
        const canSpectate = m.status === "playing";
        info = {
          game,
          matchId,
          status: m.status,
          hostUsername: host.username,
          hostOnline: host.online,
          wager: 0,
          openSeats,
          maxPlayers: 2,
          canJoin: (openSeats > 0 || canSpectate) && !alreadyJoined,
          alreadyJoined,
          isHost,
          roomPath: `/checkers?match=${matchId}`,
          sharePath: `/join/checkers/${matchId}`,
          meta: `${m.ruleSet === "international" ? "International 10×10" : "American 8×8"} Checkers • ${m.timeControl.toUpperCase()} • Code ${m.roomCode}`,
        };
      }
    } else if (game === "word-battle") {
      const [m] = await db
        .select()
        .from(wordBattleMatches)
        .where(eq(wordBattleMatches.id, matchId))
        .limit(1);
      if (m) {
        const host = await loadHost(m.hostUserId);
        const gs = m.gameState as WordBattleState | null;
        const seated = new Set<string>(m.playerUserIds ?? [m.hostUserId]);
        const playerCount = gs?.players.length ?? seated.size;
        const isHost = viewer?.id === m.hostUserId;
        const alreadyJoined = Boolean(viewer && seated.has(viewer.id));
        const openSeats = m.status === "lobby" ? Math.max(0, m.maxPlayers - playerCount) : 0;
        const canSpectate = m.status === "playing" || m.status === "round_over";
        info = {
          game,
          matchId,
          status: m.status,
          hostUsername: host.username,
          hostOnline: host.online,
          wager: 0,
          openSeats,
          maxPlayers: m.maxPlayers,
          canJoin: (openSeats > 0 || canSpectate) && !alreadyJoined,
          alreadyJoined,
          isHost,
          roomPath: `/word-battle?match=${matchId}`,
          sharePath: `/join/word-battle/${matchId}`,
          meta: `Word Battle (${m.mode.replace("_", " ").toUpperCase()}) • ${m.language.toUpperCase()} • Code ${m.roomCode}`,
        };
      }
    } else if (game === "feud") {
      const [m] = await db.select().from(feudMatches).where(eq(feudMatches.id, matchId)).limit(1);
      if (m && !m.isBotMatch) {
        const host = await loadHost(m.hostUserId);
        const t1 = m.team1UserIds ?? [m.hostUserId];
        const t2 = m.team2UserIds ?? [];
        const allIds = new Set([...t1, ...t2]);
        const isHost = viewer?.id === m.hostUserId;
        const alreadyJoined = Boolean(viewer && allIds.has(viewer.id));
        const openSeats =
          m.status === "lobby" || m.status === "negotiating" ? Math.max(0, 10 - allIds.size) : 0;
        info = {
          game,
          matchId,
          status: m.status,
          hostUsername: host.username,
          hostOnline: host.online,
          wager: m.wager,
          openSeats,
          maxPlayers: 10,
          canJoin: openSeats > 0 && !alreadyJoined,
          alreadyJoined,
          isHost,
          roomPath: `/feud?match=${matchId}`,
          sharePath: `/join/feud/${matchId}`,
          meta: `${m.mode === "tv_300" ? "300-Pt TV Show" : "4-Round + Fast Money"} • 2–10P`,
        };
      }
    } else if (game === "billiards") {
      const [m] = await db
        .select()
        .from(billiardsMatches)
        .where(eq(billiardsMatches.id, matchId))
        .limit(1);
      if (m && !m.isBotMatch) {
        const host = await loadHost(m.p1UserId);
        const isHost = viewer?.id === m.p1UserId;
        const alreadyJoined = isHost || viewer?.id === m.p2UserId;
        const openSeats = m.p2UserId === null && m.status === "pending_invite" ? 1 : 0;
        info = {
          game,
          matchId,
          status: m.status,
          hostUsername: host.username,
          hostOnline: host.online,
          wager: m.wager,
          openSeats,
          maxPlayers: 2,
          canJoin: openSeats > 0 && !isHost,
          alreadyJoined,
          isHost,
          roomPath: `/billiards?match=${matchId}`,
          sharePath: `/join/billiards/${matchId}`,
          meta: formatBilliardsMeta(m.variant),
        };
      }
    } else if (game === "domino") {
      const [m] = await db
        .select()
        .from(dominoMatches)
        .where(eq(dominoMatches.id, matchId))
        .limit(1);
      if (m && !m.isBotMatch) {
        const host = await loadHost(m.p1UserId);
        const isHost = viewer?.id === m.p1UserId;
        const alreadyJoined = isHost || viewer?.id === m.p2UserId;
        const openSeats = m.p2UserId === null && m.status === "pending_invite" ? 1 : 0;
        info = {
          game,
          matchId,
          status: m.status,
          hostUsername: host.username,
          hostOnline: host.online,
          wager: m.wager,
          openSeats,
          maxPlayers: 2,
          canJoin: openSeats > 0 && !isHost,
          alreadyJoined,
          isHost,
          roomPath: `/domino?match=${matchId}`,
          sharePath: `/join/domino/${matchId}`,
          meta: `${m.variant === "block" ? "Block" : "Draw"} • ${m.targetScore} pts`,
        };
      }
    } else if (game === "bura") {
      const [m] = await db.select().from(buraMatches).where(eq(buraMatches.id, matchId)).limit(1);
      if (m && !m.isBotMatch) {
        const host = await loadHost(m.p1UserId);
        const isHost = viewer?.id === m.p1UserId;
        const alreadyJoined = isHost || viewer?.id === m.p2UserId;
        const openSeats = m.p2UserId === null && m.status === "pending_invite" ? 1 : 0;
        info = {
          game,
          matchId,
          status: m.status,
          hostUsername: host.username,
          hostOnline: host.online,
          wager: m.wager,
          openSeats,
          maxPlayers: 2,
          canJoin: openSeats > 0 && !isHost,
          alreadyJoined,
          isHost,
          roomPath: `/bura?match=${matchId}`,
          sharePath: `/join/bura/${matchId}`,
          meta: `3-Card Bura • ${m.targetScore} pts`,
        };
      }
    } else if (game === "chess") {
      const [m] = await db.select().from(chessMatches).where(eq(chessMatches.id, matchId)).limit(1);
      if (m && !m.isBotMatch) {
        const host = await loadHost(m.whiteUserId);
        const isHost = viewer?.id === m.whiteUserId;
        const alreadyJoined = isHost || viewer?.id === m.blackUserId;
        const openSeats = m.blackUserId === null && m.status === "invited" ? 1 : 0;
        info = {
          game,
          matchId,
          status: m.status,
          hostUsername: host.username,
          hostOnline: host.online,
          wager: m.wager,
          openSeats,
          maxPlayers: 2,
          canJoin: openSeats > 0 && !isHost,
          alreadyJoined,
          isHost,
          roomPath: `/chess?match=${matchId}`,
          sharePath: `/join/chess/${matchId}`,
          meta: "8×8 FIDE Chess • 1v1",
        };
      }
    } else if (game === "durak") {
      const [m] = await db.select().from(durakMatches).where(eq(durakMatches.id, matchId)).limit(1);
      if (m && !m.isBotMatch) {
        const host = await loadHost(m.p1UserId);
        const isHost = viewer?.id === m.p1UserId;
        const alreadyJoined = isHost || viewer?.id === m.p2UserId;
        const openSeats = m.p2UserId === null && m.status === "pending_invite" ? 1 : 0;
        info = {
          game,
          matchId,
          status: m.status,
          hostUsername: host.username,
          hostOnline: host.online,
          wager: m.wager,
          openSeats,
          maxPlayers: 2,
          canJoin: openSeats > 0 && !isHost,
          alreadyJoined,
          isHost,
          roomPath: `/durak?match=${matchId}`,
          sharePath: `/join/durak/${matchId}`,
          meta: m.variant === "perevodnoy" ? "Perevodnoy Durak" : "Podkidnoy Durak",
        };
      }
    } else if (game === "backgammon") {
      const [m] = await db
        .select()
        .from(backgammonMatches)
        .where(eq(backgammonMatches.id, matchId))
        .limit(1);
      if (m && !m.isBotMatch) {
        const host = await loadHost(m.whiteUserId);
        const isHost = viewer?.id === m.whiteUserId;
        const alreadyJoined = isHost || viewer?.id === m.blackUserId;
        const openSeats = m.blackUserId === null && m.status === "invited" ? 1 : 0;
        info = {
          game,
          matchId,
          status: m.status,
          hostUsername: host.username,
          hostOnline: host.online,
          wager: m.wager,
          openSeats,
          maxPlayers: 2,
          canJoin: openSeats > 0 && !isHost,
          alreadyJoined,
          isHost,
          roomPath: `/backgammon?match=${matchId}`,
          sharePath: `/join/backgammon/${matchId}`,
          meta: "Classic 1v1 Backgammon",
        };
      }
    } else {
      const [m] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, matchId)).limit(1);
      if (m) {
        const host = await loadHost(m.hostUserId);
        const seatedIds = [m.seat0UserId, m.seat1UserId, m.seat2UserId, m.seat3UserId].filter(
          (id): id is string => Boolean(id),
        );
        const isHost = viewer?.id === m.hostUserId;
        const alreadyJoined = Boolean(viewer && seatedIds.includes(viewer.id));
        const openSeats =
          m.status === "lobby"
            ? [m.seat1Type, m.seat2Type, m.seat3Type].filter((t) => t === "open").length
            : 0;
        info = {
          game,
          matchId,
          status: m.status,
          hostUsername: host.username,
          hostOnline: host.online,
          wager: m.wager,
          openSeats,
          maxPlayers: 4,
          canJoin: openSeats > 0 && !alreadyJoined,
          alreadyJoined,
          isHost,
          roomPath: `/joker?match=${matchId}`,
          sharePath: `/join/joker/${matchId}`,
          meta: `${m.teamMode === "pairs" ? "2v2 Pairs" : "4P Solo"} • ${m.variant === "nines" ? "Nines" : "24 Hands"}`,
        };
      }
    }

    if (!info) {
      return reply.code(404).send({ error: "Play link not found or expired" });
    }
    return reply.send({ link: info });
  });

  /**
   * POST /api/play-links/:game/:matchId/join — Claim an open seat instantly (works for brand-new Demo/Guest users!).
   */
  app.post("/api/play-links/:game/:matchId/join", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    if (!user) return reply.code(401).send({ error: "Authentication required" });

    const params = request.params as { game: string; matchId: string };
    const gameParsed = gameSchema.safeParse(params.game);
    const idParsed = uuidSchema.safeParse(params.matchId);
    if (!gameParsed.success || !idParsed.success) {
      return reply.code(400).send({ error: "Invalid play link" });
    }

    const game = gameParsed.data;
    const matchId = idParsed.data;

    const result = await db.transaction(async (tx) => {
      if (game === "checkers") {
        const [m] = await tx
          .select()
          .from(checkersMatches)
          .where(eq(checkersMatches.id, matchId))
          .for("update");
        if (!m) return { error: "Play link not found", status: 404 as const };
        if (m.redUserId === user.id || m.whiteUserId === user.id) {
          return { ok: true, notifyUserIds: [] as string[] };
        }
        await tx.insert(checkersStats).values({ userId: user.id }).onConflictDoNothing();
        if (m.status === "lobby" && !m.whiteUserId && !m.isBotMatch) {
          const freshState = createInitialCheckersState({
            ruleSet: m.ruleSet as CheckersRuleSet,
            boardSize: (m.boardSize === 10 ? 10 : 8) as 8 | 10,
            timeControl: m.timeControl as CheckersTimeControl,
            isRanked: m.isRanked,
            nowMs: Date.now(),
          });
          await tx
            .update(checkersMatches)
            .set({
              whiteUserId: user.id,
              status: "playing",
              gameState: freshState,
              updatedAt: new Date(),
            })
            .where(eq(checkersMatches.id, matchId));
          return { ok: true, notifyUserIds: [m.redUserId] };
        }
        // Already playing -> join as Spectator!
        const nextSpecs = Array.from(new Set([...(m.spectatorUserIds ?? []), user.id]));
        await tx
          .update(checkersMatches)
          .set({ spectatorUserIds: nextSpecs, updatedAt: new Date() })
          .where(eq(checkersMatches.id, matchId));
        return {
          ok: true,
          notifyUserIds: [m.redUserId, ...(m.whiteUserId ? [m.whiteUserId] : [])],
        };
      }

      if (game === "word-battle") {
        const [m] = await tx
          .select()
          .from(wordBattleMatches)
          .where(eq(wordBattleMatches.id, matchId))
          .for("update");
        if (!m) return { error: "Play link not found", status: 404 as const };
        const gs = m.gameState as WordBattleState | null;
        if (!gs) return { error: "Match state unavailable", status: 404 as const };
        if (gs.players.some((p) => p.id === user.id)) {
          return { ok: true, notifyUserIds: [] as string[] };
        }
        await tx.insert(wordBattleStats).values({ userId: user.id }).onConflictDoNothing();
        if (gs.phase === "lobby" && gs.players.length < gs.settings.maxPlayers) {
          const teamA = gs.players.filter((p) => p.team === "A").length;
          const teamB = gs.players.filter((p) => p.team === "B").length;
          const nextState: WordBattleState = {
            ...gs,
            players: [
              ...gs.players,
              {
                id: user.id,
                username: user.username,
                isBot: false,
                team: gs.settings.mode === "team" ? (teamA <= teamB ? "A" : "B") : undefined,
                totalScore: 0,
                roundsWon: 0,
                survivalStreak: 0,
                survivalAlive: true,
                totalRemainingSec: 0,
                fastestSolveMs: null,
                round: {
                  guesses: [],
                  solved: false,
                  eliminated: false,
                  solveAttempt: null,
                  solveTimeMs: null,
                  remainingSecOnSolve: 0,
                  hintsUsed: 0,
                  freeHintsUsed: 0,
                  coinHintsUsed: 0,
                  hints: [],
                  roundScore: 0,
                  basePoints: 0,
                  timeBonus: 0,
                  hintPenalty: 0,
                },
              },
            ],
            seq: gs.seq + 1,
          };
          const nextIds = Array.from(new Set([...(m.playerUserIds ?? []), user.id]));
          await tx
            .update(wordBattleMatches)
            .set({ playerUserIds: nextIds, gameState: nextState, updatedAt: new Date() })
            .where(eq(wordBattleMatches.id, matchId));
          return { ok: true, notifyUserIds: m.playerUserIds ?? [m.hostUserId] };
        }
        // Already playing or full: join as Spectator!
        const nextSpecs = Array.from(new Set([...(m.spectatorUserIds ?? []), user.id]));
        await tx
          .update(wordBattleMatches)
          .set({ spectatorUserIds: nextSpecs, updatedAt: new Date() })
          .where(eq(wordBattleMatches.id, matchId));
        return { ok: true, notifyUserIds: m.playerUserIds ?? [m.hostUserId] };
      }

      if (game === "feud") {
        const [m] = await tx
          .select()
          .from(feudMatches)
          .where(eq(feudMatches.id, matchId))
          .for("update");
        if (!m || m.isBotMatch) return { error: "Play link not found", status: 404 as const };
        const t1 = [...(m.team1UserIds?.length ? m.team1UserIds : [m.hostUserId])];
        const t2 = [...(m.team2UserIds ?? [])];
        const seated = Array.from(new Set([...t1, ...t2]));
        if (seated.includes(user.id)) {
          return { ok: true, notifyUserIds: [] as string[] };
        }
        if (m.status !== "lobby" && m.status !== "negotiating") {
          return { error: "This Family Feud show has already started", status: 409 as const };
        }
        if (seated.length >= 10) {
          return { error: "All 10 studio seats (5v5) are full", status: 409 as const };
        }
        if (t2.length <= t1.length && t2.length < 5) {
          t2.push(user.id);
        } else {
          t1.push(user.id);
        }
        await tx.insert(feudStats).values({ userId: user.id }).onConflictDoNothing();
        await tx
          .update(feudMatches)
          .set({
            team1UserIds: t1,
            team2UserIds: t2,
            p2UserId: t2[0] ?? m.p2UserId,
            status: "negotiating",
            updatedAt: new Date(),
          })
          .where(eq(feudMatches.id, matchId));
        return { ok: true, notifyUserIds: seated };
      }

      if (game === "billiards") {
        const [m] = await tx
          .select()
          .from(billiardsMatches)
          .where(eq(billiardsMatches.id, matchId))
          .for("update");
        if (!m || m.isBotMatch) return { error: "Play link not found", status: 404 as const };
        if (m.p1UserId === user.id || m.p2UserId === user.id) {
          return { ok: true, notifyUserIds: [] as string[] };
        }
        if (m.p2UserId !== null || m.status !== "pending_invite") {
          return { error: "This match room is already full", status: 409 as const };
        }
        await tx.insert(billiardsStats).values({ userId: user.id }).onConflictDoNothing();
        await tx
          .update(billiardsMatches)
          .set({ p2UserId: user.id, status: "negotiating", updatedAt: new Date() })
          .where(eq(billiardsMatches.id, matchId));
        return { ok: true, notifyUserIds: [m.p1UserId] };
      }

      if (game === "domino") {
        const [m] = await tx
          .select()
          .from(dominoMatches)
          .where(eq(dominoMatches.id, matchId))
          .for("update");
        if (!m || m.isBotMatch) return { error: "Play link not found", status: 404 as const };
        if (m.p1UserId === user.id || m.p2UserId === user.id) {
          return { ok: true, notifyUserIds: [] as string[] };
        }
        if (m.p2UserId !== null || m.status !== "pending_invite") {
          return { error: "This match room is already full", status: 409 as const };
        }
        await tx.insert(dominoStats).values({ userId: user.id }).onConflictDoNothing();
        await tx
          .update(dominoMatches)
          .set({ p2UserId: user.id, status: "negotiating", updatedAt: new Date() })
          .where(eq(dominoMatches.id, matchId));
        return { ok: true, notifyUserIds: [m.p1UserId] };
      }

      if (game === "bura") {
        const [m] = await tx
          .select()
          .from(buraMatches)
          .where(eq(buraMatches.id, matchId))
          .for("update");
        if (!m || m.isBotMatch) return { error: "Play link not found", status: 404 as const };
        if (m.p1UserId === user.id || m.p2UserId === user.id) {
          return { ok: true, notifyUserIds: [] as string[] };
        }
        if (m.p2UserId !== null || m.status !== "pending_invite") {
          return { error: "This match room is already full", status: 409 as const };
        }
        await tx.insert(buraStats).values({ userId: user.id }).onConflictDoNothing();
        await tx
          .update(buraMatches)
          .set({ p2UserId: user.id, status: "negotiating", updatedAt: new Date() })
          .where(eq(buraMatches.id, matchId));
        return { ok: true, notifyUserIds: [m.p1UserId] };
      }

      if (game === "durak") {
        const [m] = await tx
          .select()
          .from(durakMatches)
          .where(eq(durakMatches.id, matchId))
          .for("update");
        if (!m || m.isBotMatch) return { error: "Play link not found", status: 404 as const };
        if (m.p1UserId === user.id || m.p2UserId === user.id) {
          return { ok: true, notifyUserIds: [] as string[] };
        }
        if (m.p2UserId !== null || m.status !== "pending_invite") {
          return { error: "This match room is already full", status: 409 as const };
        }
        await tx.insert(durakStats).values({ userId: user.id }).onConflictDoNothing();
        await tx
          .update(durakMatches)
          .set({ p2UserId: user.id, status: "negotiating", updatedAt: new Date() })
          .where(eq(durakMatches.id, matchId));
        return { ok: true, notifyUserIds: [m.p1UserId] };
      }

      if (game === "chess") {
        const [m] = await tx
          .select()
          .from(chessMatches)
          .where(eq(chessMatches.id, matchId))
          .for("update");
        if (!m || m.isBotMatch) return { error: "Play link not found", status: 404 as const };
        if (m.whiteUserId === user.id || m.blackUserId === user.id) {
          return { ok: true, notifyUserIds: [] as string[] };
        }
        if (m.blackUserId !== null || m.status !== "invited") {
          return { error: "This match room is already full", status: 409 as const };
        }
        await tx.insert(chessStats).values({ userId: user.id }).onConflictDoNothing();
        await tx
          .update(chessMatches)
          .set({ blackUserId: user.id, status: "negotiating", updatedAt: new Date() })
          .where(eq(chessMatches.id, matchId));
        return { ok: true, notifyUserIds: m.whiteUserId ? [m.whiteUserId] : [] };
      }

      if (game === "backgammon") {
        const [m] = await tx
          .select()
          .from(backgammonMatches)
          .where(eq(backgammonMatches.id, matchId))
          .for("update");
        if (!m || m.isBotMatch) return { error: "Play link not found", status: 404 as const };
        if (m.whiteUserId === user.id || m.blackUserId === user.id) {
          return { ok: true, notifyUserIds: [] as string[] };
        }
        if (m.blackUserId !== null || m.status !== "invited") {
          return { error: "This match room is already full", status: 409 as const };
        }
        await tx.insert(backgammonStats).values({ userId: user.id }).onConflictDoNothing();
        await tx
          .update(backgammonMatches)
          .set({ blackUserId: user.id, status: "negotiating", updatedAt: new Date() })
          .where(eq(backgammonMatches.id, matchId));
        return { ok: true, notifyUserIds: [m.whiteUserId] };
      }

      // 4-Player Georgian Joker
      const [m] = await tx
        .select()
        .from(jokerMatches)
        .where(eq(jokerMatches.id, matchId))
        .for("update");
      if (!m) return { error: "Joker table not found", status: 404 as const };
      const seated = [m.seat0UserId, m.seat1UserId, m.seat2UserId, m.seat3UserId].filter(
        (id): id is string => Boolean(id),
      );
      if (seated.includes(user.id)) {
        return { ok: true, notifyUserIds: [] as string[] };
      }
      if (m.status !== "lobby") {
        return { error: "This Joker table has already started", status: 409 as const };
      }

      await tx.insert(jokerStats).values({ userId: user.id }).onConflictDoNothing();
      if (m.seat1Type === "open") {
        await tx
          .update(jokerMatches)
          .set({
            seat1UserId: user.id,
            seat1Type: "human",
            seat1Ready: false,
            updatedAt: new Date(),
          })
          .where(eq(jokerMatches.id, matchId));
      } else if (m.seat2Type === "open") {
        await tx
          .update(jokerMatches)
          .set({
            seat2UserId: user.id,
            seat2Type: "human",
            seat2Ready: false,
            updatedAt: new Date(),
          })
          .where(eq(jokerMatches.id, matchId));
      } else if (m.seat3Type === "open") {
        await tx
          .update(jokerMatches)
          .set({
            seat3UserId: user.id,
            seat3Type: "human",
            seat3Ready: false,
            updatedAt: new Date(),
          })
          .where(eq(jokerMatches.id, matchId));
      } else {
        return { error: "All 4 seats at this Joker table are full", status: 409 as const };
      }
      return { ok: true, notifyUserIds: seated };
    });

    if ("error" in result) {
      return reply.code(result.status ?? 400).send({ error: result.error });
    }

    for (const uid of result.notifyUserIds) {
      hub.sendToUser(uid, {
        type: "playlink:joined",
        game,
        matchId,
        username: user.username,
      });
    }

    return reply.send({
      ok: true,
      game,
      matchId,
      roomPath: `/${game}?match=${matchId}`,
    });
  });
}

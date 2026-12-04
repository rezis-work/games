import { randomUUID } from "node:crypto";
import { type CasinoDatabase, eq, impostorStats } from "@casino/db";
import {
  type BeanColorId,
  type BeanHatId,
  type ImpostorRoomState,
  type ImpostorSettings,
  type PublicImpostorState,
  addRoomChat,
  applyClientMove,
  castMeetingVote,
  createImpostorRoom,
  fillLobbyWithBots,
  isCrewAligned,
  joinImpostorRoom,
  leaveImpostorRoom,
  performCompleteTask,
  performFixSabotage,
  performKillAction,
  performSabotage,
  performVentAction,
  projectRoomForPlayer,
  removeOneBot,
  resetToLobby,
  setPlayerColor,
  setPlayerHat,
  setPlayerVelocity,
  setPlayerWatchingCams,
  startImpostorMatch,
  tickImpostorRoom,
  triggerMeeting,
  updateLobbySettings,
} from "@casino/game-impostor/logic";
import type { LiveBetHub } from "../ws.js";

export interface ImpostorRoomSummary {
  readonly id: string;
  readonly code: string;
  readonly hostUsername: string;
  readonly phase: string;
  readonly playerCount: number;
  readonly humanCount: number;
  readonly botCount: number;
  readonly maxPlayers: number;
  readonly impostorCount: number;
  readonly canJoin: boolean;
}

export class ImpostorRoomManager {
  private readonly rooms = new Map<string, ImpostorRoomState>();
  private readonly userToRoomId = new Map<string, string>();
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickAtMs = Date.now();
  private unsubscribeWs: (() => void) | null = null;

  constructor(
    private readonly db: CasinoDatabase,
    private readonly hub: LiveBetHub,
  ) {
    this.unsubscribeWs = hub.onUserMessage((userId, msg) => {
      this.handleWsMessage(userId, msg);
    });
  }

  private ensureTickLoop(): void {
    if (this.tickTimer || this.rooms.size === 0) return;
    this.lastTickAtMs = Date.now();
    this.tickTimer = setInterval(() => {
      this.tickAll();
    }, 33); // 30 Hz butter-smooth authoritative simulation & multiplayer sync
    this.tickTimer.unref();
  }

  private stopTickLoopIfEmpty(): void {
    if (this.rooms.size === 0 && this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private tickAll(): void {
    const now = Date.now();
    const dtMs = Math.min(120, Math.max(16, now - this.lastTickAtMs));
    this.lastTickAtMs = now;

    for (const [roomId, room] of this.rooms.entries()) {
      // Prune rooms with no human activity for 25 minutes
      const hasConnectedHumans = room.players.some((p) => !p.isBot && p.connected);
      if (!hasConnectedHumans && now - room.updatedAtMs > 5 * 60_000) {
        this.deleteRoom(roomId);
        continue;
      }
      if (now - room.updatedAtMs > 25 * 60_000) {
        this.deleteRoom(roomId);
        continue;
      }

      const prevPhase = room.phase;
      tickImpostorRoom(room, dtMs, now);

      if (room.phase === "finished" && !room.statsRecorded) {
        room.statsRecorded = true;
        void this.recordMatchStats(room);
      }

      // Broadcast snapshot at 15 Hz during active play / phase change, or ~3 Hz while idle in lobby
      const shouldBroadcast =
        room.phase !== "lobby" ||
        prevPhase !== room.phase ||
        room.players.some((p) => !p.isBot && p.walking) ||
        now % 330 < 70;

      if (shouldBroadcast) {
        this.broadcastRoomState(room, now);
      }
    }
    this.stopTickLoopIfEmpty();
  }

  private async recordMatchStats(room: ImpostorRoomState): Promise<void> {
    if (!room.winner) return;
    for (const p of room.players) {
      if (p.isBot) continue;
      try {
        await this.db.insert(impostorStats).values({ userId: p.id }).onConflictDoNothing();
        const [cur] = await this.db
          .select()
          .from(impostorStats)
          .where(eq(impostorStats.userId, p.id))
          .limit(1);
        if (!cur) continue;

        const wonAsCrew = room.winner === "crewmates" && isCrewAligned(p.role);
        const wonAsImp = room.winner === "impostors" && p.role === "impostor";
        const wonAsJester = room.winner === "jester" && p.role === "jester";
        const won = wonAsCrew || wonAsImp || wonAsJester;

        await this.db
          .update(impostorStats)
          .set({
            gamesPlayed: cur.gamesPlayed + 1,
            wins: cur.wins + (won ? 1 : 0),
            crewWins: cur.crewWins + (wonAsCrew ? 1 : 0),
            impostorWins: cur.impostorWins + (wonAsImp ? 1 : 0),
            jesterWins: cur.jesterWins + (wonAsJester ? 1 : 0),
            kills: cur.kills + p.kills,
            tasksCompleted: cur.tasksCompleted + p.completedTaskIds.length,
            updatedAt: new Date(),
          })
          .where(eq(impostorStats.userId, p.id));
      } catch {
        // ignore non-fatal stats errors
      }
    }
  }

  private deleteRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    for (const p of room.players) {
      if (!p.isBot && this.userToRoomId.get(p.id) === roomId) {
        this.userToRoomId.delete(p.id);
      }
    }
    this.rooms.delete(roomId);
    this.stopTickLoopIfEmpty();
  }

  broadcastRoomState(room: ImpostorRoomState, nowMs = Date.now()): void {
    for (const p of room.players) {
      if (p.isBot || !p.connected) continue;
      if (!this.hub.isOnline(p.id)) continue;
      this.hub.sendToUser(p.id, {
        type: "au:state",
        state: projectRoomForPlayer(room, p.id, nowMs),
      });
    }
  }

  private handleWsMessage(userId: string, msg: Record<string, unknown>): void {
    const type = typeof msg.type === "string" ? msg.type : "";
    if (!type.startsWith("au:")) return;

    const roomId = typeof msg.roomId === "string" ? msg.roomId : this.userToRoomId.get(userId);
    if (!roomId) return;
    const room = this.rooms.get(roomId);
    if (!room) return;
    if (!room.players.some((p) => p.id === userId)) return;

    if (type === "au:move") {
      const vx = typeof msg.vx === "number" && Number.isFinite(msg.vx) ? msg.vx : 0;
      const vy = typeof msg.vy === "number" && Number.isFinite(msg.vy) ? msg.vy : 0;
      const x = typeof msg.x === "number" && Number.isFinite(msg.x) ? msg.x : undefined;
      const y = typeof msg.y === "number" && Number.isFinite(msg.y) ? msg.y : undefined;
      const facing = msg.facing === 1 || msg.facing === -1 ? msg.facing : undefined;
      const walking = typeof msg.walking === "boolean" ? msg.walking : undefined;
      if (x !== undefined && y !== undefined) {
        applyClientMove(room, userId, { x, y, vx, vy, facing, walking });
      } else {
        setPlayerVelocity(room, userId, vx, vy);
      }
    } else if (type === "au:chat" && typeof msg.text === "string") {
      addRoomChat(room, userId, msg.text);
      this.broadcastRoomState(room);
    } else if (type === "au:vote" && typeof msg.targetId === "string") {
      castMeetingVote(room, userId, msg.targetId);
      this.broadcastRoomState(room);
    } else if (type === "au:action") {
      try {
        this.applyAction(room, userId, msg);
        this.broadcastRoomState(room);
      } catch {
        // ignore invalid transient game action
      }
    }
  }

  applyAction(room: ImpostorRoomState, userId: string, payload: Record<string, unknown>): void {
    const action = typeof payload.action === "string" ? payload.action : "";
    switch (action) {
      case "complete_task":
        if (typeof payload.taskId === "string") {
          performCompleteTask(room, userId, payload.taskId);
        }
        break;
      case "kill":
        performKillAction(
          room,
          userId,
          typeof payload.targetId === "string" ? payload.targetId : undefined,
        );
        break;
      case "vent":
        performVentAction(
          room,
          userId,
          typeof payload.targetVentId === "string" ? payload.targetVentId : undefined,
        );
        break;
      case "sabotage":
        if (payload.kind === "lights" || payload.kind === "reactor" || payload.kind === "o2") {
          performSabotage(room, userId, payload.kind);
        }
        break;
      case "cams":
        setPlayerWatchingCams(room, userId, Boolean(payload.active));
        break;
      case "fix_sabotage":
        performFixSabotage(room, userId);
        break;
      case "report":
        triggerMeeting(room, userId, "body");
        break;
      case "emergency":
        triggerMeeting(room, userId, "emergency");
        break;
      case "vote":
        if (typeof payload.targetId === "string") {
          castMeetingVote(room, userId, payload.targetId);
        }
        break;
      case "chat":
        if (typeof payload.text === "string") {
          addRoomChat(room, userId, payload.text);
        }
        break;
    }
  }

  listPublicRooms(): ImpostorRoomSummary[] {
    const list: ImpostorRoomSummary[] = [];
    for (const r of this.rooms.values()) {
      if (!r.isPublic) continue;
      const host = r.players.find((p) => p.id === r.hostId) ?? r.players[0];
      const humanCount = r.players.filter((p) => !p.isBot && p.connected).length;
      const botCount = r.players.filter((p) => p.isBot).length;
      list.push({
        id: r.id,
        code: r.code,
        hostUsername: host?.username ?? "Host",
        phase: r.phase,
        playerCount: r.players.length,
        humanCount,
        botCount,
        maxPlayers: r.settings.maxPlayers,
        impostorCount: r.settings.impostorCount,
        canJoin: r.phase === "lobby" && humanCount < r.settings.maxPlayers,
      });
    }
    return list.sort((a, b) =>
      a.canJoin === b.canJoin ? b.humanCount - a.humanCount : a.canJoin ? -1 : 1,
    );
  }

  getRoom(idOrCode: string): ImpostorRoomState | null {
    const direct = this.rooms.get(idOrCode);
    if (direct) return direct;
    const upper = idOrCode.trim().toUpperCase();
    for (const r of this.rooms.values()) {
      if (r.code === upper) return r;
    }
    return null;
  }

  createRoom(params: {
    hostId: string;
    hostUsername: string;
    settings?: Partial<ImpostorSettings>;
    isPublic?: boolean;
    autoFillBots?: boolean;
    autoStart?: boolean;
  }): { room: ImpostorRoomState; state: PublicImpostorState } {
    // Leave any previous room cleanly
    const prevId = this.userToRoomId.get(params.hostId);
    if (prevId) {
      this.leaveRoom(prevId, params.hostId);
    }

    const id = randomUUID();
    const room = createImpostorRoom({
      id,
      hostId: params.hostId,
      hostUsername: params.hostUsername,
      settings: params.settings,
      isPublic: params.isPublic ?? true,
    });

    if (params.autoFillBots) {
      fillLobbyWithBots(room, room.settings.maxPlayers);
    }
    if (params.autoStart) {
      if (room.players.length < 4) {
        fillLobbyWithBots(room, room.settings.maxPlayers);
      }
      startImpostorMatch(room);
    }

    this.rooms.set(id, room);
    this.userToRoomId.set(params.hostId, id);
    this.ensureTickLoop();
    this.broadcastRoomState(room);
    return { room, state: projectRoomForPlayer(room, params.hostId) };
  }

  joinRoom(
    idOrCode: string,
    user: { id: string; username: string },
  ): { room: ImpostorRoomState; state: PublicImpostorState } {
    const room = this.getRoom(idOrCode);
    if (!room) throw new Error("Starship lobby not found");

    const prevId = this.userToRoomId.get(user.id);
    if (prevId && prevId !== room.id) {
      this.leaveRoom(prevId, user.id);
    }

    joinImpostorRoom(room, user);
    this.userToRoomId.set(user.id, room.id);
    this.ensureTickLoop();
    this.broadcastRoomState(room);
    return { room, state: projectRoomForPlayer(room, user.id) };
  }

  leaveRoom(roomId: string, userId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    leaveImpostorRoom(room, userId);
    if (this.userToRoomId.get(userId) === roomId) {
      this.userToRoomId.delete(userId);
    }
    const remainingHumans = room.players.filter((p) => !p.isBot && p.connected);
    if (remainingHumans.length === 0) {
      this.deleteRoom(roomId);
    } else {
      this.broadcastRoomState(room);
    }
  }

  updateSettings(
    roomId: string,
    userId: string,
    patch: Partial<ImpostorSettings>,
  ): PublicImpostorState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("Lobby not found");
    if (room.hostId !== userId) throw new Error("Only the host can change lobby rules");
    updateLobbySettings(room, patch);
    this.broadcastRoomState(room);
    return projectRoomForPlayer(room, userId);
  }

  changeColor(roomId: string, userId: string, color: BeanColorId): PublicImpostorState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("Lobby not found");
    setPlayerColor(room, userId, color);
    this.broadcastRoomState(room);
    return projectRoomForPlayer(room, userId);
  }

  changeHat(roomId: string, userId: string, hat: BeanHatId): PublicImpostorState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("Lobby not found");
    setPlayerHat(room, userId, hat);
    this.broadcastRoomState(room);
    return projectRoomForPlayer(room, userId);
  }

  manageBots(
    roomId: string,
    userId: string,
    mode: "fill" | "add" | "remove" | "clear",
  ): PublicImpostorState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("Lobby not found");
    if (room.hostId !== userId) throw new Error("Only the host can manage NPC Bots");

    if (mode === "fill") {
      fillLobbyWithBots(room, room.settings.maxPlayers);
    } else if (mode === "add") {
      fillLobbyWithBots(room, Math.min(room.settings.maxPlayers, room.players.length + 1));
    } else if (mode === "remove") {
      removeOneBot(room);
    } else if (mode === "clear") {
      while (removeOneBot(room)) {
        // remove all bots
      }
    }
    this.broadcastRoomState(room);
    return projectRoomForPlayer(room, userId);
  }

  startMatch(roomId: string, userId: string): PublicImpostorState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("Lobby not found");
    if (room.hostId !== userId) throw new Error("Only the host can start the match");
    startImpostorMatch(room);
    this.broadcastRoomState(room);
    return projectRoomForPlayer(room, userId);
  }

  rematch(roomId: string, userId: string): PublicImpostorState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error("Lobby not found");
    if (room.hostId !== userId) throw new Error("Only the host can return to lobby");
    resetToLobby(room);
    this.broadcastRoomState(room);
    return projectRoomForPlayer(room, userId);
  }

  destroy(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.unsubscribeWs?.();
    this.unsubscribeWs = null;
    this.rooms.clear();
    this.userToRoomId.clear();
  }
}

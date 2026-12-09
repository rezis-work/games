import { type CasinoDatabase, and, eq, gt, sessions } from "@casino/db";
import type { MinorUnits } from "@casino/game-sdk";
import type { WebSocket } from "@fastify/websocket";
import type { FastifyInstance } from "fastify";
import { hashSessionToken } from "./security.js";

export interface LiveBetEvent {
  readonly roundId: string;
  readonly username: string;
  readonly gameSlug: string;
  readonly wager: MinorUnits;
  readonly payout: MinorUnits;
  readonly multiplier: number;
  readonly status: string;
  readonly createdAt: string;
}

export type UserWsMessageHandler = (userId: string, msg: Record<string, unknown>) => void;

export class LiveBetHub {
  private readonly clients = new Set<WebSocket>();
  private readonly userSockets = new Map<string, Set<WebSocket>>();
  private readonly socketToUser = new Map<WebSocket, string>();
  private readonly messageHandlers = new Set<UserWsMessageHandler>();
  private readonly recent: LiveBetEvent[] = [];
  private readonly maxBuffer = 25;

  onUserMessage(handler: UserWsMessageHandler): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  addClient(socket: WebSocket, db?: CasinoDatabase): void {
    this.clients.add(socket);
    socket.send(JSON.stringify({ type: "snapshot", bets: this.recent }));

    socket.on("message", (raw: Buffer | string) => {
      if (!db) return;
      try {
        const msg = JSON.parse(String(raw)) as Record<string, unknown>;
        if (msg.type === "auth" && typeof msg.token === "string" && msg.token.length > 0) {
          void this.authenticateSocket(socket, msg.token, db);
          return;
        }
        const authedUserId = this.socketToUser.get(socket);
        if (authedUserId && this.messageHandlers.size > 0) {
          for (const handler of this.messageHandlers) {
            handler(authedUserId, msg);
          }
        }
      } catch {
        // ignore invalid frames
      }
    });

    const cleanup = () => {
      this.clients.delete(socket);
      const userId = this.socketToUser.get(socket);
      if (userId) {
        this.socketToUser.delete(socket);
        const set = this.userSockets.get(userId);
        if (set) {
          set.delete(socket);
          if (set.size === 0) {
            this.userSockets.delete(userId);
            this.broadcastPresence(userId, false);
          }
        }
      }
    };

    socket.on("close", cleanup);
    socket.on("error", cleanup);
  }

  private async authenticateSocket(
    socket: WebSocket,
    token: string,
    db: CasinoDatabase,
  ): Promise<void> {
    const tokenHash = hashSessionToken(token);
    const [session] = await db
      .select({ userId: sessions.userId })
      .from(sessions)
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
      .limit(1);

    if (!session || socket.readyState !== 1) return;

    const prevUserId = this.socketToUser.get(socket);
    if (prevUserId && prevUserId !== session.userId) {
      this.userSockets.get(prevUserId)?.delete(socket);
    }

    this.socketToUser.set(socket, session.userId);
    let set = this.userSockets.get(session.userId);
    const wasOffline = !set || set.size === 0;
    if (!set) {
      set = new Set<WebSocket>();
      this.userSockets.set(session.userId, set);
    }
    set.add(socket);

    socket.send(
      JSON.stringify({
        type: "auth:ok",
        userId: session.userId,
        onlineUserIds: this.getOnlineUserIds(),
      }),
    );

    if (wasOffline) {
      this.broadcastPresence(session.userId, true);
    }
  }

  private broadcastPresence(userId: string, online: boolean): void {
    const payload = JSON.stringify({ type: "presence:update", userId, online });
    for (const set of this.userSockets.values()) {
      for (const client of set) {
        if (client.readyState === 1) {
          client.send(payload);
        }
      }
    }
  }

  isOnline(userId: string): boolean {
    const set = this.userSockets.get(userId);
    return set !== undefined && set.size > 0;
  }

  getOnlineUserIds(): string[] {
    return Array.from(this.userSockets.keys());
  }

  sendToUser(userId: string, event: Record<string, unknown>): void {
    const set = this.userSockets.get(userId);
    if (!set || set.size === 0) return;
    const payload = JSON.stringify(event);
    for (const client of set) {
      if (client.readyState === 1) {
        client.send(payload);
      }
    }
  }

  sendToUsers(userIds: readonly string[], event: Record<string, unknown>): void {
    const unique = new Set(userIds);
    for (const uid of unique) {
      this.sendToUser(uid, event);
    }
  }

  broadcastAll(event: Record<string, unknown>): void {
    const payload = JSON.stringify(event);
    for (const client of this.clients) {
      if (client.readyState === 1) {
        client.send(payload);
      }
    }
  }

  publishBet(event: LiveBetEvent): void {
    this.recent.unshift(event);
    if (this.recent.length > this.maxBuffer) {
      this.recent.pop();
    }
    const payload = JSON.stringify({ type: "bet", data: event });
    for (const client of this.clients) {
      if (client.readyState === 1) {
        client.send(payload);
      }
    }
  }

  getRecent(): readonly LiveBetEvent[] {
    return this.recent;
  }

  seedRecent(events: readonly LiveBetEvent[]): void {
    this.recent.length = 0;
    this.recent.push(...events.slice(0, this.maxBuffer));
  }

  /** Gracefully disconnect all active WebSocket clients during server shutdown */
  closeAll(): void {
    for (const client of this.clients) {
      try {
        client.close(1001, "Server shutting down");
      } catch {
        // ignore already closed sockets
      }
    }
    this.clients.clear();
    this.userSockets.clear();
    this.socketToUser.clear();
  }
}

export function registerWebSocketRoutes(
  app: FastifyInstance,
  hub: LiveBetHub,
  db?: CasinoDatabase,
): void {
  app.get("/ws", { websocket: true }, (socket) => {
    hub.addClient(socket, db);
  });
}

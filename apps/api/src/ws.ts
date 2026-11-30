import type { MinorUnits } from "@casino/game-sdk";
import type { WebSocket } from "@fastify/websocket";
import type { FastifyInstance } from "fastify";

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

export class LiveBetHub {
  private readonly clients = new Set<WebSocket>();
  private readonly recent: LiveBetEvent[] = [];
  private readonly maxBuffer = 25;

  addClient(socket: WebSocket): void {
    this.clients.add(socket);
    socket.send(JSON.stringify({ type: "snapshot", bets: this.recent }));
    socket.on("close", () => {
      this.clients.delete(socket);
    });
    socket.on("error", () => {
      this.clients.delete(socket);
    });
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
  }
}

export function registerWebSocketRoutes(app: FastifyInstance, hub: LiveBetHub): void {
  app.get("/ws", { websocket: true }, (socket) => {
    hub.addClient(socket);
  });
}

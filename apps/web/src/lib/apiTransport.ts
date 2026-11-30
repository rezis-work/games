import type { FairnessState, GameTransport, MinorUnits, RoundOutcome } from "@casino/game-sdk";

export interface AuthUser {
  readonly id: string;
  readonly username: string;
  readonly email: string | null;
  readonly isGuest: boolean;
}

export interface LiveBetRecord {
  readonly roundId: string;
  readonly username: string;
  readonly gameSlug: string;
  readonly wager: MinorUnits;
  readonly payout: MinorUnits;
  readonly multiplier: number;
  readonly status: string;
  readonly createdAt: string;
}

export interface LedgerTransaction {
  readonly id: string;
  readonly type: string;
  readonly amount: MinorUnits;
  readonly balanceAfter: MinorUnits;
  readonly roundId: string | null;
  readonly createdAt: string;
}

export interface RevealedSeedRecord {
  readonly id: string;
  readonly serverSeed: string;
  readonly serverSeedHash: string;
  readonly clientSeed: string;
  readonly totalNonces: number;
  readonly revealedAt: string | null;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(path, {
    credentials: "include",
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

export class ApiCasinoTransport implements GameTransport {
  private readonly onBalanceChange?: (balance: MinorUnits) => void;
  private readonly onUnauthorized?: () => void;

  constructor(callbacks?: {
    onBalanceChange?: (balance: MinorUnits) => void;
    onUnauthorized?: () => void;
  }) {
    this.onBalanceChange = callbacks?.onBalanceChange;
    this.onUnauthorized = callbacks?.onUnauthorized;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    try {
      return await apiFetch<T>(path, init);
    } catch (err) {
      if (err instanceof Error && err.message.toLowerCase().includes("authentication")) {
        this.onUnauthorized?.();
      }
      throw err;
    }
  }

  async getBalance(): Promise<MinorUnits> {
    const res = await this.request<{ balance: MinorUnits }>("/api/wallet");
    this.onBalanceChange?.(res.balance);
    return res.balance;
  }

  async refillFaucet(): Promise<MinorUnits> {
    const res = await this.request<{ balance: MinorUnits }>("/api/wallet/faucet", {
      method: "POST",
      body: JSON.stringify({}),
    });
    this.onBalanceChange?.(res.balance);
    return res.balance;
  }

  async placeBet<TConfig, TState>(
    slug: string,
    wager: MinorUnits,
    config: TConfig,
  ): Promise<RoundOutcome<TState>> {
    const idempotencyKey =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const res = await this.request<{ round: RoundOutcome<TState>; balance: MinorUnits }>(
      `/api/games/${slug}/bet`,
      {
        method: "POST",
        body: JSON.stringify({ wager, config, idempotencyKey }),
      },
    );
    this.onBalanceChange?.(res.balance);
    return res.round;
  }

  async sendAction<TAction, TState>(
    slug: string,
    roundId: string,
    action: TAction,
  ): Promise<RoundOutcome<TState>> {
    const res = await this.request<{ round: RoundOutcome<TState>; balance: MinorUnits }>(
      `/api/games/${slug}/action`,
      {
        method: "POST",
        body: JSON.stringify({ roundId, action }),
      },
    );
    this.onBalanceChange?.(res.balance);
    return res.round;
  }

  async getActiveRound<TState>(slug: string): Promise<RoundOutcome<TState> | null> {
    try {
      const res = await apiFetch<{ activeRound: RoundOutcome<TState> | null }>(
        `/api/games/${slug}/active`,
      );
      return res.activeRound;
    } catch {
      return null;
    }
  }

  async getFairnessState(): Promise<FairnessState> {
    const res = await this.request<{ active: FairnessState | null }>("/api/fairness/seeds");
    if (!res.active) {
      throw new Error("No active fairness seed found");
    }
    return res.active;
  }

  async rotateSeeds(nextClientSeed?: string): Promise<{
    previousServerSeed: string;
    previousServerSeedHash: string;
    next: FairnessState;
  }> {
    return this.request("/api/fairness/rotate", {
      method: "POST",
      body: JSON.stringify(nextClientSeed ? { nextClientSeed } : {}),
    });
  }

  async setClientSeed(clientSeed: string): Promise<FairnessState> {
    return this.request("/api/fairness/client-seed", {
      method: "POST",
      body: JSON.stringify({ clientSeed }),
    });
  }
}

export const casinoApi = {
  getMe: () => apiFetch<{ user: AuthUser; balance: MinorUnits }>("/api/auth/me"),
  loginGuest: () =>
    apiFetch<{ user: AuthUser; balance: MinorUnits }>("/api/auth/guest", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  register: (payload: { username: string; email: string; password: string }) =>
    apiFetch<{ user: AuthUser; balance: MinorUnits }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload: { identifier: string; password: string }) =>
    apiFetch<{ user: AuthUser; balance: MinorUnits }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  logout: () =>
    apiFetch<{ ok: boolean }>("/api/auth/logout", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  faucet: () =>
    apiFetch<{ balance: MinorUnits; granted: MinorUnits }>("/api/wallet/faucet", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  getTransactions: (limit = 50) =>
    apiFetch<{ transactions: LedgerTransaction[] }>(`/api/wallet/transactions?limit=${limit}`),
  getHistory: (limit = 40) =>
    apiFetch<{ rounds: RoundOutcome[] }>(`/api/games/history?limit=${limit}`),
  getRecentBets: () => apiFetch<{ bets: LiveBetRecord[] }>("/api/games/recent"),
  getSeeds: () =>
    apiFetch<{ active: FairnessState | null; revealed: RevealedSeedRecord[] }>(
      "/api/fairness/seeds",
    ),
  rotateSeeds: (nextClientSeed?: string) =>
    apiFetch<{
      previousServerSeed: string;
      previousServerSeedHash: string;
      next: FairnessState;
    }>("/api/fairness/rotate", {
      method: "POST",
      body: JSON.stringify(nextClientSeed ? { nextClientSeed } : {}),
    }),
  setClientSeed: (clientSeed: string) =>
    apiFetch<FairnessState>("/api/fairness/client-seed", {
      method: "POST",
      body: JSON.stringify({ clientSeed }),
    }),
  verifyRound: (payload: {
    gameSlug: string;
    serverSeed: string;
    serverSeedHash?: string;
    clientSeed: string;
    nonce: number;
    wager: number;
    config: unknown;
  }) =>
    apiFetch<{
      verified: boolean;
      computedServerSeedHash: string;
      gameSlug: string;
      result?: unknown;
      initialState?: unknown;
    }>("/api/fairness/verify", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

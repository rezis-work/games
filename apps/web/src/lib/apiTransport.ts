import type {
  BackgammonBoardState,
  BackgammonBotProfile,
  BackgammonMove,
  BackgammonWinType,
} from "@casino/game-backgammon/logic";
import type {
  BilliardsAction,
  BilliardsBotProfile,
  BilliardsGameState,
  BilliardsSeat,
} from "@casino/game-billiards/logic";
import type { BilliardsVariant } from "@casino/game-billiards/physics";
import type {
  BuraAction,
  BuraBotProfile,
  BuraPlayerView,
  BuraTargetScore,
} from "@casino/game-bura/logic";
import type {
  CheckersBotDifficulty,
  CheckersColor,
  Coord as CheckersCoord,
  CheckersGameState,
  CheckersMode,
  CheckersRankTier,
  CheckersRuleSet,
  CheckersStepMove,
  CheckersTimeControl,
} from "@casino/game-checkers/logic";
import type {
  ChessBoardState,
  ChessBotProfile,
  ChessMove,
  ChessPromotionPiece,
  ChessWinReason,
} from "@casino/game-chess/logic";
import type {
  DominoAction,
  DominoBotProfile,
  DominoPlayerView,
  DominoTargetScore,
  DominoVariant,
} from "@casino/game-domino/logic";
import type {
  DurakAction,
  DurakBotProfile,
  DurakPlayerView,
  DurakVariant,
} from "@casino/game-durak/logic";
import type {
  FeudAction,
  FeudBotProfile,
  FeudMode,
  FeudPublicState,
  FeudTeam,
} from "@casino/game-family-feud/logic";
import type {
  BeanColorId,
  BeanHatId,
  ImpostorSettings,
  PublicImpostorState,
} from "@casino/game-impostor/logic";
import type {
  JokerBotProfile,
  JokerDoublePassBonus,
  JokerPlayMode,
  JokerPlayerView,
  JokerSeat,
  JokerSuit,
  JokerTeamMode,
  JokerVariant,
  KhishtiMode,
} from "@casino/game-joker/logic";
import type { FairnessState, GameTransport, MinorUnits, RoundOutcome } from "@casino/game-sdk";
import type {
  PublicWordBattleState,
  BotDifficulty as WordBattleBotDifficulty,
  HintType as WordBattleHintType,
  WordBattleMode,
  RankTier as WordBattleRankTier,
  RevealedHint as WordBattleRevealedHint,
  TeamSide as WordBattleTeamSide,
  TileStatus as WordBattleTileStatus,
} from "@casino/game-word-battle/logic";
import type {
  WordBattleCategory,
  WordBattleDifficulty,
  WordBattleLang,
} from "@casino/game-word-battle/words";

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

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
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
    throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status);
  }
  return data;
}

export interface RoundBalanceUpdate {
  readonly roundId: string;
  readonly status: RoundOutcome["status"];
  readonly payout: MinorUnits;
  readonly balance: MinorUnits;
}

export class ApiCasinoTransport implements GameTransport {
  private readonly onBalanceChange?: (balance: MinorUnits) => void;
  private readonly onRoundBalance?: (update: RoundBalanceUpdate) => void;
  private readonly onUnauthorized?: () => void;

  constructor(callbacks?: {
    onBalanceChange?: (balance: MinorUnits) => void;
    onRoundBalance?: (update: RoundBalanceUpdate) => void;
    onUnauthorized?: () => void;
  }) {
    this.onBalanceChange = callbacks?.onBalanceChange;
    this.onRoundBalance = callbacks?.onRoundBalance;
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
    if (this.onRoundBalance) {
      this.onRoundBalance({
        roundId: res.round.roundId,
        status: res.round.status,
        payout: res.round.payout,
        balance: res.balance,
      });
    } else {
      this.onBalanceChange?.(res.balance);
    }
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
    if (this.onRoundBalance) {
      this.onRoundBalance({
        roundId: res.round.roundId,
        status: res.round.status,
        payout: res.round.payout,
        balance: res.balance,
      });
    } else {
      this.onBalanceChange?.(res.balance);
    }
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

export interface SearchPlayerProfile {
  readonly userId: string;
  readonly username: string;
  readonly online: boolean;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly relation: "none" | "friends" | "incoming" | "outgoing";
  readonly friendshipId: string | null;
}

export interface BackgammonPlayerView {
  readonly id: string;
  readonly username: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly online: boolean;
}

export interface BackgammonMatchView {
  readonly id: string;
  readonly status: "invited" | "negotiating" | "playing" | "finished" | "declined" | "closed";
  readonly isBotMatch?: boolean;
  readonly botProfile?: BackgammonBotProfile | null;
  readonly wager: MinorUnits;
  readonly proposedByUserId: string;
  readonly white: BackgammonPlayerView;
  readonly black: BackgammonPlayerView;
  readonly whiteReady: boolean;
  readonly blackReady: boolean;
  readonly whiteRematch: boolean;
  readonly blackRematch: boolean;
  readonly whiteScore: number;
  readonly blackScore: number;
  readonly gamesPlayed: number;
  readonly boardState: BackgammonBoardState | null;
  readonly legalMoves: readonly BackgammonMove[];
  readonly pipCounts: { readonly white: number; readonly black: number } | null;
  readonly winnerUserId: string | null;
  readonly winType: BackgammonWinType | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface BackgammonLeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly gamesPlayed: number;
  readonly winRate: number;
  readonly winStreak: number;
  readonly bestStreak: number;
  readonly netProfit: MinorUnits;
  readonly totalWagered: MinorUnits;
  readonly online: boolean;
}

export const casinoApi = {
  getMe: () =>
    apiFetch<{ user: AuthUser; balance: MinorUnits; wsToken?: string | null }>("/api/auth/me"),
  loginGuest: () =>
    apiFetch<{ user: AuthUser; balance: MinorUnits; token?: string }>("/api/auth/guest", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  register: (payload: { username: string; email: string; password: string }) =>
    apiFetch<{ user: AuthUser; balance: MinorUnits; token?: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload: { identifier: string; password: string }) =>
    apiFetch<{ user: AuthUser; balance: MinorUnits; token?: string }>("/api/auth/login", {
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

export const friendsApi = {
  list: () =>
    apiFetch<{
      friends: FriendProfile[];
      incoming: FriendProfile[];
      outgoing: FriendProfile[];
    }>("/api/friends"),
  search: (q: string) =>
    apiFetch<{ players: SearchPlayerProfile[] }>(`/api/friends/search?q=${encodeURIComponent(q)}`),
  sendRequest: (username: string) =>
    apiFetch<{ autoAccepted: boolean }>("/api/friends/request", {
      method: "POST",
      body: JSON.stringify({ username }),
    }),
  accept: (friendshipId: string) =>
    apiFetch<{ ok?: boolean }>(`/api/friends/${friendshipId}/accept`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  decline: (friendshipId: string) =>
    apiFetch<{ ok: boolean }>(`/api/friends/${friendshipId}/decline`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  remove: (friendshipId: string) =>
    apiFetch<{ ok: boolean }>(`/api/friends/${friendshipId}`, {
      method: "DELETE",
    }),
};

export const backgammonApi = {
  listMatches: () => apiFetch<{ matches: BackgammonMatchView[] }>("/api/backgammon/matches"),
  getMatch: (id: string) =>
    apiFetch<{ match: BackgammonMatchView }>(`/api/backgammon/matches/${id}`),
  challenge: (friendUserId: string, wager = 5000) =>
    apiFetch<{ match: BackgammonMatchView }>("/api/backgammon/matches", {
      method: "POST",
      body: JSON.stringify({ friendUserId, wager }),
    }),
  createBotMatch: (botProfile: BackgammonBotProfile | "random" = "random") =>
    apiFetch<{ match: BackgammonMatchView }>("/api/backgammon/matches/bot", {
      method: "POST",
      body: JSON.stringify({ botProfile }),
    }),
  accept: (id: string) =>
    apiFetch<{ match: BackgammonMatchView }>(`/api/backgammon/matches/${id}/accept`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  decline: (id: string) =>
    apiFetch<{ match: BackgammonMatchView }>(`/api/backgammon/matches/${id}/decline`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  setStake: (id: string, wager: MinorUnits) =>
    apiFetch<{ match: BackgammonMatchView }>(`/api/backgammon/matches/${id}/stake`, {
      method: "POST",
      body: JSON.stringify({ wager }),
    }),
  setReady: (id: string, ready: boolean) =>
    apiFetch<{ match: BackgammonMatchView; balance?: MinorUnits }>(
      `/api/backgammon/matches/${id}/ready`,
      {
        method: "POST",
        body: JSON.stringify({ ready }),
      },
    ),
  roll: (id: string) =>
    apiFetch<{ match: BackgammonMatchView }>(`/api/backgammon/matches/${id}/roll`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  move: (id: string, move: Pick<BackgammonMove, "from" | "to" | "die">) =>
    apiFetch<{ match: BackgammonMatchView; balance?: MinorUnits }>(
      `/api/backgammon/matches/${id}/move`,
      {
        method: "POST",
        body: JSON.stringify(move),
      },
    ),
  commitTurn: (id: string, moves: readonly Pick<BackgammonMove, "from" | "to" | "die">[]) =>
    apiFetch<{ match: BackgammonMatchView; balance?: MinorUnits }>(
      `/api/backgammon/matches/${id}/turn`,
      {
        method: "POST",
        body: JSON.stringify({ moves }),
      },
    ),
  preview: (
    id: string,
    payload: {
      baseSeq: number;
      action: "move" | "undo" | "clear";
      moves: readonly Pick<BackgammonMove, "from" | "to" | "die">[];
      undoneMove?: Pick<BackgammonMove, "from" | "to" | "die">;
    },
  ) =>
    apiFetch<{ ok: boolean }>(`/api/backgammon/matches/${id}/preview`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  forfeit: (id: string) =>
    apiFetch<{ match: BackgammonMatchView }>(`/api/backgammon/matches/${id}/forfeit`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  rematch: (id: string) =>
    apiFetch<{ match: BackgammonMatchView }>(`/api/backgammon/matches/${id}/rematch`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  finish: (id: string) =>
    apiFetch<{ match: BackgammonMatchView }>(`/api/backgammon/matches/${id}/finish`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  leaderboard: () =>
    apiFetch<{ leaderboard: BackgammonLeaderboardEntry[] }>("/api/backgammon/leaderboard"),
};

export interface DurakMatchSeatInfo {
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly online: boolean;
  readonly ready: boolean;
  readonly rematch: boolean;
  readonly score: number;
}

export interface DurakMatchView {
  readonly id: string;
  readonly status:
    | "pending_invite"
    | "negotiating"
    | "playing"
    | "game_over"
    | "finished"
    | "declined"
    | "cancelled";
  readonly variant: DurakVariant;
  readonly isBotMatch?: boolean;
  readonly botProfile?: DurakBotProfile | null;
  readonly wager: MinorUnits;
  readonly proposedByUserId: string;
  readonly p1: DurakMatchSeatInfo;
  readonly p2: DurakMatchSeatInfo;
  readonly draws: number;
  readonly gamesPlayed: number;
  readonly view: DurakPlayerView | null;
  readonly winnerUserId: string | null;
  readonly winReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
}

export interface DurakLeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly gamesPlayed: number;
  readonly winRate: number;
  readonly winStreak: number;
  readonly bestStreak: number;
  readonly netProfit: MinorUnits;
  readonly totalWagered: MinorUnits;
  readonly online: boolean;
}

export const durakApi = {
  listMatches: () => apiFetch<{ matches: DurakMatchView[] }>("/api/durak/matches"),
  getMatch: (id: string) => apiFetch<{ match: DurakMatchView }>(`/api/durak/matches/${id}`),
  challenge: (friendUserId: string, wager = 5000, variant: DurakVariant = "podkidnoy") =>
    apiFetch<{ match: DurakMatchView }>("/api/durak/matches", {
      method: "POST",
      body: JSON.stringify({ friendUserId, wager, variant }),
    }),
  createBotMatch: (
    botProfile: DurakBotProfile | "random" = "random",
    variant: DurakVariant = "podkidnoy",
  ) =>
    apiFetch<{ match: DurakMatchView }>("/api/durak/matches/bot", {
      method: "POST",
      body: JSON.stringify({ botProfile, variant }),
    }),
  accept: (id: string) =>
    apiFetch<{ match: DurakMatchView }>(`/api/durak/matches/${id}/accept`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  decline: (id: string) =>
    apiFetch<{ match: DurakMatchView }>(`/api/durak/matches/${id}/decline`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  setConfig: (id: string, payload: { wager?: MinorUnits; variant?: DurakVariant }) =>
    apiFetch<{ match: DurakMatchView }>(`/api/durak/matches/${id}/stake`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  ready: (id: string) =>
    apiFetch<{ match: DurakMatchView }>(`/api/durak/matches/${id}/ready`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  action: (id: string, action: DurakAction) =>
    apiFetch<{ match: DurakMatchView }>(`/api/durak/matches/${id}/action`, {
      method: "POST",
      body: JSON.stringify(action),
    }),
  forfeit: (id: string) =>
    apiFetch<{ match: DurakMatchView }>(`/api/durak/matches/${id}/forfeit`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  rematch: (id: string) =>
    apiFetch<{ match: DurakMatchView }>(`/api/durak/matches/${id}/rematch`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  finish: (id: string) =>
    apiFetch<{ match: DurakMatchView }>(`/api/durak/matches/${id}/finish`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  leaderboard: () => apiFetch<{ leaderboard: DurakLeaderboardEntry[] }>("/api/durak/leaderboard"),
};

export interface MatchChatMessage {
  readonly id: string;
  readonly gameSlug: "backgammon" | "billiards" | "bura" | "chess" | "domino" | "durak" | "joker";
  readonly matchId: string;
  readonly senderUserId: string;
  readonly senderUsername: string;
  readonly body: string;
  readonly createdAt: string;
}

export const matchChatApi = {
  list: (
    game:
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
  ) => apiFetch<{ messages: MatchChatMessage[] }>(`/api/matches/${game}/${matchId}/chat`),
  send: (
    game:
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
    body: string,
  ) =>
    apiFetch<{ message: MatchChatMessage }>(`/api/matches/${game}/${matchId}/chat`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),
};

export interface ChessPlayerView {
  readonly id: string;
  readonly username: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly online: boolean;
}

export interface ChessMatchView {
  readonly id: string;
  readonly status: "invited" | "negotiating" | "playing" | "finished" | "declined" | "closed";
  readonly isBotMatch?: boolean;
  readonly botProfile?: ChessBotProfile | null;
  readonly wager: MinorUnits;
  readonly proposedByUserId: string;
  readonly white: ChessPlayerView;
  readonly black: ChessPlayerView;
  readonly whiteReady: boolean;
  readonly blackReady: boolean;
  readonly whiteRematch: boolean;
  readonly blackRematch: boolean;
  readonly whiteScore: number;
  readonly blackScore: number;
  readonly draws: number;
  readonly gamesPlayed: number;
  readonly boardState: ChessBoardState | null;
  readonly legalMoves: readonly ChessMove[];
  readonly material: { readonly white: number; readonly black: number } | null;
  readonly winnerUserId: string | null;
  readonly winReason: ChessWinReason | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ChessLeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly gamesPlayed: number;
  readonly winRate: number;
  readonly winStreak: number;
  readonly bestStreak: number;
  readonly netProfit: MinorUnits;
  readonly totalWagered: MinorUnits;
  readonly online: boolean;
}

export const chessApi = {
  listMatches: () => apiFetch<{ matches: ChessMatchView[] }>("/api/chess/matches"),
  getMatch: (id: string) => apiFetch<{ match: ChessMatchView }>(`/api/chess/matches/${id}`),
  createBotMatch: (
    botProfile: ChessBotProfile | "random" = "random",
    playAs: "white" | "black" | "random" = "white",
  ) =>
    apiFetch<{ match: ChessMatchView }>("/api/chess/matches/bot", {
      method: "POST",
      body: JSON.stringify({ botProfile, playAs }),
    }),
  challenge: (friendUserId: string, wager = 5000) =>
    apiFetch<{ match: ChessMatchView }>("/api/chess/matches", {
      method: "POST",
      body: JSON.stringify({ friendUserId, wager }),
    }),
  accept: (id: string) =>
    apiFetch<{ match: ChessMatchView }>(`/api/chess/matches/${id}/accept`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  decline: (id: string) =>
    apiFetch<{ match: ChessMatchView }>(`/api/chess/matches/${id}/decline`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  setStake: (id: string, wager: MinorUnits) =>
    apiFetch<{ match: ChessMatchView }>(`/api/chess/matches/${id}/stake`, {
      method: "POST",
      body: JSON.stringify({ wager }),
    }),
  setReady: (id: string, ready: boolean) =>
    apiFetch<{ match: ChessMatchView; balance?: MinorUnits }>(`/api/chess/matches/${id}/ready`, {
      method: "POST",
      body: JSON.stringify({ ready }),
    }),
  move: (id: string, move: { from: number; to: number; promotion?: ChessPromotionPiece }) =>
    apiFetch<{ match: ChessMatchView }>(`/api/chess/matches/${id}/move`, {
      method: "POST",
      body: JSON.stringify(move),
    }),
  forfeit: (id: string) =>
    apiFetch<{ match: ChessMatchView }>(`/api/chess/matches/${id}/forfeit`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  rematch: (id: string) =>
    apiFetch<{ match: ChessMatchView }>(`/api/chess/matches/${id}/rematch`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  finish: (id: string) =>
    apiFetch<{ match: ChessMatchView }>(`/api/chess/matches/${id}/finish`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  leaderboard: () => apiFetch<{ leaderboard: ChessLeaderboardEntry[] }>("/api/chess/leaderboard"),
};

export interface JokerMatchSeatInfo {
  readonly seat: JokerSeat;
  readonly type: "human" | "bot" | "invited" | "open";
  readonly botProfile: JokerBotProfile | null;
  readonly userId: string | null;
  readonly username: string;
  readonly elo: number;
  readonly online: boolean;
  readonly ready: boolean;
  readonly rematch: boolean;
  readonly seriesWins: number;
}

export interface JokerMatchView {
  readonly id: string;
  readonly hostUserId: string;
  readonly status: "lobby" | "playing" | "game_over" | "finished" | "cancelled";
  readonly variant: JokerVariant;
  readonly teamMode: JokerTeamMode;
  readonly doublePassBonus: JokerDoublePassBonus;
  readonly khishtiMode: KhishtiMode;
  readonly wager: MinorUnits;
  readonly escrowPot: MinorUnits;
  readonly isPracticeMode: boolean;
  readonly proposedByUserId: string;
  readonly seats: [JokerMatchSeatInfo, JokerMatchSeatInfo, JokerMatchSeatInfo, JokerMatchSeatInfo];
  readonly mySeat: JokerSeat | null;
  readonly gamesPlayed: number;
  readonly view: JokerPlayerView | null;
  readonly winnerSeat: number | null;
  readonly winnerUserId: string | null;
  readonly winReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
}

export interface JokerLeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly gamesPlayed: number;
  readonly premiumsEarned: number;
  readonly highestScore: number;
  readonly winRate: number;
  readonly winStreak: number;
  readonly bestStreak: number;
  readonly netProfit: MinorUnits;
  readonly totalWagered: MinorUnits;
  readonly online: boolean;
}

export const jokerApi = {
  listMatches: () => apiFetch<{ matches: JokerMatchView[] }>("/api/joker/matches"),
  getMatch: (id: string) => apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}`),
  create: (payload: {
    friendUserIds?: string[];
    fillBots?: boolean;
    botProfile?: JokerBotProfile | "random";
    botProfiles?: Array<JokerBotProfile | "random">;
    wager?: MinorUnits;
    variant?: JokerVariant;
    teamMode?: JokerTeamMode;
    doublePassBonus?: JokerDoublePassBonus;
    khishtiMode?: KhishtiMode;
  }) =>
    apiFetch<{ match: JokerMatchView }>("/api/joker/matches", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  invite: (id: string, friendUserId: string, seatIndex?: number) =>
    apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}/invite`, {
      method: "POST",
      body: JSON.stringify({ friendUserId, seatIndex }),
    }),
  join: (id: string) =>
    apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}/join`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  decline: (id: string) =>
    apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}/decline`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  bot: (
    id: string,
    action: "add" | "remove" | "fill" | "set_profile",
    seatIndex?: number,
    profile?: JokerBotProfile | "random",
  ) =>
    apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}/bot`, {
      method: "POST",
      body: JSON.stringify({ action, seatIndex, profile }),
    }),
  setConfig: (
    id: string,
    payload: {
      wager?: MinorUnits;
      variant?: JokerVariant;
      teamMode?: JokerTeamMode;
      doublePassBonus?: JokerDoublePassBonus;
      khishtiMode?: KhishtiMode;
    },
  ) =>
    apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}/config`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  ready: (id: string) =>
    apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}/ready`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  callTrump: (id: string, trumpSuit: JokerSuit | null) =>
    apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}/trump`, {
      method: "POST",
      body: JSON.stringify({ trumpSuit }),
    }),
  bid: (id: string, bid: number) =>
    apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}/bid`, {
      method: "POST",
      body: JSON.stringify({ bid }),
    }),
  play: (
    id: string,
    payload: { cardId: string; jokerMode?: JokerPlayMode; declaredSuit?: JokerSuit },
  ) =>
    apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}/play`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  forfeit: (id: string) =>
    apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}/forfeit`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  rematch: (id: string) =>
    apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}/rematch`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  finish: (id: string) =>
    apiFetch<{ match: JokerMatchView }>(`/api/joker/matches/${id}/finish`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  leaderboard: () => apiFetch<{ leaderboard: JokerLeaderboardEntry[] }>("/api/joker/leaderboard"),
};

export interface BuraMatchSeatInfo {
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly online: boolean;
  readonly ready: boolean;
  readonly rematch: boolean;
  readonly score: number;
}

export interface BuraMatchView {
  readonly id: string;
  readonly status:
    | "pending_invite"
    | "negotiating"
    | "playing"
    | "game_over"
    | "finished"
    | "declined"
    | "cancelled";
  readonly targetScore: BuraTargetScore;
  readonly isBotMatch: boolean;
  readonly botProfile: BuraBotProfile | null;
  readonly wager: MinorUnits;
  readonly proposedByUserId: string;
  readonly p1: BuraMatchSeatInfo;
  readonly p2: BuraMatchSeatInfo;
  readonly gamesPlayed: number;
  readonly view: BuraPlayerView | null;
  readonly winnerUserId: string | null;
  readonly winReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
}

export interface BuraLeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly gamesPlayed: number;
  readonly burasHit: number;
  readonly winRate: number;
  readonly winStreak: number;
  readonly bestStreak: number;
  readonly netProfit: MinorUnits;
  readonly totalWagered: MinorUnits;
  readonly online: boolean;
}

export const buraApi = {
  listMatches: () => apiFetch<{ matches: BuraMatchView[] }>("/api/bura/matches"),
  getMatch: (id: string) => apiFetch<{ match: BuraMatchView }>(`/api/bura/matches/${id}`),
  createBotMatch: (
    botProfile: BuraBotProfile | "random" = "random",
    targetScore: BuraTargetScore = 11,
  ) =>
    apiFetch<{ match: BuraMatchView }>("/api/bura/matches/bot", {
      method: "POST",
      body: JSON.stringify({ botProfile, targetScore }),
    }),
  challenge: (friendUserId: string, wager = 5000, targetScore: BuraTargetScore = 11) =>
    apiFetch<{ match: BuraMatchView }>("/api/bura/matches", {
      method: "POST",
      body: JSON.stringify({ friendUserId, wager, targetScore }),
    }),
  accept: (id: string) =>
    apiFetch<{ match: BuraMatchView }>(`/api/bura/matches/${id}/accept`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  decline: (id: string) =>
    apiFetch<{ match: BuraMatchView }>(`/api/bura/matches/${id}/decline`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  setConfig: (id: string, payload: { wager?: MinorUnits; targetScore?: BuraTargetScore }) =>
    apiFetch<{ match: BuraMatchView }>(`/api/bura/matches/${id}/stake`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  ready: (id: string) =>
    apiFetch<{ match: BuraMatchView }>(`/api/bura/matches/${id}/ready`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  action: (id: string, action: BuraAction) =>
    apiFetch<{ match: BuraMatchView }>(`/api/bura/matches/${id}/action`, {
      method: "POST",
      body: JSON.stringify(action),
    }),
  forfeit: (id: string) =>
    apiFetch<{ match: BuraMatchView }>(`/api/bura/matches/${id}/forfeit`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  rematch: (id: string) =>
    apiFetch<{ match: BuraMatchView }>(`/api/bura/matches/${id}/rematch`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  finish: (id: string) =>
    apiFetch<{ match: BuraMatchView }>(`/api/bura/matches/${id}/finish`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  leaderboard: () => apiFetch<{ leaderboard: BuraLeaderboardEntry[] }>("/api/bura/leaderboard"),
};

export interface DominoMatchSeatInfo {
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly online: boolean;
  readonly ready: boolean;
  readonly rematch: boolean;
  readonly score: number;
}

export interface DominoMatchView {
  readonly id: string;
  readonly status:
    | "pending_invite"
    | "negotiating"
    | "playing"
    | "game_over"
    | "finished"
    | "declined"
    | "cancelled";
  readonly variant: DominoVariant;
  readonly targetScore: DominoTargetScore;
  readonly isBotMatch: boolean;
  readonly botProfile: DominoBotProfile | null;
  readonly wager: MinorUnits;
  readonly proposedByUserId: string;
  readonly p1: DominoMatchSeatInfo;
  readonly p2: DominoMatchSeatInfo;
  readonly gamesPlayed: number;
  readonly view: DominoPlayerView | null;
  readonly winnerUserId: string | null;
  readonly winReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
}

export interface DominoLeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly gamesPlayed: number;
  readonly dominosHit: number;
  readonly winRate: number;
  readonly winStreak: number;
  readonly bestStreak: number;
  readonly netProfit: MinorUnits;
  readonly totalWagered: MinorUnits;
  readonly online: boolean;
}

export const dominoApi = {
  listMatches: () => apiFetch<{ matches: DominoMatchView[] }>("/api/domino/matches"),
  getMatch: (id: string) => apiFetch<{ match: DominoMatchView }>(`/api/domino/matches/${id}`),
  createBotMatch: (
    botProfile: DominoBotProfile | "random" = "random",
    variant: DominoVariant = "draw",
    targetScore: DominoTargetScore = 100,
  ) =>
    apiFetch<{ match: DominoMatchView }>("/api/domino/matches/bot", {
      method: "POST",
      body: JSON.stringify({ botProfile, variant, targetScore }),
    }),
  challenge: (
    friendUserId: string,
    wager = 5000,
    variant: DominoVariant = "draw",
    targetScore: DominoTargetScore = 100,
  ) =>
    apiFetch<{ match: DominoMatchView }>("/api/domino/matches", {
      method: "POST",
      body: JSON.stringify({ friendUserId, wager, variant, targetScore }),
    }),
  accept: (id: string) =>
    apiFetch<{ match: DominoMatchView }>(`/api/domino/matches/${id}/accept`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  decline: (id: string) =>
    apiFetch<{ match: DominoMatchView }>(`/api/domino/matches/${id}/decline`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  setConfig: (
    id: string,
    payload: { wager?: MinorUnits; variant?: DominoVariant; targetScore?: DominoTargetScore },
  ) =>
    apiFetch<{ match: DominoMatchView }>(`/api/domino/matches/${id}/stake`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  ready: (id: string) =>
    apiFetch<{ match: DominoMatchView }>(`/api/domino/matches/${id}/ready`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  action: (id: string, action: DominoAction) =>
    apiFetch<{ match: DominoMatchView }>(`/api/domino/matches/${id}/action`, {
      method: "POST",
      body: JSON.stringify(action),
    }),
  forfeit: (id: string) =>
    apiFetch<{ match: DominoMatchView }>(`/api/domino/matches/${id}/forfeit`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  rematch: (id: string) =>
    apiFetch<{ match: DominoMatchView }>(`/api/domino/matches/${id}/rematch`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  finish: (id: string) =>
    apiFetch<{ match: DominoMatchView }>(`/api/domino/matches/${id}/finish`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  leaderboard: () => apiFetch<{ leaderboard: DominoLeaderboardEntry[] }>("/api/domino/leaderboard"),
};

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

export interface PlayLinkInfo {
  readonly game: PlayLinkGame;
  readonly matchId: string;
  readonly status: string;
  readonly hostUsername: string;
  readonly hostOnline: boolean;
  readonly wager: MinorUnits;
  readonly openSeats: number;
  readonly maxPlayers: number;
  readonly canJoin: boolean;
  readonly alreadyJoined: boolean;
  readonly isHost: boolean;
  readonly roomPath: string;
  readonly sharePath: string;
  readonly meta: string;
}

export interface CreatePlayLinkResponse {
  readonly game: PlayLinkGame;
  readonly matchId: string;
  readonly wager: MinorUnits;
  readonly hostUsername: string;
  readonly sharePath: string;
  readonly roomPath: string;
}

export const playLinksApi = {
  create: (payload: {
    game: PlayLinkGame;
    wager?: MinorUnits;
    variant?: string;
    targetScore?: number;
    teamMode?: "solo" | "pairs";
  }) =>
    apiFetch<CreatePlayLinkResponse>("/api/play-links", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  get: (game: PlayLinkGame, matchId: string) =>
    apiFetch<{ link: PlayLinkInfo }>(`/api/play-links/${game}/${matchId}`),
  join: (game: PlayLinkGame, matchId: string) =>
    apiFetch<{ ok: boolean; game: PlayLinkGame; matchId: string; roomPath: string }>(
      `/api/play-links/${game}/${matchId}/join`,
      {
        method: "POST",
        body: JSON.stringify({}),
      },
    ),
};

export type FootballMarket = "h2h" | "double_chance" | "totals" | "btts" | "dnb";

export type FootballSelection =
  | "home"
  | "draw"
  | "away"
  | "1x"
  | "x2"
  | "12"
  | "over_1.5"
  | "under_1.5"
  | "over_2.5"
  | "under_2.5"
  | "over_3.5"
  | "under_3.5"
  | "yes"
  | "no"
  | "dnb_home"
  | "dnb_away";

export interface FootballEventOdds {
  readonly source: "odds-api" | "calibrated";
  readonly bookmaker: string;
  readonly updatedAt: string;
  readonly h2h: { readonly home: number; readonly draw: number; readonly away: number };
  readonly doubleChance: {
    readonly homeDraw: number;
    readonly drawAway: number;
    readonly homeAway: number;
  };
  readonly totals: { readonly line: number; readonly over: number; readonly under: number };
  readonly totalsAlt?: {
    readonly over15: number;
    readonly under15: number;
    readonly over35: number;
    readonly under35: number;
  };
  readonly dnb?: { readonly home: number; readonly away: number };
  readonly btts: { readonly yes: number; readonly no: number };
}

export interface SportsEventView {
  readonly id: string;
  readonly espnEventId: string | null;
  readonly leagueCode: string;
  readonly leagueName: string;
  readonly leagueFlag: string;
  readonly leagueEmblem: string | null;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeShortName: string;
  readonly awayShortName: string;
  readonly homeCrest: string | null;
  readonly awayCrest: string | null;
  readonly commenceTime: string;
  readonly status: string;
  readonly liveClock: string | null;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly halfTimeHome: number | null;
  readonly halfTimeAway: number | null;
  readonly odds: FootballEventOdds;
  readonly canBet: boolean;
}

export interface SportsLeaguePill {
  readonly code: string;
  readonly name: string;
  readonly flag: string;
  readonly country: string;
  readonly count: number;
}

export interface SportsEventsResponse {
  readonly events: SportsEventView[];
  readonly nextKickoffs?: SportsEventView[];
  readonly leagues: SportsLeaguePill[];
  readonly counts: { readonly upcoming: number; readonly live: number; readonly finished: number };
  readonly sync: {
    readonly lastFixturesSyncAt: string | null;
    readonly lastOddsSyncAt: string | null;
    readonly creditsRemaining: number | null;
    readonly refreshIntervalHours: number | null;
    readonly hasLiveFeed: boolean;
  };
}

export interface MatchLineupPlayer {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly jersey: string;
  readonly position: string;
  readonly formationPlace: number | null;
  readonly starter: boolean;
  readonly goals: number;
  readonly yellowCard: boolean;
  readonly redCard: boolean;
  readonly subbedIn: boolean;
  readonly subbedOut: boolean;
}

export interface ClubSquadMember {
  readonly id: string;
  readonly name: string;
  readonly jersey: string;
  readonly position: string;
  readonly positionGroup: "GK" | "DEF" | "MID" | "FWD";
  readonly age: number | null;
  readonly nationality: string | null;
}

export interface MatchTeamDetail {
  readonly id: string | null;
  readonly name: string;
  readonly shortName: string;
  readonly logo: string | null;
  readonly color: string | null;
  readonly coach?: string | null;
  readonly record: string | null;
  readonly form: string | null;
  readonly formation: string | null;
  readonly lineupConfirmed: boolean;
  readonly starters: MatchLineupPlayer[];
  readonly substitutes: MatchLineupPlayer[];
  readonly squad: ClubSquadMember[];
}

export interface MatchStatComparison {
  readonly key: string;
  readonly label: string;
  readonly homeDisplay: string;
  readonly awayDisplay: string;
  readonly homeValue: number;
  readonly awayValue: number;
  readonly isPercent?: boolean;
}

export interface MatchTimelineEvent {
  readonly id: string;
  readonly minute: string;
  readonly teamSide: "home" | "away" | "neutral";
  readonly kind: "goal" | "penalty" | "own_goal" | "yellow" | "red" | "sub" | "info";
  readonly player: string;
  readonly detail: string;
}

export interface TeamRecentMatch {
  readonly id: string;
  readonly date: string;
  readonly opponentName: string;
  readonly opponentLogo: string | null;
  readonly score: string;
  readonly result: "W" | "D" | "L";
  readonly isHome: boolean;
  readonly competition: string;
}

export interface StandingRowView {
  readonly rank: number;
  readonly teamName: string;
  readonly teamLogo: string | null;
  readonly played: number;
  readonly won: number;
  readonly drawn: number;
  readonly lost: number;
  readonly gd: number;
  readonly points: number;
  readonly isHome: boolean;
  readonly isAway: boolean;
}

export interface SportsMatchDetails {
  readonly eventId: string;
  readonly espnEventId: string | null;
  readonly leagueName: string;
  readonly leagueSlug: string | null;
  readonly status: string;
  readonly liveClock: string | null;
  readonly statusDetail: string | null;
  readonly venue: string | null;
  readonly city: string | null;
  readonly attendance: number | null;
  readonly referee: string | null;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly home: MatchTeamDetail;
  readonly away: MatchTeamDetail;
  readonly stats: MatchStatComparison[];
  readonly timeline: MatchTimelineEvent[];
  readonly lastFive: {
    readonly home: TeamRecentMatch[];
    readonly away: TeamRecentMatch[];
  };
  readonly standings: StandingRowView[];
  readonly fetchedAt: string;
}

export interface SportsBetLegView {
  readonly id: string;
  readonly eventId: string;
  readonly leagueCode: string;
  readonly leagueName: string;
  readonly leagueFlag: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeCrest: string | null;
  readonly awayCrest: string | null;
  readonly commenceTime: string;
  readonly eventStatus: string;
  readonly liveClock?: string | null;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly halfTimeHome?: number | null;
  readonly halfTimeAway?: number | null;
  readonly market: string;
  readonly selection: string;
  readonly line: number | null;
  readonly odds: number;
  readonly status: string;
}

export interface SportsBetView {
  readonly id: string;
  readonly userId?: string;
  readonly username?: string;
  readonly online?: boolean;
  readonly ticketType: "single" | "parlay";
  readonly stake: MinorUnits;
  readonly totalOdds: number;
  readonly potentialPayout: MinorUnits;
  readonly payout: MinorUnits;
  readonly status: "pending" | "won" | "lost" | "void";
  readonly legsCount: number;
  readonly createdAt: string;
  readonly settledAt: string | null;
  readonly legs: SportsBetLegView[];
}

export interface PublicSportsBetView extends SportsBetView {
  readonly userId: string;
  readonly username: string;
  readonly online: boolean;
}

export interface SportsPagination {
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly totalPages: number;
}

export interface SportsBetsResponse {
  readonly bets: SportsBetView[];
  readonly stats: {
    readonly pendingCount: number;
    readonly wonCount: number;
    readonly totalWagered: MinorUnits;
    readonly totalReturned: MinorUnits;
  };
  readonly pagination?: SportsPagination;
}

export interface SportsPublicBetsResponse {
  readonly bets: PublicSportsBetView[];
  readonly pagination: SportsPagination;
  readonly summary: {
    readonly totalBets: number;
    readonly pendingBets: number;
    readonly wonBets: number;
    readonly totalWagered: MinorUnits;
    readonly totalPaidOut: MinorUnits;
  };
}

export interface SportsLeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly online: boolean;
  readonly totalBets: number;
  readonly pendingBets: number;
  readonly wonBets: number;
  readonly lostBets: number;
  readonly voidBets: number;
  readonly winRate: number;
  readonly totalWagered: MinorUnits;
  readonly totalPayout: MinorUnits;
  readonly netProfit: MinorUnits;
  readonly roi: number;
  readonly biggestWin: MinorUnits;
  readonly bestOddsHit: number;
  readonly currentStreak: number;
}

export interface SportsBetDetailResponse {
  readonly bet: PublicSportsBetView;
  readonly bettorStats: SportsLeaderboardEntry | null;
}

export interface SportsLeaderboardResponse {
  readonly sort: "profit" | "won" | "winRate" | "biggestHit" | "volume";
  readonly leaderboard: SportsLeaderboardEntry[];
  readonly pagination: SportsPagination;
}

export interface OfficialFootballChannel {
  readonly id: string;
  readonly handle: string;
  readonly name: string;
  readonly flag: string;
  readonly leagueCode: string;
  readonly country: string;
  readonly streamsFullMatches: boolean;
  readonly isLiveNow?: boolean;
  readonly liveCount?: number;
}

export interface FootballYouTubeVideo {
  readonly videoId: string;
  readonly title: string;
  readonly channelId: string;
  readonly channelName: string;
  readonly leagueCode: string;
  readonly flag: string;
  readonly thumbnail: string;
  readonly publishedAt: string;
  readonly isLive: boolean;
  readonly embedUrl: string;
  readonly watchUrl: string;
  readonly matchRelevance?: "exact" | "team" | "league";
}

export interface FootballStreamsHubPayload {
  readonly apiMode: "youtube-data-api-v3" | "official-rss-live";
  readonly hasYouTubeApiKey: boolean;
  readonly liveStreams: FootballYouTubeVideo[];
  readonly officialVideos: FootballYouTubeVideo[];
  readonly channels: OfficialFootballChannel[];
  readonly updatedAt: string;
}

export type PredictionStatus = "queued" | "processing" | "completed" | "failed";
export type PredictionStage =
  | "queued"
  | "gathering_data"
  | "ingesting_news"
  | "rag_retrieval"
  | "analyzing_form"
  | "synthesizing"
  | "translating_ka"
  | "completed"
  | "failed";
export type NewsCategory = "injury" | "form" | "tactics" | "preview" | "transfer" | "general";

export interface RagNewsCitation {
  readonly articleId: string;
  readonly title: string;
  readonly source: string;
  readonly url: string;
  readonly category: NewsCategory;
  readonly publishedAt: string;
  readonly snippet: string;
  readonly relevanceScore: number;
  readonly teams: readonly string[];
  readonly retrievalMode: "qdrant" | "postgres_fallback";
}

export interface InjuryReportItem {
  readonly team: "home" | "away";
  readonly teamName: string;
  readonly player: string;
  readonly status: string;
  readonly impact: "high" | "medium" | "low";
  readonly note: string;
}

export interface KeyFactorItem {
  readonly title: string;
  readonly detail: string;
  readonly favors: "home" | "away" | "neutral";
  readonly weight: "high" | "medium" | "low";
}

export interface SecondaryMarketPick {
  readonly market: FootballMarket;
  readonly selection: FootballSelection;
  readonly label: string;
  readonly probability: number;
  readonly marketOdds: number;
  readonly valueEdgePct: number;
  readonly reasoning: string;
}

export interface TeamRatingSnapshot {
  readonly formRating: number;
  readonly attackRating: number;
  readonly defenseRating: number;
  readonly expectedGoals: number;
  readonly injurySeverity: "low" | "moderate" | "severe";
  readonly standingsRank: number | null;
  readonly standingsPoints: number | null;
  readonly recentForm: string | null;
}

export interface TeamFatigueProfile {
  readonly restDays: number | null;
  readonly matchesLast7d: number;
  readonly matchesLast14d: number;
  readonly awayTripsLast3: number;
  readonly lastMatchSummary: string | null;
  readonly fatigueScore: number;
  readonly fatigueLevel: "fresh" | "moderate" | "tired" | "red_zone";
  readonly rotationRisk: "low" | "medium" | "high";
  readonly qualificationZone: string | null;
  readonly qualificationZoneKa: string | null;
}

export interface GeorgianLocalizedPrediction {
  readonly headline: string;
  readonly recommendedLabel: string;
  readonly executiveSummary: string;
  readonly tacticalBreakdown: string;
  readonly formSummary: string;
  readonly injuryImpactSummary: string;
  readonly fatigueImpactSummary?: string;
  readonly stakesSummary?: string;
  readonly homeStrengths: readonly string[];
  readonly awayStrengths: readonly string[];
  readonly keyFactors: ReadonlyArray<{
    readonly title: string;
    readonly detail: string;
  }>;
  readonly injuries: ReadonlyArray<{
    readonly status: string;
    readonly note: string;
  }>;
  readonly secondaryPicks: ReadonlyArray<{
    readonly label: string;
    readonly reasoning: string;
  }>;
  readonly riskWarnings: readonly string[];
}

export type MistakeCategory =
  | "none"
  | "overconfident_favorite"
  | "underestimated_fatigue"
  | "missed_injury_impact"
  | "draw_underestimated"
  | "goals_overestimated"
  | "goals_underestimated"
  | "home_bias"
  | "away_upset"
  | "market_selection_error"
  | "tactical_misread";

export interface AiLearnedLesson {
  readonly rule: string;
  readonly ruleKa: string;
  readonly appliesTo: string;
  readonly weight: "high" | "medium" | "low";
  readonly market?: string;
}

export interface AiCalibrationAdjustment {
  readonly confidenceBiasDelta: number;
  readonly goalsBiasDelta: number;
  readonly drawBiasDelta: number;
  readonly fatigueWeightDelta: number;
  readonly note: string;
  readonly noteKa: string;
}

export interface AiMarketStat {
  readonly market: string;
  readonly total: number;
  readonly won: number;
  readonly lost: number;
  readonly hitRate: number;
  readonly avgOdds: number;
  readonly simulatedRoiPct: number;
}

export interface PastLessonMemoryItem {
  readonly postmortemId: string;
  readonly matchLabel: string;
  readonly leagueCode: string;
  readonly pickResult: "won" | "lost" | "void";
  readonly mistakeCategory: MistakeCategory;
  readonly rule: string;
  readonly ruleKa: string;
  readonly verdictSummary: string;
  readonly verdictSummaryKa: string;
}

export interface SportsAiPostmortemView {
  readonly id: string;
  readonly predictionId: string;
  readonly eventId: string;
  readonly leagueCode: string;
  readonly leagueName: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeShortName: string;
  readonly awayShortName: string;
  readonly homeCrest: string | null;
  readonly awayCrest: string | null;
  readonly commenceTime: string;
  readonly predictedOutcome: string | null;
  readonly actualOutcome: string;
  readonly outcomeCorrect: boolean;
  readonly predictedScore: string | null;
  readonly actualScore: string;
  readonly exactScoreCorrect: boolean;
  readonly recommendedMarket: string | null;
  readonly recommendedSelection: string | null;
  readonly recommendedLabel: string | null;
  readonly recommendedLabelKa: string | null;
  readonly recommendedOdds: number | null;
  readonly pickResult: "won" | "lost" | "void";
  readonly userBetsCount: number;
  readonly userBetsWon: number;
  readonly userBetsLost: number;
  readonly userStakeTotal: number;
  readonly userPayoutTotal: number;
  readonly confidenceAtPrediction: number | null;
  readonly brierScore: number | null;
  readonly mistakeCategory: MistakeCategory;
  readonly verdictSummary: string;
  readonly verdictSummaryKa: string;
  readonly whatWentRight: readonly string[];
  readonly whatWentRightKa: readonly string[];
  readonly whatWentWrong: readonly string[];
  readonly whatWentWrongKa: readonly string[];
  readonly lessonsLearned: readonly AiLearnedLesson[];
  readonly calibrationAdjustment: AiCalibrationAdjustment | null;
  readonly qdrantIndexed: boolean;
  readonly createdAt: string;
}

export interface SportsAiPlaybookView {
  readonly key: string;
  readonly version: number;
  readonly matchesReviewed: number;
  readonly greenPicks: number;
  readonly redPicks: number;
  readonly hitRate: number;
  readonly avgBrierScore: number | null;
  readonly marketAccuracy: readonly AiMarketStat[];
  readonly mistakeBreakdown: ReadonlyArray<{
    readonly category: MistakeCategory;
    readonly count: number;
  }>;
  readonly activeRules: readonly AiLearnedLesson[];
  readonly promptDirective: string;
  readonly promptDirectiveKa: string;
  readonly lastImprovedAt: string;
}

export interface SportsAiLearningResponse {
  readonly playbook: SportsAiPlaybookView;
  readonly userFollowedStats: {
    readonly totalLegs: number;
    readonly totalTickets: number;
    readonly settledLegs: number;
    readonly pendingLegs: number;
    readonly wonLegs: number;
    readonly lostLegs: number;
    readonly voidLegs: number;
    readonly hitRate: number | null;
    readonly totalStaked: number;
    readonly totalPayout: number;
    readonly netProfit: number;
  };
  readonly postmortems: SportsAiPostmortemView[];
  readonly pagination: {
    readonly page: number;
    readonly pageSize: number;
    readonly totalItems: number;
    readonly totalPages: number;
  };
  readonly cronStatus: {
    readonly enabled: boolean;
    readonly running: boolean;
    readonly intervalMinutes: number;
    readonly lastRunAt: string | null;
    readonly nextRunAt: string | null;
    readonly pendingReviews: number;
  };
}

export interface PredictionAnalysisDossier {
  readonly executiveSummary: string;
  readonly tacticalBreakdown: string;
  readonly formSummary: string;
  readonly injuryImpactSummary: string;
  readonly fatigueImpactSummary?: string;
  readonly stakesSummary?: string;
  readonly homeRating: TeamRatingSnapshot;
  readonly awayRating: TeamRatingSnapshot;
  readonly homeFatigue?: TeamFatigueProfile;
  readonly awayFatigue?: TeamFatigueProfile;
  readonly keyFactors: readonly KeyFactorItem[];
  readonly homeStrengths: readonly string[];
  readonly awayStrengths: readonly string[];
  readonly injuries: readonly InjuryReportItem[];
  readonly secondaryPicks: readonly SecondaryMarketPick[];
  readonly riskWarnings: readonly string[];
  readonly ragSources: readonly RagNewsCitation[];
  readonly h2hSummary: string | null;
  readonly venue: string | null;
  readonly referee: string | null;
  readonly ragDocsUsed: number;
  readonly retrievalMode: "qdrant" | "postgres_fallback" | "none";
  readonly playbookVersion?: number;
  readonly lessonsAppliedCount?: number;
  readonly lessonsApplied?: readonly PastLessonMemoryItem[];
  readonly latencyMs: number;
  readonly langsmithProject: string | null;
  readonly generatedAt: string;
  readonly ka?: GeorgianLocalizedPrediction;
}

export interface SportsAiPredictionView {
  readonly id: string;
  readonly eventId: string;
  readonly leagueCode: string;
  readonly leagueName: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeShortName: string;
  readonly awayShortName: string;
  readonly homeCrest: string | null;
  readonly awayCrest: string | null;
  readonly commenceTime: string;
  readonly eventStatus: string;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly canBet: boolean;
  readonly status: PredictionStatus;
  readonly stage: PredictionStage;
  readonly progress: number;
  readonly model: string;
  readonly recommendedMarket: FootballMarket | null;
  readonly recommendedSelection: FootballSelection | null;
  readonly recommendedLabel: string | null;
  readonly recommendedLabelKa: string | null;
  readonly recommendedOdds: number | null;
  readonly predictedOutcome: "home" | "draw" | "away" | null;
  readonly predictedHomeGoals: number | null;
  readonly predictedAwayGoals: number | null;
  readonly homeWinProb: number | null;
  readonly drawProb: number | null;
  readonly awayWinProb: number | null;
  readonly confidence: number | null;
  readonly valueEdgePct: number | null;
  readonly riskLevel: "low" | "medium" | "high" | null;
  readonly headline: string | null;
  readonly headlineKa: string | null;
  readonly analysis: PredictionAnalysisDossier | null;
  readonly actualOutcome: "home" | "draw" | "away" | null;
  readonly outcomeCorrect: boolean | null;
  readonly exactScoreCorrect: boolean | null;
  readonly pickWon: boolean | null;
  readonly errorMessage: string | null;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly updatedAt: string;
}

export interface UnpredictedPlFixture {
  readonly id: string;
  readonly leagueCode: string;
  readonly leagueName: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeShortName: string;
  readonly awayShortName: string;
  readonly homeCrest: string | null;
  readonly awayCrest: string | null;
  readonly commenceTime: string;
  readonly status: string;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly odds: FootballEventOdds;
  readonly canBet: boolean;
}

export interface SportsAiPredictionsResponse {
  readonly predictions: SportsAiPredictionView[];
  readonly unpredictedFixtures: UnpredictedPlFixture[];
  readonly pagination: {
    readonly page: number;
    readonly pageSize: number;
    readonly totalItems: number;
    readonly totalPages: number;
  };
  readonly summary: {
    readonly totalPredictions: number;
    readonly completedCount: number;
    readonly activeJobsCount: number;
    readonly failedCount: number;
    readonly avgConfidence: number;
    readonly positiveEdgeCount: number;
    readonly evaluatedCount: number;
    readonly outcomeHitRate: number | null;
    readonly pickHitRate: number | null;
    readonly exactScoreHits: number;
    readonly model: string;
    readonly qdrant: {
      readonly connected: boolean;
      readonly collection: string;
      readonly pointsCount: number;
    };
    readonly langsmithEnabled: boolean;
  };
}

export interface SportsNewsArticleView {
  readonly id: string;
  readonly source: string;
  readonly leagueCode: string;
  readonly title: string;
  readonly summary: string;
  readonly url: string;
  readonly imageUrl: string | null;
  readonly category: NewsCategory;
  readonly teams: readonly string[];
  readonly publishedAt: string;
  readonly qdrantIndexed: boolean;
}

export interface SportsNewsResponse {
  readonly articles: SportsNewsArticleView[];
  readonly pagination: {
    readonly page: number;
    readonly pageSize: number;
    readonly totalItems: number;
    readonly totalPages: number;
  };
  readonly stats: {
    readonly totalArticles: number;
    readonly indexedInQdrant: number;
    readonly injuryCount: number;
    readonly sources: string[];
    readonly qdrant: {
      readonly connected: boolean;
      readonly collection: string;
      readonly pointsCount: number;
    };
  };
}

export const sportsApi = {
  getEvents: (params?: { league?: string; status?: string; search?: string }) => {
    const sp = new URLSearchParams();
    if (params?.league) sp.set("league", params.league);
    if (params?.status) sp.set("status", params.status);
    if (params?.search) sp.set("search", params.search);
    const qs = sp.toString();
    return apiFetch<SportsEventsResponse>(`/api/sports/football/events${qs ? `?${qs}` : ""}`);
  },
  getEventDetails: (eventId: string) =>
    apiFetch<{ details: SportsMatchDetails }>(`/api/sports/football/events/${eventId}/details`),
  getStreams: (refresh = false) =>
    apiFetch<FootballStreamsHubPayload>(
      `/api/sports/football/streams${refresh ? "?refresh=1" : ""}`,
    ),
  getEventVideos: (eventId: string) =>
    apiFetch<{
      apiMode: "youtube-data-api-v3" | "official-rss-live";
      videos: FootballYouTubeVideo[];
      officialChannel: OfficialFootballChannel | null;
    }>(`/api/sports/football/events/${eventId}/videos`),
  placeBet: (payload: {
    stake: MinorUnits;
    legs: ReadonlyArray<{
      eventId: string;
      market: FootballMarket;
      selection: FootballSelection;
      aiPredictionId?: string;
    }>;
  }) =>
    apiFetch<{ bet: SportsBetView; balance: MinorUnits }>("/api/sports/football/bets", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getMyBets: (params?: { page?: number; pageSize?: number }) => {
    const sp = new URLSearchParams();
    if (params?.page) sp.set("page", String(params.page));
    if (params?.pageSize) sp.set("pageSize", String(params.pageSize));
    const qs = sp.toString();
    return apiFetch<SportsBetsResponse>(`/api/sports/football/bets${qs ? `?${qs}` : ""}`);
  },
  listPublicBets: (params?: {
    page?: number;
    pageSize?: number;
    status?: "all" | "pending" | "won" | "lost" | "void";
    username?: string;
    search?: string;
    sort?: "newest" | "stake" | "odds" | "payout";
  }) => {
    const sp = new URLSearchParams();
    if (params?.page) sp.set("page", String(params.page));
    if (params?.pageSize) sp.set("pageSize", String(params.pageSize));
    if (params?.status && params.status !== "all") sp.set("status", params.status);
    if (params?.username) sp.set("username", params.username);
    if (params?.search) sp.set("search", params.search);
    if (params?.sort) sp.set("sort", params.sort);
    const qs = sp.toString();
    return apiFetch<SportsPublicBetsResponse>(
      `/api/sports/football/bets/public${qs ? `?${qs}` : ""}`,
    );
  },
  getBetDetail: (betId: string) =>
    apiFetch<SportsBetDetailResponse>(`/api/sports/football/bets/${betId}`),
  leaderboard: (params?: {
    page?: number;
    pageSize?: number;
    sort?: "profit" | "won" | "winRate" | "biggestHit" | "volume";
  }) => {
    const sp = new URLSearchParams();
    if (params?.page) sp.set("page", String(params.page));
    if (params?.pageSize) sp.set("pageSize", String(params.pageSize));
    if (params?.sort) sp.set("sort", params.sort);
    const qs = sp.toString();
    return apiFetch<SportsLeaderboardResponse>(
      `/api/sports/football/leaderboard${qs ? `?${qs}` : ""}`,
    );
  },
  triggerSync: () =>
    apiFetch<{ ok: boolean }>("/api/sports/football/sync", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  listPredictions: (params?: {
    league?: "ALL" | "PL" | "CL";
    status?: "all" | "completed" | "in_progress" | "value" | "failed";
    risk?: "all" | "low" | "medium" | "high";
    search?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.league && params.league !== "ALL") sp.set("league", params.league);
    if (params?.status && params.status !== "all") sp.set("status", params.status);
    if (params?.risk && params.risk !== "all") sp.set("risk", params.risk);
    if (params?.search) sp.set("search", params.search);
    if (params?.page) sp.set("page", String(params.page));
    if (params?.pageSize) sp.set("pageSize", String(params.pageSize));
    const qs = sp.toString();
    return apiFetch<SportsAiPredictionsResponse>(
      `/api/sports/football/predictions${qs ? `?${qs}` : ""}`,
    );
  },
  getPrediction: (eventId: string) =>
    apiFetch<{ prediction: SportsAiPredictionView | null }>(
      `/api/sports/football/predictions/${eventId}`,
    ),
  generatePrediction: (eventId: string, force = false) =>
    apiFetch<{
      prediction: SportsAiPredictionView;
      alreadyRunning: boolean;
      reusedFresh: boolean;
    }>("/api/sports/football/predictions/generate", {
      method: "POST",
      body: JSON.stringify({ eventId, force }),
    }),
  generateAllPredictions: (options?: {
    league?: "ALL" | "PL" | "CL";
    force?: boolean;
    limit?: number;
  }) =>
    apiFetch<{
      queuedCount: number;
      skippedCount: number;
      predictions: SportsAiPredictionView[];
    }>("/api/sports/football/predictions/generate-all", {
      method: "POST",
      body: JSON.stringify(options ?? {}),
    }),
  listNews: (params?: {
    league?: "ALL" | "PL" | "CL";
    category?: "all" | NewsCategory;
    team?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.league && params.league !== "ALL") sp.set("league", params.league);
    if (params?.category && params.category !== "all") sp.set("category", params.category);
    if (params?.team) sp.set("team", params.team);
    if (params?.search) sp.set("search", params.search);
    if (params?.page) sp.set("page", String(params.page));
    if (params?.pageSize) sp.set("pageSize", String(params.pageSize));
    const qs = sp.toString();
    return apiFetch<SportsNewsResponse>(`/api/sports/football/news${qs ? `?${qs}` : ""}`);
  },
  syncNews: () =>
    apiFetch<{
      ok: boolean;
      fetched: number;
      inserted: number;
      indexed: number;
      qdrantAvailable: boolean;
    }>("/api/sports/football/news/sync", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  getLearning: (params?: {
    league?: "ALL" | "PL" | "CL";
    result?: "all" | "won" | "lost";
    mistake?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.league && params.league !== "ALL") sp.set("league", params.league);
    if (params?.result && params.result !== "all") sp.set("result", params.result);
    if (params?.mistake && params.mistake !== "all") sp.set("mistake", params.mistake);
    if (params?.page) sp.set("page", String(params.page));
    if (params?.pageSize) sp.set("pageSize", String(params.pageSize));
    const qs = sp.toString();
    return apiFetch<SportsAiLearningResponse>(
      `/api/sports/football/predictions/learning${qs ? `?${qs}` : ""}`,
    );
  },
  runSelfImprovement: (options?: { async?: boolean; maxMatches?: number }) =>
    apiFetch<{
      ok: boolean;
      async?: boolean;
      started?: boolean;
      pendingReviews?: number;
      reviewedCount: number;
      skippedAlreadyRunning: boolean;
      playbookVersion: number;
    }>("/api/sports/football/predictions/learning/run", {
      method: "POST",
      body: JSON.stringify(options ?? {}),
    }),
};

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

export interface ImpostorLeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly gamesPlayed: number;
  readonly wins: number;
  readonly crewWins: number;
  readonly impostorWins: number;
  readonly jesterWins: number;
  readonly kills: number;
  readonly tasksCompleted: number;
  readonly winRate: number;
}

export const impostorApi = {
  listRooms: () => apiFetch<{ rooms: ImpostorRoomSummary[] }>("/api/impostor/rooms"),
  createRoom: (payload: {
    settings?: Partial<ImpostorSettings>;
    isPublic?: boolean;
    autoFillBots?: boolean;
    autoStart?: boolean;
  }) =>
    apiFetch<{ state: PublicImpostorState }>("/api/impostor/rooms", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getRoom: (id: string) => apiFetch<{ state: PublicImpostorState }>(`/api/impostor/rooms/${id}`),
  joinRoom: (idOrCode: string) =>
    apiFetch<{ state: PublicImpostorState }>(
      `/api/impostor/rooms/${encodeURIComponent(idOrCode)}/join`,
      {
        method: "POST",
        body: JSON.stringify({}),
      },
    ),
  leaveRoom: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/impostor/rooms/${id}/leave`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  updateSettings: (id: string, settings: Partial<ImpostorSettings>) =>
    apiFetch<{ state: PublicImpostorState }>(`/api/impostor/rooms/${id}/settings`, {
      method: "POST",
      body: JSON.stringify(settings),
    }),
  changeColor: (id: string, color: BeanColorId) =>
    apiFetch<{ state: PublicImpostorState }>(`/api/impostor/rooms/${id}/color`, {
      method: "POST",
      body: JSON.stringify({ color }),
    }),
  changeHat: (id: string, hat: BeanHatId) =>
    apiFetch<{ state: PublicImpostorState }>(`/api/impostor/rooms/${id}/hat`, {
      method: "POST",
      body: JSON.stringify({ hat }),
    }),
  manageBots: (id: string, mode: "fill" | "add" | "remove" | "clear") =>
    apiFetch<{ state: PublicImpostorState }>(`/api/impostor/rooms/${id}/bots`, {
      method: "POST",
      body: JSON.stringify({ mode }),
    }),
  startMatch: (id: string) =>
    apiFetch<{ state: PublicImpostorState }>(`/api/impostor/rooms/${id}/start`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  rematch: (id: string) =>
    apiFetch<{ state: PublicImpostorState }>(`/api/impostor/rooms/${id}/rematch`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  action: (
    id: string,
    payload: {
      action:
        | "complete_task"
        | "kill"
        | "vent"
        | "sabotage"
        | "fix_sabotage"
        | "report"
        | "emergency"
        | "vote"
        | "chat"
        | "cams";
      taskId?: string;
      targetId?: string;
      targetVentId?: string;
      kind?: "lights" | "reactor" | "o2";
      text?: string;
      active?: boolean;
    },
  ) =>
    apiFetch<{ state: PublicImpostorState }>(`/api/impostor/rooms/${id}/action`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  leaderboard: () =>
    apiFetch<{ leaderboard: ImpostorLeaderboardEntry[] }>("/api/impostor/leaderboard"),
};

export interface BilliardsMatchSeatInfo {
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly online: boolean;
  readonly ready: boolean;
  readonly rematch: boolean;
  readonly score: number;
}

export interface BilliardsMatchView {
  readonly id: string;
  readonly status:
    | "pending_invite"
    | "negotiating"
    | "playing"
    | "game_over"
    | "finished"
    | "declined";
  readonly variant: BilliardsVariant;
  readonly isBotMatch: boolean;
  readonly botProfile: BilliardsBotProfile | null;
  readonly wager: MinorUnits;
  readonly proposedByUserId: string;
  readonly p1: BilliardsMatchSeatInfo;
  readonly p2: BilliardsMatchSeatInfo;
  readonly gamesPlayed: number;
  readonly state: BilliardsGameState | null;
  readonly mySeat: BilliardsSeat | null;
  readonly winnerUserId: string | null;
  readonly winReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
}

export interface BilliardsLeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly gamesPlayed: number;
  readonly ballsPotted: number;
  readonly winRate: number;
  readonly winStreak: number;
  readonly bestStreak: number;
  readonly netProfit: MinorUnits;
  readonly totalWagered: MinorUnits;
  readonly online: boolean;
}

export const billiardsApi = {
  listMatches: () => apiFetch<{ matches: BilliardsMatchView[] }>("/api/billiards/matches"),
  getMatch: (id: string) => apiFetch<{ match: BilliardsMatchView }>(`/api/billiards/matches/${id}`),
  createBotMatch: (
    botProfile: BilliardsBotProfile | "random" = "random",
    variant: BilliardsVariant = "eight_ball",
  ) =>
    apiFetch<{ match: BilliardsMatchView }>("/api/billiards/matches/bot", {
      method: "POST",
      body: JSON.stringify({ botProfile, variant }),
    }),
  challenge: (friendUserId: string, wager = 5000, variant: BilliardsVariant = "eight_ball") =>
    apiFetch<{ match: BilliardsMatchView }>("/api/billiards/matches", {
      method: "POST",
      body: JSON.stringify({ friendUserId, wager, variant }),
    }),
  accept: (id: string) =>
    apiFetch<{ match: BilliardsMatchView }>(`/api/billiards/matches/${id}/accept`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  decline: (id: string) =>
    apiFetch<{ match: BilliardsMatchView }>(`/api/billiards/matches/${id}/decline`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  setConfig: (id: string, payload: { wager?: MinorUnits; variant?: BilliardsVariant }) =>
    apiFetch<{ match: BilliardsMatchView }>(`/api/billiards/matches/${id}/stake`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  ready: (id: string) =>
    apiFetch<{ match: BilliardsMatchView }>(`/api/billiards/matches/${id}/ready`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  action: (id: string, action: BilliardsAction) =>
    apiFetch<{ match: BilliardsMatchView }>(`/api/billiards/matches/${id}/action`, {
      method: "POST",
      body: JSON.stringify(action),
    }),
  botTurn: (id: string) =>
    apiFetch<{ match: BilliardsMatchView }>(`/api/billiards/matches/${id}/bot-turn`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  forfeit: (id: string) =>
    apiFetch<{ match: BilliardsMatchView }>(`/api/billiards/matches/${id}/forfeit`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  rematch: (id: string) =>
    apiFetch<{ match: BilliardsMatchView }>(`/api/billiards/matches/${id}/rematch`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  finish: (id: string) =>
    apiFetch<{ match: BilliardsMatchView }>(`/api/billiards/matches/${id}/finish`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  leaderboard: () =>
    apiFetch<{ leaderboard: BilliardsLeaderboardEntry[] }>("/api/billiards/leaderboard"),
};

export interface FeudMemberView {
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly online: boolean;
  readonly isBot: boolean;
}

export interface FeudMatchView {
  readonly id: string;
  readonly hostUserId: string;
  readonly status: "lobby" | "negotiating" | "playing" | "game_over" | "finished" | "declined";
  readonly mode: FeudMode;
  readonly isBotMatch: boolean;
  readonly botProfile: FeudBotProfile | null;
  readonly wager: MinorUnits;
  readonly team1Name: string;
  readonly team2Name: string;
  readonly team1Members: readonly FeudMemberView[];
  readonly team2Members: readonly FeudMemberView[];
  readonly p1Ready: boolean;
  readonly p2Ready: boolean;
  readonly team1SeriesScore: number;
  readonly team2SeriesScore: number;
  readonly gamesPlayed: number;
  readonly myTeam: FeudTeam | null;
  readonly isHost: boolean;
  readonly view: FeudPublicState | null;
  readonly winnerTeam: FeudTeam | null;
  readonly winnerUserId: string | null;
  readonly winReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
}

export interface FeudLeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly gamesPlayed: number;
  readonly fastMoneyWins: number;
  readonly totalPoints: number;
  readonly winRate: number;
  readonly winStreak: number;
  readonly bestStreak: number;
  readonly netProfit: MinorUnits;
  readonly online: boolean;
}

export const feudApi = {
  listMatches: () => apiFetch<{ matches: FeudMatchView[] }>("/api/feud/matches"),
  getMatch: (id: string) => apiFetch<{ match: FeudMatchView }>(`/api/feud/matches/${id}`),
  createBotMatch: (
    botProfile: FeudBotProfile | "random" = "random",
    mode: FeudMode = "classic_4",
    team1Name?: string,
    team2Name?: string,
  ) =>
    apiFetch<{ match: FeudMatchView }>("/api/feud/matches/bot", {
      method: "POST",
      body: JSON.stringify({ botProfile, mode, team1Name, team2Name }),
    }),
  createRoom: (payload: {
    friendUserId?: string;
    wager?: MinorUnits;
    mode?: FeudMode;
    team1Name?: string;
    team2Name?: string;
  }) =>
    apiFetch<{ match: FeudMatchView }>("/api/feud/matches", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  switchTeam: (id: string, team: FeudTeam) =>
    apiFetch<{ match: FeudMatchView }>(`/api/feud/matches/${id}/switch-team`, {
      method: "POST",
      body: JSON.stringify({ team }),
    }),
  setConfig: (
    id: string,
    payload: { wager?: MinorUnits; mode?: FeudMode; team1Name?: string; team2Name?: string },
  ) =>
    apiFetch<{ match: FeudMatchView }>(`/api/feud/matches/${id}/config`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  start: (id: string) =>
    apiFetch<{ match: FeudMatchView }>(`/api/feud/matches/${id}/start`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  action: (id: string, action: FeudAction) =>
    apiFetch<{ match: FeudMatchView }>(`/api/feud/matches/${id}/action`, {
      method: "POST",
      body: JSON.stringify(action),
    }),
  botTurn: (id: string) =>
    apiFetch<{ match: FeudMatchView }>(`/api/feud/matches/${id}/bot-turn`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  forfeit: (id: string) =>
    apiFetch<{ match: FeudMatchView }>(`/api/feud/matches/${id}/forfeit`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  rematch: (id: string) =>
    apiFetch<{ match: FeudMatchView }>(`/api/feud/matches/${id}/rematch`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  leaderboard: () => apiFetch<{ leaderboard: FeudLeaderboardEntry[] }>("/api/feud/leaderboard"),
};

// ── Word Battle Arena API ────────────────────────────────────────────────────

export interface WordBattleMatchView {
  readonly id: string;
  readonly roomCode: string;
  readonly hostUserId: string;
  readonly hostUsername: string;
  readonly isPublic: boolean;
  readonly isBotMatch: boolean;
  readonly status: string;
  readonly mode: WordBattleMode;
  readonly language: WordBattleLang;
  readonly difficulty: WordBattleDifficulty;
  readonly category: WordBattleCategory;
  readonly wordLength: number;
  readonly maxAttempts: number;
  readonly roundDurationSec: number;
  readonly hintsPerPlayer: number;
  readonly maxPlayers: number;
  readonly playerUserIds: readonly string[];
  readonly spectatorCount: number;
  readonly isHost: boolean;
  readonly isPlayer: boolean;
  readonly isSpectator: boolean;
  readonly canStart: boolean;
  readonly needsTiebreaker: boolean;
  readonly newlyUnlockedAchievements?: readonly string[];
  readonly xpAwarded?: number;
  readonly view: PublicWordBattleState;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
}

export interface WordBattleProfile {
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly xp: number;
  readonly rank: WordBattleRankTier;
  readonly wins: number;
  readonly losses: number;
  readonly matchesPlayed: number;
  readonly wordsSolved: number;
  readonly firstAttemptSolves: number;
  readonly totalScore: number;
  readonly weeklyScore: number;
  readonly winStreak: number;
  readonly bestStreak: number;
  readonly bestSurvivalStreak: number;
  readonly fastestSolveMs: number | null;
  readonly languagesWon: readonly string[];
  readonly achievements: readonly string[];
  readonly dailySolvedToday: readonly string[];
}

export interface WordBattleOpenRoom {
  readonly id: string;
  readonly roomCode: string;
  readonly hostUsername: string;
  readonly mode: WordBattleMode;
  readonly language: WordBattleLang;
  readonly difficulty: WordBattleDifficulty;
  readonly category: WordBattleCategory;
  readonly wordLength: number;
  readonly playerCount: number;
  readonly maxPlayers: number;
  readonly status: string;
  readonly createdAt: string;
}

export interface WordBattleLiveRoom {
  readonly id: string;
  readonly roomCode: string;
  readonly hostUsername: string;
  readonly mode: WordBattleMode;
  readonly language: WordBattleLang;
  readonly wordLength: number;
  readonly roundNumber: number;
  readonly playerCount: number;
  readonly spectatorCount: number;
  readonly status: string;
}

export interface WordBattleHistoryItem {
  readonly id: string;
  readonly roomCode: string;
  readonly mode: WordBattleMode;
  readonly language: WordBattleLang;
  readonly status: string;
  readonly wordLength: number;
  readonly playerCount: number;
  readonly myScore: number;
  readonly won: boolean;
  readonly secretWords: readonly string[];
  readonly finishedAt: string | null;
  readonly createdAt: string;
}

export interface WordBattleLeaderboardEntry {
  readonly userId: string;
  readonly username: string;
  readonly online: boolean;
  readonly elo: number;
  readonly xp: number;
  readonly rank: WordBattleRankTier;
  readonly wins: number;
  readonly losses: number;
  readonly wordsSolved: number;
  readonly totalScore: number;
  readonly weeklyScore: number;
  readonly bestStreak: number;
  readonly fastestSolveMs: number | null;
}

export interface WordBattleOverviewResponse {
  readonly todayDateKey: string;
  readonly weekKey: string;
  readonly scope: "global" | "weekly" | "friends";
  readonly profile: WordBattleProfile | null;
  readonly openRooms: readonly WordBattleOpenRoom[];
  readonly liveRooms: readonly WordBattleLiveRoom[];
  readonly matchHistory: readonly WordBattleHistoryItem[];
  readonly leaderboard: readonly WordBattleLeaderboardEntry[];
}

export const wordBattleApi = {
  overview: (scope: "global" | "weekly" | "friends" = "global") =>
    apiFetch<WordBattleOverviewResponse>(`/api/word-battle/overview?scope=${scope}`),
  createMatch: (payload: {
    mode?: WordBattleMode;
    language?: WordBattleLang;
    difficulty?: WordBattleDifficulty;
    category?: WordBattleCategory;
    wordLength?: number;
    maxAttempts?: number;
    roundDurationSec?: number;
    hintsPerPlayer?: number;
    maxPlayers?: number;
    totalRounds?: number;
    isPublic?: boolean;
    botCount?: number;
    botDifficulty?: WordBattleBotDifficulty;
    autoStart?: boolean;
  }) =>
    apiFetch<{ match: WordBattleMatchView }>("/api/word-battle/matches", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  quickMatch: (payload: { mode?: WordBattleMode; language?: WordBattleLang }) =>
    apiFetch<{ match: WordBattleMatchView; joinedExisting: boolean }>(
      "/api/word-battle/quick-match",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),
  daily: (language: WordBattleLang = "en") =>
    apiFetch<{ match: WordBattleMatchView; resumed: boolean }>("/api/word-battle/daily", {
      method: "POST",
      body: JSON.stringify({ language }),
    }),
  joinCode: (code: string) =>
    apiFetch<{ match: WordBattleMatchView }>("/api/word-battle/join-code", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),
  getMatch: (id: string) =>
    apiFetch<{ match: WordBattleMatchView }>(`/api/word-battle/matches/${id}`),
  join: (id: string, team?: WordBattleTeamSide) =>
    apiFetch<{ match: WordBattleMatchView }>(`/api/word-battle/matches/${id}/join`, {
      method: "POST",
      body: JSON.stringify(team ? { team } : {}),
    }),
  spectate: (id: string) =>
    apiFetch<{ match: WordBattleMatchView }>(`/api/word-battle/matches/${id}/spectate`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  switchTeam: (id: string, team: WordBattleTeamSide) =>
    apiFetch<{ match: WordBattleMatchView }>(`/api/word-battle/matches/${id}/team`, {
      method: "POST",
      body: JSON.stringify({ team }),
    }),
  manageBot: (
    id: string,
    action: "add" | "remove",
    difficulty: WordBattleBotDifficulty = "medium",
    botId?: string,
  ) =>
    apiFetch<{ match: WordBattleMatchView }>(`/api/word-battle/matches/${id}/bot`, {
      method: "POST",
      body: JSON.stringify({ action, difficulty, botId }),
    }),
  start: (id: string) =>
    apiFetch<{ match: WordBattleMatchView }>(`/api/word-battle/matches/${id}/start`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  guess: (id: string, word: string) =>
    apiFetch<{
      tiles: WordBattleTileStatus[];
      solved: boolean;
      match: WordBattleMatchView;
    }>(`/api/word-battle/matches/${id}/guess`, {
      method: "POST",
      body: JSON.stringify({ word }),
    }),
  hint: (id: string, hintType: WordBattleHintType, useCoins = false) =>
    apiFetch<{
      hint: WordBattleRevealedHint;
      usedCoins: boolean;
      match: WordBattleMatchView;
    }>(`/api/word-battle/matches/${id}/hint`, {
      method: "POST",
      body: JSON.stringify({ hintType, useCoins }),
    }),
  nextRound: (id: string) =>
    apiFetch<{ match: WordBattleMatchView }>(`/api/word-battle/matches/${id}/next-round`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  rematch: (id: string) =>
    apiFetch<{ match: WordBattleMatchView }>(`/api/word-battle/matches/${id}/rematch`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  tick: (id: string) =>
    apiFetch<{ match: WordBattleMatchView }>(`/api/word-battle/matches/${id}/tick`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  react: (id: string, emoji: "🔥" | "🎯" | "🤯" | "👏" | "😂" | "⚡" | "💀" | "🏆") =>
    apiFetch<{ ok: boolean }>(`/api/word-battle/matches/${id}/react`, {
      method: "POST",
      body: JSON.stringify({ emoji }),
    }),
};

// ── Checkers & Draughts Arena API ───────────────────────────────────────────

export interface CheckersSeatView {
  readonly userId: string | null;
  readonly username: string;
  readonly elo: number;
  readonly rank: CheckersRankTier;
  readonly online: boolean;
  readonly isBot: boolean;
}

export interface CheckersTournamentView {
  readonly round: "semifinal" | "final" | "champion";
  readonly opponentName: string;
  readonly opponentDifficulty: CheckersBotDifficulty;
  readonly otherSemiWinner: string;
  readonly otherSemiDifficulty: CheckersBotDifficulty;
}

export interface CheckersMatchView {
  readonly id: string;
  readonly roomCode: string;
  readonly status: string;
  readonly ruleSet: CheckersRuleSet;
  readonly mode: CheckersMode;
  readonly boardSize: 8 | 10;
  readonly isRanked: boolean;
  readonly isPublic: boolean;
  readonly isBotMatch: boolean;
  readonly botDifficulty: CheckersBotDifficulty | null;
  readonly timeControl: CheckersTimeControl;
  readonly initialTimeMs: number;
  readonly red: CheckersSeatView;
  readonly white: CheckersSeatView | null;
  readonly myColor: CheckersColor | null;
  readonly isSpectator: boolean;
  readonly spectatorCount: number;
  readonly serverNowMs: number;
  readonly legalMoves: readonly CheckersStepMove[];
  readonly state: CheckersGameState;
  readonly tournament: CheckersTournamentView | null;
  readonly winnerUserId: string | null;
  readonly winnerColor: CheckersColor | "draw" | null;
  readonly winReason: string | null;
  readonly eloDelta?: number;
  readonly newlyUnlockedAchievements?: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
}

export interface CheckersProfileView {
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly rank: CheckersRankTier;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly matchesPlayed: number;
  readonly winRate: number;
  readonly piecesCaptured: number;
  readonly kingsCrowned: number;
  readonly multiCaptures: number;
  readonly weeklyPoints: number;
  readonly winStreak: number;
  readonly bestStreak: number;
  readonly tournamentsWon: number;
  readonly puzzlesSolved: readonly string[];
  readonly dailySolvedToday: boolean;
  readonly achievements: readonly string[];
}

export interface CheckersOpenRoom {
  readonly id: string;
  readonly roomCode: string;
  readonly hostUsername: string;
  readonly ruleSet: CheckersRuleSet;
  readonly boardSize: 8 | 10;
  readonly isRanked: boolean;
  readonly timeControl: CheckersTimeControl;
  readonly createdAt: string;
}

export interface CheckersLiveRoom {
  readonly id: string;
  readonly roomCode: string;
  readonly hostUsername: string;
  readonly ruleSet: CheckersRuleSet;
  readonly boardSize: 8 | 10;
  readonly isRanked: boolean;
  readonly timeControl: CheckersTimeControl;
  readonly moveCount: number;
  readonly spectatorCount: number;
}

export interface CheckersHistoryItem {
  readonly id: string;
  readonly roomCode: string;
  readonly ruleSet: CheckersRuleSet;
  readonly boardSize: 8 | 10;
  readonly isRanked: boolean;
  readonly isBotMatch: boolean;
  readonly timeControl: CheckersTimeControl;
  readonly status: string;
  readonly myColor: CheckersColor;
  readonly result: "win" | "loss" | "draw" | "active";
  readonly winReason: string | null;
  readonly moveCount: number;
  readonly createdAt: string;
}

export interface CheckersLeaderboardEntry {
  readonly userId: string;
  readonly username: string;
  readonly online: boolean;
  readonly elo: number;
  readonly rank: CheckersRankTier;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly winRate: number;
  readonly weeklyPoints: number;
  readonly bestStreak: number;
}

export interface CheckersOverviewResponse {
  readonly todayDateKey: string;
  readonly dailyPuzzleId: string;
  readonly weekKey: string;
  readonly scope: "global" | "weekly" | "friends";
  readonly profile: CheckersProfileView | null;
  readonly openRooms: readonly CheckersOpenRoom[];
  readonly liveRooms: readonly CheckersLiveRoom[];
  readonly matchHistory: readonly CheckersHistoryItem[];
  readonly leaderboard: readonly CheckersLeaderboardEntry[];
}

export const checkersApi = {
  overview: (scope: "global" | "weekly" | "friends" = "global") =>
    apiFetch<CheckersOverviewResponse>(`/api/checkers/overview?scope=${scope}`),
  createMatch: (payload: {
    ruleSet?: CheckersRuleSet;
    mode?: CheckersMode;
    boardSize?: 8 | 10;
    isRanked?: boolean;
    timeControl?: CheckersTimeControl;
    isPublic?: boolean;
    vsBot?: boolean;
    botDifficulty?: CheckersBotDifficulty;
  }) =>
    apiFetch<{ match: CheckersMatchView }>("/api/checkers/matches", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  quickMatch: (payload: {
    ruleSet?: CheckersRuleSet;
    isRanked?: boolean;
    timeControl?: CheckersTimeControl;
  }) =>
    apiFetch<{ match: CheckersMatchView; joinedExisting: boolean }>("/api/checkers/quick-match", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  joinCode: (code: string) =>
    apiFetch<{ match: CheckersMatchView }>("/api/checkers/join-code", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),
  getMatch: (id: string) => apiFetch<{ match: CheckersMatchView }>(`/api/checkers/matches/${id}`),
  join: (id: string) =>
    apiFetch<{ match: CheckersMatchView }>(`/api/checkers/matches/${id}/join`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  spectate: (id: string) =>
    apiFetch<{ match: CheckersMatchView }>(`/api/checkers/matches/${id}/spectate`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  move: (id: string, from: CheckersCoord, to: CheckersCoord) =>
    apiFetch<{
      captured: boolean;
      promoted: boolean;
      chainContinues: boolean;
      match: CheckersMatchView;
    }>(`/api/checkers/matches/${id}/move`, {
      method: "POST",
      body: JSON.stringify({ from, to }),
    }),
  resign: (id: string) =>
    apiFetch<{ match: CheckersMatchView }>(`/api/checkers/matches/${id}/resign`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  draw: (id: string, action: "offer" | "accept" | "decline") =>
    apiFetch<{ match: CheckersMatchView }>(`/api/checkers/matches/${id}/draw`, {
      method: "POST",
      body: JSON.stringify({ action }),
    }),
  undo: (id: string, action: "request" | "accept" | "decline") =>
    apiFetch<{ match: CheckersMatchView }>(`/api/checkers/matches/${id}/undo`, {
      method: "POST",
      body: JSON.stringify({ action }),
    }),
  rematch: (id: string) =>
    apiFetch<{ match: CheckersMatchView }>(`/api/checkers/matches/${id}/rematch`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  react: (id: string, emoji: "🔥" | "👑" | "👏" | "😮" | "😂" | "⚡" | "🤝" | "💀") =>
    apiFetch<{ ok: boolean }>(`/api/checkers/matches/${id}/react`, {
      method: "POST",
      body: JSON.stringify({ emoji }),
    }),
  solvePuzzle: (puzzleId: string, isDaily = false) =>
    apiFetch<{ ok: boolean; unlocked: string[]; bonusPoints: number }>(
      "/api/checkers/puzzles/solve",
      {
        method: "POST",
        body: JSON.stringify({ puzzleId, isDaily }),
      },
    ),
};

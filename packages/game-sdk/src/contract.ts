import type { RngSource } from "@casino/rng";
import type { MinorUnits } from "./money.js";
import type { FairnessState, GameManifest, RoundOutcome, RoundStatus } from "./types.js";

export interface SingleStepResult<TOutcome> {
  readonly status: "won" | "lost" | "push";
  readonly payout: MinorUnits;
  readonly multiplier: number;
  readonly outcome: TOutcome;
}

export interface SingleStepGameLogic<TConfig, TOutcome> {
  readonly kind: "single-step";
  readonly manifest: GameManifest;
  validateConfig(raw: unknown): TConfig;
  resolve(params: {
    wager: MinorUnits;
    config: TConfig;
    rng: RngSource;
  }): SingleStepResult<TOutcome>;
}

export interface StatefulStepResult<TServerState, TPublicState> {
  readonly serverState: TServerState;
  readonly publicState: TPublicState;
  readonly status: RoundStatus;
  readonly payout: MinorUnits;
  readonly multiplier: number;
  /** Optional extra debit during an active round (e.g. Blackjack Double Down or Split) */
  readonly additionalWager?: MinorUnits;
}

export interface StatefulGameLogic<TConfig, TAction, TServerState, TPublicState> {
  readonly kind: "stateful";
  readonly manifest: GameManifest;
  validateConfig(raw: unknown): TConfig;
  validateAction(raw: unknown): TAction;
  start(params: {
    wager: MinorUnits;
    config: TConfig;
    rng: RngSource;
  }): StatefulStepResult<TServerState, TPublicState>;
  applyAction(params: {
    wager: MinorUnits;
    serverState: TServerState;
    action: TAction;
    rng: RngSource;
  }): StatefulStepResult<TServerState, TPublicState>;
  toPublicState(serverState: TServerState, revealSecrets: boolean): TPublicState;
}

export type AnyGameLogic =
  | SingleStepGameLogic<unknown, unknown>
  | StatefulGameLogic<unknown, unknown, unknown, unknown>;

/**
 * Transport abstraction implemented by both the local Sandbox (in-memory)
 * and the full-stack Next.js Web App (Fastify REST + WebSocket client).
 */
export interface GameTransport {
  getBalance(): Promise<MinorUnits>;
  refillFaucet?(): Promise<MinorUnits>;
  placeBet<TConfig, TState>(
    slug: string,
    wager: MinorUnits,
    config: TConfig,
  ): Promise<RoundOutcome<TState>>;
  sendAction<TAction, TState>(
    slug: string,
    roundId: string,
    action: TAction,
  ): Promise<RoundOutcome<TState>>;
  getActiveRound<TState>(slug: string): Promise<RoundOutcome<TState> | null>;
  getFairnessState(): Promise<FairnessState>;
  rotateSeeds?(nextClientSeed?: string): Promise<{
    previousServerSeed: string;
    previousServerSeedHash: string;
    next: FairnessState;
  }>;
  setClientSeed?(clientSeed: string): Promise<FairnessState>;
}

export interface GameRendererHandle {
  destroy(): void;
  resize?(width: number, height: number): void;
}

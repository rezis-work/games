import type { MinorUnits } from "./money.js";

export type GameCategory = "originals" | "slots" | "table";

export type GameMode = "single-step" | "stateful" | "realtime";

export type RoundStatus = "active" | "won" | "lost" | "push" | "cashed_out";

export interface GameManifest {
  readonly slug: string;
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly category: GameCategory;
  readonly mode: GameMode;
  /** Theoretical return-to-player as a ratio (e.g. 0.99 = 99%) */
  readonly rtp: number;
  /** Theoretical house edge as a ratio (e.g. 0.01 = 1%) */
  readonly houseEdge: number;
  readonly minBet: MinorUnits;
  readonly maxBet: MinorUnits;
  readonly maxPayoutMultiplier: number;
  readonly accentColor: string;
}

export interface ProvablyFairProof {
  readonly serverSeedHash: string;
  readonly clientSeed: string;
  readonly nonce: number;
  /** Only populated once the server seed has been rotated and revealed */
  readonly serverSeed?: string;
}

export interface FairnessState {
  readonly serverSeedHash: string;
  readonly clientSeed: string;
  readonly nonce: number;
}

export interface RoundOutcome<TPublicState = unknown> {
  readonly roundId: string;
  readonly gameSlug: string;
  readonly status: RoundStatus;
  readonly wager: MinorUnits;
  readonly payout: MinorUnits;
  readonly multiplier: number;
  readonly state: TPublicState;
  readonly proof: ProvablyFairProof;
  readonly createdAt: string;
}

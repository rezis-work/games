import {
  type FairnessState,
  type GameRegistry,
  type GameTransport,
  type MinorUnits,
  type RoundOutcome,
  assertValidWager,
} from "@casino/game-sdk";
import { ProvablyFairRng, generateSeed, hashServerSeed } from "@casino/rng";

interface StoredActiveRound {
  roundId: string;
  slug: string;
  wager: MinorUnits;
  serverState: unknown;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  createdAt: string;
}

/**
 * Local in-memory casino backend simulator for `apps/sandbox`.
 * Implements the exact same GameTransport contract that `apps/web` will later
 * wire to the real Fastify + PostgreSQL API in Phase 5.
 */
export class MockCasinoTransport implements GameTransport {
  private balance: MinorUnits;
  private serverSeed: string;
  private serverSeedHash: string;
  private clientSeed: string;
  private nonce = 0;
  private readonly activeRounds = new Map<string, StoredActiveRound>();
  private readonly registry: GameRegistry;

  constructor(registry: GameRegistry, initialBalance: MinorUnits = 100_000) {
    this.registry = registry;
    this.balance = initialBalance;
    this.serverSeed = generateSeed(32);
    this.serverSeedHash = hashServerSeed(this.serverSeed);
    this.clientSeed = "player-sandbox-seed";
  }

  async getBalance(): Promise<MinorUnits> {
    return this.balance;
  }

  async refillFaucet(): Promise<MinorUnits> {
    this.balance += 100_000; // +$1,000.00 play money
    return this.balance;
  }

  async getFairnessState(): Promise<FairnessState> {
    return {
      serverSeedHash: this.serverSeedHash,
      clientSeed: this.clientSeed,
      nonce: this.nonce,
    };
  }

  async setClientSeed(clientSeed: string): Promise<FairnessState> {
    const trimmed = clientSeed.trim();
    if (!trimmed) {
      throw new Error("Client seed cannot be empty");
    }
    this.clientSeed = trimmed;
    return this.getFairnessState();
  }

  async rotateSeeds(nextClientSeed?: string): Promise<{
    previousServerSeed: string;
    previousServerSeedHash: string;
    next: FairnessState;
  }> {
    if (this.activeRounds.size > 0) {
      throw new Error("Finish active game rounds before rotating seeds");
    }
    const previousServerSeed = this.serverSeed;
    const previousServerSeedHash = this.serverSeedHash;

    this.serverSeed = generateSeed(32);
    this.serverSeedHash = hashServerSeed(this.serverSeed);
    this.nonce = 0;
    if (nextClientSeed?.trim()) {
      this.clientSeed = nextClientSeed.trim();
    }

    return {
      previousServerSeed,
      previousServerSeedHash,
      next: await this.getFairnessState(),
    };
  }

  /** Helper for Phase 0 RNG live test roll */
  rollDemoFloat(): { value: number; nonce: number; serverSeedHash: string; clientSeed: string } {
    const currentNonce = this.nonce;
    const rng = new ProvablyFairRng({
      serverSeed: this.serverSeed,
      clientSeed: this.clientSeed,
      nonce: currentNonce,
    });
    this.nonce += 1;
    return {
      value: rng.nextFloat(),
      nonce: currentNonce,
      serverSeedHash: this.serverSeedHash,
      clientSeed: this.clientSeed,
    };
  }

  async placeBet<TConfig, TState>(
    slug: string,
    wager: MinorUnits,
    rawConfig: TConfig,
  ): Promise<RoundOutcome<TState>> {
    const game = this.registry.getOrThrow(slug);
    assertValidWager(wager, game.manifest.minBet, game.manifest.maxBet);

    if (this.balance < wager) {
      throw new Error("Insufficient balance — use the Faucet button to add play credits");
    }
    if (this.activeRounds.has(slug)) {
      throw new Error(`An active round already exists for "${slug}"`);
    }

    const config = game.validateConfig(rawConfig);
    const roundNonce = this.nonce;
    this.nonce += 1;
    this.balance -= wager;

    const rng = new ProvablyFairRng({
      serverSeed: this.serverSeed,
      clientSeed: this.clientSeed,
      nonce: roundNonce,
    });

    const roundId = `rnd_${Date.now().toString(36)}_${roundNonce}`;
    const createdAt = new Date().toISOString();

    if (game.kind === "single-step") {
      const result = game.resolve({ wager, config, rng });
      this.balance += result.payout;

      return {
        roundId,
        gameSlug: slug,
        status: result.status,
        wager,
        payout: result.payout,
        multiplier: result.multiplier,
        state: result.outcome as TState,
        proof: {
          serverSeedHash: this.serverSeedHash,
          clientSeed: this.clientSeed,
          nonce: roundNonce,
        },
        createdAt,
      };
    }

    const step = game.start({ wager, config, rng });
    if (step.status === "active") {
      this.activeRounds.set(slug, {
        roundId,
        slug,
        wager,
        serverState: step.serverState,
        serverSeedHash: this.serverSeedHash,
        clientSeed: this.clientSeed,
        nonce: roundNonce,
        createdAt,
      });
    } else {
      this.balance += step.payout;
    }

    return {
      roundId,
      gameSlug: slug,
      status: step.status,
      wager,
      payout: step.payout,
      multiplier: step.multiplier,
      state: step.publicState as TState,
      proof: {
        serverSeedHash: this.serverSeedHash,
        clientSeed: this.clientSeed,
        nonce: roundNonce,
      },
      createdAt,
    };
  }

  async sendAction<TAction, TState>(
    slug: string,
    roundId: string,
    rawAction: TAction,
  ): Promise<RoundOutcome<TState>> {
    const game = this.registry.getOrThrow(slug);
    if (game.kind !== "stateful") {
      throw new Error(`Game "${slug}" does not support stateful actions`);
    }
    const active = this.activeRounds.get(slug);
    if (!active || active.roundId !== roundId) {
      throw new Error("No matching active round found");
    }

    const action = game.validateAction(rawAction);
    const rng = new ProvablyFairRng({
      serverSeed: this.serverSeed,
      clientSeed: active.clientSeed,
      nonce: active.nonce,
    });

    const step = game.applyAction({
      wager: active.wager,
      serverState: active.serverState,
      action,
      rng,
    });

    if (step.additionalWager && step.additionalWager > 0) {
      if (this.balance < step.additionalWager) {
        throw new Error("Insufficient balance for additional wager");
      }
      this.balance -= step.additionalWager;
      active.wager += step.additionalWager;
    }

    active.serverState = step.serverState;

    if (step.status !== "active") {
      this.activeRounds.delete(slug);
      this.balance += step.payout;
    }

    return {
      roundId: active.roundId,
      gameSlug: slug,
      status: step.status,
      wager: active.wager,
      payout: step.payout,
      multiplier: step.multiplier,
      state: step.publicState as TState,
      proof: {
        serverSeedHash: active.serverSeedHash,
        clientSeed: active.clientSeed,
        nonce: active.nonce,
      },
      createdAt: active.createdAt,
    };
  }

  async getActiveRound<TState>(slug: string): Promise<RoundOutcome<TState> | null> {
    const active = this.activeRounds.get(slug);
    if (!active) return null;
    const game = this.registry.getOrThrow(slug);
    if (game.kind !== "stateful") return null;

    return {
      roundId: active.roundId,
      gameSlug: slug,
      status: "active",
      wager: active.wager,
      payout: 0,
      multiplier: 0,
      state: game.toPublicState(active.serverState, false) as TState,
      proof: {
        serverSeedHash: active.serverSeedHash,
        clientSeed: active.clientSeed,
        nonce: active.nonce,
      },
      createdAt: active.createdAt,
    };
  }
}

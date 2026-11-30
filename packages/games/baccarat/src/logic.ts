import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { BACCARAT_MANIFEST } from "./manifest.js";

export type BaccaratSuit = "spades" | "hearts" | "diamonds" | "clubs";
export type BaccaratRank =
  | "A"
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "10"
  | "J"
  | "Q"
  | "K";

export interface BaccaratCard {
  readonly rank: BaccaratRank;
  readonly suit: BaccaratSuit;
  readonly value: number; // 0..9
}

export type BaccaratWinner = "player" | "banker" | "tie";

export interface BaccaratBets {
  readonly player: MinorUnits;
  readonly banker: MinorUnits;
  readonly tie: MinorUnits;
}

export interface BaccaratConfig {
  readonly bets: BaccaratBets;
}

export interface BaccaratOutcome {
  readonly playerCards: readonly BaccaratCard[];
  readonly bankerCards: readonly BaccaratCard[];
  readonly playerTotal: number;
  readonly bankerTotal: number;
  readonly winner: BaccaratWinner;
  readonly natural: boolean;
  readonly bets: BaccaratBets;
  readonly payoutBreakdown: {
    readonly player: MinorUnits;
    readonly banker: MinorUnits;
    readonly tie: MinorUnits;
  };
}

const SUITS: readonly BaccaratSuit[] = ["spades", "hearts", "diamonds", "clubs"];
const RANKS: readonly BaccaratRank[] = [
  "A",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
];

export function baccaratCardValue(rank: BaccaratRank): number {
  if (rank === "A") return 1;
  if (rank === "10" || rank === "J" || rank === "Q" || rank === "K") return 0;
  return Number.parseInt(rank, 10);
}

export function handTotal(cards: readonly BaccaratCard[]): number {
  let sum = 0;
  for (const c of cards) {
    sum += c.value;
  }
  return sum % 10;
}

function buildEightDeckShoe(): BaccaratCard[] {
  const shoe: BaccaratCard[] = [];
  for (let d = 0; d < 8; d++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        shoe.push({ rank, suit, value: baccaratCardValue(rank) });
      }
    }
  }
  return shoe;
}

function drawUniqueCards(rng: RngSource, count: number): BaccaratCard[] {
  const shoe = buildEightDeckShoe();
  const drawn: BaccaratCard[] = [];
  for (let i = 0; i < count; i++) {
    const j = i + rng.nextInt(shoe.length - i);
    const picked = shoe[j]!;
    shoe[j] = shoe[i]!;
    shoe[i] = picked;
    drawn.push(picked);
  }
  return drawn;
}

export function shouldBankerDraw(bankerTotal: number, playerThirdValue: number | null): boolean {
  if (playerThirdValue === null) {
    return bankerTotal <= 5;
  }
  if (bankerTotal <= 2) return true;
  if (bankerTotal === 3) return playerThirdValue !== 8;
  if (bankerTotal === 4) return playerThirdValue >= 2 && playerThirdValue <= 7;
  if (bankerTotal === 5) return playerThirdValue >= 4 && playerThirdValue <= 7;
  if (bankerTotal === 6) return playerThirdValue === 6 || playerThirdValue === 7;
  return false;
}

export function validateBaccaratConfig(raw: unknown): BaccaratConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Baccarat config must be an object");
  }
  const betsRaw = (raw as Record<string, unknown>).bets;
  if (typeof betsRaw !== "object" || betsRaw === null) {
    throw new Error("Baccarat config.bets must be an object");
  }
  const b = betsRaw as Record<string, unknown>;
  const parseAmount = (v: unknown, name: string): MinorUnits => {
    if (v === undefined || v === null) return 0;
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0) {
      throw new Error(`Baccarat ${name} bet must be a non-negative integer`);
    }
    return v;
  };
  const player = parseAmount(b.player, "player");
  const banker = parseAmount(b.banker, "banker");
  const tie = parseAmount(b.tie, "tie");
  if (player + banker + tie <= 0) {
    throw new Error("At least one Baccarat bet (player, banker, or tie) must be > 0");
  }
  return { bets: { player, banker, tie } };
}

export function resolveBaccaratRound(params: {
  wager: MinorUnits;
  config: BaccaratConfig;
  rng: RngSource;
}): SingleStepResult<BaccaratOutcome> {
  assertValidWager(params.wager, BACCARAT_MANIFEST.minBet, BACCARAT_MANIFEST.maxBet);
  const config = validateBaccaratConfig(params.config);
  const totalBet = config.bets.player + config.bets.banker + config.bets.tie;
  if (totalBet !== params.wager) {
    throw new Error(`Total Baccarat bets (${totalBet}) must equal wager (${params.wager})`);
  }

  // Draw up to 6 cards from a fresh 8-deck shoe without replacement
  const drawn = drawUniqueCards(params.rng, 6);
  const playerCards: BaccaratCard[] = [drawn[0]!, drawn[2]!];
  const bankerCards: BaccaratCard[] = [drawn[1]!, drawn[3]!];
  let cursor = 4;

  const initPlayer = handTotal(playerCards);
  const initBanker = handTotal(bankerCards);
  const natural = initPlayer >= 8 || initBanker >= 8;

  if (!natural) {
    let playerThirdValue: number | null = null;
    if (initPlayer <= 5) {
      const p3 = drawn[cursor++]!;
      playerCards.push(p3);
      playerThirdValue = p3.value;
    }
    if (shouldBankerDraw(initBanker, playerThirdValue)) {
      bankerCards.push(drawn[cursor++]!);
    }
  }

  const playerTotal = handTotal(playerCards);
  const bankerTotal = handTotal(bankerCards);
  const winner: BaccaratWinner =
    playerTotal > bankerTotal ? "player" : bankerTotal > playerTotal ? "banker" : "tie";

  let playerPayout = 0;
  let bankerPayout = 0;
  let tiePayout = 0;

  if (winner === "player") {
    playerPayout = calculatePayout(config.bets.player, 2);
  } else if (winner === "banker") {
    bankerPayout = calculatePayout(config.bets.banker, 1.95);
  } else {
    // Tie pushes Player & Banker stakes back (1.0x) and pays Tie at 9.0x (8:1 + stake)
    playerPayout = config.bets.player;
    bankerPayout = config.bets.banker;
    tiePayout = calculatePayout(config.bets.tie, 9);
  }

  const totalPayout = playerPayout + bankerPayout + tiePayout;
  const multiplier = Math.round((totalPayout / params.wager) * 10_000) / 10_000;

  return {
    status: totalPayout > 0 ? "won" : "lost",
    payout: totalPayout,
    multiplier,
    outcome: {
      playerCards,
      bankerCards,
      playerTotal,
      bankerTotal,
      winner,
      natural,
      bets: config.bets,
      payoutBreakdown: {
        player: playerPayout,
        banker: bankerPayout,
        tie: tiePayout,
      },
    },
  };
}

export const baccaratGameLogic: SingleStepGameLogic<BaccaratConfig, BaccaratOutcome> = {
  kind: "single-step",
  manifest: BACCARAT_MANIFEST,
  validateConfig: validateBaccaratConfig,
  resolve: resolveBaccaratRound,
};

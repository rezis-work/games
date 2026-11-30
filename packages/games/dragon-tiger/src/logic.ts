import {
  type MinorUnits,
  type SingleStepGameLogic,
  type SingleStepResult,
  assertValidWager,
  calculatePayout,
} from "@casino/game-sdk";
import type { RngSource } from "@casino/rng";
import { DRAGON_TIGER_MANIFEST } from "./manifest.js";

export type DTSuit = "spades" | "hearts" | "diamonds" | "clubs";
export type DTRank = "A" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K";

export interface DTCard {
  readonly rank: DTRank;
  readonly suit: DTSuit;
  readonly value: number; // 1 (Ace low) .. 13 (King high)
}

export type DTWinner = "dragon" | "tiger" | "tie";

export interface DragonTigerBets {
  readonly dragon: MinorUnits;
  readonly tiger: MinorUnits;
  readonly tie: MinorUnits;
  readonly suitedTie: MinorUnits;
}

export interface DragonTigerConfig {
  readonly bets: DragonTigerBets;
}

export interface DragonTigerOutcome {
  readonly dragonCard: DTCard;
  readonly tigerCard: DTCard;
  readonly winner: DTWinner;
  readonly isSuitedTie: boolean;
  readonly bets: DragonTigerBets;
  readonly payoutBreakdown: {
    readonly dragon: MinorUnits;
    readonly tiger: MinorUnits;
    readonly tie: MinorUnits;
    readonly suitedTie: MinorUnits;
  };
}

const SUITS: readonly DTSuit[] = ["spades", "hearts", "diamonds", "clubs"];
const RANKS: readonly DTRank[] = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

function drawTwoCardsFromEightDecks(rng: RngSource): [DTCard, DTCard] {
  const shoe: DTCard[] = [];
  for (let d = 0; d < 8; d++) {
    for (const suit of SUITS) {
      for (let r = 0; r < RANKS.length; r++) {
        shoe.push({ rank: RANKS[r]!, suit, value: r + 1 });
      }
    }
  }
  const idx1 = rng.nextInt(shoe.length);
  const c1 = shoe[idx1]!;
  shoe[idx1] = shoe[shoe.length - 1]!;
  shoe.pop();
  const idx2 = rng.nextInt(shoe.length);
  const c2 = shoe[idx2]!;
  return [c1, c2];
}

export function validateDragonTigerConfig(raw: unknown): DragonTigerConfig {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("Dragon Tiger config must be an object");
  }
  const betsRaw = (raw as Record<string, unknown>).bets;
  if (typeof betsRaw !== "object" || betsRaw === null) {
    throw new Error("Dragon Tiger config.bets must be an object");
  }
  const b = betsRaw as Record<string, unknown>;
  const parseAmt = (v: unknown, label: string): MinorUnits => {
    if (v === undefined || v === null) return 0;
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0) {
      throw new Error(`Dragon Tiger ${label} bet must be a non-negative integer`);
    }
    return v;
  };

  const dragon = parseAmt(b.dragon, "dragon");
  const tiger = parseAmt(b.tiger, "tiger");
  const tie = parseAmt(b.tie, "tie");
  const suitedTie = parseAmt(b.suitedTie, "suitedTie");

  if (dragon + tiger + tie + suitedTie <= 0) {
    throw new Error("At least one Dragon Tiger bet must be > 0");
  }
  return { bets: { dragon, tiger, tie, suitedTie } };
}

export function resolveDragonTigerRound(params: {
  wager: MinorUnits;
  config: DragonTigerConfig;
  rng: RngSource;
}): SingleStepResult<DragonTigerOutcome> {
  assertValidWager(params.wager, DRAGON_TIGER_MANIFEST.minBet, DRAGON_TIGER_MANIFEST.maxBet);
  const config = validateDragonTigerConfig(params.config);
  const totalBet = config.bets.dragon + config.bets.tiger + config.bets.tie + config.bets.suitedTie;
  if (totalBet !== params.wager) {
    throw new Error(`Total Dragon Tiger bets (${totalBet}) must equal wager (${params.wager})`);
  }

  const [dragonCard, tigerCard] = drawTwoCardsFromEightDecks(params.rng);
  const winner: DTWinner =
    dragonCard.value > tigerCard.value
      ? "dragon"
      : tigerCard.value > dragonCard.value
        ? "tiger"
        : "tie";
  const isSuitedTie = winner === "tie" && dragonCard.suit === tigerCard.suit;

  let dragonPayout = 0;
  let tigerPayout = 0;
  let tiePayout = 0;
  let suitedTiePayout = 0;

  if (winner === "dragon") {
    dragonPayout = calculatePayout(config.bets.dragon, 2);
  } else if (winner === "tiger") {
    tigerPayout = calculatePayout(config.bets.tiger, 2);
  } else {
    // Authentic VIP Dragon Tiger rule: half of Dragon/Tiger stake is returned on Tie
    dragonPayout = calculatePayout(config.bets.dragon, 0.5);
    tigerPayout = calculatePayout(config.bets.tiger, 0.5);
    tiePayout = calculatePayout(config.bets.tie, 12);
    if (isSuitedTie) {
      suitedTiePayout = calculatePayout(config.bets.suitedTie, 51);
    }
  }

  const totalPayout = dragonPayout + tigerPayout + tiePayout + suitedTiePayout;
  const multiplier = Math.round((totalPayout / params.wager) * 10_000) / 10_000;

  return {
    status: totalPayout > 0 ? "won" : "lost",
    payout: totalPayout,
    multiplier,
    outcome: {
      dragonCard,
      tigerCard,
      winner,
      isSuitedTie,
      bets: config.bets,
      payoutBreakdown: {
        dragon: dragonPayout,
        tiger: tigerPayout,
        tie: tiePayout,
        suitedTie: suitedTiePayout,
      },
    },
  };
}

export const dragonTigerGameLogic: SingleStepGameLogic<DragonTigerConfig, DragonTigerOutcome> = {
  kind: "single-step",
  manifest: DRAGON_TIGER_MANIFEST,
  validateConfig: validateDragonTigerConfig,
  resolve: resolveDragonTigerRound,
};

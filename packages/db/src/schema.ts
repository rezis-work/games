import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  username: varchar("username", { length: 32 }).notNull().unique(),
  email: varchar("email", { length: 255 }).unique(),
  passwordHash: text("password_hash"),
  isGuest: boolean("is_guest").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const wallets = pgTable(
  "wallets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Balance stored strictly in integer minor units (100 = $1.00) */
    balance: bigint("balance", { mode: "number" }).notNull().default(100_000),
    lastFaucetAt: timestamp("last_faucet_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [check("wallets_balance_non_negative", sql`${table.balance} >= 0`)],
);

export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    walletId: uuid("wallet_id")
      .notNull()
      .references(() => wallets.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 24 }).notNull(),
    /** Signed minor-unit delta: negative for debits, positive for credits */
    amount: bigint("amount", { mode: "number" }).notNull(),
    balanceAfter: bigint("balance_after", { mode: "number" }).notNull(),
    roundId: uuid("round_id"),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("ledger_user_created_idx").on(table.userId, table.createdAt)],
);

export const seedPairs = pgTable(
  "seed_pairs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    serverSeed: varchar("server_seed", { length: 128 }).notNull(),
    serverSeedHash: varchar("server_seed_hash", { length: 64 }).notNull(),
    clientSeed: varchar("client_seed", { length: 128 }).notNull(),
    nonce: integer("nonce").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    revealedAt: timestamp("revealed_at", { withTimezone: true }),
  },
  (table) => [index("seed_pairs_user_active_idx").on(table.userId, table.active)],
);

export const gameRounds = pgTable(
  "game_rounds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gameSlug: varchar("game_slug", { length: 32 }).notNull(),
    status: varchar("status", { length: 16 }).notNull(),
    wager: bigint("wager", { mode: "number" }).notNull(),
    payout: bigint("payout", { mode: "number" }).notNull().default(0),
    multiplier: doublePrecision("multiplier").notNull().default(0),
    seedPairId: uuid("seed_pair_id")
      .notNull()
      .references(() => seedPairs.id),
    nonce: integer("nonce").notNull(),
    config: jsonb("config").notNull(),
    serverState: jsonb("server_state"),
    publicState: jsonb("public_state").notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (table) => [
    index("rounds_user_game_status_idx").on(table.userId, table.gameSlug, table.status),
    index("rounds_created_idx").on(table.createdAt),
  ],
);

export const friendships = pgTable(
  "friendships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requesterId: uuid("requester_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    addresseeId: uuid("addressee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** 'pending' | 'accepted' | 'declined' */
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("friendships_pair_unique").on(table.requesterId, table.addresseeId),
    index("friendships_requester_idx").on(table.requesterId),
    index("friendships_addressee_idx").on(table.addresseeId),
  ],
);

export const backgammonMatches = pgTable(
  "backgammon_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    whiteUserId: uuid("white_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Null when playing against an NPC bot */
    blackUserId: uuid("black_user_id").references(() => users.id, { onDelete: "cascade" }),
    isBotMatch: boolean("is_bot_match").notNull().default(false),
    /** NPC difficulty when isBotMatch=true: "beginner" | "professional" | "guru" */
    botProfile: varchar("bot_profile", { length: 16 }),
    /** 'invited' | 'negotiating' | 'playing' | 'finished' | 'declined' | 'closed' */
    status: varchar("status", { length: 16 }).notNull().default("invited"),
    /** Agreed stake per player in minor units (default 5000 = $50.00) */
    wager: bigint("wager", { mode: "number" }).notNull().default(5_000),
    proposedByUserId: uuid("proposed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    whiteReady: boolean("white_ready").notNull().default(false),
    blackReady: boolean("black_ready").notNull().default(false),
    whiteRematch: boolean("white_rematch").notNull().default(false),
    blackRematch: boolean("black_rematch").notNull().default(false),
    whiteScore: integer("white_score").notNull().default(0),
    blackScore: integer("black_score").notNull().default(0),
    gamesPlayed: integer("games_played").notNull().default(0),
    boardState: jsonb("board_state"),
    winnerUserId: uuid("winner_user_id").references(() => users.id, { onDelete: "set null" }),
    winType: varchar("win_type", { length: 16 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("bg_matches_white_idx").on(table.whiteUserId, table.status),
    index("bg_matches_black_idx").on(table.blackUserId, table.status),
    index("bg_matches_updated_idx").on(table.updatedAt),
  ],
);

export const backgammonStats = pgTable(
  "backgammon_stats",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    elo: integer("elo").notNull().default(1200),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    winStreak: integer("win_streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    netProfit: bigint("net_profit", { mode: "number" }).notNull().default(0),
    totalWagered: bigint("total_wagered", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("bg_stats_elo_idx").on(table.elo)],
);

export const durakMatches = pgTable(
  "durak_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    p1UserId: uuid("p1_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Null when playing against an NPC bot */
    p2UserId: uuid("p2_user_id").references(() => users.id, { onDelete: "cascade" }),
    isBotMatch: boolean("is_bot_match").notNull().default(false),
    /** NPC difficulty when isBotMatch=true: "beginner" | "professional" | "guru" */
    botProfile: varchar("bot_profile", { length: 16 }),
    /**
     * pending_invite -> negotiating -> playing -> game_over -> finished
     * declined / cancelled
     */
    status: varchar("status", { length: 24 }).notNull().default("pending_invite"),
    /** "podkidnoy" | "perevodnoy" */
    variant: varchar("variant", { length: 16 }).notNull().default("podkidnoy"),
    /** Agreed stake per player in minor units (default $50.00 = 5000). */
    wager: bigint("wager", { mode: "number" }).notNull().default(5_000),
    proposedByUserId: uuid("proposed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    p1Ready: boolean("p1_ready").notNull().default(false),
    p2Ready: boolean("p2_ready").notNull().default(false),
    p1Rematch: boolean("p1_rematch").notNull().default(false),
    p2Rematch: boolean("p2_rematch").notNull().default(false),
    p1Score: integer("p1_score").notNull().default(0),
    p2Score: integer("p2_score").notNull().default(0),
    draws: integer("draws").notNull().default(0),
    gamesPlayed: integer("games_played").notNull().default(0),
    gameState: jsonb("game_state"),
    winnerUserId: uuid("winner_user_id").references(() => users.id, { onDelete: "set null" }),
    winReason: varchar("win_reason", { length: 16 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("durak_matches_p1_idx").on(table.p1UserId, table.status),
    index("durak_matches_p2_idx").on(table.p2UserId, table.status),
    index("durak_matches_updated_idx").on(table.updatedAt),
  ],
);

export const durakStats = pgTable(
  "durak_stats",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    elo: integer("elo").notNull().default(1200),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    draws: integer("draws").notNull().default(0),
    winStreak: integer("win_streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    netProfit: bigint("net_profit", { mode: "number" }).notNull().default(0),
    totalWagered: bigint("total_wagered", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("durak_stats_elo_idx").on(table.elo)],
);

export const matchMessages = pgTable(
  "match_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** "backgammon" | "durak" | "joker" */
    gameSlug: varchar("game_slug", { length: 24 }).notNull(),
    matchId: uuid("match_id").notNull(),
    senderUserId: uuid("sender_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: varchar("body", { length: 300 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("match_messages_room_idx").on(table.gameSlug, table.matchId, table.createdAt)],
);

export const jokerMatches = pgTable(
  "joker_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    hostUserId: uuid("host_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** lobby -> playing -> game_over -> finished | cancelled */
    status: varchar("status", { length: 24 }).notNull().default("lobby"),
    /** "standard" (24 hands) | "nines" (16 hands) */
    variant: varchar("variant", { length: 16 }).notNull().default("standard"),
    /** "solo" (4-Player Solo / თავისთვის) | "pairs" (2v2 Pairs / პარაში) */
    teamMode: varchar("team_mode", { length: 12 }).notNull().default("solo"),
    /** Double-Pass (0+0 / 0) bonus in 2v2 Pairs: 100 (Tbilisi default) or 50 */
    doublePassBonus: integer("double_pass_bonus").notNull().default(100),
    /** "fixed" (-200/-500) | "per_trick" (-100/missed trick) */
    khishtiMode: varchar("khishti_mode", { length: 16 }).notNull().default("fixed"),
    /** Agreed stake per human player in minor units (default $50.00 = 5000). */
    wager: bigint("wager", { mode: "number" }).notNull().default(5_000),
    proposedByUserId: uuid("proposed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seat0UserId: uuid("seat0_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seat1UserId: uuid("seat1_user_id").references(() => users.id, { onDelete: "set null" }),
    seat2UserId: uuid("seat2_user_id").references(() => users.id, { onDelete: "set null" }),
    seat3UserId: uuid("seat3_user_id").references(() => users.id, { onDelete: "set null" }),
    /** "human" | "bot" | "invited" | "open" */
    seat0Type: varchar("seat0_type", { length: 12 }).notNull().default("human"),
    seat1Type: varchar("seat1_type", { length: 12 }).notNull().default("open"),
    seat2Type: varchar("seat2_type", { length: 12 }).notNull().default("open"),
    seat3Type: varchar("seat3_type", { length: 12 }).notNull().default("open"),
    /** NPC personality when seat is a bot: beginner | intermediate | master | guru | hammer | selfish | gambler */
    seat1BotProfile: varchar("seat1_bot_profile", { length: 16 }).notNull().default("intermediate"),
    seat2BotProfile: varchar("seat2_bot_profile", { length: 16 }).notNull().default("intermediate"),
    seat3BotProfile: varchar("seat3_bot_profile", { length: 16 }).notNull().default("intermediate"),
    seat0Ready: boolean("seat0_ready").notNull().default(false),
    seat1Ready: boolean("seat1_ready").notNull().default(false),
    seat2Ready: boolean("seat2_ready").notNull().default(false),
    seat3Ready: boolean("seat3_ready").notNull().default(false),
    seat0Rematch: boolean("seat0_rematch").notNull().default(false),
    seat1Rematch: boolean("seat1_rematch").notNull().default(false),
    seat2Rematch: boolean("seat2_rematch").notNull().default(false),
    seat3Rematch: boolean("seat3_rematch").notNull().default(false),
    seat0SeriesWins: integer("seat0_series_wins").notNull().default(0),
    seat1SeriesWins: integer("seat1_series_wins").notNull().default(0),
    seat2SeriesWins: integer("seat2_series_wins").notNull().default(0),
    seat3SeriesWins: integer("seat3_series_wins").notNull().default(0),
    gamesPlayed: integer("games_played").notNull().default(0),
    escrowPot: bigint("escrow_pot", { mode: "number" }).notNull().default(0),
    escrowedUserIds: jsonb("escrowed_user_ids").notNull().default([]),
    gameState: jsonb("game_state"),
    winnerSeat: integer("winner_seat"),
    winnerUserId: uuid("winner_user_id").references(() => users.id, { onDelete: "set null" }),
    winReason: varchar("win_reason", { length: 24 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("joker_matches_s0_idx").on(table.seat0UserId, table.status),
    index("joker_matches_s1_idx").on(table.seat1UserId, table.status),
    index("joker_matches_s2_idx").on(table.seat2UserId, table.status),
    index("joker_matches_s3_idx").on(table.seat3UserId, table.status),
    index("joker_matches_updated_idx").on(table.updatedAt),
  ],
);

export const jokerStats = pgTable(
  "joker_stats",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    elo: integer("elo").notNull().default(1200),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    gamesPlayed: integer("games_played").notNull().default(0),
    premiumsEarned: integer("premiums_earned").notNull().default(0),
    highestScore: integer("highest_score").notNull().default(0),
    winStreak: integer("win_streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    netProfit: bigint("net_profit", { mode: "number" }).notNull().default(0),
    totalWagered: bigint("total_wagered", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("joker_stats_elo_idx").on(table.elo)],
);

export const chessMatches = pgTable(
  "chess_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** Null only when player chose Black vs NPC Bot */
    whiteUserId: uuid("white_user_id").references(() => users.id, { onDelete: "cascade" }),
    /** Null when playing against an NPC bot as White */
    blackUserId: uuid("black_user_id").references(() => users.id, { onDelete: "cascade" }),
    isBotMatch: boolean("is_bot_match").notNull().default(false),
    /** NPC difficulty when isBotMatch=true: "beginner" | "professional" | "guru" */
    botProfile: varchar("bot_profile", { length: 16 }),
    /** 'invited' | 'negotiating' | 'playing' | 'finished' | 'declined' | 'closed' */
    status: varchar("status", { length: 16 }).notNull().default("invited"),
    /** Agreed stake per player in minor units (default 5000 = $50.00; 0 for NPC practice) */
    wager: bigint("wager", { mode: "number" }).notNull().default(5_000),
    proposedByUserId: uuid("proposed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    whiteReady: boolean("white_ready").notNull().default(false),
    blackReady: boolean("black_ready").notNull().default(false),
    whiteRematch: boolean("white_rematch").notNull().default(false),
    blackRematch: boolean("black_rematch").notNull().default(false),
    whiteScore: integer("white_score").notNull().default(0),
    blackScore: integer("black_score").notNull().default(0),
    draws: integer("draws").notNull().default(0),
    gamesPlayed: integer("games_played").notNull().default(0),
    boardState: jsonb("board_state"),
    winnerUserId: uuid("winner_user_id").references(() => users.id, { onDelete: "set null" }),
    winReason: varchar("win_reason", { length: 32 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("chess_matches_white_idx").on(table.whiteUserId, table.status),
    index("chess_matches_black_idx").on(table.blackUserId, table.status),
    index("chess_matches_updated_idx").on(table.updatedAt),
  ],
);

export const chessStats = pgTable(
  "chess_stats",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    elo: integer("elo").notNull().default(1200),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    draws: integer("draws").notNull().default(0),
    winStreak: integer("win_streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    netProfit: bigint("net_profit", { mode: "number" }).notNull().default(0),
    totalWagered: bigint("total_wagered", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("chess_stats_elo_idx").on(table.elo)],
);

export const buraMatches = pgTable(
  "bura_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    p1UserId: uuid("p1_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Null when playing against an NPC bot */
    p2UserId: uuid("p2_user_id").references(() => users.id, { onDelete: "cascade" }),
    isBotMatch: boolean("is_bot_match").notNull().default(false),
    /** NPC difficulty when isBotMatch=true: "beginner" | "professional" | "guru" */
    botProfile: varchar("bot_profile", { length: 16 }),
    /** 'pending_invite' | 'negotiating' | 'playing' | 'game_over' | 'finished' | 'declined' */
    status: varchar("status", { length: 20 }).notNull().default("pending_invite"),
    /** Match target score: 11 or 21 */
    targetScore: integer("target_score").notNull().default(11),
    /** Agreed stake per player in minor units (default 5000 = $50.00; 0 for NPC practice) */
    wager: bigint("wager", { mode: "number" }).notNull().default(5_000),
    proposedByUserId: uuid("proposed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    p1Ready: boolean("p1_ready").notNull().default(false),
    p2Ready: boolean("p2_ready").notNull().default(false),
    p1Rematch: boolean("p1_rematch").notNull().default(false),
    p2Rematch: boolean("p2_rematch").notNull().default(false),
    p1Score: integer("p1_score").notNull().default(0),
    p2Score: integer("p2_score").notNull().default(0),
    gamesPlayed: integer("games_played").notNull().default(0),
    gameState: jsonb("game_state"),
    winnerUserId: uuid("winner_user_id").references(() => users.id, { onDelete: "set null" }),
    winReason: varchar("win_reason", { length: 24 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("bura_matches_p1_idx").on(table.p1UserId, table.status),
    index("bura_matches_p2_idx").on(table.p2UserId, table.status),
    index("bura_matches_updated_idx").on(table.updatedAt),
  ],
);

export const buraStats = pgTable(
  "bura_stats",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    elo: integer("elo").notNull().default(1200),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    burasHit: integer("buras_hit").notNull().default(0),
    winStreak: integer("win_streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    netProfit: bigint("net_profit", { mode: "number" }).notNull().default(0),
    totalWagered: bigint("total_wagered", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("bura_stats_elo_idx").on(table.elo)],
);

export const dominoMatches = pgTable(
  "domino_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    p1UserId: uuid("p1_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Null when playing against an NPC bot */
    p2UserId: uuid("p2_user_id").references(() => users.id, { onDelete: "cascade" }),
    isBotMatch: boolean("is_bot_match").notNull().default(false),
    /** NPC difficulty when isBotMatch=true: "beginner" | "professional" | "guru" */
    botProfile: varchar("bot_profile", { length: 16 }),
    /** 'pending_invite' | 'negotiating' | 'playing' | 'game_over' | 'finished' | 'declined' */
    status: varchar("status", { length: 20 }).notNull().default("pending_invite"),
    /** Variant: "draw" | "block" */
    variant: varchar("variant", { length: 16 }).notNull().default("draw"),
    /** Match target score: 100 or 150 */
    targetScore: integer("target_score").notNull().default(100),
    /** Agreed stake per player in minor units (default 5000 = $50.00; 0 for NPC practice) */
    wager: bigint("wager", { mode: "number" }).notNull().default(5_000),
    proposedByUserId: uuid("proposed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    p1Ready: boolean("p1_ready").notNull().default(false),
    p2Ready: boolean("p2_ready").notNull().default(false),
    p1Rematch: boolean("p1_rematch").notNull().default(false),
    p2Rematch: boolean("p2_rematch").notNull().default(false),
    p1Score: integer("p1_score").notNull().default(0),
    p2Score: integer("p2_score").notNull().default(0),
    gamesPlayed: integer("games_played").notNull().default(0),
    gameState: jsonb("game_state"),
    winnerUserId: uuid("winner_user_id").references(() => users.id, { onDelete: "set null" }),
    winReason: varchar("win_reason", { length: 24 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("domino_matches_p1_idx").on(table.p1UserId, table.status),
    index("domino_matches_p2_idx").on(table.p2UserId, table.status),
    index("domino_matches_updated_idx").on(table.updatedAt),
  ],
);

export const dominoStats = pgTable(
  "domino_stats",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    elo: integer("elo").notNull().default(1200),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    dominosHit: integer("dominos_hit").notNull().default(0),
    winStreak: integer("win_streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    netProfit: bigint("net_profit", { mode: "number" }).notNull().default(0),
    totalWagered: bigint("total_wagered", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("domino_stats_elo_idx").on(table.elo)],
);

// ============================================================================
// FOOTBALL SPORTSBOOK (Cached Free-Tier Odds + Live Scores + Singles & Parlays)
// ============================================================================

export const sportsEvents = pgTable(
  "sports_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    footballDataId: integer("football_data_id").unique(),
    oddsApiId: varchar("odds_api_id", { length: 96 }).unique(),
    espnEventId: varchar("espn_event_id", { length: 32 }).unique(),
    espnLeagueSlug: varchar("espn_league_slug", { length: 48 }),
    leagueCode: varchar("league_code", { length: 32 }).notNull(),
    leagueName: varchar("league_name", { length: 96 }).notNull(),
    leagueEmblem: text("league_emblem"),
    oddsSportKey: varchar("odds_sport_key", { length: 64 }),
    homeTeam: varchar("home_team", { length: 120 }).notNull(),
    awayTeam: varchar("away_team", { length: 120 }).notNull(),
    homeShortName: varchar("home_short_name", { length: 64 }),
    awayShortName: varchar("away_short_name", { length: 64 }),
    homeCrest: text("home_crest"),
    awayCrest: text("away_crest"),
    commenceTime: timestamp("commence_time", { withTimezone: true }).notNull(),
    status: varchar("status", { length: 24 }).notNull().default("upcoming"),
    liveClock: varchar("live_clock", { length: 24 }),
    homeScore: integer("home_score"),
    awayScore: integer("away_score"),
    halfTimeHome: integer("half_time_home"),
    halfTimeAway: integer("half_time_away"),
    oddsJson: jsonb("odds_json"),
    oddsUpdatedAt: timestamp("odds_updated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("sports_events_league_time_idx").on(table.leagueCode, table.commenceTime),
    index("sports_events_status_time_idx").on(table.status, table.commenceTime),
  ],
);

export const sportsSyncState = pgTable("sports_sync_state", {
  key: varchar("key", { length: 64 }).primaryKey(),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }).defaultNow().notNull(),
  creditsRemaining: integer("credits_remaining"),
  creditsUsed: integer("credits_used"),
  metaJson: jsonb("meta_json"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const sportsBets = pgTable(
  "sports_bets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ticketType: varchar("ticket_type", { length: 16 }).notNull(),
    stake: bigint("stake", { mode: "number" }).notNull(),
    totalOdds: doublePrecision("total_odds").notNull(),
    potentialPayout: bigint("potential_payout", { mode: "number" }).notNull(),
    payout: bigint("payout", { mode: "number" }).notNull().default(0),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    legsCount: integer("legs_count").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (table) => [
    index("sports_bets_user_created_idx").on(table.userId, table.createdAt),
    index("sports_bets_status_created_idx").on(table.status, table.createdAt),
  ],
);

export const sportsBetLegs = pgTable(
  "sports_bet_legs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    betId: uuid("bet_id")
      .notNull()
      .references(() => sportsBets.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => sportsEvents.id, { onDelete: "cascade" }),
    aiPredictionId: uuid("ai_prediction_id").references(() => sportsAiPredictions.id, {
      onDelete: "set null",
    }),
    market: varchar("market", { length: 24 }).notNull(),
    selection: varchar("selection", { length: 32 }).notNull(),
    line: doublePrecision("line"),
    odds: doublePrecision("odds").notNull(),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (table) => [
    index("sports_bet_legs_bet_idx").on(table.betId),
    index("sports_bet_legs_event_status_idx").on(table.eventId, table.status),
    index("sports_bet_legs_ai_pred_idx").on(table.aiPredictionId),
  ],
);

export const sportsNewsArticles = pgTable(
  "sports_news_articles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    urlHash: varchar("url_hash", { length: 64 }).notNull().unique(),
    source: varchar("source", { length: 48 }).notNull(),
    leagueCode: varchar("league_code", { length: 32 }).notNull().default("PL"),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    content: text("content").notNull(),
    url: text("url").notNull(),
    imageUrl: text("image_url"),
    category: varchar("category", { length: 24 }).notNull().default("general"),
    teamsJson: jsonb("teams_json").$type<string[]>().notNull().default([]),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    qdrantIndexedAt: timestamp("qdrant_indexed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("sports_news_league_pub_idx").on(table.leagueCode, table.publishedAt),
    index("sports_news_category_pub_idx").on(table.category, table.publishedAt),
  ],
);

export const sportsAiPredictions = pgTable(
  "sports_ai_predictions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .unique()
      .references(() => sportsEvents.id, { onDelete: "cascade" }),
    leagueCode: varchar("league_code", { length: 32 }).notNull().default("PL"),
    status: varchar("status", { length: 24 }).notNull().default("queued"),
    stage: varchar("stage", { length: 32 }).notNull().default("queued"),
    progress: integer("progress").notNull().default(0),
    model: varchar("model", { length: 64 }).notNull().default("gpt-6-luna"),
    requestedByUserId: uuid("requested_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    recommendedMarket: varchar("recommended_market", { length: 24 }),
    recommendedSelection: varchar("recommended_selection", { length: 32 }),
    recommendedLabel: varchar("recommended_label", { length: 120 }),
    recommendedOdds: doublePrecision("recommended_odds"),
    predictedOutcome: varchar("predicted_outcome", { length: 16 }),
    predictedHomeGoals: integer("predicted_home_goals"),
    predictedAwayGoals: integer("predicted_away_goals"),
    homeWinProb: integer("home_win_prob"),
    drawProb: integer("draw_prob"),
    awayWinProb: integer("away_win_prob"),
    confidence: integer("confidence"),
    valueEdgePct: doublePrecision("value_edge_pct"),
    riskLevel: varchar("risk_level", { length: 16 }),
    headline: text("headline"),
    analysisJson: jsonb("analysis_json"),
    actualOutcome: varchar("actual_outcome", { length: 16 }),
    outcomeCorrect: boolean("outcome_correct"),
    exactScoreCorrect: boolean("exact_score_correct"),
    pickWon: boolean("pick_won"),
    errorMessage: text("error_message"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("sports_ai_pred_league_status_idx").on(table.leagueCode, table.status, table.updatedAt),
    index("sports_ai_pred_status_created_idx").on(table.status, table.createdAt),
  ],
);

export const sportsAiPostmortems = pgTable(
  "sports_ai_postmortems",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    predictionId: uuid("prediction_id")
      .notNull()
      .unique()
      .references(() => sportsAiPredictions.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => sportsEvents.id, { onDelete: "cascade" }),
    leagueCode: varchar("league_code", { length: 32 }).notNull().default("PL"),
    status: varchar("status", { length: 24 }).notNull().default("completed"),
    predictedOutcome: varchar("predicted_outcome", { length: 16 }),
    actualOutcome: varchar("actual_outcome", { length: 16 }).notNull(),
    outcomeCorrect: boolean("outcome_correct").notNull(),
    predictedScore: varchar("predicted_score", { length: 16 }),
    actualScore: varchar("actual_score", { length: 16 }).notNull(),
    exactScoreCorrect: boolean("exact_score_correct").notNull().default(false),
    recommendedMarket: varchar("recommended_market", { length: 24 }),
    recommendedSelection: varchar("recommended_selection", { length: 32 }),
    recommendedLabel: varchar("recommended_label", { length: 120 }),
    recommendedOdds: doublePrecision("recommended_odds"),
    pickResult: varchar("pick_result", { length: 16 }).notNull(),
    userBetsCount: integer("user_bets_count").notNull().default(0),
    userBetsWon: integer("user_bets_won").notNull().default(0),
    userBetsLost: integer("user_bets_lost").notNull().default(0),
    userStakeTotal: bigint("user_stake_total", { mode: "number" }).notNull().default(0),
    userPayoutTotal: bigint("user_payout_total", { mode: "number" }).notNull().default(0),
    confidenceAtPrediction: integer("confidence_at_prediction"),
    brierScore: doublePrecision("brier_score"),
    mistakeCategory: varchar("mistake_category", { length: 48 }).notNull().default("none"),
    verdictSummary: text("verdict_summary").notNull(),
    verdictSummaryKa: text("verdict_summary_ka").notNull(),
    whatWentRightJson: jsonb("what_went_right_json").$type<string[]>().notNull().default([]),
    whatWentRightKaJson: jsonb("what_went_right_ka_json").$type<string[]>().notNull().default([]),
    whatWentWrongJson: jsonb("what_went_wrong_json").$type<string[]>().notNull().default([]),
    whatWentWrongKaJson: jsonb("what_went_wrong_ka_json").$type<string[]>().notNull().default([]),
    lessonsLearnedJson: jsonb("lessons_learned_json").notNull().default([]),
    calibrationAdjustmentJson: jsonb("calibration_adjustment_json"),
    qdrantIndexedAt: timestamp("qdrant_indexed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("sports_ai_pm_league_result_idx").on(table.leagueCode, table.pickResult, table.createdAt),
    index("sports_ai_pm_mistake_idx").on(table.mistakeCategory, table.createdAt),
  ],
);

export const sportsAiPlaybook = pgTable("sports_ai_playbook", {
  key: varchar("key", { length: 32 }).primaryKey(),
  version: integer("version").notNull().default(1),
  matchesReviewed: integer("matches_reviewed").notNull().default(0),
  greenPicks: integer("green_picks").notNull().default(0),
  redPicks: integer("red_picks").notNull().default(0),
  avgBrierScore: doublePrecision("avg_brier_score"),
  marketAccuracyJson: jsonb("market_accuracy_json").notNull().default({}),
  mistakeBreakdownJson: jsonb("mistake_breakdown_json").notNull().default({}),
  activeRulesJson: jsonb("active_rules_json").notNull().default([]),
  promptDirective: text("prompt_directive").notNull().default(""),
  promptDirectiveKa: text("prompt_directive_ka").notNull().default(""),
  lastImprovedAt: timestamp("last_improved_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// AMONG US: SIDEMEN CHAOS (4–12 Player Social Deduction Stats & Leaderboard)
// ============================================================================

export const impostorStats = pgTable(
  "impostor_stats",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    gamesPlayed: integer("games_played").notNull().default(0),
    wins: integer("wins").notNull().default(0),
    crewWins: integer("crew_wins").notNull().default(0),
    impostorWins: integer("impostor_wins").notNull().default(0),
    jesterWins: integer("jester_wins").notNull().default(0),
    kills: integer("kills").notNull().default(0),
    tasksCompleted: integer("tasks_completed").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("impostor_stats_wins_idx").on(table.wins)],
);

// ============================================================================
// BILLIARDS & POOL (8-Ball Pool, 9-Ball Pool & Russian Free Pyramid 1v1 + AI)
// ============================================================================

export const billiardsMatches = pgTable(
  "billiards_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    p1UserId: uuid("p1_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    p2UserId: uuid("p2_user_id").references(() => users.id, { onDelete: "cascade" }),
    isBotMatch: boolean("is_bot_match").notNull().default(false),
    botProfile: varchar("bot_profile", { length: 16 }),
    status: varchar("status", { length: 24 }).notNull().default("pending_invite"),
    variant: varchar("variant", { length: 16 }).notNull().default("eight_ball"),
    wager: bigint("wager", { mode: "number" }).notNull().default(5_000),
    proposedByUserId: uuid("proposed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    p1Ready: boolean("p1_ready").notNull().default(false),
    p2Ready: boolean("p2_ready").notNull().default(false),
    p1Rematch: boolean("p1_rematch").notNull().default(false),
    p2Rematch: boolean("p2_rematch").notNull().default(false),
    p1Score: integer("p1_score").notNull().default(0),
    p2Score: integer("p2_score").notNull().default(0),
    gamesPlayed: integer("games_played").notNull().default(0),
    gameState: jsonb("game_state"),
    winnerUserId: uuid("winner_user_id").references(() => users.id, { onDelete: "set null" }),
    winReason: varchar("win_reason", { length: 32 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("billiards_matches_p1_idx").on(table.p1UserId, table.status),
    index("billiards_matches_p2_idx").on(table.p2UserId, table.status),
    index("billiards_matches_updated_idx").on(table.updatedAt),
  ],
);

export const billiardsStats = pgTable(
  "billiards_stats",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    elo: integer("elo").notNull().default(1200),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    ballsPotted: integer("balls_potted").notNull().default(0),
    winStreak: integer("win_streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    netProfit: bigint("net_profit", { mode: "number" }).notNull().default(0),
    totalWagered: bigint("total_wagered", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("billiards_stats_elo_idx").on(table.elo)],
);

export const feudMatches = pgTable(
  "feud_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    hostUserId: uuid("host_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    p2UserId: uuid("p2_user_id").references(() => users.id, { onDelete: "cascade" }),
    isBotMatch: boolean("is_bot_match").notNull().default(false),
    botProfile: varchar("bot_profile", { length: 16 }),
    status: varchar("status", { length: 24 }).notNull().default("lobby"),
    mode: varchar("mode", { length: 16 }).notNull().default("classic_4"),
    team1Name: varchar("team1_name", { length: 32 }).notNull().default("Team Blue"),
    team2Name: varchar("team2_name", { length: 32 }).notNull().default("Team Gold"),
    team1UserIds: jsonb("team1_user_ids").$type<string[]>().notNull().default([]),
    team2UserIds: jsonb("team2_user_ids").$type<string[]>().notNull().default([]),
    wager: bigint("wager", { mode: "number" }).notNull().default(5_000),
    proposedByUserId: uuid("proposed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    p1Ready: boolean("p1_ready").notNull().default(false),
    p2Ready: boolean("p2_ready").notNull().default(false),
    p1Rematch: boolean("p1_rematch").notNull().default(false),
    p2Rematch: boolean("p2_rematch").notNull().default(false),
    team1SeriesScore: integer("team1_series_score").notNull().default(0),
    team2SeriesScore: integer("team2_series_score").notNull().default(0),
    gamesPlayed: integer("games_played").notNull().default(0),
    gameState: jsonb("game_state"),
    winnerTeam: varchar("winner_team", { length: 8 }),
    winnerUserId: uuid("winner_user_id").references(() => users.id, { onDelete: "set null" }),
    winReason: varchar("win_reason", { length: 32 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("feud_matches_host_idx").on(table.hostUserId, table.status),
    index("feud_matches_p2_idx").on(table.p2UserId, table.status),
    index("feud_matches_updated_idx").on(table.updatedAt),
  ],
);

export const feudStats = pgTable(
  "feud_stats",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    elo: integer("elo").notNull().default(1200),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    fastMoneyWins: integer("fast_money_wins").notNull().default(0),
    totalPoints: integer("total_points").notNull().default(0),
    winStreak: integer("win_streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    netProfit: bigint("net_profit", { mode: "number" }).notNull().default(0),
    totalWagered: bigint("total_wagered", { mode: "number" }).notNull().default(0),
    seenMainQuestionIds: jsonb("seen_main_question_ids").$type<string[]>().notNull().default([]),
    seenFastMoneyIds: jsonb("seen_fast_money_ids").$type<string[]>().notNull().default([]),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("feud_stats_elo_idx").on(table.elo)],
);

export const wordBattleMatches = pgTable(
  "word_battle_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roomCode: varchar("room_code", { length: 8 }).notNull(),
    hostUserId: uuid("host_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    isPublic: boolean("is_public").notNull().default(true),
    isBotMatch: boolean("is_bot_match").notNull().default(false),
    status: varchar("status", { length: 24 }).notNull().default("lobby"),
    mode: varchar("mode", { length: 24 }).notNull().default("classic"),
    language: varchar("language", { length: 8 }).notNull().default("en"),
    difficulty: varchar("difficulty", { length: 16 }).notNull().default("medium"),
    category: varchar("category", { length: 24 }).notNull().default("all"),
    wordLength: integer("word_length").notNull().default(5),
    maxAttempts: integer("max_attempts").notNull().default(6),
    roundDurationSec: integer("round_duration_sec").notNull().default(120),
    hintsPerPlayer: integer("hints_per_player").notNull().default(2),
    maxPlayers: integer("max_players").notNull().default(4),
    wager: bigint("wager", { mode: "number" }).notNull().default(0),
    playerUserIds: jsonb("player_user_ids").$type<string[]>().notNull().default([]),
    spectatorUserIds: jsonb("spectator_user_ids").$type<string[]>().notNull().default([]),
    gameState: jsonb("game_state"),
    winnerUserId: uuid("winner_user_id").references(() => users.id, { onDelete: "set null" }),
    winnerTeam: varchar("winner_team", { length: 8 }),
    dailyDateKey: varchar("daily_date_key", { length: 16 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("word_battle_matches_room_code_uidx").on(table.roomCode),
    index("word_battle_matches_host_idx").on(table.hostUserId, table.status),
    index("word_battle_matches_public_idx").on(table.isPublic, table.status, table.updatedAt),
    index("word_battle_matches_daily_idx").on(table.mode, table.dailyDateKey, table.language),
  ],
);

export const wordBattleStats = pgTable(
  "word_battle_stats",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    elo: integer("elo").notNull().default(1200),
    xp: integer("xp").notNull().default(0),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    matchesPlayed: integer("matches_played").notNull().default(0),
    wordsSolved: integer("words_solved").notNull().default(0),
    firstAttemptSolves: integer("first_attempt_solves").notNull().default(0),
    totalScore: integer("total_score").notNull().default(0),
    weeklyScore: integer("weekly_score").notNull().default(0),
    weeklyResetKey: varchar("weekly_reset_key", { length: 16 }).notNull().default(""),
    winStreak: integer("win_streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    bestSurvivalStreak: integer("best_survival_streak").notNull().default(0),
    fastestSolveMs: integer("fastest_solve_ms"),
    languagesWon: jsonb("languages_won").$type<string[]>().notNull().default([]),
    achievements: jsonb("achievements").$type<string[]>().notNull().default([]),
    dailySolvedDates: jsonb("daily_solved_dates").$type<string[]>().notNull().default([]),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("word_battle_stats_elo_idx").on(table.elo),
    index("word_battle_stats_weekly_idx").on(table.weeklyResetKey, table.weeklyScore),
  ],
);

export const checkersMatches = pgTable(
  "checkers_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roomCode: varchar("room_code", { length: 8 }).notNull(),
    redUserId: uuid("red_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    whiteUserId: uuid("white_user_id").references(() => users.id, { onDelete: "cascade" }),
    isPublic: boolean("is_public").notNull().default(true),
    isBotMatch: boolean("is_bot_match").notNull().default(false),
    botDifficulty: varchar("bot_difficulty", { length: 16 }),
    status: varchar("status", { length: 24 }).notNull().default("lobby"),
    ruleSet: varchar("rule_set", { length: 16 }).notNull().default("american"),
    mode: varchar("mode", { length: 24 }).notNull().default("classic"),
    boardSize: integer("board_size").notNull().default(8),
    isRanked: boolean("is_ranked").notNull().default(false),
    timeControl: varchar("time_control", { length: 16 }).notNull().default("rapid"),
    initialTimeMs: integer("initial_time_ms").notNull().default(300_000),
    spectatorUserIds: jsonb("spectator_user_ids").$type<string[]>().notNull().default([]),
    gameState: jsonb("game_state"),
    tournamentState: jsonb("tournament_state"),
    winnerUserId: uuid("winner_user_id").references(() => users.id, { onDelete: "set null" }),
    winnerColor: varchar("winner_color", { length: 8 }),
    winReason: varchar("win_reason", { length: 96 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("checkers_matches_room_code_uidx").on(table.roomCode),
    index("checkers_matches_red_idx").on(table.redUserId, table.status),
    index("checkers_matches_white_idx").on(table.whiteUserId, table.status),
    index("checkers_matches_public_idx").on(table.isPublic, table.status, table.updatedAt),
  ],
);

export const checkersStats = pgTable(
  "checkers_stats",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    elo: integer("elo").notNull().default(1200),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    draws: integer("draws").notNull().default(0),
    matchesPlayed: integer("matches_played").notNull().default(0),
    piecesCaptured: integer("pieces_captured").notNull().default(0),
    kingsCrowned: integer("kings_crowned").notNull().default(0),
    multiCaptures: integer("multi_captures").notNull().default(0),
    weeklyPoints: integer("weekly_points").notNull().default(0),
    weeklyResetKey: varchar("weekly_reset_key", { length: 16 }).notNull().default(""),
    winStreak: integer("win_streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    tournamentsWon: integer("tournaments_won").notNull().default(0),
    puzzlesSolved: jsonb("puzzles_solved").$type<string[]>().notNull().default([]),
    dailyPuzzlesSolved: jsonb("daily_puzzles_solved").$type<string[]>().notNull().default([]),
    achievements: jsonb("achievements").$type<string[]>().notNull().default([]),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("checkers_stats_elo_idx").on(table.elo),
    index("checkers_stats_weekly_idx").on(table.weeklyResetKey, table.weeklyPoints),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type WalletRow = typeof wallets.$inferSelect;
export type LedgerEntryRow = typeof ledgerEntries.$inferSelect;
export type SeedPairRow = typeof seedPairs.$inferSelect;
export type GameRoundRow = typeof gameRounds.$inferSelect;
export type FriendshipRow = typeof friendships.$inferSelect;
export type BackgammonMatchRow = typeof backgammonMatches.$inferSelect;
export type BackgammonStatsRow = typeof backgammonStats.$inferSelect;
export type DurakMatchRow = typeof durakMatches.$inferSelect;
export type DurakStatsRow = typeof durakStats.$inferSelect;
export type MatchMessageRow = typeof matchMessages.$inferSelect;
export type JokerMatchRow = typeof jokerMatches.$inferSelect;
export type JokerStatsRow = typeof jokerStats.$inferSelect;
export type ChessMatchRow = typeof chessMatches.$inferSelect;
export type ChessStatsRow = typeof chessStats.$inferSelect;
export type BuraMatchRow = typeof buraMatches.$inferSelect;
export type BuraStatsRow = typeof buraStats.$inferSelect;
export type DominoMatchRow = typeof dominoMatches.$inferSelect;
export type DominoStatsRow = typeof dominoStats.$inferSelect;
export type SportsEventRow = typeof sportsEvents.$inferSelect;
export type SportsSyncStateRow = typeof sportsSyncState.$inferSelect;
export type SportsBetRow = typeof sportsBets.$inferSelect;
export type SportsBetLegRow = typeof sportsBetLegs.$inferSelect;
export type SportsNewsArticleRow = typeof sportsNewsArticles.$inferSelect;
export type SportsAiPredictionRow = typeof sportsAiPredictions.$inferSelect;
export type SportsAiPostmortemRow = typeof sportsAiPostmortems.$inferSelect;
export type SportsAiPlaybookRow = typeof sportsAiPlaybook.$inferSelect;
export type ImpostorStatsRow = typeof impostorStats.$inferSelect;
export type BilliardsMatchRow = typeof billiardsMatches.$inferSelect;
export type BilliardsStatsRow = typeof billiardsStats.$inferSelect;
export type FeudMatchRow = typeof feudMatches.$inferSelect;
export type FeudStatsRow = typeof feudStats.$inferSelect;
export type WordBattleMatchRow = typeof wordBattleMatches.$inferSelect;
export type WordBattleStatsRow = typeof wordBattleStats.$inferSelect;
export type CheckersMatchRow = typeof checkersMatches.$inferSelect;
export type CheckersStatsRow = typeof checkersStats.$inferSelect;

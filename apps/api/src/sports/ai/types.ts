import type { FootballMarket, FootballSelection } from "../engine.js";

export const AI_SUPPORTED_LEAGUES = ["PL", "CL"] as const;
export type AiSupportedLeague = (typeof AI_SUPPORTED_LEAGUES)[number];

export function isAiSupportedLeague(code: string): code is AiSupportedLeague {
  return code === "PL" || code === "CL";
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

export interface AiPredictorConfig {
  readonly openaiApiKey?: string;
  readonly model: string;
  readonly embeddingModel: string;
  readonly qdrantUrl: string;
  readonly qdrantApiKey?: string;
  readonly qdrantCollection: string;
  readonly langsmithTracing: boolean;
  readonly langsmithEndpoint?: string;
  readonly langsmithApiKey?: string;
  readonly langsmithProject: string;
}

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

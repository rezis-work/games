import {
  type CasinoDatabase,
  type SportsEventRow,
  and,
  desc,
  eq,
  or,
  sportsEvents,
} from "@casino/db";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { ChatOpenAI } from "@langchain/openai";
import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";
import {
  type FootballEventOdds,
  type FootballMarket,
  type FootballSelection,
  buildCalibratedFallbackOdds,
  enrichEventOdds,
  resolveSelectionOdds,
} from "../engine.js";
import { type SportsMatchDetails, fetchSportsMatchDetails } from "../espn.js";
import {
  type EspnExtraMatchIntel,
  canonicalizeClubName,
  fetchEspnMatchExtraIntel,
  syncPremierLeagueNews,
} from "./news.js";
import { indexPendingNewsInQdrant, retrieveMatchRagContext } from "./qdrant.js";
import type {
  AiPredictorConfig,
  GeorgianLocalizedPrediction,
  InjuryReportItem,
  KeyFactorItem,
  PredictionAnalysisDossier,
  PredictionStage,
  RagNewsCitation,
  SecondaryMarketPick,
} from "./types.js";

// ============================================================================
// STRUCTURED OUTPUT SCHEMAS FOR GPT-6 LUNA VIA LANGCHAIN
// ============================================================================

const tacticalAnalysisSchema = z.object({
  homeFormRating: z.number().min(20).max(99).describe("Home team current form rating 20-99"),
  awayFormRating: z.number().min(20).max(99).describe("Away team current form rating 20-99"),
  homeAttackRating: z.number().min(20).max(99).describe("Home team attacking strength 20-99"),
  awayAttackRating: z.number().min(20).max(99).describe("Away team attacking strength 20-99"),
  homeDefenseRating: z.number().min(20).max(99).describe("Home team defensive solidity 20-99"),
  awayDefenseRating: z.number().min(20).max(99).describe("Away team defensive solidity 20-99"),
  homeExpectedGoals: z.number().min(0.2).max(4.5).describe("Projected home xG"),
  awayExpectedGoals: z.number().min(0.2).max(4.5).describe("Projected away xG"),
  homeInjurySeverity: z.enum(["low", "moderate", "severe"]),
  awayInjurySeverity: z.enum(["low", "moderate", "severe"]),
  formSummary: z.string().min(20).max(600),
  injuryImpactSummary: z.string().min(20).max(600),
  tacticalBreakdown: z.string().min(30).max(900),
  injuries: z
    .array(
      z.object({
        team: z.enum(["home", "away"]),
        player: z.string().min(2).max(80),
        status: z.string().min(2).max(40),
        impact: z.enum(["high", "medium", "low"]),
        note: z.string().min(4).max(180),
      }),
    )
    .max(10),
  homeStrengths: z.array(z.string().min(4).max(140)).min(2).max(4),
  awayStrengths: z.array(z.string().min(4).max(140)).min(2).max(4),
});

const SUPPORTED_MARKETS = ["h2h", "double_chance", "totals", "btts", "dnb"] as const;
const SUPPORTED_SELECTIONS = [
  "home",
  "draw",
  "away",
  "1x",
  "x2",
  "12",
  "over_1.5",
  "under_1.5",
  "over_2.5",
  "under_2.5",
  "over_3.5",
  "under_3.5",
  "yes",
  "no",
  "dnb_home",
  "dnb_away",
] as const;

const verdictSchema = z.object({
  headline: z.string().min(10).max(160).describe("Crisp punchy 1-line betting verdict headline"),
  executiveSummary: z.string().min(30).max(700).describe("2-4 sentence match prediction summary"),
  homeWinProb: z
    .number()
    .min(5)
    .max(90)
    .describe("Calibrated home win probability percentage 5-90"),
  drawProb: z.number().min(5).max(60).describe("Calibrated draw probability percentage 5-60"),
  awayWinProb: z
    .number()
    .min(5)
    .max(90)
    .describe("Calibrated away win probability percentage 5-90"),
  predictedHomeGoals: z.number().int().min(0).max(6),
  predictedAwayGoals: z.number().int().min(0).max(6),
  confidence: z.number().min(38).max(94).describe("Overall prediction confidence score 38-94"),
  riskLevel: z.enum(["low", "medium", "high"]),
  bestPickMarket: z.enum(SUPPORTED_MARKETS),
  bestPickSelection: z.enum(SUPPORTED_SELECTIONS),
  bestPickProbability: z
    .number()
    .min(20)
    .max(92)
    .describe("AI estimated win probability % for the recommended bestPick"),
  bestPickReasoning: z.string().min(15).max(320),
  secondaryPicks: z
    .array(
      z.object({
        market: z.enum(SUPPORTED_MARKETS),
        selection: z.enum(SUPPORTED_SELECTIONS),
        probability: z.number().min(20).max(92),
        reasoning: z.string().min(10).max(220),
      }),
    )
    .min(2)
    .max(4),
  keyFactors: z
    .array(
      z.object({
        title: z.string().min(4).max(80),
        detail: z.string().min(10).max(220),
        favors: z.enum(["home", "away", "neutral"]),
        weight: z.enum(["high", "medium", "low"]),
      }),
    )
    .min(3)
    .max(6),
  riskWarnings: z.array(z.string().min(6).max(180)).min(1).max(3),
});

export type TacticalAnalysisOutput = z.infer<typeof tacticalAnalysisSchema>;
export type VerdictOutput = z.infer<typeof verdictSchema>;

export interface CalibratedPredictionResult {
  readonly recommendedMarket: FootballMarket;
  readonly recommendedSelection: FootballSelection;
  readonly recommendedLabel: string;
  readonly recommendedOdds: number;
  readonly predictedOutcome: "home" | "draw" | "away";
  readonly predictedHomeGoals: number;
  readonly predictedAwayGoals: number;
  readonly homeWinProb: number;
  readonly drawProb: number;
  readonly awayWinProb: number;
  readonly confidence: number;
  readonly valueEdgePct: number;
  readonly riskLevel: "low" | "medium" | "high";
  readonly headline: string;
  readonly analysis: PredictionAnalysisDossier;
}

// ============================================================================
// DETERMINISTIC CALIBRATION & MARKET VALIDATION GUARDRAILS
// ============================================================================

export function normalizeThreeWayProbs(
  homeRaw: number,
  drawRaw: number,
  awayRaw: number,
): { home: number; draw: number; away: number } {
  const h = Math.max(5, Number.isFinite(homeRaw) ? homeRaw : 33);
  const d = Math.max(5, Number.isFinite(drawRaw) ? drawRaw : 33);
  const a = Math.max(5, Number.isFinite(awayRaw) ? awayRaw : 34);
  const sum = h + d + a;
  let home = Math.round((h / sum) * 100);
  let draw = Math.round((d / sum) * 100);
  let away = 100 - home - draw;
  if (away < 5) {
    const diff = 5 - away;
    away = 5;
    if (home >= draw) home -= diff;
    else draw -= diff;
  }
  return { home, draw, away };
}

export function formatPickLabel(
  market: FootballMarket,
  selection: FootballSelection,
  homeShort: string,
  awayShort: string,
): string {
  if (market === "h2h") {
    if (selection === "home") return `${homeShort} Win (1)`;
    if (selection === "draw") return "Draw (X)";
    return `${awayShort} Win (2)`;
  }
  if (market === "double_chance") {
    if (selection === "1x") return `${homeShort} or Draw (1X)`;
    if (selection === "x2") return `Draw or ${awayShort} (X2)`;
    return `${homeShort} or ${awayShort} (12)`;
  }
  if (market === "totals") {
    const labelMap: Record<string, string> = {
      "over_1.5": "Over 1.5 Goals",
      "under_1.5": "Under 1.5 Goals",
      "over_2.5": "Over 2.5 Goals",
      "under_2.5": "Under 2.5 Goals",
      "over_3.5": "Over 3.5 Goals",
      "under_3.5": "Under 3.5 Goals",
    };
    return labelMap[selection] ?? selection;
  }
  if (market === "btts") {
    return selection === "yes" ? "Both Teams to Score — Yes" : "Both Teams to Score — No";
  }
  if (market === "dnb") {
    return selection === "dnb_home" ? `${homeShort} Draw No Bet` : `${awayShort} Draw No Bet`;
  }
  return selection;
}

export function formatPickLabelKa(
  market: FootballMarket,
  selection: FootballSelection,
  homeShort: string,
  awayShort: string,
): string {
  if (market === "h2h") {
    if (selection === "home") return `${homeShort} — მოგება (1)`;
    if (selection === "draw") return "ფრე (X)";
    return `${awayShort} — მოგება (2)`;
  }
  if (market === "double_chance") {
    if (selection === "1x") return `${homeShort} ან ფრე (1X)`;
    if (selection === "x2") return `ფრე ან ${awayShort} (X2)`;
    return `${homeShort} ან ${awayShort} (12)`;
  }
  if (market === "totals") {
    const labelMap: Record<string, string> = {
      "over_1.5": "1.5-ზე მეტი გოლი",
      "under_1.5": "1.5-ზე ნაკლები გოლი",
      "over_2.5": "2.5-ზე მეტი გოლი",
      "under_2.5": "2.5-ზე ნაკლები გოლი",
      "over_3.5": "3.5-ზე მეტი გოლი",
      "under_3.5": "3.5-ზე ნაკლები გოლი",
    };
    return labelMap[selection] ?? selection;
  }
  if (market === "btts") {
    return selection === "yes" ? "ორივე გუნდი გაიტანს — კი" : "ორივე გუნდი გაიტანს — არა";
  }
  if (market === "dnb") {
    return selection === "dnb_home"
      ? `${homeShort} — ფრეზე დაბრუნება (DNB)`
      : `${awayShort} — ფრეზე დაბრუნება (DNB)`;
  }
  return selection;
}

const georgianTranslationSchema = z.object({
  headline: z.string().min(4).max(260),
  executiveSummary: z.string().min(10).max(1200),
  tacticalBreakdown: z.string().min(10).max(1500),
  formSummary: z.string().min(10).max(1000),
  injuryImpactSummary: z.string().min(10).max(1000),
  homeStrengths: z.array(z.string().min(2).max(240)),
  awayStrengths: z.array(z.string().min(2).max(240)),
  keyFactors: z.array(
    z.object({
      title: z.string().min(2).max(140),
      detail: z.string().min(4).max(360),
    }),
  ),
  injuries: z.array(
    z.object({
      status: z.string().min(1).max(80),
      note: z.string().min(2).max(280),
    }),
  ),
  secondaryPickReasonings: z.array(z.string().min(4).max(360)),
  riskWarnings: z.array(z.string().min(4).max(280)),
});

function buildDeterministicGeorgianFallback(
  calibrated: CalibratedPredictionResult,
  homeShort: string,
  awayShort: string,
): GeorgianLocalizedPrediction {
  const recommendedLabelKa = formatPickLabelKa(
    calibrated.recommendedMarket,
    calibrated.recommendedSelection,
    homeShort,
    awayShort,
  );
  return {
    headline: `${homeShort} — ${awayShort}: პროგნოზირებული ანგარიში ${calibrated.predictedHomeGoals}-${calibrated.predictedAwayGoals} • ${recommendedLabelKa}`,
    recommendedLabel: recommendedLabelKa,
    executiveSummary: `პრემიერ ლიგის AI მოდელის შეფასებით მატჩის სავარაუდო ანგარიშია ${calibrated.predictedHomeGoals}-${calibrated.predictedAwayGoals} (${homeShort} ${calibrated.homeWinProb}% • ფრე ${calibrated.drawProb}% • ${awayShort} ${calibrated.awayWinProb}%). მთავარი რეკომენდაცია: ${recommendedLabelKa} (${calibrated.recommendedOdds.toFixed(2)} კოეფიციენტი).`,
    tacticalBreakdown: `მოსალოდნელი გოლების ბალანსი (${calibrated.analysis.homeRating.expectedGoals} vs ${calibrated.analysis.awayRating.expectedGoals} xG) და მიმდინარე ფორმა მიუთითებს დაძაბულ პრემიერ ლიგის დაპირისპირებაზე.`,
    formSummary: `${homeShort}-ის ფორმის ინდექსია ${calibrated.analysis.homeRating.formRating}/100, ხოლო ${awayShort}-ის — ${calibrated.analysis.awayRating.formRating}/100.`,
    injuryImpactSummary:
      calibrated.analysis.injuries.length > 0
        ? `მატჩის წინ დაფიქსირებულია ${calibrated.analysis.injuries.length} ტრავმის/ფიტნესის შეტყობინება.`
        : "მატჩის წინ გადამწყვეტი ახალი ტრავმები არ ფიქსირდება.",
    homeStrengths: [
      `${homeShort}-ის საშინაო უპირატესობა და ტემპი`,
      `შეტევის მოსალოდნელი ეფექტურობა: ${calibrated.analysis.homeRating.expectedGoals} xG`,
    ],
    awayStrengths: [
      `${awayShort}-ის კონტრშეტევების საფრთხე`,
      `გუნდის კონკურენტუნარიანი ფორმა (${calibrated.awayWinProb}% მოგების შანსი)`,
    ],
    keyFactors: calibrated.analysis.keyFactors.map((kf) => ({
      title: kf.title,
      detail: kf.detail,
    })),
    injuries: calibrated.analysis.injuries.map((inj) => ({
      status: inj.status,
      note: inj.note,
    })),
    secondaryPicks: calibrated.analysis.secondaryPicks.map((sp) => ({
      label: formatPickLabelKa(sp.market, sp.selection, homeShort, awayShort),
      reasoning: `AI ალბათობა: ${sp.probability}% • კოეფიციენტი: ${sp.marketOdds.toFixed(2)}`,
    })),
    riskWarnings: [
      "სასტარტო შემადგენლობის გვიანმა ცვლილებებმა შესაძლოა გავლენა იქონიოს მატჩის დინამიკაზე.",
    ],
  };
}

export function computeValueEdgePct(aiProbPct: number, marketOdds: number): number {
  if (!Number.isFinite(marketOdds) || marketOdds <= 1.01) return 0;
  const impliedPct = (1 / marketOdds) * 100;
  return Math.round((aiProbPct - impliedPct) * 10) / 10;
}

function isValidMarketSelectionPair(
  odds: FootballEventOdds,
  market: FootballMarket,
  selection: FootballSelection,
): number | null {
  const resolved = resolveSelectionOdds(odds, market, selection);
  return resolved ? resolved.odds : null;
}

export function calibratePredictionOutput(params: {
  readonly event: SportsEventRow;
  readonly odds: FootballEventOdds;
  readonly tactical: TacticalAnalysisOutput;
  readonly verdict: VerdictOutput;
  readonly details: SportsMatchDetails | null;
  readonly h2hSummary: string | null;
  readonly ragCitations: readonly RagNewsCitation[];
  readonly retrievalMode: "qdrant" | "postgres_fallback" | "none";
  readonly latencyMs: number;
  readonly langsmithProject: string | null;
}): CalibratedPredictionResult {
  const { event, odds, tactical, verdict, details, ragCitations } = params;
  const homeShort = event.homeShortName ?? canonicalizeClubName(event.homeTeam);
  const awayShort = event.awayShortName ?? canonicalizeClubName(event.awayTeam);

  const probs = normalizeThreeWayProbs(verdict.homeWinProb, verdict.drawProb, verdict.awayWinProb);
  const predictedHomeGoals = Math.max(0, Math.min(6, Math.round(verdict.predictedHomeGoals)));
  const predictedAwayGoals = Math.max(0, Math.min(6, Math.round(verdict.predictedAwayGoals)));

  const predictedOutcome: "home" | "draw" | "away" =
    predictedHomeGoals > predictedAwayGoals
      ? "home"
      : predictedAwayGoals > predictedHomeGoals
        ? "away"
        : "draw";

  // Verify best pick maps to a real bettable market; fallback to highest-prob H2H outcome
  let bestMarket: FootballMarket = verdict.bestPickMarket;
  let bestSelection: FootballSelection = verdict.bestPickSelection;
  let bestOdds = isValidMarketSelectionPair(odds, bestMarket, bestSelection);
  let bestProb = Math.max(20, Math.min(92, Math.round(verdict.bestPickProbability)));

  if (bestOdds === null) {
    bestMarket = "h2h";
    if (probs.home >= probs.away && probs.home >= probs.draw) {
      bestSelection = "home";
      bestProb = probs.home;
    } else if (probs.away >= probs.home && probs.away >= probs.draw) {
      bestSelection = "away";
      bestProb = probs.away;
    } else {
      bestSelection = "draw";
      bestProb = probs.draw;
    }
    bestOdds = resolveSelectionOdds(odds, bestMarket, bestSelection)?.odds ?? odds.h2h.home;
  }

  // Keep H2H best pick probability strictly consistent with normalized 3-way probabilities
  if (bestMarket === "h2h") {
    bestProb =
      bestSelection === "home" ? probs.home : bestSelection === "draw" ? probs.draw : probs.away;
  } else if (bestMarket === "double_chance") {
    bestProb =
      bestSelection === "1x"
        ? probs.home + probs.draw
        : bestSelection === "x2"
          ? probs.away + probs.draw
          : probs.home + probs.away;
  }

  const valueEdgePct = computeValueEdgePct(bestProb, bestOdds);
  const recommendedLabel = formatPickLabel(bestMarket, bestSelection, homeShort, awayShort);

  // Validate & enrich secondary market picks
  const seenSecondary = new Set<string>([`${bestMarket}:${bestSelection}`]);
  const secondaryPicks: SecondaryMarketPick[] = [];
  for (const sp of verdict.secondaryPicks) {
    const key = `${sp.market}:${sp.selection}`;
    if (seenSecondary.has(key)) continue;
    const spOdds = isValidMarketSelectionPair(odds, sp.market, sp.selection);
    if (spOdds === null) continue;
    seenSecondary.add(key);
    const prob = Math.max(20, Math.min(92, Math.round(sp.probability)));
    secondaryPicks.push({
      market: sp.market,
      selection: sp.selection,
      label: formatPickLabel(sp.market, sp.selection, homeShort, awayShort),
      probability: prob,
      marketOdds: spOdds,
      valueEdgePct: computeValueEdgePct(prob, spOdds),
      reasoning: sp.reasoning,
    });
  }

  // Extract standings ranks & points from ESPN details
  const homeStanding = details?.standings.find((s) => s.isHome) ?? null;
  const awayStanding = details?.standings.find((s) => s.isAway) ?? null;

  const injuries: InjuryReportItem[] = tactical.injuries.map((inj) => ({
    team: inj.team,
    teamName: inj.team === "home" ? homeShort : awayShort,
    player: inj.player,
    status: inj.status,
    impact: inj.impact,
    note: inj.note,
  }));

  const keyFactors: KeyFactorItem[] = verdict.keyFactors.map((kf) => ({
    title: kf.title,
    detail: kf.detail,
    favors: kf.favors,
    weight: kf.weight,
  }));

  const confidence = Math.max(38, Math.min(94, Math.round(verdict.confidence)));

  const analysis: PredictionAnalysisDossier = {
    executiveSummary: verdict.executiveSummary,
    tacticalBreakdown: tactical.tacticalBreakdown,
    formSummary: tactical.formSummary,
    injuryImpactSummary: tactical.injuryImpactSummary,
    homeRating: {
      formRating: Math.round(tactical.homeFormRating),
      attackRating: Math.round(tactical.homeAttackRating),
      defenseRating: Math.round(tactical.homeDefenseRating),
      expectedGoals: Math.round(tactical.homeExpectedGoals * 100) / 100,
      injurySeverity: tactical.homeInjurySeverity,
      standingsRank: homeStanding?.rank ?? null,
      standingsPoints: homeStanding?.points ?? null,
      recentForm: details?.home.form ?? null,
    },
    awayRating: {
      formRating: Math.round(tactical.awayFormRating),
      attackRating: Math.round(tactical.awayAttackRating),
      defenseRating: Math.round(tactical.awayDefenseRating),
      expectedGoals: Math.round(tactical.awayExpectedGoals * 100) / 100,
      injurySeverity: tactical.awayInjurySeverity,
      standingsRank: awayStanding?.rank ?? null,
      standingsPoints: awayStanding?.points ?? null,
      recentForm: details?.away.form ?? null,
    },
    keyFactors,
    homeStrengths: tactical.homeStrengths,
    awayStrengths: tactical.awayStrengths,
    injuries,
    secondaryPicks,
    riskWarnings: verdict.riskWarnings,
    ragSources: ragCitations,
    h2hSummary: params.h2hSummary,
    venue: details?.venue ?? null,
    referee: details?.referee ?? null,
    ragDocsUsed: ragCitations.length,
    retrievalMode: params.retrievalMode,
    latencyMs: params.latencyMs,
    langsmithProject: params.langsmithProject,
    generatedAt: new Date().toISOString(),
  };

  return {
    recommendedMarket: bestMarket,
    recommendedSelection: bestSelection,
    recommendedLabel,
    recommendedOdds: bestOdds,
    predictedOutcome,
    predictedHomeGoals,
    predictedAwayGoals,
    homeWinProb: probs.home,
    drawProb: probs.draw,
    awayWinProb: probs.away,
    confidence,
    valueEdgePct,
    riskLevel: verdict.riskLevel,
    headline: verdict.headline,
    analysis,
  };
}

// ============================================================================
// DETERMINISTIC TEST FALLBACK (Used only when OPENAI_API_KEY is unset in tests)
// ============================================================================

function buildDeterministicFallbackAnalysis(params: {
  event: SportsEventRow;
  odds: FootballEventOdds;
  details: SportsMatchDetails | null;
  extraIntel: EspnExtraMatchIntel;
  ragCitations: readonly RagNewsCitation[];
}): { tactical: TacticalAnalysisOutput; verdict: VerdictOutput } {
  const { event, odds, details, extraIntel } = params;
  const homeShort = event.homeShortName ?? canonicalizeClubName(event.homeTeam);
  const awayShort = event.awayShortName ?? canonicalizeClubName(event.awayTeam);

  const rawH = 1 / odds.h2h.home;
  const rawD = 1 / odds.h2h.draw;
  const rawA = 1 / odds.h2h.away;
  const sum = rawH + rawD + rawA;
  const homeProb = Math.round((rawH / sum) * 100);
  const drawProb = Math.round((rawD / sum) * 100);
  const awayProb = 100 - homeProb - drawProb;

  const homeXg = Math.round((1.05 + (homeProb / 100) * 1.45) * 100) / 100;
  const awayXg = Math.round((0.85 + (awayProb / 100) * 1.35) * 100) / 100;

  const predHomeGoals = homeProb > awayProb + 8 ? 2 : homeProb >= awayProb ? 1 : 1;
  const predAwayGoals = awayProb > homeProb + 8 ? 2 : homeProb > awayProb + 18 ? 0 : 1;

  const tactical: TacticalAnalysisOutput = {
    homeFormRating: Math.min(92, Math.max(45, 50 + Math.round(homeProb * 0.55))),
    awayFormRating: Math.min(92, Math.max(45, 50 + Math.round(awayProb * 0.55))),
    homeAttackRating: Math.min(92, Math.max(48, Math.round(52 + homeXg * 16))),
    awayAttackRating: Math.min(92, Math.max(48, Math.round(52 + awayXg * 16))),
    homeDefenseRating: Math.min(90, Math.max(46, Math.round(84 - awayXg * 12))),
    awayDefenseRating: Math.min(90, Math.max(46, Math.round(84 - homeXg * 12))),
    homeExpectedGoals: homeXg,
    awayExpectedGoals: awayXg,
    homeInjurySeverity: extraIntel.injuries.length > 2 ? "moderate" : "low",
    awayInjurySeverity: "low",
    formSummary: `${homeShort} enter with implied market strength ${homeProb}% at home${details?.home.form ? ` (form: ${details.home.form})` : ""}, while ${awayShort} carry ${awayProb}% away win probability${details?.away.form ? ` (form: ${details.away.form})` : ""}.`,
    injuryImpactSummary:
      extraIntel.injuries.length > 0
        ? `${extraIntel.injuries.length} fitness flags tracked across both squads ahead of kickoff.`
        : "No major confirmed late injury shocks flagged in pre-match intelligence.",
    tacticalBreakdown: `Home ground advantage and expected goal balance (${homeXg} vs ${awayXg} xG) point to a competitive Premier League clash controlled in midfield transitions.`,
    injuries: extraIntel.injuries.slice(0, 4).map((inj) => ({
      team: inj.teamName.toLowerCase().includes(homeShort.toLowerCase()) ? "home" : "away",
      player: inj.player,
      status: inj.status,
      impact: "medium" as const,
      note: inj.detail.slice(0, 140),
    })),
    homeStrengths: [
      `Home pitch familiarity and crowd intensity for ${homeShort}`,
      `Projected attacking output of ${homeXg} xG`,
    ],
    awayStrengths: [
      `Transition threat from ${awayShort} in open spaces`,
      `Market-calibrated competitiveness (${awayProb}% win share)`,
    ],
  };

  const bestSelection: FootballSelection =
    homeProb >= awayProb && homeProb >= drawProb
      ? "home"
      : awayProb >= homeProb && awayProb >= drawProb
        ? "away"
        : "draw";

  const totalXg = homeXg + awayXg;
  const over25Prob = Math.min(78, Math.max(32, Math.round((totalXg / 4.2) * 100)));

  const verdict: VerdictOutput = {
    headline: `${homeShort} vs ${awayShort}: Projected ${predHomeGoals}-${predAwayGoals} Premier League Clash`,
    executiveSummary: `Quantitative Premier League model projects ${predHomeGoals}-${predAwayGoals} (${homeShort} ${homeProb}% / Draw ${drawProb}% / ${awayShort} ${awayProb}%), leaning toward ${bestSelection === "home" ? homeShort : bestSelection === "away" ? awayShort : "a draw"}.`,
    homeWinProb: homeProb,
    drawProb,
    awayWinProb: awayProb,
    predictedHomeGoals: predHomeGoals,
    predictedAwayGoals: predAwayGoals,
    confidence: Math.min(82, Math.max(52, Math.max(homeProb, awayProb) + 12)),
    riskLevel: Math.abs(homeProb - awayProb) >= 22 ? "low" : "medium",
    bestPickMarket: "h2h",
    bestPickSelection: bestSelection,
    bestPickProbability:
      bestSelection === "home" ? homeProb : bestSelection === "away" ? awayProb : drawProb,
    bestPickReasoning:
      "Strongest calibrated win probability backed by market odds and Premier League form profile.",
    secondaryPicks: [
      {
        market: "totals",
        selection: totalXg >= 2.55 ? "over_2.5" : "under_2.5",
        probability: totalXg >= 2.55 ? over25Prob : 100 - over25Prob,
        reasoning: `Combined expected goals sit at ${totalXg.toFixed(2)} xG.`,
      },
      {
        market: "btts",
        selection: homeXg >= 1.15 && awayXg >= 1.05 ? "yes" : "no",
        probability: homeXg >= 1.15 && awayXg >= 1.05 ? 58 : 54,
        reasoning: `Attacking projections suggest ${homeXg >= 1.15 && awayXg >= 1.05 ? "both sides create clear chances" : "tight defensive margins"}.`,
      },
    ],
    keyFactors: [
      {
        title: "Expected Goals Edge",
        detail: `${homeShort} (${homeXg} xG) vs ${awayShort} (${awayXg} xG) sets the scoring baseline.`,
        favors: homeXg >= awayXg ? "home" : "away",
        weight: "high",
      },
      {
        title: "Market Implied Consensus",
        detail: `Bookmaker 1X2 odds (${odds.h2h.home} / ${odds.h2h.draw} / ${odds.h2h.away}) align closely with home-away splits.`,
        favors: homeProb >= awayProb ? "home" : "away",
        weight: "medium",
      },
      {
        title: "Squad Fitness & Depth",
        detail: tactical.injuryImpactSummary,
        favors: "neutral",
        weight: "medium",
      },
    ],
    riskWarnings: [
      "Late team-sheet rotation before Premier League kickoff can shift expected goal balance.",
    ],
  };

  return { tactical, verdict };
}

// ============================================================================
// LANGGRAPH STATE ANNOTATION & MULTI-NODE PREDICTION WORKFLOW
// ============================================================================

const PredictorGraphState = Annotation.Root({
  event: Annotation<SportsEventRow>,
  odds: Annotation<FootballEventOdds>,
  details: Annotation<SportsMatchDetails | null>,
  extraIntel: Annotation<EspnExtraMatchIntel>,
  recentDbResults: Annotation<string>,
  h2hSummary: Annotation<string | null>,
  ragCitations: Annotation<RagNewsCitation[]>,
  retrievalMode: Annotation<"qdrant" | "postgres_fallback" | "none">,
  tactical: Annotation<TacticalAnalysisOutput | null>,
  verdict: Annotation<VerdictOutput | null>,
  calibrated: Annotation<CalibratedPredictionResult | null>,
});

type GraphStateType = typeof PredictorGraphState.State;

function configureLangSmithEnv(config: AiPredictorConfig): void {
  if (config.langsmithTracing && config.langsmithApiKey) {
    process.env.LANGCHAIN_TRACING_V2 = "true";
    process.env.LANGSMITH_TRACING = "true";
    process.env.LANGCHAIN_API_KEY = config.langsmithApiKey;
    process.env.LANGSMITH_API_KEY = config.langsmithApiKey;
    process.env.LANGCHAIN_PROJECT = config.langsmithProject;
    process.env.LANGSMITH_PROJECT = config.langsmithProject;
    const ep = config.langsmithEndpoint || "https://eu.api.smith.langchain.com";
    process.env.LANGCHAIN_ENDPOINT = ep;
    process.env.LANGSMITH_ENDPOINT = ep;
  }
}

function buildMatchContextPrompt(state: GraphStateType): string {
  const ev = state.event;
  const odds = state.odds;
  const homeShort = ev.homeShortName ?? canonicalizeClubName(ev.homeTeam);
  const awayShort = ev.awayShortName ?? canonicalizeClubName(ev.awayTeam);
  const d = state.details;

  const homeStanding = d?.standings.find((s) => s.isHome);
  const awayStanding = d?.standings.find((s) => s.isAway);

  const lines: string[] = [
    "=== PREMIER LEAGUE FIXTURE ===",
    `Match: ${ev.homeTeam} (Home) vs ${ev.awayTeam} (Away)`,
    `Kickoff (UTC): ${ev.commenceTime.toISOString()}`,
    `Venue: ${d?.venue ?? "Premier League Stadium"}${d?.city ? `, ${d.city}` : ""}`,
    d?.referee ? `Referee: ${d.referee}` : "",
    "",
    "=== STANDINGS & FORM ===",
    `${homeShort}: ${
      homeStanding
        ? `Rank #${homeStanding.rank} | ${homeStanding.points} pts | P${homeStanding.played} W${homeStanding.won} D${homeStanding.drawn} L${homeStanding.lost} GD ${homeStanding.gd >= 0 ? "+" : ""}${homeStanding.gd}`
        : "Standings unavailable"
    } | Form: ${d?.home.form ?? "N/A"} | Coach: ${d?.home.coach ?? "N/A"}`,
    `${awayShort}: ${
      awayStanding
        ? `Rank #${awayStanding.rank} | ${awayStanding.points} pts | P${awayStanding.played} W${awayStanding.won} D${awayStanding.drawn} L${awayStanding.lost} GD ${awayStanding.gd >= 0 ? "+" : ""}${awayStanding.gd}`
        : "Standings unavailable"
    } | Form: ${d?.away.form ?? "N/A"} | Coach: ${d?.away.coach ?? "N/A"}`,
  ];

  if (d?.lastFive.home.length) {
    lines.push(
      `Home Last 5: ${d.lastFive.home.map((m) => `${m.result} ${m.score} ${m.isHome ? "vs" : "@"} ${m.opponentName}`).join(" | ")}`,
    );
  }
  if (d?.lastFive.away.length) {
    lines.push(
      `Away Last 5: ${d.lastFive.away.map((m) => `${m.result} ${m.score} ${m.isHome ? "vs" : "@"} ${m.opponentName}`).join(" | ")}`,
    );
  }
  if (state.recentDbResults) {
    lines.push(`Recent Recorded Results in Sportsbook DB:\n${state.recentDbResults}`);
  }
  if (state.h2hSummary) {
    lines.push(`\n=== HEAD-TO-HEAD HISTORY ===\n${state.h2hSummary}`);
  }

  lines.push(
    "",
    "=== CURRENT MARKET ODDS ===",
    `1X2: Home ${odds.h2h.home} (${Math.round(100 / odds.h2h.home)}%) | Draw ${odds.h2h.draw} (${Math.round(100 / odds.h2h.draw)}%) | Away ${odds.h2h.away} (${Math.round(100 / odds.h2h.away)}%)`,
    `Double Chance: 1X ${odds.doubleChance?.homeDraw ?? "N/A"} | X2 ${odds.doubleChance?.drawAway ?? "N/A"} | 12 ${odds.doubleChance?.homeAway ?? "N/A"}`,
    `Totals ${odds.totals.line}: Over ${odds.totals.over} | Under ${odds.totals.under}`,
    `BTTS: Yes ${odds.btts.yes} | No ${odds.btts.no}`,
    `Draw No Bet: Home ${odds.dnb?.home ?? "N/A"} | Away ${odds.dnb?.away ?? "N/A"}`,
  );

  if (state.extraIntel.injuries.length > 0) {
    lines.push("", "=== OFFICIAL ESPN INJURY / FITNESS FLAGS ===");
    for (const inj of state.extraIntel.injuries.slice(0, 12)) {
      lines.push(`- [${inj.teamName}] ${inj.player} (${inj.status}): ${inj.detail}`);
    }
  }

  if (state.ragCitations.length > 0) {
    lines.push(
      "",
      `=== RETRIEVED PREMIER LEAGUE NEWS & INJURY INTELLIGENCE (RAG via ${state.retrievalMode.toUpperCase()}) ===`,
    );
    for (const [idx, c] of state.ragCitations.entries()) {
      lines.push(
        `[${idx + 1}] (${c.source} | ${c.category.toUpperCase()} | ${c.publishedAt.slice(0, 10)} | rel=${c.relevanceScore}) ${c.title}\n    ${c.snippet}`,
      );
    }
  } else {
    lines.push("", "=== NEWS INTELLIGENCE ===", "No recent team-specific articles indexed yet.");
  }

  return lines.filter((l) => l !== undefined).join("\n");
}

export interface RunPredictorOptions {
  readonly db: CasinoDatabase;
  readonly event: SportsEventRow;
  readonly config: AiPredictorConfig;
  readonly onProgress?: (stage: PredictionStage, progress: number) => Promise<void> | void;
  readonly skipLiveNewsFetch?: boolean;
  readonly logger?: FastifyBaseLogger;
}

/** Executes the full 6-node LangGraph Premier League AI Prediction workflow powered by gpt-6-luna + Qdrant RAG */
export async function runPremierLeaguePredictionGraph(
  options: RunPredictorOptions,
): Promise<CalibratedPredictionResult> {
  const startedAt = Date.now();
  const { db, event, config, onProgress, logger } = options;

  configureLangSmithEnv(config);

  const rawOdds =
    (event.oddsJson as FootballEventOdds | null) ??
    buildCalibratedFallbackOdds(
      `${event.leagueCode}:${event.homeTeam}:${event.awayTeam}:${event.id}`,
    );
  const enrichedOdds = enrichEventOdds(rawOdds);

  const report = async (stage: PredictionStage, progress: number) => {
    try {
      await onProgress?.(stage, progress);
    } catch {
      // non-fatal UI progress hook
    }
  };

  // Node 1: Gather match stats, ESPN standings/form/injuries, and recent DB results
  const gatherMatchData = async (state: GraphStateType): Promise<Partial<GraphStateType>> => {
    await report("gathering_data", 20);
    const [details, extraIntel, recentRows] = await Promise.all([
      fetchSportsMatchDetails(db, state.event).catch(() => null),
      fetchEspnMatchExtraIntel(state.event.espnEventId).catch(() => ({
        injuries: [],
        headToHead: [],
        espnWinProb: null,
        previewNotes: [],
      })),
      db
        .select()
        .from(sportsEvents)
        .where(
          and(
            eq(sportsEvents.leagueCode, "PL"),
            eq(sportsEvents.status, "finished"),
            or(
              eq(sportsEvents.homeTeam, state.event.homeTeam),
              eq(sportsEvents.awayTeam, state.event.homeTeam),
              eq(sportsEvents.homeTeam, state.event.awayTeam),
              eq(sportsEvents.awayTeam, state.event.awayTeam),
            ),
          ),
        )
        .orderBy(desc(sportsEvents.commenceTime))
        .limit(10),
    ]);

    const recentDbResults = recentRows
      .filter((r) => r.homeScore !== null && r.awayScore !== null)
      .map(
        (r) =>
          `${r.commenceTime.toISOString().slice(0, 10)}: ${r.homeShortName ?? r.homeTeam} ${r.homeScore}-${r.awayScore} ${r.awayShortName ?? r.awayTeam}`,
      )
      .join("\n");

    const h2hSummary =
      extraIntel.headToHead.length > 0
        ? extraIntel.headToHead
            .map((h) => `${h.date}: ${h.homeTeam} ${h.score} ${h.awayTeam}`)
            .join(" | ")
        : null;

    return { details, extraIntel, recentDbResults, h2hSummary };
  };

  // Node 2: Sync fresh Premier League news & index into Qdrant vector store
  const syncAndIndexNews = async (): Promise<Partial<GraphStateType>> => {
    await report("ingesting_news", 40);
    if (!options.skipLiveNewsFetch) {
      await syncPremierLeagueNews(db, { force: false, logger }).catch((err) => {
        logger?.warn({ err }, "News sync inside graph failed (non-fatal)");
      });
    }
    await indexPendingNewsInQdrant(db, config, { batchLimit: 35, logger }).catch((err) => {
      logger?.warn({ err }, "Qdrant indexing inside graph failed (non-fatal)");
    });
    return {};
  };

  // Node 3: Retrieve match-specific news, injuries & tactical previews via Qdrant RAG
  const ragRetrieve = async (state: GraphStateType): Promise<Partial<GraphStateType>> => {
    await report("rag_retrieval", 56);
    const { citations, retrievalMode } = await retrieveMatchRagContext(db, config, {
      homeTeam: state.event.homeTeam,
      awayTeam: state.event.awayTeam,
      topK: 8,
      logger,
    });
    return { ragCitations: citations, retrievalMode };
  };

  // Node 4: GPT-6 Luna Tactical, Form & Injury Modeling pass
  const analyzeTactics = async (state: GraphStateType): Promise<Partial<GraphStateType>> => {
    await report("analyzing_form", 74);

    if (!config.openaiApiKey) {
      const fb = buildDeterministicFallbackAnalysis({
        event: state.event,
        odds: state.odds,
        details: state.details,
        extraIntel: state.extraIntel,
        ragCitations: state.ragCitations,
      });
      return { tactical: fb.tactical };
    }

    const llm = new ChatOpenAI({
      apiKey: config.openaiApiKey,
      model: config.model || "gpt-6-luna",
    });

    const structured = llm.withStructuredOutput(tacticalAnalysisSchema, {
      name: "premier_league_tactical_model",
    });

    const contextPrompt = buildMatchContextPrompt(state);

    const tactical = await structured.invoke(
      [
        new SystemMessage(
          `You are an elite Premier League quantitative football analyst & tactical scout.
Analyze the provided fixture using team form, standings, expected goals dynamics, injuries/suspensions, and retrieved Premier League news.
Rules:
- Be strictly factual and grounded in the provided data & retrieved news. Never fabricate an injury that is not mentioned in the official injury list or retrieved news.
- If no injuries are listed for a club, keep injuries array empty or only include players explicitly cited in the news/injury data.
- Calibrate xG realistically for Premier League matches (typical range 0.6 to 2.7 per side).`,
        ),
        new HumanMessage(contextPrompt),
      ],
      {
        runName: "pl_tactical_injury_analysis",
        tags: ["premier-league", "tactics", config.model],
      },
    );

    return { tactical };
  };

  // Node 5: GPT-6 Luna Calibrated Betting Verdict & Value Edge Synthesis
  const synthesizeVerdict = async (state: GraphStateType): Promise<Partial<GraphStateType>> => {
    await report("synthesizing", 90);

    if (!config.openaiApiKey) {
      const fb = buildDeterministicFallbackAnalysis({
        event: state.event,
        odds: state.odds,
        details: state.details,
        extraIntel: state.extraIntel,
        ragCitations: state.ragCitations,
      });
      return { verdict: fb.verdict };
    }

    const llm = new ChatOpenAI({
      apiKey: config.openaiApiKey,
      model: config.model || "gpt-6-luna",
    });

    const structured = llm.withStructuredOutput(verdictSchema, {
      name: "premier_league_betting_verdict",
    });

    const contextPrompt = buildMatchContextPrompt(state);
    const tacticalJson = JSON.stringify(state.tactical, null, 2);

    const verdict = await structured.invoke(
      [
        new SystemMessage(
          `You are the head Premier League sportsbook strategist & probability modeler.
Synthesize the tactical dossier, injury report, RAG news context, and bookmaker market odds into a sharp, calibrated Premier League match prediction and best-value betting pick.
Strict rules:
- homeWinProb + drawProb + awayWinProb MUST equal 100.
- predictedHomeGoals and predictedAwayGoals must be realistic Premier League scorelines consistent with your probabilities and xG.
- Choose bestPickMarket & bestPickSelection from valid market/selection pairs ONLY:
  * h2h -> "home" | "draw" | "away"
  * double_chance -> "1x" | "x2" | "12"
  * totals -> "over_1.5" | "under_1.5" | "over_2.5" | "under_2.5" | "over_3.5" | "under_3.5"
  * btts -> "yes" | "no"
  * dnb -> "dnb_home" | "dnb_away"
- Provide 2 to 4 distinct secondaryPicks across totals, btts, or double_chance.
- Avoid extreme overconfidence: keep confidence between 45 and 88 unless mismatch is massive.
- Highlight clear, honest riskWarnings (e.g. injury uncertainty, derby volatility, away congestion).`,
        ),
        new HumanMessage(
          `${contextPrompt}\n\n=== TACTICAL & INJURY MODEL DOSSIER ===\n${tacticalJson}`,
        ),
      ],
      {
        runName: "pl_betting_verdict_synthesis",
        tags: ["premier-league", "verdict", config.model],
      },
    );

    return { verdict };
  };

  // Node 6: Deterministic Validation, Calibration & Value-Edge Guardrails
  const validateAndCalibrate = async (state: GraphStateType): Promise<Partial<GraphStateType>> => {
    await report("synthesizing", 91);
    if (!state.tactical || !state.verdict) {
      throw new Error("Prediction graph did not produce tactical & verdict outputs");
    }
    const calibrated = calibratePredictionOutput({
      event: state.event,
      odds: state.odds,
      tactical: state.tactical,
      verdict: state.verdict,
      details: state.details,
      h2hSummary: state.h2hSummary,
      ragCitations: state.ragCitations,
      retrievalMode: state.retrievalMode,
      latencyMs: Date.now() - startedAt,
      langsmithProject:
        config.langsmithTracing && config.langsmithApiKey ? config.langsmithProject : null,
    });
    return { calibrated };
  };

  // Node 7: Full Georgian (ქართული) Localization of all AI-generated analysis via GPT-6 Luna
  const translateToGeorgian = async (state: GraphStateType): Promise<Partial<GraphStateType>> => {
    await report("translating_ka", 96);
    const calibrated = state.calibrated;
    if (!calibrated) return {};

    const homeShort = state.event.homeShortName ?? canonicalizeClubName(state.event.homeTeam);
    const awayShort = state.event.awayShortName ?? canonicalizeClubName(state.event.awayTeam);
    const recommendedLabelKa = formatPickLabelKa(
      calibrated.recommendedMarket,
      calibrated.recommendedSelection,
      homeShort,
      awayShort,
    );

    const fallbackKa = buildDeterministicGeorgianFallback(calibrated, homeShort, awayShort);

    if (!config.openaiApiKey) {
      return {
        calibrated: {
          ...calibrated,
          analysis: {
            ...calibrated.analysis,
            latencyMs: Date.now() - startedAt,
            ka: fallbackKa,
          },
        },
      };
    }

    try {
      const llm = new ChatOpenAI({
        apiKey: config.openaiApiKey,
        model: config.model || "gpt-6-luna",
      });
      const structured = llm.withStructuredOutput(georgianTranslationSchema, {
        name: "premier_league_georgian_localization",
      });

      const sourcePayload = {
        headline: calibrated.headline,
        executiveSummary: calibrated.analysis.executiveSummary,
        tacticalBreakdown: calibrated.analysis.tacticalBreakdown,
        formSummary: calibrated.analysis.formSummary,
        injuryImpactSummary: calibrated.analysis.injuryImpactSummary,
        homeStrengths: calibrated.analysis.homeStrengths,
        awayStrengths: calibrated.analysis.awayStrengths,
        keyFactors: calibrated.analysis.keyFactors.map((k) => ({
          title: k.title,
          detail: k.detail,
        })),
        injuries: calibrated.analysis.injuries.map((inj) => ({
          status: inj.status,
          note: inj.note,
        })),
        secondaryPickReasonings: calibrated.analysis.secondaryPicks.map((sp) => sp.reasoning),
        riskWarnings: calibrated.analysis.riskWarnings,
      };

      const kaRaw = await structured.invoke(
        [
          new SystemMessage(
            `You are a native Georgian (ქართული) football journalist and sportsbook analyst.
Translate EVERY field of the provided Premier League match prediction JSON into natural, crisp, idiomatic Georgian (ქართული ენა).
Strict rules:
- Use authentic Georgian football and betting terminology (e.g., პრემიერ ლიგა, ფორმა, ტრავმები, კონტრშეტევა, მოსალოდნელი გოლები xG, ორმაგი შანსი, ორივე გუნდი გაიტანს).
- Keep all numbers, scorelines, percentages, odds, and xG values exact.
- Preserve exact array lengths for homeStrengths, awayStrengths, keyFactors, injuries, secondaryPickReasonings, and riskWarnings.
- Write all text strictly in Georgian script (except standard abbreviations like xG, 1X, X2, BTTS, DNB, or player/club names if commonly written in Latin/Georgian).`,
          ),
          new HumanMessage(JSON.stringify(sourcePayload, null, 2)),
        ],
        {
          runName: "pl_georgian_localization",
          tags: ["premier-league", "georgian", "ka", config.model],
        },
      );

      const ka: GeorgianLocalizedPrediction = {
        headline: kaRaw.headline || fallbackKa.headline,
        recommendedLabel: recommendedLabelKa,
        executiveSummary: kaRaw.executiveSummary || fallbackKa.executiveSummary,
        tacticalBreakdown: kaRaw.tacticalBreakdown || fallbackKa.tacticalBreakdown,
        formSummary: kaRaw.formSummary || fallbackKa.formSummary,
        injuryImpactSummary: kaRaw.injuryImpactSummary || fallbackKa.injuryImpactSummary,
        homeStrengths:
          kaRaw.homeStrengths.length > 0 ? kaRaw.homeStrengths : fallbackKa.homeStrengths,
        awayStrengths:
          kaRaw.awayStrengths.length > 0 ? kaRaw.awayStrengths : fallbackKa.awayStrengths,
        keyFactors: calibrated.analysis.keyFactors.map((orig, i) => ({
          title: kaRaw.keyFactors[i]?.title ?? orig.title,
          detail: kaRaw.keyFactors[i]?.detail ?? orig.detail,
        })),
        injuries: calibrated.analysis.injuries.map((orig, i) => ({
          status: kaRaw.injuries[i]?.status ?? orig.status,
          note: kaRaw.injuries[i]?.note ?? orig.note,
        })),
        secondaryPicks: calibrated.analysis.secondaryPicks.map((sp, i) => ({
          label: formatPickLabelKa(sp.market, sp.selection, homeShort, awayShort),
          reasoning: kaRaw.secondaryPickReasonings[i] ?? sp.reasoning,
        })),
        riskWarnings: kaRaw.riskWarnings.length > 0 ? kaRaw.riskWarnings : fallbackKa.riskWarnings,
      };

      return {
        calibrated: {
          ...calibrated,
          analysis: {
            ...calibrated.analysis,
            latencyMs: Date.now() - startedAt,
            ka,
          },
        },
      };
    } catch (err) {
      logger?.warn({ err }, "Georgian AI localization fell back to deterministic template");
      return {
        calibrated: {
          ...calibrated,
          analysis: {
            ...calibrated.analysis,
            latencyMs: Date.now() - startedAt,
            ka: fallbackKa,
          },
        },
      };
    }
  };

  const graph = new StateGraph(PredictorGraphState)
    .addNode("gatherMatchData", gatherMatchData)
    .addNode("syncAndIndexNews", syncAndIndexNews)
    .addNode("ragRetrieve", ragRetrieve)
    .addNode("analyzeTactics", analyzeTactics)
    .addNode("synthesizeVerdict", synthesizeVerdict)
    .addNode("validateAndCalibrate", validateAndCalibrate)
    .addNode("translateToGeorgian", translateToGeorgian)
    .addEdge(START, "gatherMatchData")
    .addEdge("gatherMatchData", "syncAndIndexNews")
    .addEdge("syncAndIndexNews", "ragRetrieve")
    .addEdge("ragRetrieve", "analyzeTactics")
    .addEdge("analyzeTactics", "synthesizeVerdict")
    .addEdge("synthesizeVerdict", "validateAndCalibrate")
    .addEdge("validateAndCalibrate", "translateToGeorgian")
    .addEdge("translateToGeorgian", END)
    .compile();

  const finalState = await graph.invoke(
    {
      event,
      odds: enrichedOdds,
      details: null,
      extraIntel: { injuries: [], headToHead: [], espnWinProb: null, previewNotes: [] },
      recentDbResults: "",
      h2hSummary: null,
      ragCitations: [],
      retrievalMode: "none",
      tactical: null,
      verdict: null,
      calibrated: null,
    },
    {
      runName: `PL_AI_Predict_${canonicalizeClubName(event.homeTeam)}_vs_${canonicalizeClubName(event.awayTeam)}`,
      tags: ["premier-league", "ai-predictor", "langgraph", config.model],
      metadata: {
        eventId: event.id,
        leagueCode: event.leagueCode,
        homeTeam: event.homeTeam,
        awayTeam: event.awayTeam,
        model: config.model,
        qdrantCollection: config.qdrantCollection,
      },
    },
  );

  if (!finalState.calibrated) {
    throw new Error("LangGraph prediction pipeline finished without calibrated result");
  }

  return finalState.calibrated;
}

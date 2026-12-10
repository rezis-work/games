import {
  type CasinoDatabase,
  type SportsAiPlaybookRow,
  type SportsAiPostmortemRow,
  type SportsAiPredictionRow,
  type SportsEventRow,
  and,
  desc,
  eq,
  inArray,
  sportsAiPlaybook,
  sportsAiPostmortems,
  sportsAiPredictions,
  sportsBetLegs,
  sportsBets,
  sportsEvents,
} from "@casino/db";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatOpenAI } from "@langchain/openai";
import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";
import type { LiveBetHub } from "../../ws.js";
import { type FootballMarket, type FootballSelection, evaluateLegOutcome } from "../engine.js";
import { fetchSportsMatchDetails } from "../espn.js";
import { formatPickLabelKa } from "./graph.js";
import { canonicalizeClubName } from "./news.js";
import { indexAiPostmortemLessonInQdrant } from "./qdrant.js";
import { evaluateFinishedPredictions } from "./queue.js";
import type {
  AiCalibrationAdjustment,
  AiLearnedLesson,
  AiMarketStat,
  AiPredictorConfig,
  MistakeCategory,
  PredictionAnalysisDossier,
  SportsAiPlaybookView,
  SportsAiPostmortemView,
} from "./types.js";

const SELF_IMPROVE_CRON_MS = 24 * 60 * 60 * 1000; // once per day (24h)
const SELF_IMPROVE_CHECK_INTERVAL_MS = 60 * 60 * 1000; // lightweight DB check every 60m (0 LLM cost unless >=24h elapsed)
const SELF_IMPROVE_CONCURRENCY = 3; // audit 3 finished matches in parallel (~3x faster)

const MISTAKE_CATEGORIES = [
  "none",
  "overconfident_favorite",
  "underestimated_fatigue",
  "missed_injury_impact",
  "draw_underestimated",
  "goals_overestimated",
  "goals_underestimated",
  "home_bias",
  "away_upset",
  "market_selection_error",
  "tactical_misread",
] as const;

const postMortemSchema = z.object({
  mistakeCategory: z.enum(MISTAKE_CATEGORIES),
  verdictSummary: z.string().min(15).max(500),
  verdictSummaryKa: z.string().min(15).max(700),
  whatWentRight: z.array(z.string().min(4).max(200)).min(1).max(4),
  whatWentRightKa: z.array(z.string().min(4).max(280)).min(1).max(4),
  whatWentWrong: z.array(z.string().min(4).max(200)).max(4),
  whatWentWrongKa: z.array(z.string().min(4).max(280)).max(4),
  lessonsLearned: z
    .array(
      z.object({
        rule: z.string().min(8).max(220),
        ruleKa: z.string().min(8).max(320),
        appliesTo: z.string().min(2).max(80),
        weight: z.enum(["high", "medium", "low"]),
        market: z.string().max(32).nullable(),
      }),
    )
    .min(1)
    .max(3),
  calibrationAdjustment: z.object({
    confidenceBiasDelta: z.number().min(-15).max(15),
    goalsBiasDelta: z.number().min(-0.6).max(0.6),
    drawBiasDelta: z.number().min(-10).max(10),
    fatigueWeightDelta: z.number().min(-10).max(10),
    note: z.string().min(6).max(220),
    noteKa: z.string().min(6).max(300),
  }),
});

type PostMortemOutput = z.infer<typeof postMortemSchema>;

/** Proper 3-way Brier score (0.00 = perfect probability calibration, 0.67 = uniform random, 2.00 = worst) */
export function computeThreeWayBrierScore(
  homeProb: number | null,
  drawProb: number | null,
  awayProb: number | null,
  actualOutcome: "home" | "draw" | "away",
): number | null {
  if (homeProb === null || drawProb === null || awayProb === null) return null;
  const pH = homeProb / 100;
  const pD = drawProb / 100;
  const pA = awayProb / 100;
  const yH = actualOutcome === "home" ? 1 : 0;
  const yD = actualOutcome === "draw" ? 1 : 0;
  const yA = actualOutcome === "away" ? 1 : 0;
  const brier = (pH - yH) ** 2 + (pD - yD) ** 2 + (pA - yA) ** 2;
  return Math.round(brier * 1000) / 1000;
}

function buildDeterministicPostMortem(params: {
  pred: SportsAiPredictionRow;
  event: SportsEventRow;
  actualOutcome: "home" | "draw" | "away";
  pickResult: "won" | "lost" | "void";
  outcomeCorrect: boolean;
  exactScoreCorrect: boolean;
}): PostMortemOutput {
  const { pred, event, actualOutcome, pickResult, outcomeCorrect, exactScoreCorrect } = params;
  const home = event.homeShortName ?? canonicalizeClubName(event.homeTeam);
  const away = event.awayShortName ?? canonicalizeClubName(event.awayTeam);
  const actualScore = `${event.homeScore ?? 0}-${event.awayScore ?? 0}`;
  const predictedScore = `${pred.predictedHomeGoals ?? "?"}-${pred.predictedAwayGoals ?? "?"}`;
  const actualTotal = (event.homeScore ?? 0) + (event.awayScore ?? 0);
  const predTotal = (pred.predictedHomeGoals ?? 1) + (pred.predictedAwayGoals ?? 1);

  if (pickResult === "won") {
    return {
      mistakeCategory: "none",
      verdictSummary: `GREEN pick! ${pred.recommendedLabel ?? "AI pick"} cashed in ${home} ${actualScore} ${away} (projected ${predictedScore}).`,
      verdictSummaryKa: `მწვანე პროგნოზი! ${pred.recommendedLabel ?? "AI არჩევანი"} გამართლდა მატჩში ${home} ${actualScore} ${away} (პროგნოზი: ${predictedScore}).`,
      whatWentRight: [
        `Recommended pick (${pred.recommendedLabel ?? "top pick"}) won at ${pred.recommendedOdds?.toFixed(2) ?? "market"} odds.`,
        exactScoreCorrect
          ? `Exact scoreline ${actualScore} predicted accurately.`
          : `Match flow and value edge aligned with the ${actualScore} result.`,
      ],
      whatWentRightKa: [
        `რეკომენდებული ფსონი (${pred.recommendedLabel ?? "მთავარი არჩევანი"}) მოიგო ${pred.recommendedOdds?.toFixed(2) ?? ""} კოეფიციენტით.`,
        exactScoreCorrect
          ? `ზუსტი ანგარიში ${actualScore} სრულად გამოცნობილია.`
          : `მატჩის დინამიკა და ღირებულების შეფასება სწორად დაემთხვა ${actualScore} შედეგს.`,
      ],
      whatWentWrong: outcomeCorrect
        ? []
        : [
            `1X2 lean missed (${pred.predictedOutcome} vs ${actualOutcome}), though the selected market still cashed.`,
          ],
      whatWentWrongKa: outcomeCorrect
        ? []
        : ["1X2 შედეგის პროგნოზი აცდა, თუმცა არჩეულმა ბაზარმა მაინც მოიგო."],
      lessonsLearned: [
        {
          rule: `Continue prioritizing ${pred.recommendedMarket ?? "value"} markets when AI edge and form ratings align cleanly.`,
          ruleKa: `გააგრძელე ${pred.recommendedMarket ?? "მაღალი ღირებულების"} ბაზრების პრიორიტეტიზაცია, როცა AI უპირატესობა და ფორმა თანხვედრაშია.`,
          appliesTo: event.leagueCode === "CL" ? "Champions League" : "Premier League",
          weight: "medium",
          market: pred.recommendedMarket ?? null,
        },
      ],
      calibrationAdjustment: {
        confidenceBiasDelta: 0,
        goalsBiasDelta: 0,
        drawBiasDelta: 0,
        fatigueWeightDelta: 0,
        note: "Model calibration held steady on a winning pick.",
        noteKa: "მოდელის კალიბრაცია სტაბილურია წარმატებული პროგნოზის ფონზე.",
      },
    };
  }

  if (pickResult === "void") {
    return {
      mistakeCategory: outcomeCorrect ? "none" : "draw_underestimated",
      verdictSummary: `VOID push: ${pred.recommendedLabel ?? "DNB pick"} refunded stake as ${home} vs ${away} finished ${actualScore} (projected ${predictedScore}).`,
      verdictSummaryKa: `დაბრუნებული ფსონი (VOID): ${pred.recommendedLabel ?? "DNB არჩევანი"} ფრეზე დაბრუნდა — მატჩი ${home} vs ${away} დასრულდა ${actualScore} (პროგნოზი: ${predictedScore}).`,
      whatWentRight: [
        "Draw No Bet (DNB) protection successfully prevented a bankroll loss when the match ended level.",
      ],
      whatWentRightKa: [
        "ფრის გარეშე (DNB) არჩევანმა წარმატებით დაიცვა ბანკროლი წაგებისგან ფრედ დასრულებულ მატჩში.",
      ],
      whatWentWrong: outcomeCorrect
        ? []
        : [
            `Underestimated draw likelihood (${pred.drawProb ?? "?"}%) in a tight ${actualScore} match.`,
          ],
      whatWentWrongKa: outcomeCorrect
        ? []
        : [`ფრის ალბათობა (${pred.drawProb ?? "?"}%) ოდნავ შეუფასებელი იყო ${actualScore} მატჩში.`],
      lessonsLearned: [
        {
          rule: `Continue using DNB/Double Chance protection in balanced ${event.leagueCode} fixtures where draw risk exceeds 26%.`,
          ruleKa: `გააგრძელე DNB და ორმაგი შანსის დაზღვევა თანაბარ ${event.leagueCode} მატჩებში, სადაც ფრის რისკი მაღალია.`,
          appliesTo: `${home} / ${away} (${event.leagueCode})`,
          weight: "medium",
          market: pred.recommendedMarket ?? null,
        },
      ],
      calibrationAdjustment: {
        confidenceBiasDelta: 0,
        goalsBiasDelta: 0,
        drawBiasDelta: outcomeCorrect ? 0 : 2,
        fatigueWeightDelta: 0,
        note: "DNB push preserved stake; minor draw probability calibration bump.",
        noteKa: "DNB დაზღვევამ თანხა დააბრუნა; ფრის ალბათობა ოდნავ გაიზარდა.",
      },
    };
  }

  // Classify deterministic mistake category when pick lost
  const analysis = pred.analysisJson as {
    homeFatigue?: { fatigueScore?: number };
    awayFatigue?: { fatigueScore?: number };
  } | null;
  const favoredTired =
    (pred.predictedOutcome === "home" && (analysis?.homeFatigue?.fatigueScore ?? 0) >= 65) ||
    (pred.predictedOutcome === "away" && (analysis?.awayFatigue?.fatigueScore ?? 0) >= 65);

  let mistakeCategory: MistakeCategory = "tactical_misread";
  if (favoredTired && !outcomeCorrect) {
    mistakeCategory = "underestimated_fatigue";
  } else if (actualOutcome === "draw" && (pred.drawProb ?? 25) < 28) {
    mistakeCategory = "draw_underestimated";
  } else if (pred.recommendedMarket === "totals" && actualTotal < predTotal) {
    mistakeCategory = "goals_overestimated";
  } else if (pred.recommendedMarket === "totals" && actualTotal > predTotal) {
    mistakeCategory = "goals_underestimated";
  } else if ((pred.confidence ?? 60) >= 68 && !outcomeCorrect) {
    mistakeCategory = "overconfident_favorite";
  } else if (actualOutcome === "away" && pred.predictedOutcome === "home") {
    mistakeCategory = "away_upset";
  }

  return {
    mistakeCategory,
    verdictSummary: `RED pick: ${pred.recommendedLabel ?? "AI pick"} lost as ${home} vs ${away} finished ${actualScore} (projected ${predictedScore}).`,
    verdictSummaryKa: `წითელი პროგნოზი: ${pred.recommendedLabel ?? "AI არჩევანი"} ვერ გამართლდა — მატჩი ${home} vs ${away} დასრულდა ${actualScore} (პროგნოზი: ${predictedScore}).`,
    whatWentRight: ["Tracked pre-match odds and fatigue signals cleanly before kickoff."],
    whatWentRightKa: ["მატჩამდე სწორად შეგროვდა კოეფიციენტები და გუნდების დატვირთვის მონაცემები."],
    whatWentWrong: [
      `Projected ${predictedScore} (${pred.predictedOutcome}) but match ended ${actualScore} (${actualOutcome}).`,
      `Market pick ${pred.recommendedLabel ?? ""} failed under ${mistakeCategory.replace(/_/g, " ")}.`,
    ],
    whatWentWrongKa: [
      `პროგნოზირებული იყო ${predictedScore}, თუმცა მატჩი დასრულდა ${actualScore}.`,
      `არჩეული ფსონი ვერ გავიდა — ძირითადი მიზეზი: ${mistakeCategory.replace(/_/g, " ")}.`,
    ],
    lessonsLearned: [
      {
        rule: `Apply tighter confidence caps and consider Double Chance / DNB protection when facing ${mistakeCategory.replace(/_/g, " ")} risk in ${event.leagueCode}.`,
        ruleKa:
          "შეამცირე გადაჭარბებული თავდაჯერებულობა და გამოიყენე ორმაგი შანსი (1X/X2) ან DNB მსგავს დაძაბულ მატჩებში.",
        appliesTo: `${home} / ${away} (${event.leagueCode})`,
        weight: "high",
        market: pred.recommendedMarket ?? null,
      },
    ],
    calibrationAdjustment: {
      confidenceBiasDelta: mistakeCategory === "overconfident_favorite" ? -5 : -2,
      goalsBiasDelta:
        mistakeCategory === "goals_overestimated"
          ? -0.2
          : mistakeCategory === "goals_underestimated"
            ? 0.2
            : 0,
      drawBiasDelta: mistakeCategory === "draw_underestimated" ? 4 : 0,
      fatigueWeightDelta: mistakeCategory === "underestimated_fatigue" ? 4 : 0,
      note: `Adjusted calibration after ${mistakeCategory.replace(/_/g, " ")} miss.`,
      noteKa: `კალიბრაცია დაკორექტირდა შეცდომის (${mistakeCategory.replace(/_/g, " ")}) ანალიზის შემდეგ.`,
    },
  };
}

/** Runs post-mortem audit on a single finished AI prediction, records user-bet impact & indexes lesson into Qdrant */
export async function reviewFinishedPrediction(
  db: CasinoDatabase,
  config: AiPredictorConfig,
  pred: SportsAiPredictionRow,
  event: SportsEventRow,
  logger?: FastifyBaseLogger,
): Promise<SportsAiPostmortemRow | null> {
  if (event.status !== "finished" || event.homeScore === null || event.awayScore === null) {
    return null;
  }

  const actualOutcome: "home" | "draw" | "away" =
    event.homeScore > event.awayScore
      ? "home"
      : event.awayScore > event.homeScore
        ? "away"
        : "draw";
  const actualScore = `${event.homeScore}-${event.awayScore}`;
  const predictedScore =
    pred.predictedHomeGoals !== null && pred.predictedAwayGoals !== null
      ? `${pred.predictedHomeGoals}-${pred.predictedAwayGoals}`
      : null;

  const outcomeCorrect = pred.predictedOutcome === actualOutcome;
  const exactScoreCorrect =
    pred.predictedHomeGoals === event.homeScore && pred.predictedAwayGoals === event.awayScore;

  let pickResult: "won" | "lost" | "void" = outcomeCorrect ? "won" : "lost";
  if (pred.recommendedMarket && pred.recommendedSelection) {
    const legEval = evaluateLegOutcome(
      { market: pred.recommendedMarket, selection: pred.recommendedSelection, line: null },
      event,
    );
    if (legEval === "won" || legEval === "lost" || legEval === "void") {
      pickResult = legEval;
    }
  }

  // Ensure prediction row accuracy columns are up to date
  await db
    .update(sportsAiPredictions)
    .set({
      actualOutcome,
      outcomeCorrect,
      exactScoreCorrect,
      pickWon: pickResult === "won" ? true : pickResult === "lost" ? false : null,
      updatedAt: new Date(),
    })
    .where(eq(sportsAiPredictions.id, pred.id));

  // Aggregate real user bets placed from this AI suggestion
  const followedLegs = await db
    .select({
      legStatus: sportsBetLegs.status,
      stake: sportsBets.stake,
      payout: sportsBets.payout,
      betStatus: sportsBets.status,
    })
    .from(sportsBetLegs)
    .innerJoin(sportsBets, eq(sportsBetLegs.betId, sportsBets.id))
    .where(eq(sportsBetLegs.aiPredictionId, pred.id));

  let userBetsWon = 0;
  let userBetsLost = 0;
  let userStakeTotal = 0;
  let userPayoutTotal = 0;
  for (const fl of followedLegs) {
    userStakeTotal += fl.stake;
    const effectiveStatus = fl.legStatus !== "pending" ? fl.legStatus : fl.betStatus;
    if (effectiveStatus === "won") {
      userBetsWon++;
      if (fl.betStatus === "won") {
        userPayoutTotal += fl.payout;
      }
    } else if (effectiveStatus === "lost") {
      userBetsLost++;
    }
    // VOID (e.g. Draw No Bet push) and pending legs are neither won nor lost
  }

  const brierScore = computeThreeWayBrierScore(
    pred.homeWinProb,
    pred.drawProb,
    pred.awayWinProb,
    actualOutcome,
  );

  // Pull post-match stats & timeline (goals, red cards, shots, possession) for sharp root-cause diagnosis
  const matchDetails = await fetchSportsMatchDetails(db, event).catch(() => null);
  const analysis = (pred.analysisJson as PredictionAnalysisDossier | null) ?? null;

  let auditOutput: PostMortemOutput;
  if (!config.openaiApiKey) {
    auditOutput = buildDeterministicPostMortem({
      pred,
      event,
      actualOutcome,
      pickResult,
      outcomeCorrect,
      exactScoreCorrect,
    });
  } else {
    try {
      const llm = new ChatOpenAI({
        apiKey: config.openaiApiKey,
        model: config.model || "gpt-6-luna",
        timeout: 45_000,
        maxRetries: 2,
      });
      const structured = llm.withStructuredOutput(postMortemSchema, {
        name: "football_ai_self_improvement_postmortem",
      });

      const statsLine = (matchDetails?.stats ?? [])
        .slice(0, 8)
        .map((s) => `${s.label}: ${s.homeDisplay} vs ${s.awayDisplay}`)
        .join(" | ");
      const timelineLine = (matchDetails?.timeline ?? [])
        .filter((e) => e.kind === "goal" || e.kind === "penalty" || e.kind === "red")
        .slice(0, 12)
        .map((e) => `${e.minute}' [${e.kind.toUpperCase()}] ${e.player} (${e.teamSide})`)
        .join(" | ");

      const prompt = [
        "=== COMPLETED MATCH POST-MORTEM AUDIT ===",
        `Competition: ${event.leagueName} (${event.leagueCode})`,
        `Match: ${event.homeTeam} vs ${event.awayTeam}`,
        `ACTUAL FINAL SCORE: ${actualScore} (Actual Outcome: ${actualOutcome.toUpperCase()})`,
        event.halfTimeHome !== null
          ? `Half-Time Score: ${event.halfTimeHome}-${event.halfTimeAway}`
          : "",
        `PREDICTED SCORE: ${predictedScore ?? "N/A"} (Predicted Outcome: ${pred.predictedOutcome ?? "N/A"})`,
        `PREDICTED 1X2 PROBS: Home ${pred.homeWinProb}% | Draw ${pred.drawProb}% | Away ${pred.awayWinProb}% (Brier Error: ${brierScore ?? "N/A"})`,
        `AI RECOMMENDED PICK: ${pred.recommendedLabel ?? "N/A"} (${pred.recommendedMarket}:${pred.recommendedSelection}) @ ${pred.recommendedOdds ?? "N/A"} -> RESULT: ${pickResult.toUpperCase()}`,
        `AI Confidence: ${pred.confidence ?? "N/A"}% | Risk: ${pred.riskLevel ?? "N/A"} | Value Edge: ${pred.valueEdgePct ?? "N/A"}%`,
        `Real Users Followed This AI Pick: ${followedLegs.length} tickets (${userBetsWon} Won, ${userBetsLost} Lost)`,
        analysis
          ? `Original AI Reasoning: ${analysis.executiveSummary}\nFatigue Note: ${analysis.fatigueImpactSummary ?? "N/A"}\nInjury Note: ${analysis.injuryImpactSummary}\nProjected xG: Home ${analysis.homeRating.expectedGoals} vs Away ${analysis.awayRating.expectedGoals}`
          : "",
        statsLine ? `Actual Post-Match Stats: ${statsLine}` : "",
        timelineLine ? `Key Match Events (Goals/Red Cards): ${timelineLine}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      auditOutput = await structured.invoke(
        [
          new SystemMessage(
            `You are an elite, brutally honest AI Football Model Auditor & Self-Improvement Coach.
Your job is to audit a finished prediction, figure out EXACTLY why it went GREEN (won) or RED (lost), identify any modeling mistake (fatigue underestimated, overconfident favorite, missed injury impact, draw underestimated, goals over/underestimated, wrong market choice, red card/tactical misread), and extract concrete actionable rules so the AI model makes sharper predictions next time.
Strict rules:
- If pickResult === "won" and outcomeCorrect === true, set mistakeCategory = "none" (unless there was a lucky escape worth noting).
- If pickResult === "void" (e.g. Draw No Bet push on a draw), recognize that stake was refunded safely; use "none" or "draw_underestimated" if draw probability was too low.
- If pickResult === "lost", pick the single most accurate mistakeCategory (never "none") and give brutally honest, specific lessonsLearned rules!
- Provide BOTH English fields AND fluent, natural Georgian (ქართული) fields (*Ka) for every user-facing explanation & rule!`,
          ),
          new HumanMessage(prompt),
        ],
        {
          runName: `ai_self_review_${event.leagueCode}_${canonicalizeClubName(event.homeTeam)}_vs_${canonicalizeClubName(event.awayTeam)}`,
          tags: ["ai-self-improvement", "post-mortem", event.leagueCode, pickResult, config.model],
        },
      );
    } catch (err) {
      logger?.warn(
        { err, predictionId: pred.id },
        "LLM post-mortem failed — using deterministic audit",
      );
      auditOutput = buildDeterministicPostMortem({
        pred,
        event,
        actualOutcome,
        pickResult,
        outcomeCorrect,
        exactScoreCorrect,
      });
    }
  }

  const normalizedLessons: AiLearnedLesson[] = auditOutput.lessonsLearned.map((l) => ({
    rule: l.rule,
    ruleKa: l.ruleKa,
    appliesTo: l.appliesTo,
    weight: l.weight,
    ...(l.market ? { market: l.market } : {}),
  }));

  const now = new Date();
  const [inserted] = await db
    .insert(sportsAiPostmortems)
    .values({
      predictionId: pred.id,
      eventId: event.id,
      leagueCode: event.leagueCode,
      status: "completed",
      predictedOutcome: pred.predictedOutcome,
      actualOutcome,
      outcomeCorrect,
      predictedScore,
      actualScore,
      exactScoreCorrect,
      recommendedMarket: pred.recommendedMarket,
      recommendedSelection: pred.recommendedSelection,
      recommendedLabel: pred.recommendedLabel,
      recommendedOdds: pred.recommendedOdds,
      pickResult,
      userBetsCount: followedLegs.length,
      userBetsWon,
      userBetsLost,
      userStakeTotal,
      userPayoutTotal,
      confidenceAtPrediction: pred.confidence,
      brierScore,
      mistakeCategory: auditOutput.mistakeCategory,
      verdictSummary: auditOutput.verdictSummary,
      verdictSummaryKa: auditOutput.verdictSummaryKa,
      whatWentRightJson: auditOutput.whatWentRight,
      whatWentRightKaJson: auditOutput.whatWentRightKa,
      whatWentWrongJson: auditOutput.whatWentWrong,
      whatWentWrongKaJson: auditOutput.whatWentWrongKa,
      lessonsLearnedJson: normalizedLessons,
      calibrationAdjustmentJson: auditOutput.calibrationAdjustment,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: sportsAiPostmortems.predictionId,
      set: {
        status: "completed",
        userBetsCount: followedLegs.length,
        userBetsWon,
        userBetsLost,
        userStakeTotal,
        userPayoutTotal,
        mistakeCategory: auditOutput.mistakeCategory,
        verdictSummary: auditOutput.verdictSummary,
        verdictSummaryKa: auditOutput.verdictSummaryKa,
        whatWentRightJson: auditOutput.whatWentRight,
        whatWentRightKaJson: auditOutput.whatWentRightKa,
        whatWentWrongJson: auditOutput.whatWentWrong,
        whatWentWrongKaJson: auditOutput.whatWentWrongKa,
        lessonsLearnedJson: normalizedLessons,
        calibrationAdjustmentJson: auditOutput.calibrationAdjustment,
        updatedAt: now,
      },
    })
    .returning();

  if (inserted) {
    await indexAiPostmortemLessonInQdrant(db, config, {
      postmortemId: inserted.id,
      leagueCode: event.leagueCode,
      homeTeam: event.homeTeam,
      awayTeam: event.awayTeam,
      pickResult,
      mistakeCategory: auditOutput.mistakeCategory,
      verdictSummary: auditOutput.verdictSummary,
      verdictSummaryKa: auditOutput.verdictSummaryKa,
      lessons: normalizedLessons,
      logger,
    });
  }

  return inserted ?? null;
}

/** Rebuilds the living sports_ai_playbook ("global", "PL", "CL") from all completed post-mortems */
export async function rebuildAiPlaybooks(db: CasinoDatabase): Promise<{
  readonly globalVersion: number;
  readonly matchesReviewed: number;
}> {
  const allRows = await db
    .select()
    .from(sportsAiPostmortems)
    .orderBy(desc(sportsAiPostmortems.createdAt))
    .limit(300);

  const scopes: Array<{ key: "global" | "PL" | "CL"; rows: SportsAiPostmortemRow[] }> = [
    { key: "global", rows: allRows },
    { key: "PL", rows: allRows.filter((r) => r.leagueCode === "PL") },
    { key: "CL", rows: allRows.filter((r) => r.leagueCode === "CL") },
  ];

  let globalVersion = 1;

  for (const scope of scopes) {
    const [existing] = await db
      .select()
      .from(sportsAiPlaybook)
      .where(eq(sportsAiPlaybook.key, scope.key))
      .limit(1);

    const rows = scope.rows;
    const greenPicks = rows.filter((r) => r.pickResult === "won").length;
    const redPicks = rows.filter((r) => r.pickResult === "lost").length;

    const briers = rows
      .map((r) => r.brierScore)
      .filter((b): b is number => b !== null && Number.isFinite(b));
    const avgBrierScore =
      briers.length > 0
        ? Math.round((briers.reduce((s, b) => s + b, 0) / briers.length) * 1000) / 1000
        : null;

    // Market accuracy & simulated flat-stake ROI
    const marketMap = new Map<
      string,
      { total: number; won: number; lost: number; oddsSum: number; profitUnits: number }
    >();
    const mistakeCounts: Record<string, number> = {};

    for (const r of rows) {
      if (r.recommendedMarket && (r.pickResult === "won" || r.pickResult === "lost")) {
        const m = marketMap.get(r.recommendedMarket) ?? {
          total: 0,
          won: 0,
          lost: 0,
          oddsSum: 0,
          profitUnits: 0,
        };
        m.total++;
        const odds = r.recommendedOdds ?? 1.9;
        m.oddsSum += odds;
        if (r.pickResult === "won") {
          m.won++;
          m.profitUnits += odds - 1;
        } else {
          m.lost++;
          m.profitUnits -= 1;
        }
        marketMap.set(r.recommendedMarket, m);
      }

      if (r.mistakeCategory && r.mistakeCategory !== "none") {
        mistakeCounts[r.mistakeCategory] = (mistakeCounts[r.mistakeCategory] ?? 0) + 1;
      }
    }

    const marketAccuracy: AiMarketStat[] = Array.from(marketMap.entries())
      .map(([market, m]) => ({
        market,
        total: m.total,
        won: m.won,
        lost: m.lost,
        hitRate: m.total > 0 ? Math.round((m.won / m.total) * 100) : 0,
        avgOdds: m.total > 0 ? Math.round((m.oddsSum / m.total) * 100) / 100 : 0,
        simulatedRoiPct: m.total > 0 ? Math.round((m.profitUnits / m.total) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.total - a.total);

    // Collect top prioritized active rules (prefer high-weight lessons from losses + newest)
    const seenRules = new Set<string>();
    const activeRules: AiLearnedLesson[] = [];
    const sortedForLessons = [...rows].sort((a, b) => {
      const aLoss = a.pickResult === "lost" ? 1 : 0;
      const bLoss = b.pickResult === "lost" ? 1 : 0;
      if (aLoss !== bLoss) return bLoss - aLoss;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });

    for (const r of sortedForLessons) {
      const lessons = Array.isArray(r.lessonsLearnedJson)
        ? (r.lessonsLearnedJson as AiLearnedLesson[])
        : [];
      for (const l of lessons) {
        const key = l.rule.trim().toLowerCase().slice(0, 64);
        if (!key || seenRules.has(key)) continue;
        seenRules.add(key);
        activeRules.push(l);
        if (activeRules.length >= 8) break;
      }
      if (activeRules.length >= 8) break;
    }

    const topMistakes = Object.entries(mistakeCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    const decided = greenPicks + redPicks;
    const hitRate = decided > 0 ? Math.round((greenPicks / decided) * 100) : 0;

    // Build concise adaptive system directive injected into future GPT-6 Luna runs!
    const directiveLines: string[] = [];
    if (rows.length > 0) {
      directiveLines.push(
        `Historical AI Track Record (${scope.key.toUpperCase()}): ${greenPicks}W-${redPicks}L (${hitRate}% hit rate, Avg Brier=${avgBrierScore ?? "N/A"}).`,
      );
      if (marketAccuracy.length > 0) {
        directiveLines.push(
          `Market Performance: ${marketAccuracy.map((m) => `${m.market}=${m.hitRate}% (${m.won}W-${m.lost}L, ROI ${m.simulatedRoiPct >= 0 ? "+" : ""}${m.simulatedRoiPct}%)`).join(" | ")}.`,
        );
      }
      if (topMistakes.length > 0) {
        directiveLines.push(
          `Top Past Mistakes to Actively Guard Against: ${topMistakes.map(([k, v]) => `${k.replace(/_/g, " ")} (${v}x)`).join(", ")}.`,
        );
      }
      if (activeRules.length > 0) {
        directiveLines.push(
          `Mandatory Self-Learned Rules:\n${activeRules
            .slice(0, 5)
            .map((r, i) => `  ${i + 1}. [${r.weight.toUpperCase()}] ${r.rule}`)
            .join("\n")}`,
        );
      }
    }

    const promptDirective = directiveLines.join("\n");
    const promptDirectiveKa =
      rows.length > 0
        ? `AI თვითსწავლების შედეგი (${scope.key.toUpperCase()}): ${greenPicks} მწვანე / ${redPicks} წითელი (${hitRate}% სიზუსტე). ${
            topMistakes.length > 0
              ? `მთავარი გამოსწორებადი მიმართულებები: ${topMistakes.map(([k, v]) => `${k.replace(/_/g, " ")} (${v}x)`).join(", ")}. `
              : ""
          }მოდელი ავტომატურად ითვალისწინებს ${activeRules.length} აქტიურ გაკვეთილს ყოველ ახალ პროგნოზში.`
        : "AI თვითსწავლების მეხსიერება მზადაა — დასრულებული მატჩების შემდეგ ავტომატურად შეფასდება მწვანე/წითელი შედეგები და ჩაიწერება გაკვეთილები.";

    const changed =
      !existing ||
      existing.matchesReviewed !== rows.length ||
      existing.promptDirective !== promptDirective;
    const nextVersion = existing ? (changed ? existing.version + 1 : existing.version) : 1;
    if (scope.key === "global") globalVersion = nextVersion;

    const now = new Date();
    await db
      .insert(sportsAiPlaybook)
      .values({
        key: scope.key,
        version: nextVersion,
        matchesReviewed: rows.length,
        greenPicks,
        redPicks,
        avgBrierScore,
        marketAccuracyJson: marketAccuracy,
        mistakeBreakdownJson: mistakeCounts,
        activeRulesJson: activeRules,
        promptDirective,
        promptDirectiveKa,
        lastImprovedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: sportsAiPlaybook.key,
        set: {
          version: nextVersion,
          matchesReviewed: rows.length,
          greenPicks,
          redPicks,
          avgBrierScore,
          marketAccuracyJson: marketAccuracy,
          mistakeBreakdownJson: mistakeCounts,
          activeRulesJson: activeRules,
          promptDirective,
          promptDirectiveKa,
          lastImprovedAt: changed ? now : (existing?.lastImprovedAt ?? now),
          updatedAt: now,
        },
      });
  }

  return { globalVersion, matchesReviewed: allRows.length };
}

export function toPlaybookView(
  row: SportsAiPlaybookRow | null,
  key = "global",
): SportsAiPlaybookView {
  if (!row) {
    return {
      key,
      version: 1,
      matchesReviewed: 0,
      greenPicks: 0,
      redPicks: 0,
      hitRate: 0,
      avgBrierScore: null,
      marketAccuracy: [],
      mistakeBreakdown: [],
      activeRules: [],
      promptDirective: "",
      promptDirectiveKa:
        "AI თვითსწავლების მეხსიერება მზადაა — დასრულებული მატჩების შემდეგ ავტომატურად შეფასდება მწვანე/წითელი პროგნოზები.",
      lastImprovedAt: new Date().toISOString(),
    };
  }
  const decided = row.greenPicks + row.redPicks;
  const mistakeObj = (row.mistakeBreakdownJson as Record<string, number> | null) ?? {};
  const mistakeBreakdown = Object.entries(mistakeObj)
    .map(([category, count]) => ({ category: category as MistakeCategory, count: Number(count) }))
    .sort((a, b) => b.count - a.count);

  return {
    key: row.key,
    version: row.version,
    matchesReviewed: row.matchesReviewed,
    greenPicks: row.greenPicks,
    redPicks: row.redPicks,
    hitRate: decided > 0 ? Math.round((row.greenPicks / decided) * 100) : 0,
    avgBrierScore: row.avgBrierScore ?? null,
    marketAccuracy: Array.isArray(row.marketAccuracyJson)
      ? (row.marketAccuracyJson as AiMarketStat[])
      : [],
    mistakeBreakdown,
    activeRules: Array.isArray(row.activeRulesJson)
      ? (row.activeRulesJson as AiLearnedLesson[])
      : [],
    promptDirective: row.promptDirective,
    promptDirectiveKa: row.promptDirectiveKa,
    lastImprovedAt: row.lastImprovedAt.toISOString(),
  };
}

export function toPostmortemView(
  pm: SportsAiPostmortemRow,
  ev: SportsEventRow,
): SportsAiPostmortemView {
  const homeShort = ev.homeShortName ?? ev.homeTeam;
  const awayShort = ev.awayShortName ?? ev.awayTeam;
  const recommendedLabelKa =
    pm.recommendedMarket && pm.recommendedSelection
      ? formatPickLabelKa(
          pm.recommendedMarket as FootballMarket,
          pm.recommendedSelection as FootballSelection,
          homeShort,
          awayShort,
        )
      : null;

  return {
    id: pm.id,
    predictionId: pm.predictionId,
    eventId: pm.eventId,
    leagueCode: ev.leagueCode,
    leagueName: ev.leagueName,
    homeTeam: ev.homeTeam,
    awayTeam: ev.awayTeam,
    homeShortName: homeShort,
    awayShortName: awayShort,
    homeCrest: ev.homeCrest,
    awayCrest: ev.awayCrest,
    commenceTime: ev.commenceTime.toISOString(),
    predictedOutcome: pm.predictedOutcome ?? null,
    actualOutcome: pm.actualOutcome,
    outcomeCorrect: pm.outcomeCorrect,
    predictedScore: pm.predictedScore ?? null,
    actualScore: pm.actualScore,
    exactScoreCorrect: pm.exactScoreCorrect,
    recommendedMarket: pm.recommendedMarket ?? null,
    recommendedSelection: pm.recommendedSelection ?? null,
    recommendedLabel: pm.recommendedLabel ?? null,
    recommendedLabelKa,
    recommendedOdds: pm.recommendedOdds ?? null,
    pickResult: (pm.pickResult as "won" | "lost" | "void") ?? "lost",
    userBetsCount: pm.userBetsCount,
    userBetsWon: pm.userBetsWon,
    userBetsLost: pm.userBetsLost,
    userStakeTotal: pm.userStakeTotal,
    userPayoutTotal: pm.userPayoutTotal,
    confidenceAtPrediction: pm.confidenceAtPrediction ?? null,
    brierScore: pm.brierScore ?? null,
    mistakeCategory: (pm.mistakeCategory as MistakeCategory) ?? "none",
    verdictSummary: pm.verdictSummary,
    verdictSummaryKa: pm.verdictSummaryKa,
    whatWentRight: Array.isArray(pm.whatWentRightJson) ? pm.whatWentRightJson : [],
    whatWentRightKa: Array.isArray(pm.whatWentRightKaJson) ? pm.whatWentRightKaJson : [],
    whatWentWrong: Array.isArray(pm.whatWentWrongJson) ? pm.whatWentWrongJson : [],
    whatWentWrongKa: Array.isArray(pm.whatWentWrongKaJson) ? pm.whatWentWrongKaJson : [],
    lessonsLearned: Array.isArray(pm.lessonsLearnedJson)
      ? (pm.lessonsLearnedJson as AiLearnedLesson[])
      : [],
    calibrationAdjustment: (pm.calibrationAdjustmentJson as AiCalibrationAdjustment | null) ?? null,
    qdrantIndexed: pm.qdrantIndexedAt !== null,
    createdAt: pm.createdAt.toISOString(),
  };
}

/**
 * Background Self-Improvement Cron Worker:
 * Persistently enforces a once-per-day (24h) audit cadence that survives Fly.io deploys/restarts.
 * Checks DB once per hour (zero LLM cost) and runs an audit batch only when pending finished
 * matches exist AND >=24h have elapsed since the previous audit (or no audit has ever run).
 */
export class SelfImprovementCronWorker {
  private timer: ReturnType<typeof setInterval> | null = null;
  private bootTimer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private lastRunAt: Date | null = null;
  private nextRunAt: Date | null = null;

  constructor(
    private readonly db: CasinoDatabase,
    private readonly config: AiPredictorConfig,
    private readonly hub: LiveBetHub,
    private readonly logger?: FastifyBaseLogger,
  ) {}

  start(): void {
    if (this.timer) return;
    this.nextRunAt = new Date(Date.now() + SELF_IMPROVE_CRON_MS);
    // Lightweight hourly DB check — ensures deploys/restarts never push the daily audit out forever
    this.timer = setInterval(() => {
      void this.maybeRunDailyScheduledCycle().catch((err) => {
        this.logger?.warn({ err }, "Self-improvement daily check failed");
      });
    }, SELF_IMPROVE_CHECK_INTERVAL_MS);
    this.timer.unref();

    // 45s after boot: catch up ONLY if >=24h have passed since last audit (and finished matches exist)
    this.bootTimer = setTimeout(() => {
      void this.maybeRunDailyScheduledCycle().catch((err) => {
        this.logger?.warn({ err }, "Self-improvement startup daily check failed");
      });
    }, 45_000);
    this.bootTimer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.bootTimer) {
      clearTimeout(this.bootTimer);
      this.bootTimer = null;
    }
  }

  private async getLastPersistedAuditAt(): Promise<Date | null> {
    const [latest] = await this.db
      .select({ createdAt: sportsAiPostmortems.createdAt })
      .from(sportsAiPostmortems)
      .orderBy(desc(sportsAiPostmortems.createdAt))
      .limit(1);
    return latest?.createdAt ?? null;
  }

  /** Runs a daily audit cycle ONLY if pending finished matches exist and >=24h passed since last audit */
  async maybeRunDailyScheduledCycle(): Promise<boolean> {
    if (this.running) return false;
    await evaluateFinishedPredictions(this.db).catch(() => {});
    const pending = await this.countPendingReviews();
    if (pending === 0) return false;

    const lastPersisted = this.lastRunAt ?? (await this.getLastPersistedAuditAt());
    if (lastPersisted && Date.now() - lastPersisted.getTime() < SELF_IMPROVE_CRON_MS) {
      this.lastRunAt = lastPersisted;
      this.nextRunAt = new Date(lastPersisted.getTime() + SELF_IMPROVE_CRON_MS);
      return false;
    }

    await this.runCycle({ maxMatches: 12 });
    return true;
  }

  getStatus(): {
    readonly enabled: boolean;
    readonly running: boolean;
    readonly intervalMinutes: number;
    readonly lastRunAt: string | null;
    readonly nextRunAt: string | null;
  } {
    return {
      enabled: this.timer !== null,
      running: this.running,
      intervalMinutes: Math.round(SELF_IMPROVE_CRON_MS / 60_000),
      lastRunAt: this.lastRunAt ? this.lastRunAt.toISOString() : null,
      nextRunAt: this.nextRunAt ? this.nextRunAt.toISOString() : null,
    };
  }

  async getStatusAsync(): Promise<{
    readonly enabled: boolean;
    readonly running: boolean;
    readonly intervalMinutes: number;
    readonly lastRunAt: string | null;
    readonly nextRunAt: string | null;
  }> {
    const persistedLast = this.lastRunAt ?? (await this.getLastPersistedAuditAt());
    const computedNext = persistedLast
      ? new Date(persistedLast.getTime() + SELF_IMPROVE_CRON_MS)
      : this.nextRunAt;
    return {
      enabled: this.timer !== null,
      running: this.running,
      intervalMinutes: Math.round(SELF_IMPROVE_CRON_MS / 60_000),
      lastRunAt: persistedLast ? persistedLast.toISOString() : null,
      nextRunAt: computedNext ? computedNext.toISOString() : null,
    };
  }

  /** Fires runCycle() in the background immediately (avoids HTTP proxy timeouts on large batches) */
  triggerBackgroundCycle(options?: { maxMatches?: number; force?: boolean }): {
    readonly started: boolean;
    readonly skippedAlreadyRunning: boolean;
  } {
    if (this.running) {
      return { started: false, skippedAlreadyRunning: true };
    }
    void this.runCycle({
      maxMatches: options?.maxMatches ?? 12,
      force: options?.force ?? false,
    }).catch((err) => {
      this.logger?.warn({ err }, "Background self-improvement cycle failed");
    });
    return { started: true, skippedAlreadyRunning: false };
  }

  async countPendingReviews(): Promise<number> {
    const finishedPreds = await this.db
      .select({ id: sportsAiPredictions.id })
      .from(sportsAiPredictions)
      .innerJoin(sportsEvents, eq(sportsAiPredictions.eventId, sportsEvents.id))
      .where(and(eq(sportsAiPredictions.status, "completed"), eq(sportsEvents.status, "finished")));

    if (finishedPreds.length === 0) return 0;
    const reviewed = await this.db
      .select({ predictionId: sportsAiPostmortems.predictionId })
      .from(sportsAiPostmortems)
      .where(
        inArray(
          sportsAiPostmortems.predictionId,
          finishedPreds.map((p) => p.id),
        ),
      );
    const reviewedSet = new Set(reviewed.map((r) => r.predictionId));
    return finishedPreds.filter((p) => !reviewedSet.has(p.id)).length;
  }

  /** Triggers a self-improvement post-mortem audit cycle (safe to call from cron or manual API trigger) */
  async runCycle(options?: { maxMatches?: number; force?: boolean }): Promise<{
    readonly reviewedCount: number;
    readonly skippedAlreadyRunning: boolean;
    readonly playbookVersion: number;
  }> {
    if (this.running) {
      return { reviewedCount: 0, skippedAlreadyRunning: true, playbookVersion: 0 };
    }
    this.running = true;
    this.lastRunAt = new Date();
    this.nextRunAt = new Date(this.lastRunAt.getTime() + SELF_IMPROVE_CRON_MS);

    try {
      await evaluateFinishedPredictions(this.db).catch(() => {});

      const maxMatches = Math.max(1, Math.min(16, options?.maxMatches ?? 8));
      const finishedRows = await this.db
        .select({
          pred: sportsAiPredictions,
          event: sportsEvents,
        })
        .from(sportsAiPredictions)
        .innerJoin(sportsEvents, eq(sportsAiPredictions.eventId, sportsEvents.id))
        .where(
          and(eq(sportsAiPredictions.status, "completed"), eq(sportsEvents.status, "finished")),
        )
        .orderBy(desc(sportsEvents.commenceTime))
        .limit(60);

      if (finishedRows.length === 0) {
        const pb = await rebuildAiPlaybooks(this.db);
        return {
          reviewedCount: 0,
          skippedAlreadyRunning: false,
          playbookVersion: pb.globalVersion,
        };
      }

      const existingPms = await this.db
        .select({ predictionId: sportsAiPostmortems.predictionId })
        .from(sportsAiPostmortems)
        .where(
          inArray(
            sportsAiPostmortems.predictionId,
            finishedRows.map((r) => r.pred.id),
          ),
        );
      const reviewedIds = new Set(existingPms.map((p) => p.predictionId));

      // Also prioritize matches that users actually placed bets on from AI suggestions!
      const unreviewed = options?.force
        ? [...finishedRows]
        : finishedRows.filter((r) => !reviewedIds.has(r.pred.id));
      let reviewedCount = 0;

      if (unreviewed.length > 0) {
        const followedRows = await this.db
          .select({ aiPredictionId: sportsBetLegs.aiPredictionId })
          .from(sportsBetLegs)
          .where(
            inArray(
              sportsBetLegs.aiPredictionId,
              unreviewed.map((u) => u.pred.id),
            ),
          );
        const followedSet = new Set(
          followedRows.map((f) => f.aiPredictionId).filter((x): x is string => Boolean(x)),
        );

        unreviewed.sort((a, b) => {
          const aF = followedSet.has(a.pred.id) ? 1 : 0;
          const bF = followedSet.has(b.pred.id) ? 1 : 0;
          if (aF !== bF) return bF - aF;
          return b.event.commenceTime.getTime() - a.event.commenceTime.getTime();
        });

        // Process in parallel chunks of SELF_IMPROVE_CONCURRENCY (3) and stream live progress after each chunk
        const targets = unreviewed.slice(0, maxMatches);
        for (let i = 0; i < targets.length; i += SELF_IMPROVE_CONCURRENCY) {
          const chunk = targets.slice(i, i + SELF_IMPROVE_CONCURRENCY);
          const settled = await Promise.allSettled(
            chunk.map((item) =>
              reviewFinishedPrediction(this.db, this.config, item.pred, item.event, this.logger),
            ),
          );
          let chunkAdded = 0;
          for (const res of settled) {
            if (res.status === "fulfilled" && res.value) {
              reviewedCount++;
              chunkAdded++;
            } else if (res.status === "rejected") {
              this.logger?.warn({ err: res.reason }, "Single post-mortem audit failed in batch");
            }
          }
          if (chunkAdded > 0 && i + SELF_IMPROVE_CONCURRENCY < targets.length) {
            const interimPb = await rebuildAiPlaybooks(this.db);
            this.hub.broadcastAll({
              type: "sports:ai_improved",
              reviewedCount: chunkAdded,
              playbookVersion: interimPb.globalVersion,
              matchesReviewed: interimPb.matchesReviewed,
            });
          }
        }
      }

      const pb = await rebuildAiPlaybooks(this.db);
      if (reviewedCount > 0) {
        this.hub.broadcastAll({
          type: "sports:ai_improved",
          reviewedCount,
          playbookVersion: pb.globalVersion,
          matchesReviewed: pb.matchesReviewed,
        });
      }

      return {
        reviewedCount,
        skippedAlreadyRunning: false,
        playbookVersion: pb.globalVersion,
      };
    } finally {
      this.running = false;
    }
  }
}

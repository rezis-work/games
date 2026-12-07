import { describe, expect, it } from "vitest";
import {
  computeOddsRefreshIntervalHours,
  deriveBttsFromH2HAndTotals,
  deriveDoubleChanceFromH2H,
  evaluateLegOutcome,
  evaluateTicketOutcome,
  extractOddsApiMarkets,
  teamsLikelyMatch,
} from "../src/sports/engine.js";

describe("Football Sportsbook Engine", () => {
  it("extracts consensus 1X2 & O/U 2.5 odds from The Odds API and derives Double Chance + BTTS", () => {
    const odds = extractOddsApiMarkets({
      id: "evt_123",
      sport_key: "soccer_epl",
      sport_title: "EPL",
      commence_time: "2026-12-05T15:00:00Z",
      home_team: "Arsenal",
      away_team: "Chelsea",
      bookmakers: [
        {
          key: "pinnacle",
          title: "Pinnacle",
          markets: [
            {
              key: "h2h",
              outcomes: [
                { name: "Arsenal", price: 1.9 },
                { name: "Draw", price: 3.6 },
                { name: "Chelsea", price: 4.1 },
              ],
            },
            {
              key: "totals",
              outcomes: [
                { name: "Over", price: 1.85, point: 2.5 },
                { name: "Under", price: 1.95, point: 2.5 },
              ],
            },
          ],
        },
        {
          key: "bet365",
          title: "Bet365",
          markets: [
            {
              key: "h2h",
              outcomes: [
                { name: "Arsenal", price: 2.0 },
                { name: "Draw", price: 3.4 },
                { name: "Chelsea", price: 3.9 },
              ],
            },
          ],
        },
      ],
    });

    expect(odds).not.toBeNull();
    expect(odds!.source).toBe("odds-api");
    expect(odds!.h2h).toEqual({ home: 1.95, draw: 3.5, away: 4.0 });
    expect(odds!.totals).toEqual({ line: 2.5, over: 1.85, under: 1.95 });
    expect(odds!.doubleChance.homeDraw).toBeGreaterThan(1.05);
    expect(odds!.doubleChance.homeDraw).toBeLessThan(odds!.h2h.home);
    expect(odds!.btts.yes).toBeGreaterThan(1.2);
    expect(odds!.btts.no).toBeGreaterThan(1.2);

    const dc = deriveDoubleChanceFromH2H(odds!.h2h);
    expect(dc.drawAway).toBeLessThan(odds!.h2h.away);
    const btts = deriveBttsFromH2HAndTotals(odds!.h2h, odds!.totals);
    expect(btts.yes).toBeGreaterThan(1.1);
  });

  it("matches team names accurately across Football-Data.org and The Odds API", () => {
    expect(teamsLikelyMatch("FC Bayern München", "Bayern Munich")).toBe(true);
    expect(teamsLikelyMatch("Paris Saint-Germain FC", "Paris Saint Germain")).toBe(true);
    expect(teamsLikelyMatch("Club Atlético de Madrid", "Atletico Madrid")).toBe(true);
    expect(teamsLikelyMatch("FC Internazionale Milano", "Inter Milan")).toBe(true);
    expect(teamsLikelyMatch("Arsenal FC", "Arsenal")).toBe(true);
    expect(teamsLikelyMatch("Arsenal FC", "Chelsea FC")).toBe(false);
  });

  it("evaluates 1X2, Double Chance, Over/Under 2.5, BTTS, and postponed legs accurately", () => {
    const score21 = { status: "finished", homeScore: 2, awayScore: 1 };
    expect(evaluateLegOutcome({ market: "h2h", selection: "home", line: null }, score21)).toBe(
      "won",
    );
    expect(evaluateLegOutcome({ market: "h2h", selection: "draw", line: null }, score21)).toBe(
      "lost",
    );
    expect(
      evaluateLegOutcome({ market: "double_chance", selection: "1x", line: null }, score21),
    ).toBe("won");
    expect(
      evaluateLegOutcome({ market: "double_chance", selection: "x2", line: null }, score21),
    ).toBe("lost");
    expect(
      evaluateLegOutcome({ market: "totals", selection: "over_2.5", line: 2.5 }, score21),
    ).toBe("won");
    expect(
      evaluateLegOutcome({ market: "totals", selection: "under_2.5", line: 2.5 }, score21),
    ).toBe("lost");
    expect(evaluateLegOutcome({ market: "btts", selection: "yes", line: null }, score21)).toBe(
      "won",
    );
    expect(evaluateLegOutcome({ market: "btts", selection: "no", line: null }, score21)).toBe(
      "lost",
    );

    const score20 = { status: "finished", homeScore: 2, awayScore: 0 };
    expect(
      evaluateLegOutcome({ market: "totals", selection: "under_2.5", line: 2.5 }, score20),
    ).toBe("won");
    expect(evaluateLegOutcome({ market: "btts", selection: "no", line: null }, score20)).toBe(
      "won",
    );

    const postponed = { status: "postponed", homeScore: null, awayScore: null };
    expect(evaluateLegOutcome({ market: "h2h", selection: "home", line: null }, postponed)).toBe(
      "void",
    );

    // Draw No Bet (DNB) & Alt Totals (O/U 1.5, O/U 3.5)
    const draw11 = { status: "finished", homeScore: 1, awayScore: 1 };
    expect(evaluateLegOutcome({ market: "dnb", selection: "dnb_home", line: null }, draw11)).toBe(
      "void",
    );
    expect(evaluateLegOutcome({ market: "dnb", selection: "dnb_home", line: null }, score21)).toBe(
      "won",
    );
    expect(evaluateLegOutcome({ market: "dnb", selection: "dnb_away", line: null }, score21)).toBe(
      "lost",
    );
    expect(evaluateLegOutcome({ market: "totals", selection: "over_1.5", line: 1.5 }, draw11)).toBe(
      "won",
    );
    expect(
      evaluateLegOutcome({ market: "totals", selection: "under_3.5", line: 3.5 }, score21),
    ).toBe("won");
    expect(
      evaluateLegOutcome({ market: "totals", selection: "over_3.5", line: 3.5 }, score21),
    ).toBe("lost");
  });

  it("settles singles, winning parlays, void-adjusted parlays, and all-void refunds correctly", () => {
    // Winning 2-leg parlay: $10 * (2.00 * 1.85) = $37.00
    const won = evaluateTicketOutcome(
      [
        { status: "won", odds: 2.0 },
        { status: "won", odds: 1.85 },
      ],
      1000,
    );
    expect(won).toEqual({ status: "won", payout: 3700, effectiveOdds: 3.7 });

    // 1 leg voided (postponed) + 1 leg won -> settles at remaining leg's odds (1.85)
    const partialVoid = evaluateTicketOutcome(
      [
        { status: "void", odds: 2.0 },
        { status: "won", odds: 1.85 },
      ],
      1000,
    );
    expect(partialVoid).toEqual({ status: "won", payout: 1850, effectiveOdds: 1.85 });

    // All legs voided -> full stake refund
    const allVoid = evaluateTicketOutcome([{ status: "void", odds: 2.4 }], 2500);
    expect(allVoid).toEqual({ status: "void", payout: 2500, effectiveOdds: 1 });

    // Any lost leg immediately loses the ticket even if another leg is pending
    const lost = evaluateTicketOutcome(
      [
        { status: "lost", odds: 2.0 },
        { status: "pending", odds: 1.5 },
      ],
      1000,
    );
    expect(lost).toEqual({ status: "lost", payout: 0, effectiveOdds: 0 });
  });

  it("throttles Odds API refresh cadence automatically to protect free 500 credits/month quota", () => {
    expect(computeOddsRefreshIntervalHours(450)).toBe(16);
    expect(computeOddsRefreshIntervalHours(100)).toBe(28);
    expect(computeOddsRefreshIntervalHours(25)).toBe(48);
    expect(computeOddsRefreshIntervalHours(5)).toBeNull();
  });
});

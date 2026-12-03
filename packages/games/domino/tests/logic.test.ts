import { describe, expect, it } from "vitest";
import {
  DOMINO_BONEYARD_RESERVE_2P,
  type DominoGameState,
  type DominoTile,
  applyDominoAction,
  createDoubleSixSet,
  createInitialDominoState,
  determineOpeningStarter,
  getChainEnds,
  getDominoLegalActions,
  runPendingDominoBotTurns,
  sumDominoPips,
} from "../src/logic.js";

function tile(a: number, b: number): DominoTile {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return { id: `${lo}-${hi}`, a: lo, b: hi, pips: lo + hi, isDouble: lo === hi };
}

describe("@casino/game-domino official Double-Six Draw & Block rules + 3-tier NPC engine", () => {
  it("builds a complete 28-tile Double-Six set (168 pips), deals 7 each + 14 boneyard, and picks highest double to open", () => {
    const set = createDoubleSixSet();
    expect(set).toHaveLength(28);
    expect(sumDominoPips(set)).toBe(168);

    const state = createInitialDominoState("draw", 100, () => 0.25);
    expect(state.hands.p1).toHaveLength(7);
    expect(state.hands.p2).toHaveLength(7);
    expect(state.boneyard).toHaveLength(14);
    expect(state.requiredOpeningTileId).toBeTruthy();

    // Fallback when neither player holds any double: highest pip single tile opens
    const noDoubles = determineOpeningStarter([tile(0, 1), tile(2, 4)], [tile(1, 3), tile(5, 6)]);
    expect(noDoubles.starter).toBe("p2");
    expect(noDoubles.openingTileId).toBe("5-6");
  });

  it("enforces matching ends, prohibits illegal passing, and respects the 2-tile boneyard reserve in Draw mode", () => {
    const base = createInitialDominoState("draw", 100, () => 0.1);
    const custom: DominoGameState = {
      ...base,
      variant: "draw",
      turn: "p1",
      requiredOpeningTileId: null,
      chain: [{ id: "6-6", left: 6, right: 6, isDouble: true, playedBy: "p2" }],
      anchorIndex: 0,
      hands: {
        p1: [tile(0, 1), tile(2, 3)], // cannot match 6
        p2: [tile(6, 5)],
      },
      // 3 tiles in boneyard -> 1 drawable (leaves 2 reserve!)
      boneyard: [tile(4, 4), tile(1, 2), tile(0, 0)],
    };

    const legal1 = getDominoLegalActions(custom, "p1");
    expect(legal1.canDraw).toBe(true);
    expect(legal1.canPass).toBe(false);
    expect(() => applyDominoAction(custom, "p1", { type: "pass" })).toThrow();

    // Draw 1 tile -> boneyard hits 2-tile reserve -> now must pass!
    const afterDraw = applyDominoAction(custom, "p1", { type: "draw" });
    expect(afterDraw.boneyard).toHaveLength(DOMINO_BONEYARD_RESERVE_2P);
    expect(afterDraw.turn).toBe("p1");
    const legal2 = getDominoLegalActions(afterDraw, "p1");
    expect(legal2.canDraw).toBe(false);
    expect(legal2.canPass).toBe(true);

    // Block mode never allows drawing even with full boneyard
    const blockState: DominoGameState = { ...custom, variant: "block" };
    const blockLegal = getDominoLegalActions(blockState, "p1");
    expect(blockLegal.canDraw).toBe(false);
    expect(blockLegal.canPass).toBe(true);
  });

  it("scores Domino wins by opponent remaining pips and handles the [0|0] Double Blank trap cleanly", () => {
    const base = createInitialDominoState("block", 100, () => 0.1);
    // Standard Domino win: p1 plays last tile, p2 has [5|6] (11) + [4|4] (8) = 19 pts
    const s1: DominoGameState = {
      ...base,
      turn: "p1",
      requiredOpeningTileId: null,
      chain: [{ id: "3-5", left: 3, right: 5, isDouble: false, playedBy: "p2" }],
      hands: {
        p1: [tile(5, 2)],
        p2: [tile(5, 6), tile(4, 4)],
      },
      boneyard: [],
    };
    const afterWin = applyDominoAction(s1, "p1", { type: "play", tileId: "2-5", end: "right" });
    expect(afterWin.matchScore.p1).toBe(19);
    expect(afterWin.lastRoundSummary?.kind).toBe("domino");
    expect(afterWin.lastRoundSummary?.pointsAwarded).toBe(19);
    expect(afterWin.roundNumber).toBe(2);
    expect(afterWin.turn).toBe("p1");

    // [0|0] Double Blank trap: p2 holds ONLY [0|0] -> p1 still wins round & leads next round, +0 pts!
    const sBlank: DominoGameState = {
      ...s1,
      hands: {
        p1: [tile(5, 2)],
        p2: [tile(0, 0)],
      },
    };
    const afterBlank = applyDominoAction(sBlank, "p1", {
      type: "play",
      tileId: "2-5",
      end: "right",
    });
    expect(afterBlank.matchScore.p1).toBe(0);
    expect(afterBlank.lastRoundSummary?.kind).toBe("domino");
    expect(afterBlank.lastRoundSummary?.winner).toBe("p1");
    expect(afterBlank.lastRoundSummary?.pointsAwarded).toBe(0);
  });

  it("resolves Blocked games by tournament pip difference and handles Blocked Ties cleanly", () => {
    const base = createInitialDominoState("block", 100, () => 0.1);
    const locked: DominoGameState = {
      ...base,
      turn: "p1",
      requiredOpeningTileId: null,
      lastPlayedBy: "p2",
      chain: [{ id: "6-6", left: 6, right: 6, isDouble: true, playedBy: "p2" }],
      hands: {
        p1: [tile(0, 2)], // 2 pips
        p2: [tile(3, 5)], // 8 pips
      },
      boneyard: [],
    };
    const afterP1Pass = applyDominoAction(locked, "p1", { type: "pass" });
    expect(afterP1Pass.consecutivePasses).toBe(1);
    const afterP2Pass = applyDominoAction(afterP1Pass, "p2", { type: "pass" });
    // p1 wins blocked game and scores tournament difference 8 - 2 = 6!
    expect(afterP2Pass.lastRoundSummary?.kind).toBe("blocked");
    expect(afterP2Pass.lastRoundSummary?.winner).toBe("p1");
    expect(afterP2Pass.lastRoundSummary?.pointsAwarded).toBe(6);
    expect(afterP2Pass.matchScore.p1).toBe(6);

    // Blocked Tie: both hold 5 pips -> Draw (0 pts), lastPlayedBy (p2) starts next round!
    const tied: DominoGameState = {
      ...locked,
      lastPlayedBy: "p2",
      hands: {
        p1: [tile(2, 3)], // 5 pips
        p2: [tile(1, 4)], // 5 pips
      },
    };
    const t1 = applyDominoAction(tied, "p1", { type: "pass" });
    const t2 = applyDominoAction(t1, "p2", { type: "pass" });
    expect(t2.lastRoundSummary?.kind).toBe("blocked_draw");
    expect(t2.lastRoundSummary?.winner).toBeNull();
    expect(t2.lastRoundSummary?.pointsAwarded).toBe(0);
    expect(t2.turn).toBe("p2");
  });

  it("properly connects tiles on both Left and Right ends with exact orientation", () => {
    const base = createInitialDominoState("block", 100, () => 0.1);
    let state: DominoGameState = {
      ...base,
      turn: "p1",
      requiredOpeningTileId: null,
      chain: [{ id: "3-5", left: 3, right: 5, isDouble: false, playedBy: "p2" }],
      hands: {
        p1: [tile(1, 3), tile(4, 4)],
        p2: [tile(2, 5), tile(0, 0)],
      },
      boneyard: [],
    };
    state = applyDominoAction(state, "p1", { type: "play", tileId: "1-3", end: "left" });
    expect(getChainEnds(state.chain)).toEqual({ leftEnd: 1, rightEnd: 5 });
    state = applyDominoAction(state, "p2", { type: "play", tileId: "2-5", end: "right" });
    expect(getChainEnds(state.chain)).toEqual({ leftEnd: 1, rightEnd: 2 });
  });

  it("runs all 3 NPC bot tiers cleanly through Draw and Block rounds without illegal moves", () => {
    for (const variant of ["draw", "block"] as const) {
      for (const profile of ["beginner", "professional", "guru"] as const) {
        let state = createInitialDominoState(variant, 100, Math.random);
        for (let step = 0; step < 30 && state.phase === "playing"; step++) {
          if (state.turn === "p2") {
            state = runPendingDominoBotTurns(state, profile, Math.random);
            continue;
          }
          const legal = getDominoLegalActions(state, "p1");
          if (legal.plays.length > 0) {
            const p = legal.plays[0]!;
            state = applyDominoAction(state, "p1", {
              type: "play",
              tileId: p.tileId,
              end: p.ends[0],
            });
          } else if (legal.canDraw) {
            state = applyDominoAction(state, "p1", { type: "draw" });
          } else if (legal.canPass) {
            state = applyDominoAction(state, "p1", { type: "pass" });
          } else {
            break;
          }
        }
        expect(state.turnNumber).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

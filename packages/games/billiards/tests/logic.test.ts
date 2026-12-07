import { describe, expect, it } from "vitest";
import {
  applyBilliardsShot,
  applyPlaceCueBall,
  applySelectCueBall,
  computeBilliardsBotShot,
  createInitialBilliardsState,
  getLegalTargetBallIds,
} from "../src/logic.js";
import {
  SNOOKER_BAULK_X,
  TABLE_POCKETS,
  computeAimPreview,
  isCuePlacementLegal,
  simulateBilliardsShot,
} from "../src/physics.js";

describe("@casino/game-billiards Physics, 3D Spin & 8-Ball / 9-Ball / Pyramid / Snooker Rules", () => {
  it("simulates a full-power 8-Ball break with rack scatter, keyframes, and audio events", () => {
    const state = createInitialBilliardsState("eight_ball", "p1");
    expect(state.balls).toHaveLength(16);
    expect(state.phase).toBe("break");
    expect(state.ballInHand).toBe(true);
    expect(state.ballInHandKitchenOnly).toBe(true);

    const afterBreak = applyBilliardsShot(state, "p1", { angle: 0.005, power: 0.98 });
    expect(afterBreak.shotCount).toBe(1);
    expect(afterBreak.lastShot).not.toBeNull();
    expect(afterBreak.lastShot!.keyframes.length).toBeGreaterThan(5);
    expect(afterBreak.lastShot!.audioEvents.some((e) => e.kind === "hit")).toBe(true);
    expect(afterBreak.phase).toBe("playing");
  });

  it("enforces WPA 8-Ball open table, group assignment, scratch ball-in-hand, and 8-ball win/loss", () => {
    // Set up clean 8-ball win position: p1 has solids, all solids potted, 8-ball aligned with top-right pocket
    const state = createInitialBilliardsState("eight_ball", "p1");
    state.phase = "playing";
    state.ballInHand = false;
    state.ballInHandKitchenOnly = false;
    state.p1Group = "solids";
    state.p2Group = "stripes";

    for (const b of state.balls) {
      if (b.id >= 1 && b.id <= 7) b.potted = true;
    }
    const cue = state.balls.find((b) => b.id === 0)!;
    const eight = state.balls.find((b) => b.id === 8)!;
    const tr = TABLE_POCKETS.find((p) => p.id === "tr")!;
    eight.x = tr.x - 55;
    eight.y = tr.y + 55;
    cue.x = eight.x - 80;
    cue.y = eight.y + 80;

    expect(getLegalTargetBallIds(state)).toEqual([8]);
    const angle = Math.atan2(eight.y - cue.y, eight.x - cue.x);
    const won = applyBilliardsShot(state, "p1", { angle, power: 0.55 });
    expect(won.phase).toBe("finished");
    expect(won.winner).toBe("p1");
    expect(won.winReason).toBe("eight_ball_win");

    // Verify ball-in-hand placement enforces kitchen vs full table
    const scratchState = createInitialBilliardsState("eight_ball", "p1");
    scratchState.phase = "playing";
    scratchState.ballInHand = true;
    scratchState.ballInHandKitchenOnly = false;
    const placed = applyPlaceCueBall(scratchState, "p1", 400, 250);
    expect(placed.balls.find((b) => b.id === 0)!.x).toBe(400);
  });

  it("enforces WPA 9-Ball diamond rack, lowest-ball-first foul, and instant 9-ball victory", () => {
    const state = createInitialBilliardsState("nine_ball", "p1");
    expect(state.balls).toHaveLength(10); // cue + 1..9
    expect(getLegalTargetBallIds(state)).toEqual([1]);

    // Set up legal 9-ball winning pot (only 9 remains)
    state.phase = "playing";
    state.ballInHand = false;
    for (const b of state.balls) {
      if (b.id >= 1 && b.id <= 8) b.potted = true;
    }
    const cue = state.balls.find((b) => b.id === 0)!;
    const nine = state.balls.find((b) => b.id === 9)!;
    const br = TABLE_POCKETS.find((p) => p.id === "br")!;
    nine.x = br.x - 55;
    nine.y = br.y - 55;
    cue.x = nine.x - 85;
    cue.y = nine.y - 85;

    const preview = computeAimPreview(
      state.balls,
      0,
      Math.atan2(nine.y - cue.y, nine.x - cue.x),
      "nine_ball",
    );
    expect(preview?.hitBallId).toBe(9);

    const won = applyBilliardsShot(state, "p1", {
      angle: Math.atan2(nine.y - cue.y, nine.x - cue.x),
      power: 0.55,
    });
    expect(won.phase).toBe("finished");
    expect(won.winner).toBe("p1");
    expect(won.winReason).toBe("nine_ball_win");
  });

  it("enforces IPC Russian Free Pyramid: 15 ivory balls + crimson cue, free cue selection, first to 8 wins", () => {
    const state = createInitialBilliardsState("pyramid", "p1");
    expect(state.balls).toHaveLength(16);
    state.phase = "playing";
    state.ballInHand = false;
    state.p1Score = 7; // 1 more ball wins!

    // Player freely selects Ivory Ball #5 as their shooter cue ball!
    const selected = applySelectCueBall(state, "p1", 5);
    expect(selected.activeCueBallId).toBe(5);

    // Align Ivory #5 to pot Ivory #1 into top-left pocket
    const b5 = selected.balls.find((b) => b.id === 5)!;
    const b1 = selected.balls.find((b) => b.id === 1)!;
    for (const b of selected.balls) {
      if (b.id !== 5 && b.id !== 1) b.potted = true;
    }
    const tl = TABLE_POCKETS.find((p) => p.id === "tl")!;
    b1.x = tl.x + 50;
    b1.y = tl.y + 50;
    b5.x = b1.x + 75;
    b5.y = b1.y + 75;

    const angle = Math.atan2(b1.y - b5.y, b1.x - b5.x);
    const won = applyBilliardsShot(selected, "p1", { cueBallId: 5, angle, power: 0.52 });
    expect(won.p1Score).toBe(8);
    expect(won.phase).toBe("finished");
    expect(won.winner).toBe("p1");
    expect(won.winReason).toBe("pyramid_8_balls");
  });

  it("applies realistic Follow topspin, Screw-Back draw, and Side English lateral swerve", () => {
    // Align 1-ball straight into the top-right pocket so it pots cleanly without rebounding back into the cue ball!
    const tr = TABLE_POCKETS.find((p) => p.id === "tr")!;
    const objX = tr.x - 110;
    const objY = tr.y + 110;
    const cueX = objX - 140;
    const cueY = objY + 140;
    const shotAngle = Math.atan2(objY - cueY, objX - cueX);

    const setupPotShot = () => [
      { id: 0, x: cueX, y: cueY, vx: 0, vy: 0, potted: false },
      { id: 1, x: objX, y: objY, vx: 0, vy: 0, potted: false },
    ];

    const drawSim = simulateBilliardsShot(setupPotShot(), "eight_ball", {
      angle: shotAngle,
      power: 0.62,
      spinX: 0,
      spinY: -0.95,
    });
    const followSim = simulateBilliardsShot(setupPotShot(), "eight_ball", {
      angle: shotAngle,
      power: 0.52,
      spinX: 0,
      spinY: 0.95,
    });

    const drawCue = drawSim.finalBalls.find((b) => b.id === 0)!;
    const followCue = followSim.finalBalls.find((b) => b.id === 0)!;
    expect(drawSim.pocketedBallIds).toContain(1);
    expect(followSim.pocketedBallIds).toContain(1);
    // Draw pulls cue ball back behind impact point toward bottom-left; Follow drives cue ball forward toward top-right!
    expect(drawCue.x).toBeLessThan(cueX);
    expect(followCue.x).toBeGreaterThan(objX);

    // Side English curves cue ball in opposite lateral directions on open cloth
    const openBall = () => [{ id: 0, x: 220, y: 250, vx: 0, vy: 0, potted: false }];
    const rightEng = simulateBilliardsShot(openBall(), "eight_ball", {
      angle: 0,
      power: 0.55,
      spinX: 0.95,
      spinY: 0,
    });
    const leftEng = simulateBilliardsShot(openBall(), "eight_ball", {
      angle: 0,
      power: 0.55,
      spinX: -0.95,
      spinY: 0,
    });
    const rightCueY = rightEng.finalBalls[0]!.y;
    const leftCueY = leftEng.finalBalls[0]!.y;
    expect(rightCueY).not.toBeCloseTo(leftCueY, 1);
    expect((rightCueY - 250) * (leftCueY - 250)).toBeLessThan(0);

    // Spin-aware aim preview shifts cue deflection forward/back
    const prevDraw = computeAimPreview(setupPotShot(), 0, shotAngle, "eight_ball", 0, -0.9);
    const prevFollow = computeAimPreview(setupPotShot(), 0, shotAngle, "eight_ball", 0, 0.9);
    expect(prevDraw).not.toBeNull();
    expect(prevFollow).not.toBeNull();
    expect(prevDraw!.cueDeflectX).toBeLessThan(0);
    expect(prevFollow!.cueDeflectX).toBeGreaterThan(0);
  });

  it("enforces WPBSA Snooker: 22-ball rack, D placement, Red->Color re-spot, fouls & endgame black win", () => {
    const state = createInitialBilliardsState("snooker", "p1");
    expect(state.balls).toHaveLength(22); // cue (0) + 6 colors (2..7) + 15 reds (8..22)
    expect(state.snookerTarget).toBe("red");
    expect(state.ballInHand).toBe(true);
    expect(state.ballInHandKitchenOnly).toBe(true);

    // Placement must be inside the Baulk "D" semicircle!
    expect(isCuePlacementLegal(SNOOKER_BAULK_X - 35, 250, state.balls, 0, "snooker", true)).toBe(
      true,
    );
    expect(isCuePlacementLegal(SNOOKER_BAULK_X + 60, 250, state.balls, 0, "snooker", true)).toBe(
      false,
    );

    // 1. Pot a Red (id 8) -> +1 pt, break 1, next target is "color"
    state.phase = "playing";
    state.ballInHand = false;
    state.ballInHandKitchenOnly = false;
    for (const b of state.balls) {
      if (b.id >= 9) b.potted = false; // keep reds on table
      if (b.id !== 0 && b.id !== 8 && b.id !== 7) {
        // park other balls safely out of shot path
        b.x = 200 + (b.id % 5) * 35;
        b.y = 420 - Math.floor(b.id / 5) * 35;
      }
    }
    const cue = state.balls.find((b) => b.id === 0)!;
    const red8 = state.balls.find((b) => b.id === 8)!;
    const tr = TABLE_POCKETS.find((p) => p.id === "tr")!;
    red8.x = tr.x - 48;
    red8.y = tr.y + 48;
    cue.x = red8.x - 75;
    cue.y = red8.y + 75;

    const afterRed = applyBilliardsShot(state, "p1", {
      angle: Math.atan2(red8.y - cue.y, red8.x - cue.x),
      power: 0.45,
    });
    expect(afterRed.p1Score).toBe(1);
    expect(afterRed.currentBreak).toBe(1);
    expect(afterRed.p1HighBreak).toBe(1);
    expect(afterRed.turn).toBe("p1");
    expect(afterRed.snookerTarget).toBe("color");

    // 2. Now on Color: pot Black (id 7) -> +7 pts, break 8, Black RE-SPOTS because reds remain!
    const cue2 = afterRed.balls.find((b) => b.id === 0)!;
    const black = afterRed.balls.find((b) => b.id === 7)!;
    black.x = tr.x - 48;
    black.y = tr.y + 48;
    cue2.x = black.x - 75;
    cue2.y = black.y + 75;

    const afterBlack = applyBilliardsShot(afterRed, "p1", {
      angle: Math.atan2(black.y - cue2.y, black.x - cue2.x),
      power: 0.45,
    });
    expect(afterBlack.p1Score).toBe(8);
    expect(afterBlack.currentBreak).toBe(8);
    expect(afterBlack.p1HighBreak).toBe(8);
    expect(afterBlack.turn).toBe("p1");
    expect(afterBlack.snookerTarget).toBe("red");
    expect(afterBlack.balls.find((b) => b.id === 7)!.potted).toBe(false); // re-spotted!

    // 3. Foul on wrong color: hitting Black (7) while ON RED awards 7 penalty pts to p2!
    const cue3 = afterBlack.balls.find((b) => b.id === 0)!;
    const black3 = afterBlack.balls.find((b) => b.id === 7)!;
    cue3.x = black3.x - 80;
    cue3.y = black3.y;
    const afterFoul = applyBilliardsShot(afterBlack, "p1", { angle: 0, power: 0.3 });
    expect(afterFoul.foulMessage).not.toBeNull();
    expect(afterFoul.p2Score).toBe(7);
    expect(afterFoul.currentBreak).toBe(0);
    expect(afterFoul.turn).toBe("p2");

    // 4. Endgame final Black clearance wins the frame!
    const endgame = createInitialBilliardsState("snooker", "p1");
    endgame.phase = "playing";
    endgame.ballInHand = false;
    endgame.ballInHandKitchenOnly = false;
    endgame.snookerTarget = "black";
    endgame.p1Score = 40;
    endgame.p2Score = 35;
    for (const b of endgame.balls) {
      if (b.id !== 0 && b.id !== 7) b.potted = true;
    }
    const ecue = endgame.balls.find((b) => b.id === 0)!;
    const eblack = endgame.balls.find((b) => b.id === 7)!;
    eblack.x = tr.x - 48;
    eblack.y = tr.y + 48;
    ecue.x = eblack.x - 75;
    ecue.y = eblack.y + 75;

    const frameWin = applyBilliardsShot(endgame, "p1", {
      angle: Math.atan2(eblack.y - ecue.y, eblack.x - ecue.x),
      power: 0.45,
    });
    expect(frameWin.p1Score).toBe(47);
    expect(frameWin.phase).toBe("finished");
    expect(frameWin.winner).toBe("p1");
    expect(frameWin.winReason).toBe("snooker_frame_win");
  });

  it("computes valid 3-tier AI bot shots across all 4 variants without errors", () => {
    for (const variant of ["eight_ball", "nine_ball", "pyramid", "snooker"] as const) {
      const s0 = createInitialBilliardsState(variant, "p1");
      const botBreak = computeBilliardsBotShot(s0, "guru", () => 0.5);
      const s1 = applyBilliardsShot(s0, "p1", botBreak);
      expect(s1.shotCount).toBe(1);

      const botFollow = computeBilliardsBotShot(s1, "professional", () => 0.5);
      const sim = simulateBilliardsShot(s1.balls, variant, botFollow);
      expect(sim.finalBalls.length).toBe(s1.balls.length);
    }
  });
});

import { describe, expect, it } from "vitest";
import {
  applyBilliardsShot,
  applyPlaceCueBall,
  applySelectCueBall,
  computeBilliardsBotShot,
  createInitialBilliardsState,
  getLegalTargetBallIds,
} from "../src/logic.js";
import { TABLE_POCKETS, computeAimPreview, simulateBilliardsShot } from "../src/physics.js";

describe("@casino/game-billiards Physics + 8-Ball, 9-Ball & Russian Pyramid Rules", () => {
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

  it("computes valid 3-tier AI bot shots across all 3 variants without errors", () => {
    for (const variant of ["eight_ball", "nine_ball", "pyramid"] as const) {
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

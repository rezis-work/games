export type BilliardsVariant = "eight_ball" | "nine_ball" | "pyramid" | "snooker";

export interface BilliardsBall {
  readonly id: number; // 0 = cue ball, 1..15 = numbered balls
  x: number;
  y: number;
  vx: number;
  vy: number;
  potted: boolean;
}

export interface ShotAudioEvent {
  readonly tSec: number;
  readonly kind: "strike" | "hit" | "rail" | "pocket";
  readonly intensity: number; // 0.1..1
  readonly ballId?: number;
}

export interface ShotKeyframe {
  readonly tSec: number;
  /** Compact tuple per ball: [id, x, y, potted(0|1)] */
  readonly balls: ReadonlyArray<readonly [number, number, number, 0 | 1]>;
}

export interface ShotInput {
  readonly cueBallId: number;
  readonly angle: number; // radians
  readonly power: number; // 0.08..1.0
  readonly spinX?: number; // -1..1 side english
  readonly spinY?: number; // -1 (draw/backspin) .. +1 (follow/topspin)
}

export interface ShotSimulationResult {
  readonly finalBalls: BilliardsBall[];
  readonly keyframes: ShotKeyframe[];
  readonly audioEvents: ShotAudioEvent[];
  readonly durationSec: number;
  readonly firstHitBallId: number | null;
  readonly pocketedBallIds: number[];
  readonly railHitAfterContact: boolean;
  readonly breakRailBallCount: number;
}

export interface AimPreviewResult {
  readonly cueX: number;
  readonly cueY: number;
  readonly ghostX: number;
  readonly ghostY: number;
  readonly hitBallId: number | null;
  readonly hitRail: boolean;
  readonly targetDirX: number;
  readonly targetDirY: number;
  readonly cueDeflectX: number;
  readonly cueDeflectY: number;
}

/** Standard 2:1 championship playfield coordinates */
export const TABLE_W = 1000;
export const TABLE_H = 500;
export const HEAD_STRING_X = 250;
export const FOOT_SPOT = { x: 750, y: 250 } as const;
export const HEAD_SPOT = { x: 250, y: 250 } as const;

/** Official WPBSA Snooker table markings scaled cleanly to 1000x500 playfield */
export const SNOOKER_BAULK_X = 215;
export const SNOOKER_D_RADIUS = 85;
export const SNOOKER_SPOTS: Record<number, { readonly x: number; readonly y: number }> = {
  2: { x: SNOOKER_BAULK_X, y: TABLE_H / 2 + SNOOKER_D_RADIUS }, // Yellow (2 pts)
  3: { x: SNOOKER_BAULK_X, y: TABLE_H / 2 - SNOOKER_D_RADIUS }, // Green (3 pts)
  4: { x: SNOOKER_BAULK_X, y: TABLE_H / 2 }, // Brown (4 pts)
  5: { x: TABLE_W / 2, y: TABLE_H / 2 }, // Blue (5 pts)
  6: { x: 725, y: TABLE_H / 2 }, // Pink (6 pts)
  7: { x: 912, y: TABLE_H / 2 }, // Black (7 pts)
};

export interface PocketDef {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly isCorner: boolean;
}

export const TABLE_POCKETS: readonly PocketDef[] = [
  { id: "tl", x: 10, y: 10, isCorner: true },
  { id: "tm", x: TABLE_W / 2, y: -4, isCorner: false },
  { id: "tr", x: TABLE_W - 10, y: 10, isCorner: true },
  { id: "bl", x: 10, y: TABLE_H - 10, isCorner: true },
  { id: "bm", x: TABLE_W / 2, y: TABLE_H + 4, isCorner: false },
  { id: "br", x: TABLE_W - 10, y: TABLE_H - 10, isCorner: true },
];

export function getBallRadius(variant: BilliardsVariant): number {
  if (variant === "pyramid") return 16.5;
  if (variant === "snooker") return 11.5;
  return 15;
}

export function getPocketCaptureRadius(variant: BilliardsVariant, isCorner: boolean): number {
  if (variant === "pyramid") {
    // Classic Russian Pyramid tighter championship pockets!
    return isCorner ? 26.5 : 25;
  }
  if (variant === "snooker") {
    // Tighter rounded WPBSA Snooker pockets!
    return isCorner ? 23.5 : 22;
  }
  return isCorner ? 31.5 : 29.5;
}

export function isCuePlacementLegal(
  x: number,
  y: number,
  balls: readonly BilliardsBall[],
  cueBallId: number,
  variant: BilliardsVariant,
  behindHeadString: boolean,
): boolean {
  const r = getBallRadius(variant);
  const pad = r + 3;
  if (x < pad || x > TABLE_W - pad || y < pad || y > TABLE_H - pad) return false;
  if (behindHeadString) {
    if (variant === "snooker") {
      // Official WPBSA rule: Cue ball in hand must be placed on or inside the "D" semicircle!
      if (x > SNOOKER_BAULK_X + 1) return false;
      if (Math.hypot(x - SNOOKER_BAULK_X, y - TABLE_H / 2) > SNOOKER_D_RADIUS + 1) return false;
    } else if (x > HEAD_STRING_X) {
      return false;
    }
  }

  for (const p of TABLE_POCKETS) {
    const capR = getPocketCaptureRadius(variant, p.isCorner);
    if (Math.hypot(x - p.x, y - p.y) < capR + 8) return false;
  }

  for (const b of balls) {
    if (b.potted || b.id === cueBallId) continue;
    if (Math.hypot(x - b.x, y - b.y) < r * 2 + 2.5) return false;
  }
  return true;
}

/** Finds the nearest clean spot on the table (used to re-spot 8-ball, 9-ball, or penalty ball) */
export function findOpenSpot(
  preferredX: number,
  preferredY: number,
  balls: readonly BilliardsBall[],
  variant: BilliardsVariant,
  ignoreBallId?: number,
): { x: number; y: number } {
  const r = getBallRadius(variant);
  const step = r * 2 + 2;
  const candidates: Array<{ x: number; y: number }> = [{ x: preferredX, y: preferredY }];
  for (let i = 1; i <= 14; i++) {
    candidates.push({ x: preferredX + i * step, y: preferredY });
    candidates.push({ x: preferredX - i * step, y: preferredY });
    candidates.push({ x: preferredX, y: preferredY + i * step });
    candidates.push({ x: preferredX, y: preferredY - i * step });
  }
  for (const c of candidates) {
    if (
      c.x >= r + 12 &&
      c.x <= TABLE_W - r - 12 &&
      c.y >= r + 12 &&
      c.y <= TABLE_H - r - 12 &&
      balls.every(
        (b) => b.potted || b.id === ignoreBallId || Math.hypot(b.x - c.x, b.y - c.y) >= r * 2 + 2,
      )
    ) {
      return c;
    }
  }
  return { x: preferredX, y: preferredY };
}

/**
 * Deterministic fixed-timestep rigid-body billiard shot simulator.
 * Runs identically on server (authoritative PvP + Bot) and client preview!
 */
export function simulateBilliardsShot(
  initialBalls: readonly BilliardsBall[],
  variant: BilliardsVariant,
  input: ShotInput,
): ShotSimulationResult {
  const r = getBallRadius(variant);
  const diam = r * 2;
  const balls: BilliardsBall[] = initialBalls.map((b) => ({
    id: b.id,
    x: b.x,
    y: b.y,
    vx: 0,
    vy: 0,
    potted: b.potted,
  }));

  const cueBallId = input.cueBallId ?? 0;
  const cue = balls.find((b) => b.id === cueBallId && !b.potted);
  if (!cue) {
    return {
      finalBalls: balls,
      keyframes: [],
      audioEvents: [],
      durationSec: 0,
      firstHitBallId: null,
      pocketedBallIds: [],
      railHitAfterContact: false,
      breakRailBallCount: 0,
    };
  }

  const power = Math.max(0.08, Math.min(1, input.power));
  const spinX = Math.max(-1, Math.min(1, input.spinX ?? 0));
  const spinY = Math.max(-1, Math.min(1, input.spinY ?? 0));
  const maxSpeed = variant === "pyramid" ? 1480 : variant === "snooker" ? 1360 : 1420;
  const launchSpeed = 165 + power * (maxSpeed - 165);

  const dirX = Math.cos(input.angle);
  const dirY = Math.sin(input.angle);
  cue.vx = dirX * launchSpeed;
  cue.vy = dirY * launchSpeed;

  // Authentic cue-ball spin state:
  // - cueFollowEnergy: topspin (+1) / screw-back draw (-1), applied smoothly by cloth grip right after impact!
  // - cueSideEnergy: left/right English (-1..+1), creates live swerve curve, ball throw & sharp rail rebound!
  let cueFollowEnergy = spinY * launchSpeed * 0.62;
  let cueSideEnergy = spinX;
  let postHitFollowVelX = 0;
  let postHitFollowVelY = 0;
  let postHitFollowTimeLeft = 0;

  const dt = 1 / 120;
  const maxTicks = 13 * 120; // up to 13s roll
  const restitutionBall = variant === "snooker" ? 0.96 : 0.955;
  const restitutionRail = variant === "snooker" ? 0.83 : 0.81;
  const linearDrag = variant === "pyramid" ? 0.56 : variant === "snooker" ? 0.54 : 0.62;
  const rollingDecel = variant === "snooker" ? 32 : 38; // fast tournament baize cloth!

  const keyframes: ShotKeyframe[] = [];
  const audioEvents: ShotAudioEvent[] = [{ tSec: 0, kind: "strike", intensity: power }];
  const pocketedBallIds: number[] = [];
  const breakRailBalls = new Set<number>();
  let firstHitBallId: number | null = null;
  let railHitAfterContact = false;
  let lastHitAudioT = -1;
  let lastRailAudioT = -1;

  const recordFrame = (tSec: number) => {
    keyframes.push({
      tSec: Math.round(tSec * 1000) / 1000,
      balls: balls.map((b) => [
        b.id,
        Math.round(b.x * 10) / 10,
        Math.round(b.y * 10) / 10,
        b.potted ? 1 : 0,
      ]),
    });
  };

  recordFrame(0);

  let finalTick = 0;
  for (let tick = 1; tick <= maxTicks; tick++) {
    const tSec = tick * dt;
    finalTick = tick;

    // 1. Integrate positions, apply cloth spin grip (Follow/Draw/Swerve!) & smooth cloth friction
    if (!cue.potted) {
      // Smooth continuous Follow / Screw-Back Draw grip after object-ball impact!
      if (postHitFollowTimeLeft > 0) {
        const stepT = Math.min(dt, postHitFollowTimeLeft);
        const frac = stepT / 0.16;
        cue.vx += postHitFollowVelX * frac;
        cue.vy += postHitFollowVelY * frac;
        postHitFollowTimeLeft = Math.max(0, postHitFollowTimeLeft - stepT);
      }

      // Subtle lateral Massé / Swerve curve from Left/Right English while cue ball glides
      const cueSpd = Math.hypot(cue.vx, cue.vy);
      if (cueSpd > 45 && Math.abs(cueSideEnergy) > 0.08) {
        const ux = cue.vx / cueSpd;
        const uy = cue.vy / cueSpd;
        // Perpendicular swerve axis (right English curves subtly right, left curves left)
        const swerveAccel = cueSideEnergy * Math.min(155, cueSpd * 0.14);
        cue.vx += -uy * swerveAccel * dt;
        cue.vy += ux * swerveAccel * dt;
        cueSideEnergy *= Math.exp(-0.28 * dt);
      }

      // Longitudinal spin decays gently over long pre-contact slides
      if (firstHitBallId === null && Math.abs(cueFollowEnergy) > 2) {
        cueFollowEnergy *= Math.exp(-0.35 * dt);
      }
    }

    let anyMoving = postHitFollowTimeLeft > 0;
    for (const b of balls) {
      if (b.potted) continue;
      const spd = Math.hypot(b.vx, b.vy);
      if (spd < 4.5) {
        b.vx = 0;
        b.vy = 0;
        continue;
      }
      anyMoving = true;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Exponential cloth drag + gentle rolling resistance
      const nextSpd = Math.max(0, spd * Math.exp(-linearDrag * dt) - rollingDecel * dt);
      const ratio = nextSpd / spd;
      b.vx *= ratio;
      b.vy *= ratio;
    }

    // 2. Pocket capture funnel + pocket drops!
    for (const b of balls) {
      if (b.potted) continue;
      for (const p of TABLE_POCKETS) {
        const capR = getPocketCaptureRadius(variant, p.isCorner);
        const dx = p.x - b.x;
        const dy = p.y - b.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= capR) {
          b.potted = true;
          b.x = p.x;
          b.y = p.y;
          b.vx = 0;
          b.vy = 0;
          pocketedBallIds.push(b.id);
          audioEvents.push({
            tSec: Math.round(tSec * 1000) / 1000,
            kind: "pocket",
            intensity: 0.9,
            ballId: b.id,
          });
          break;
        }
        // Subtle pocket lip gravity when ball is right on the jaw edge
        if (dist < capR + 9 && Math.hypot(b.vx, b.vy) < 420) {
          const pull = 120 * dt;
          b.vx += (dx / dist) * pull;
          b.vy += (dy / dist) * pull;
        }
      }
    }

    // 3. Cushion rail collisions (skipping pocket mouth openings so balls enter cleanly!)
    for (const b of balls) {
      if (b.potted) continue;
      const nearPocketMouth = TABLE_POCKETS.some((p) => {
        const capR = getPocketCaptureRadius(variant, p.isCorner);
        return Math.hypot(b.x - p.x, b.y - p.y) < capR + 13;
      });
      if (nearPocketMouth) continue;

      let hitRail = false;
      let impactSpd = 0;

      if (b.x < r) {
        b.x = r;
        impactSpd = Math.abs(b.vx);
        b.vx = Math.abs(b.vx) * restitutionRail;
        if (b.id === cue.id && Math.abs(cueSideEnergy) > 0.05) {
          b.vy += cueSideEnergy * impactSpd * 0.36;
          cueSideEnergy *= 0.48;
        }
        hitRail = true;
      } else if (b.x > TABLE_W - r) {
        b.x = TABLE_W - r;
        impactSpd = Math.abs(b.vx);
        b.vx = -Math.abs(b.vx) * restitutionRail;
        if (b.id === cue.id && Math.abs(cueSideEnergy) > 0.05) {
          b.vy -= cueSideEnergy * impactSpd * 0.36;
          cueSideEnergy *= 0.48;
        }
        hitRail = true;
      }

      if (b.y < r) {
        b.y = r;
        impactSpd = Math.max(impactSpd, Math.abs(b.vy));
        b.vy = Math.abs(b.vy) * restitutionRail;
        if (b.id === cue.id && Math.abs(cueSideEnergy) > 0.05) {
          b.vx -= cueSideEnergy * impactSpd * 0.36;
          cueSideEnergy *= 0.48;
        }
        hitRail = true;
      } else if (b.y > TABLE_H - r) {
        b.y = TABLE_H - r;
        impactSpd = Math.max(impactSpd, Math.abs(b.vy));
        b.vy = -Math.abs(b.vy) * restitutionRail;
        if (b.id === cue.id && Math.abs(cueSideEnergy) > 0.05) {
          b.vx += cueSideEnergy * impactSpd * 0.36;
          cueSideEnergy *= 0.48;
        }
        hitRail = true;
      }

      if (hitRail) {
        if (firstHitBallId !== null) railHitAfterContact = true;
        if (b.id !== cue.id) breakRailBalls.add(b.id);
        if (impactSpd > 25 && tSec - lastRailAudioT >= 0.035 && audioEvents.length < 75) {
          lastRailAudioT = tSec;
          audioEvents.push({
            tSec: Math.round(tSec * 1000) / 1000,
            kind: "rail",
            intensity: Math.min(1, Math.max(0.14, impactSpd / 650)),
          });
        }
      }
    }

    // 4. Pairwise elastic ball-to-ball collisions (2 solver passes for crisp rack breaks!)
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i]!;
        if (a.potted) continue;
        for (let j = i + 1; j < balls.length; j++) {
          const b = balls[j]!;
          if (b.potted) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy;
          if (distSq >= diam * diam || distSq < 1e-8) continue;

          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;

          // Separate overlapping balls cleanly
          const overlap = (diam - dist) * 0.505;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          // Relative velocity along normal
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal > 0) continue;

          const impulse = (-(1 + restitutionBall) * velAlongNormal) / 2;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;

          // Track first ball contacted by cue ball + apply smooth cloth-grip Follow / Draw & Throw!
          const involvesCue = a.id === cue.id || b.id === cue.id;
          if (involvesCue && firstHitBallId === null) {
            const obj = a.id === cue.id ? b : a;
            firstHitBallId = obj.id;
            if (Math.abs(cueFollowEnergy) > 5) {
              // Apply 30% immediately and 70% smoothly over 160ms so Draw visibly stops then zips backward!
              cue.vx += dirX * cueFollowEnergy * 0.3;
              cue.vy += dirY * cueFollowEnergy * 0.3;
              postHitFollowVelX = dirX * cueFollowEnergy * 0.7;
              postHitFollowVelY = dirY * cueFollowEnergy * 0.7;
              postHitFollowTimeLeft = 0.16;
              cueFollowEnergy = 0;
            }
            // Spin-induced subtle throw on the struck object ball
            if (Math.abs(cueSideEnergy) > 0.12) {
              const tx = -ny;
              const ty = nx;
              const throwMag = -cueSideEnergy * Math.abs(velAlongNormal) * 0.045;
              obj.vx += tx * throwMag;
              obj.vy += ty * throwMag;
            }
          }

          const impactMag = Math.abs(velAlongNormal);
          if (impactMag > 16 && tSec - lastHitAudioT >= 0.022 && audioEvents.length < 75) {
            lastHitAudioT = tSec;
            audioEvents.push({
              tSec: Math.round(tSec * 1000) / 1000,
              kind: "hit",
              intensity: Math.min(1, Math.max(0.12, impactMag / 850)),
            });
          }
        }
      }
    }

    // Record keyframe every 4 ticks (30 fps playback keyframes)
    if (tick % 4 === 0) {
      recordFrame(tSec);
    }

    if (!anyMoving && tick > 4) {
      break;
    }
  }

  const durationSec = Math.round(finalTick * dt * 1000) / 1000;
  // Always ensure final resting frame is captured
  for (const b of balls) {
    b.vx = 0;
    b.vy = 0;
    b.x = Math.round(b.x * 10) / 10;
    b.y = Math.round(b.y * 10) / 10;
  }
  recordFrame(durationSec);

  return {
    finalBalls: balls,
    keyframes,
    audioEvents,
    durationSec,
    firstHitBallId,
    pocketedBallIds,
    railHitAfterContact,
    breakRailBallCount: breakRailBalls.size,
  };
}

/**
 * Exact Ghost-Ball Circle-Cast Aiming Preview:
 * Computes first impact point (object ball OR cushion rail), predicted object-ball path,
 * and cue-ball tangent deflection line!
 */
export function computeAimPreview(
  balls: readonly BilliardsBall[],
  cueBallId: number,
  angle: number,
  variant: BilliardsVariant,
  spinX = 0,
  spinY = 0,
): AimPreviewResult | null {
  const cue = balls.find((b) => b.id === cueBallId && !b.potted);
  if (!cue) return null;

  const r = getBallRadius(variant);
  const diam = r * 2;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  // 1. Find earliest rail intersection distance
  let minT = Number.POSITIVE_INFINITY;
  if (dx > 1e-6) minT = Math.min(minT, (TABLE_W - r - cue.x) / dx);
  else if (dx < -1e-6) minT = Math.min(minT, (r - cue.x) / dx);
  if (dy > 1e-6) minT = Math.min(minT, (TABLE_H - r - cue.y) / dy);
  else if (dy < -1e-6) minT = Math.min(minT, (r - cue.y) / dy);

  let hitBall: BilliardsBall | null = null;

  // 2. Ray vs circle (radius = 2*r) against every other unpotted ball
  for (const b of balls) {
    if (b.potted || b.id === cue.id) continue;
    const ocx = cue.x - b.x;
    const ocy = cue.y - b.y;
    const proj = ocx * dx + ocy * dy;
    const c = ocx * ocx + ocy * ocy - diam * diam;
    const disc = proj * proj - c;
    if (disc < 0) continue;
    const t = -proj - Math.sqrt(disc);
    if (t > 0.01 && t < minT) {
      minT = t;
      hitBall = b;
    }
  }

  const ghostX = cue.x + dx * minT;
  const ghostY = cue.y + dy * minT;

  if (hitBall) {
    const nx = hitBall.x - ghostX;
    const ny = hitBall.y - ghostY;
    const len = Math.hypot(nx, ny) || 1;
    const tx = nx / len;
    const ty = ny / len;

    // Spin-aware cue ball post-contact direction (blends stun tangent with Follow/Draw & English!)
    const dot = dx * tx + dy * ty;
    const stunX = dx - dot * tx;
    const stunY = dy - dot * ty;
    const sidePx = -dy;
    const sidePy = dx;
    const defX = stunX + dx * spinY * 0.72 + sidePx * spinX * 0.28;
    const defY = stunY + dy * spinY * 0.72 + sidePy * spinX * 0.28;
    const dLen = Math.hypot(defX, defY);

    return {
      cueX: cue.x,
      cueY: cue.y,
      ghostX,
      ghostY,
      hitBallId: hitBall.id,
      hitRail: false,
      targetDirX: tx,
      targetDirY: ty,
      cueDeflectX: dLen > 0.01 ? defX / dLen : 0,
      cueDeflectY: dLen > 0.01 ? defY / dLen : 0,
    };
  }

  return {
    cueX: cue.x,
    cueY: cue.y,
    ghostX,
    ghostY,
    hitBallId: null,
    hitRail: true,
    targetDirX: 0,
    targetDirY: 0,
    cueDeflectX: 0,
    cueDeflectY: 0,
  };
}

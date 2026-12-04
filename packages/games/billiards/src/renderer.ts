import { PixiStage } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { BilliardsAudioEngine } from "./audio.js";
import {
  type BilliardsGameState,
  type BilliardsSeat,
  type LastShotReplay,
  POOL_BALL_STYLES,
  getLegalTargetBallIds,
} from "./logic.js";
import {
  type BilliardsBall,
  type BilliardsVariant,
  FOOT_SPOT,
  HEAD_STRING_X,
  TABLE_H,
  TABLE_POCKETS,
  TABLE_W,
  computeAimPreview,
  getBallRadius,
  getPocketCaptureRadius,
  isCuePlacementLegal,
} from "./physics.js";

export interface BilliardsRendererOptions {
  readonly container: HTMLElement;
  readonly onAimAngleChange?: (angle: number) => void;
  readonly onPlaceCue?: (x: number, y: number) => void;
  readonly onSelectCueBall?: (ballId: number) => void;
  readonly onPlaybackStateChange?: (playing: boolean) => void;
  readonly signal?: AbortSignal;
}

export interface BilliardsRendererHandle {
  updateState(state: BilliardsGameState | null, mySeat: BilliardsSeat | null): void;
  setAimControl(angle: number, pullPower: number): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

interface FeltTheme {
  readonly clothMain: number;
  readonly clothInner: number;
  readonly railCloth: number;
  readonly woodOuter: number;
  readonly woodHighlight: number;
  readonly brass: number;
}

const FELT_THEMES: Record<BilliardsVariant, FeltTheme> = {
  eight_ball: {
    clothMain: 0x0b5d56, // Championship Royal Teal-Emerald
    clothInner: 0x0f766e,
    railCloth: 0x084640,
    woodOuter: 0x431c0e,
    woodHighlight: 0x6b2f17,
    brass: 0xd9a74a,
  },
  nine_ball: {
    clothMain: 0x0c4a7a, // Pro Tournament Electric Blue
    clothInner: 0x0e62a0,
    railCloth: 0x083559,
    woodOuter: 0x2c1b18,
    woodHighlight: 0x4b2e26,
    brass: 0xe2b659,
  },
  pyramid: {
    clothMain: 0x0d5c32, // Iconic Russian Championship Deep Emerald Green
    clothInner: 0x127742,
    railCloth: 0x094223,
    woodOuter: 0x4a1d0f,
    woodHighlight: 0x73321b,
    brass: 0xf0c259,
  },
};

const FRAME_PAD_X = 68;
const FRAME_PAD_Y = 64;
const SCENE_W = TABLE_W + FRAME_PAD_X * 2;
const SCENE_H = TABLE_H + FRAME_PAD_Y * 2;

function createBallNode(ballId: number, variant: BilliardsVariant): Container {
  const c = new Container();
  const r = getBallRadius(variant);

  // Soft directional drop shadow on felt
  const shadow = new Graphics();
  shadow.ellipse(2.5, 4.5, r * 1.02, r * 0.9).fill({ color: 0x000000, alpha: 0.42 });
  c.addChild(shadow);

  const g = new Graphics();
  if (variant === "pyramid") {
    // Classic Russian Pyramid: 15 large warm Ivory balls + 1 deep Crimson/Burgundy cue ball!
    const isCrimson = ballId === 0;
    const baseCol = isCrimson ? 0x9f1239 : 0xfaf5e6;
    const rimCol = isCrimson ? 0x4c0519 : 0xb8ad94;
    g.circle(0, 0, r).fill(baseCol).stroke({ color: rimCol, width: 1.4 });
    // Soft 3D spherical shading crescent
    g.circle(r * 0.18, r * 0.22, r * 0.78).fill({
      color: isCrimson ? 0x4c0519 : 0xd6ccb4,
      alpha: 0.22,
    });
    if (!isCrimson) {
      // Elegant vintage number badge on ivory ball
      g.circle(0, 0, r * 0.44).stroke({ color: 0x78350f, width: 0.9, alpha: 0.45 });
    } else {
      // Subtle golden dot on crimson Russian cue ball
      g.circle(0, 0, r * 0.22).fill({ color: 0xfde047, alpha: 0.85 });
    }
    // Glossy specular shine
    g.ellipse(-r * 0.34, -r * 0.36, r * 0.32, r * 0.19).fill({ color: 0xffffff, alpha: 0.68 });
    c.addChild(g);

    if (!isCrimson) {
      const txt = new Text({
        text: String(ballId),
        style: new TextStyle({
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: ballId >= 10 ? 9 : 10,
          fontWeight: "900",
          fill: 0x3f2414,
        }),
      });
      txt.anchor.set(0.5);
      c.addChild(txt);
    }
    return c;
  }

  // Standard American Pool (8-Ball & 9-Ball)
  const style = POOL_BALL_STYLES[ballId] ?? POOL_BALL_STYLES[1]!;
  if (ballId === 0) {
    // Cue ball with authentic Pro-Cup red orientation dot
    g.circle(0, 0, r).fill(0xf8fafc).stroke({ color: 0x94a3b8, width: 1.3 });
    g.circle(r * 0.16, r * 0.2, r * 0.78).fill({ color: 0xcbd5e1, alpha: 0.25 });
    g.circle(r * 0.36, -r * 0.1, 2.2).fill(0xe11d48);
    g.ellipse(-r * 0.32, -r * 0.34, r * 0.32, r * 0.18).fill({ color: 0xffffff, alpha: 0.85 });
    c.addChild(g);
    return c;
  }

  if (style.isStripe) {
    // Authentic white base with bold colored center band!
    g.circle(0, 0, r).fill(0xf8fafc).stroke({ color: 0x0f172a, width: 1.3 });
    g.roundRect(-r * 0.96, -r * 0.56, r * 1.92, r * 1.12, r * 0.35).fill(style.colorHex);
    g.circle(0, 0, r).stroke({ color: 0x0f172a, width: 1.5 });
  } else {
    g.circle(0, 0, r).fill(style.colorHex).stroke({ color: 0x090d16, width: 1.4 });
  }

  // Soft 3D spherical shading
  g.circle(r * 0.18, r * 0.22, r * 0.75).fill({ color: 0x000000, alpha: 0.16 });
  // Crisp white number disc
  g.circle(0, 0, r * 0.45).fill(0xf8fafc);
  // Glossy specular pool-hall lamp highlight
  g.ellipse(-r * 0.34, -r * 0.36, r * 0.3, r * 0.17).fill({ color: 0xffffff, alpha: 0.65 });
  c.addChild(g);

  const numTxt = new Text({
    text: String(ballId),
    style: new TextStyle({
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: ballId >= 10 ? 8.5 : 9.5,
      fontWeight: "900",
      fill: 0x0f172a,
    }),
  });
  numTxt.anchor.set(0.5);
  c.addChild(numTxt);

  return c;
}

export async function mountBilliardsRenderer(
  options: BilliardsRendererOptions,
): Promise<BilliardsRendererHandle> {
  const audio = new BilliardsAudioEngine();
  let stageRef: PixiStage | null = null;
  let currentState: BilliardsGameState | null = null;
  let currentMySeat: BilliardsSeat | null = null;
  let builtVariant: BilliardsVariant | null = null;

  let aimAngle = 0;
  let pullPower = 0; // 0..1 visual cue pull-back
  let strikeAnimSec = 0; // snappy forward lunge animation when shot launches
  let draggingAim = false;
  let draggingCuePlacement = false;
  let ghostPlacePos: { x: number; y: number; valid: boolean } | null = null;
  let elapsedSec = 0;

  // Shot keyframe playback state
  let lastPlayedShotNum = 0;
  let activeReplay: LastShotReplay | null = null;
  let replayTimeSec = 0;
  let nextAudioEventIdx = 0;

  const sceneRoot = new Container();
  const tableLayer = new Container();
  const aimGuideG = new Graphics();
  const ballsLayer = new Container();
  const highlightG = new Graphics();
  const cueStickG = new Graphics();

  sceneRoot.addChild(tableLayer, aimGuideG, highlightG, ballsLayer, cueStickG);

  const ballNodes = new Map<number, Container>();
  const displayBalls = new Map<number, { x: number; y: number; potted: boolean }>();

  function buildTable(variant: BilliardsVariant): void {
    builtVariant = variant;
    for (const c of tableLayer.removeChildren()) c.destroy({ children: true });
    const theme = FELT_THEMES[variant];

    const g = new Graphics();
    const tx = FRAME_PAD_X;
    const ty = FRAME_PAD_Y;

    // 1. Soft floor drop-shadow under entire mahogany table
    g.roundRect(tx - 52, ty - 42, TABLE_W + 104, TABLE_H + 96, 36).fill({
      color: 0x000000,
      alpha: 0.52,
    });

    // 2. Outer Mahogany Wood Frame with 3D bevel highlight
    g.roundRect(tx - 46, ty - 46, TABLE_W + 92, TABLE_H + 92, 30)
      .fill(theme.woodOuter)
      .stroke({ color: 0x1a0904, width: 4 });
    g.roundRect(tx - 40, ty - 40, TABLE_W + 80, TABLE_H + 80, 26)
      .fill(theme.woodHighlight)
      .stroke({ color: theme.brass, width: 2, alpha: 0.45 });

    // Brushed Brass Corner Plates
    for (const [cx, cy] of [
      [tx - 44, ty - 44],
      [tx + TABLE_W + 4, ty - 44],
      [tx - 44, ty + TABLE_H + 4],
      [tx + TABLE_W + 4, ty + TABLE_H + 4],
    ] as const) {
      g.roundRect(cx, cy, 40, 40, 12).fill(theme.brass).stroke({ color: 0x78350f, width: 2 });
    }

    // 3. Cushion Rail Inner Lip (darker shade of felt)
    g.roundRect(tx - 16, ty - 16, TABLE_W + 32, TABLE_H + 32, 16)
      .fill(theme.railCloth)
      .stroke({ color: 0x020617, width: 2.5 });

    // 4. Championship Playing Felt Surface + Warm Overhead Pool-Hall Lamp Glow
    g.roundRect(tx, ty, TABLE_W, TABLE_H, 8).fill(theme.clothMain);
    g.ellipse(tx + TABLE_W / 2, ty + TABLE_H / 2, TABLE_W * 0.44, TABLE_H * 0.42).fill({
      color: theme.clothInner,
      alpha: 0.55,
    });
    // Subtle inner rail drop shadow onto the cloth
    g.roundRect(tx, ty, TABLE_W, TABLE_H, 8).stroke({ color: 0x000000, width: 8, alpha: 0.24 });

    // 5. Head String (Kitchen Baulk Line) + Foot Spot + Center Emblem
    g.moveTo(tx + HEAD_STRING_X, ty + 4)
      .lineTo(tx + HEAD_STRING_X, ty + TABLE_H - 4)
      .stroke({ color: 0xffffff, width: 1.5, alpha: 0.25 });
    g.circle(tx + FOOT_SPOT.x, ty + FOOT_SPOT.y, 4.5).fill({ color: 0xffffff, alpha: 0.35 });
    g.circle(tx + HEAD_STRING_X, ty + TABLE_H / 2, 3.5).fill({ color: 0xffffff, alpha: 0.3 });

    // Subtle Championship Center Watermark Ring
    g.circle(tx + TABLE_W / 2, ty + TABLE_H / 2, 54).stroke({
      color: 0xffffff,
      width: 1.5,
      alpha: 0.08,
    });

    // 6. Gleaming Ivory Diamond Rail Sights (3 per half on long rails, 3 on short rails)
    const diamondColor = 0xfef3c7;
    for (let i = 1; i <= 7; i++) {
      if (i === 4) continue; // side pocket
      const dx = tx + (TABLE_W / 8) * i;
      g.circle(dx, ty - 28, 3.5).fill(diamondColor);
      g.circle(dx, ty + TABLE_H + 28, 3.5).fill(diamondColor);
    }
    for (let i = 1; i <= 3; i++) {
      const dy = ty + (TABLE_H / 4) * i;
      g.circle(tx - 28, dy, 3.5).fill(diamondColor);
      g.circle(tx + TABLE_W + 28, dy, 3.5).fill(diamondColor);
    }

    // 7. Six Leather-Lined Drop Pockets
    for (const p of TABLE_POCKETS) {
      const capR = getPocketCaptureRadius(variant, p.isCorner);
      g.circle(tx + p.x, ty + p.y, capR + 5)
        .fill(0x1c0d07)
        .stroke({ color: theme.brass, width: 2.2, alpha: 0.75 });
      g.circle(tx + p.x, ty + p.y, capR).fill(0x04060b);
      g.circle(tx + p.x, ty + p.y, capR * 0.72).fill({ color: 0x000000, alpha: 0.9 });
    }

    tableLayer.addChild(g);

    // Subtle variant emblem in center cloth
    const badgeText =
      variant === "eight_ball"
        ? "8-BALL PRO"
        : variant === "nine_ball"
          ? "9-BALL WPA"
          : "PYRAMID • ბილიარდი";
    const watermark = new Text({
      text: badgeText,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 15,
        fontWeight: "900",
        letterSpacing: 3,
        fill: 0xffffff,
      }),
    });
    watermark.anchor.set(0.5);
    watermark.alpha = 0.09;
    watermark.position.set(tx + TABLE_W / 2, ty + TABLE_H / 2);
    tableLayer.addChild(watermark);
  }

  function rebuildBallSprites(state: BilliardsGameState): void {
    for (const c of ballsLayer.removeChildren()) c.destroy({ children: true });
    ballNodes.clear();
    displayBalls.clear();

    for (const b of state.balls) {
      const node = createBallNode(b.id, state.variant);
      node.position.set(FRAME_PAD_X + b.x, FRAME_PAD_Y + b.y);
      node.visible = !b.potted;
      ballsLayer.addChild(node);
      ballNodes.set(b.id, node);
      displayBalls.set(b.id, { x: b.x, y: b.y, potted: b.potted });
    }
  }

  function screenToTableCoords(clientX: number, clientY: number): { x: number; y: number } | null {
    if (!stageRef) return null;
    const rect = options.container.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const scale = sceneRoot.scale.x || 1;
    const localX = (sx - sceneRoot.position.x) / scale - FRAME_PAD_X;
    const localY = (sy - sceneRoot.position.y) / scale - FRAME_PAD_Y;
    return { x: localX, y: localY };
  }

  function canInteract(): boolean {
    if (!currentState || !currentMySeat || activeReplay) return false;
    return currentState.phase !== "finished" && currentState.turn === currentMySeat;
  }

  const onPointerDown = (e: PointerEvent) => {
    if (!canInteract() || !currentState) return;
    const pt = screenToTableCoords(e.clientX, e.clientY);
    if (!pt) return;

    const r = getBallRadius(currentState.variant);

    // 1. Russian Free Pyramid: clicking directly on another unpotted ball selects it as your Cue Ball!
    if (currentState.variant === "pyramid" && currentState.phase === "playing") {
      for (const b of currentState.balls) {
        if (b.potted || b.id === currentState.activeCueBallId) continue;
        if (Math.hypot(pt.x - b.x, pt.y - b.y) <= r + 7) {
          options.onSelectCueBall?.(b.id);
          return;
        }
      }
    }

    // 2. Ball-in-Hand: dragging near the cue ball moves it!
    const cue = currentState.balls.find((b) => b.id === currentState!.activeCueBallId && !b.potted);
    if (currentState.ballInHand && cue && Math.hypot(pt.x - cue.x, pt.y - cue.y) <= r * 2.1) {
      draggingCuePlacement = true;
      ghostPlacePos = {
        x: pt.x,
        y: pt.y,
        valid: isCuePlacementLegal(
          pt.x,
          pt.y,
          currentState.balls,
          currentState.activeCueBallId,
          currentState.variant,
          currentState.ballInHandKitchenOnly,
        ),
      };
      return;
    }

    // 3. Aiming directly toward pointer from cue ball!
    if (cue) {
      draggingAim = true;
      const nextAngle = Math.atan2(pt.y - cue.y, pt.x - cue.x);
      aimAngle = nextAngle;
      options.onAimAngleChange?.(nextAngle);
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!currentState) return;
    if (!draggingAim && !draggingCuePlacement) return;
    const pt = screenToTableCoords(e.clientX, e.clientY);
    if (!pt) return;

    if (draggingCuePlacement) {
      const valid = isCuePlacementLegal(
        pt.x,
        pt.y,
        currentState.balls,
        currentState.activeCueBallId,
        currentState.variant,
        currentState.ballInHandKitchenOnly,
      );
      ghostPlacePos = { x: pt.x, y: pt.y, valid };
      return;
    }

    if (draggingAim) {
      const cue = currentState.balls.find(
        (b) => b.id === currentState!.activeCueBallId && !b.potted,
      );
      if (cue) {
        const nextAngle = Math.atan2(pt.y - cue.y, pt.x - cue.x);
        aimAngle = nextAngle;
        options.onAimAngleChange?.(nextAngle);
      }
    }
  };

  const onPointerUp = () => {
    if (draggingCuePlacement && ghostPlacePos) {
      if (ghostPlacePos.valid) {
        options.onPlaceCue?.(
          Math.round(ghostPlacePos.x * 10) / 10,
          Math.round(ghostPlacePos.y * 10) / 10,
        );
      }
    }
    draggingAim = false;
    draggingCuePlacement = false;
    ghostPlacePos = null;
  };

  options.container.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);

  function renderAimAndCue(state: BilliardsGameState): void {
    aimGuideG.clear();
    highlightG.clear();
    cueStickG.clear();

    const r = getBallRadius(state.variant);
    const pulse = 0.55 + 0.45 * Math.sin(elapsedSec * 5);

    // Subtle target halos on legal target balls (especially helpful for 9-Ball lowest ball & 8-Ball!)
    if (!activeReplay && state.phase !== "finished") {
      const legalIds = getLegalTargetBallIds(state);
      if (state.variant === "nine_ball" && legalIds.length === 1) {
        const low = state.balls.find((b) => b.id === legalIds[0] && !b.potted);
        if (low) {
          highlightG
            .circle(FRAME_PAD_X + low.x, FRAME_PAD_Y + low.y, r + 5 + pulse * 2.5)
            .stroke({ color: 0xfacc15, width: 2.4, alpha: 0.78 });
        }
      } else if (state.variant === "eight_ball" && legalIds.length === 1 && legalIds[0] === 8) {
        const eight = state.balls.find((b) => b.id === 8 && !b.potted);
        if (eight) {
          highlightG
            .circle(FRAME_PAD_X + eight.x, FRAME_PAD_Y + eight.y, r + 5 + pulse * 2.5)
            .stroke({ color: 0xf43f5e, width: 2.6, alpha: 0.85 });
        }
      }
    }

    // Show interactive Ball-in-Hand kitchen or placement highlight
    if (canInteract() && state.ballInHand) {
      if (state.ballInHandKitchenOnly) {
        aimGuideG
          .rect(FRAME_PAD_X + 2, FRAME_PAD_Y + 2, HEAD_STRING_X - 2, TABLE_H - 4)
          .fill({ color: 0x38bdf8, alpha: 0.08 });
      }
      if (ghostPlacePos) {
        highlightG
          .circle(FRAME_PAD_X + ghostPlacePos.x, FRAME_PAD_Y + ghostPlacePos.y, r + 4)
          .fill({ color: ghostPlacePos.valid ? 0x34d399 : 0xef4444, alpha: 0.25 })
          .stroke({ color: ghostPlacePos.valid ? 0x34d399 : 0xef4444, width: 2.8 });
      }
    }

    // Active Cue Ball halo (especially nice in Free Pyramid so you always know which ball you're shooting!)
    const cue = state.balls.find((b) => b.id === state.activeCueBallId && !b.potted);
    if (!cue || activeReplay || state.phase === "finished") return;

    if (canInteract()) {
      highlightG.circle(FRAME_PAD_X + cue.x, FRAME_PAD_Y + cue.y, r + 4 + pulse * 2).stroke({
        color: state.ballInHand ? 0x34d399 : 0xfacc15,
        width: 2.2,
        alpha: 0.72,
      });
    }

    if (!canInteract() || draggingCuePlacement) return;

    // PRO GHOST-BALL TRAJECTORY GUIDE!
    const preview = computeAimPreview(state.balls, cue.id, aimAngle, state.variant);
    if (preview) {
      const cx = FRAME_PAD_X + preview.cueX;
      const cy = FRAME_PAD_Y + preview.cueY;
      const gx = FRAME_PAD_X + preview.ghostX;
      const gy = FRAME_PAD_Y + preview.ghostY;

      // Dashed main cue aim laser
      const dist = Math.hypot(gx - cx, gy - cy);
      const steps = Math.max(2, Math.floor(dist / 16));
      for (let i = 0; i < steps; i += 2) {
        const t0 = i / steps;
        const t1 = Math.min(1, (i + 1.15) / steps);
        aimGuideG
          .moveTo(cx + (gx - cx) * t0, cy + (gy - cy) * t0)
          .lineTo(cx + (gx - cx) * t1, cy + (gy - cy) * t1)
          .stroke({ color: 0xffffff, width: 2.2, alpha: 0.72 });
      }

      // Translucent Ghost Ball circle at impact point
      const isLegalHit =
        preview.hitBallId === null ||
        state.phase === "break" ||
        getLegalTargetBallIds(state).includes(preview.hitBallId);
      const ghostCol = isLegalHit ? 0x38bdf8 : 0xef4444;
      aimGuideG
        .circle(gx, gy, r)
        .fill({ color: ghostCol, alpha: 0.14 })
        .stroke({ color: ghostCol, width: 2, alpha: 0.85 });

      if (preview.hitBallId !== null) {
        const hitB = state.balls.find((b) => b.id === preview.hitBallId);
        if (hitB) {
          const hx = FRAME_PAD_X + hitB.x;
          const hy = FRAME_PAD_Y + hitB.y;
          // Object Ball predicted line!
          aimGuideG
            .moveTo(hx, hy)
            .lineTo(hx + preview.targetDirX * 155, hy + preview.targetDirY * 155)
            .stroke({ color: isLegalHit ? 0xfacc15 : 0xef4444, width: 2.8, alpha: 0.88 });
          // Cue Ball tangent deflection line!
          aimGuideG
            .moveTo(gx, gy)
            .lineTo(gx + preview.cueDeflectX * 82, gy + preview.cueDeflectY * 82)
            .stroke({ color: 0x38bdf8, width: 1.8, alpha: 0.65 });
        }
      }
    }

    // HAND-CRAFTED ANIMATED WOODEN POOL CUE STICK!
    const pullback = strikeAnimSec > 0 ? -12 * (strikeAnimSec / 0.14) : pullPower * 78;
    const tipDist = r + 10 + pullback;
    const cueLen = 290;
    const cos = Math.cos(aimAngle);
    const sin = Math.sin(aimAngle);
    const px = -sin;
    const py = cos;

    const tipX = FRAME_PAD_X + cue.x - cos * tipDist;
    const tipY = FRAME_PAD_Y + cue.y - sin * tipDist;
    const buttX = FRAME_PAD_X + cue.x - cos * (tipDist + cueLen);
    const buttY = FRAME_PAD_Y + cue.y - sin * (tipDist + cueLen);
    const midX = tipX + (buttX - tipX) * 0.56;
    const midY = tipY + (buttY - tipY) * 0.56;

    // Soft cue shadow on felt
    cueStickG
      .moveTo(tipX + 4, tipY + 6)
      .lineTo(buttX + 4, buttY + 6)
      .stroke({ color: 0x000000, width: 8, alpha: 0.28, cap: "round" });

    // Maple Shaft (front half)
    cueStickG
      .poly([
        tipX + px * 2.5,
        tipY + py * 2.5,
        midX + px * 4.5,
        midY + py * 4.5,
        midX - px * 4.5,
        midY - py * 4.5,
        tipX - px * 2.5,
        tipY - py * 2.5,
      ])
      .fill(0xf3d5a5)
      .stroke({ color: 0x78350f, width: 1 });

    // Ebony / Mahogany Grip Butt (back half)
    cueStickG
      .poly([
        midX + px * 4.5,
        midY + py * 4.5,
        buttX + px * 6.5,
        buttY + py * 6.5,
        buttX - px * 6.5,
        buttY - py * 6.5,
        midX - px * 4.5,
        midY - py * 4.5,
      ])
      .fill(0x27130d)
      .stroke({ color: 0xd9a74a, width: 1.2 });

    // Chalked Blue Tip + Ivory Ferrule
    cueStickG.circle(tipX, tipY, 3.2).fill(0x38bdf8);
  }

  function stepFrame(deltaMs: number): void {
    if (!stageRef) return;
    const dt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    elapsedSec += dt;
    if (strikeAnimSec > 0) strikeAnimSec = Math.max(0, strikeAnimSec - dt);

    // Responsive fit-to-container scaling (always centered, crisp on desktop & mobile!)
    const w = stageRef.width;
    const h = stageRef.height;
    const scale = Math.min(w / SCENE_W, h / SCENE_H);
    sceneRoot.scale.set(scale);
    sceneRoot.position.set((w - SCENE_W * scale) / 2, (h - SCENE_H * scale) / 2);

    if (!currentState) return;

    // 1. Advance active 60fps shot replay animation & trigger exact synchronized billiard audio!
    if (activeReplay) {
      replayTimeSec += dt;
      const frames = activeReplay.keyframes;

      // Trigger all audio events whose timestamp we just crossed!
      while (
        nextAudioEventIdx < activeReplay.audioEvents.length &&
        activeReplay.audioEvents[nextAudioEventIdx]!.tSec <= replayTimeSec
      ) {
        const ev = activeReplay.audioEvents[nextAudioEventIdx]!;
        nextAudioEventIdx += 1;
        if (ev.kind === "strike") {
          audio.playCueStrike(ev.intensity);
        } else if (ev.kind === "hit") {
          audio.playBallClack(ev.intensity);
        } else if (ev.kind === "rail") {
          audio.playRailBounce(ev.intensity);
        } else if (ev.kind === "pocket") {
          audio.playPocketDrop();
          // Golden sparkle burst right at the pocket where the ball dropped!
          const curBall = ev.ballId !== undefined ? displayBalls.get(ev.ballId) : undefined;
          if (curBall) {
            const screenX = sceneRoot.position.x + (FRAME_PAD_X + curBall.x) * scale;
            const screenY = sceneRoot.position.y + (FRAME_PAD_Y + curBall.y) * scale;
            stageRef.particles.burst({
              x: screenX,
              y: screenY,
              count: 20,
              colors: [0xfacc15, 0x34d399, 0x38bdf8, 0xffffff],
              speedMin: 45,
              speedMax: 165,
            });
          }
        }
      }

      if (frames.length >= 2) {
        // Interpolate smoothly between surrounding keyframes at full 60-144fps!
        let fIdx = 0;
        while (fIdx < frames.length - 2 && frames[fIdx + 1]!.tSec < replayTimeSec) {
          fIdx += 1;
        }
        const f0 = frames[fIdx]!;
        const f1 = frames[Math.min(frames.length - 1, fIdx + 1)]!;
        const span = Math.max(0.001, f1.tSec - f0.tSec);
        const alpha = Math.max(0, Math.min(1, (replayTimeSec - f0.tSec) / span));

        for (let i = 0; i < f0.balls.length; i++) {
          const b0 = f0.balls[i]!;
          const b1 = f1.balls[i] ?? b0;
          const id = b0[0];
          const x = b0[1] + (b1[1] - b0[1]) * alpha;
          const y = b0[2] + (b1[2] - b0[2]) * alpha;
          const potted = b0[3] === 1 && b1[3] === 1;
          displayBalls.set(id, { x, y, potted });
          const node = ballNodes.get(id);
          if (node) {
            node.position.set(FRAME_PAD_X + x, FRAME_PAD_Y + y);
            node.visible = !potted;
          }
        }
      }

      if (replayTimeSec >= activeReplay.durationSec + 0.08) {
        const finishedReplay = activeReplay;
        activeReplay = null;
        if (finishedReplay.foul) {
          audio.playFoul();
        }
        if (currentState.phase === "finished" && currentState.winner === currentMySeat) {
          audio.playWinFanfare();
          stageRef.particles.burst({
            x: w / 2,
            y: h / 2,
            count: 65,
            colors: [0xfacc15, 0x34d399, 0x38bdf8, 0xf472b6],
            speedMin: 110,
            speedMax: 340,
          });
        }
        // Snap cleanly to authoritative final resting ball positions (including re-spotted cue/8/9 ball!)
        for (const b of currentState.balls) {
          displayBalls.set(b.id, { x: b.x, y: b.y, potted: b.potted });
          const node = ballNodes.get(b.id);
          if (node) {
            node.position.set(FRAME_PAD_X + b.x, FRAME_PAD_Y + b.y);
            node.visible = !b.potted;
          }
        }
        options.onPlaybackStateChange?.(false);
      }
    } else {
      // Static resting sync
      for (const b of currentState.balls) {
        const node = ballNodes.get(b.id);
        if (node) {
          node.position.set(FRAME_PAD_X + b.x, FRAME_PAD_Y + b.y);
          node.visible = !b.potted;
        }
      }
    }

    renderAimAndCue(currentState);
  }

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x050914,
    signal: options.signal,
    onTick: (deltaMs) => stepFrame(deltaMs),
  });
  stageRef = stage;
  stage.root.addChild(sceneRoot);

  return {
    updateState(nextState, mySeat) {
      currentMySeat = mySeat;
      if (!nextState) {
        currentState = null;
        return;
      }

      const variantChanged = builtVariant !== nextState.variant;
      if (variantChanged) {
        buildTable(nextState.variant);
      }
      if (variantChanged || ballNodes.size !== nextState.balls.length) {
        rebuildBallSprites(nextState);
        lastPlayedShotNum = nextState.shotCount;
        activeReplay = null;
      }

      // Reset shot counter on rematch / brand-new rack
      if (nextState.shotCount < lastPlayedShotNum) {
        rebuildBallSprites(nextState);
        lastPlayedShotNum = nextState.shotCount;
        activeReplay = null;
      }

      // If a brand-new shot just arrived -> play its silky 60fps physics replay + synchronized audio!
      if (
        nextState.lastShot &&
        nextState.lastShot.shotNumber > lastPlayedShotNum &&
        nextState.lastShot.keyframes.length >= 2
      ) {
        lastPlayedShotNum = nextState.lastShot.shotNumber;
        activeReplay = nextState.lastShot;
        replayTimeSec = 0;
        nextAudioEventIdx = 0;
        strikeAnimSec = 0.14;
        options.onPlaybackStateChange?.(true);
      } else if (!activeReplay) {
        // Point aim cleanly toward nearest legal target ball when turn starts
        const cue = nextState.balls.find((b) => b.id === nextState.activeCueBallId && !b.potted);
        if (cue && nextState.phase === "break" && nextState.shotCount === 0) {
          aimAngle = 0;
          options.onAimAngleChange?.(0);
        }
      }

      currentState = nextState;
    },

    setAimControl(angle, power) {
      aimAngle = angle;
      pullPower = Math.max(0, Math.min(1, power));
    },

    setMuted(muted) {
      audio.setMuted(muted);
    },

    destroy() {
      options.container.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      audio.destroy();
      stage.destroy();
    },
  };
}

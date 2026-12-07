import { PixiStage } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { BilliardsAudioEngine } from "./audio.js";
import {
  type BilliardsGameState,
  type BilliardsSeat,
  type LastShotReplay,
  POOL_BALL_STYLES,
  SNOOKER_COLOR_STYLES,
  getLegalTargetBallIds,
} from "./logic.js";
import {
  type BilliardsBall,
  type BilliardsVariant,
  FOOT_SPOT,
  HEAD_STRING_X,
  SNOOKER_BAULK_X,
  SNOOKER_D_RADIUS,
  SNOOKER_SPOTS,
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
  setAimControl(angle: number, pullPower: number, spinX?: number, spinY?: number): void;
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
  snooker: {
    clothMain: 0x0c6b3a, // Official Crucible Tournament Baize Green
    clothInner: 0x118549,
    railCloth: 0x084f2a,
    woodOuter: 0x3b180c,
    woodHighlight: 0x5c2714,
    brass: 0xebc052,
  },
};

const FRAME_PAD_X = 68;
const FRAME_PAD_Y = 64;
const SCENE_W = TABLE_W + FRAME_PAD_X * 2;
const SCENE_H = TABLE_H + FRAME_PAD_Y * 2;

/** 3D orientation quaternion-lite (orthogonal 3x3 rotation matrix) for realistic rolling & spinning balls! */
interface BallVisual {
  readonly id: number;
  readonly variant: BilliardsVariant;
  readonly radius: number;
  readonly root: Container;
  readonly spinG: Graphics;
  readonly labelTxt: Text | null;
  /** 3x3 rotation matrix rows [m00..m22] tracking exact 3D ball orientation */
  rot: [number, number, number, number, number, number, number, number, number];
  /** Residual visual angular spin (rad/s) for cue ball topspin/draw/side-english! */
  extraOmegaX: number;
  extraOmegaY: number;
  extraOmegaZ: number;
  /** Pocket drop shrink progress (0 = on table, 0..1 = shrinking into pocket) */
  dropAnim: number;
}

function makeIdentityMat(): [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
] {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

/** Rotates 3x3 matrix around arbitrary unit axis (ax, ay, az) by angle rad (Rodrigues) */
function rotateMat(
  m: [number, number, number, number, number, number, number, number, number],
  ax: number,
  ay: number,
  az: number,
  angle: number,
): void {
  if (Math.abs(angle) < 1e-5) return;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;

  const r00 = t * ax * ax + c;
  const r01 = t * ax * ay - s * az;
  const r02 = t * ax * az + s * ay;
  const r10 = t * ax * ay + s * az;
  const r11 = t * ay * ay + c;
  const r12 = t * ay * az - s * ax;
  const r20 = t * ax * az - s * ay;
  const r21 = t * ay * az + s * ax;
  const r22 = t * az * az + c;

  const a00 = m[0];
  const a01 = m[1];
  const a02 = m[2];
  const a10 = m[3];
  const a11 = m[4];
  const a12 = m[5];
  const a20 = m[6];
  const a21 = m[7];
  const a22 = m[8];

  m[0] = r00 * a00 + r01 * a10 + r02 * a20;
  m[1] = r00 * a01 + r01 * a11 + r02 * a21;
  m[2] = r00 * a02 + r01 * a12 + r02 * a22;
  m[3] = r10 * a00 + r11 * a10 + r12 * a20;
  m[4] = r10 * a01 + r11 * a11 + r12 * a21;
  m[5] = r10 * a02 + r11 * a12 + r12 * a22;
  m[6] = r20 * a00 + r21 * a10 + r22 * a20;
  m[7] = r20 * a01 + r21 * a11 + r22 * a21;
  m[8] = r20 * a02 + r21 * a12 + r22 * a22;
}

const CUE_SPOTS_3D: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** Renders the live 3D-rotated markings (Pro-Cup dots, stripe band, number disc) onto a ball! */
function redrawBallSpinSurface(bv: BallVisual): void {
  const { id, variant, radius: r, spinG, labelTxt, rot } = bv;
  spinG.clear();

  // Front-pole vector (0, 0, 1) transformed by 3D rotation matrix:
  const fx = rot[2];
  const fy = rot[5];
  const fz = rot[8];
  // Equatorial band normal (0, 1, 0) transformed:
  const ex = rot[1];
  const ey = rot[4];
  const ez = rot[7];

  // 1. CUE BALL (id === 0): Authentic 6-spot Pro-Cup spotted cue ball (or gold-dotted Crimson Pyramid cue)!
  if (id === 0) {
    const spotColor = variant === "pyramid" ? 0xfde047 : 0xe11d48;
    const spotR = variant === "snooker" ? 1.8 : 2.3;
    for (const [sx, sy, sz] of CUE_SPOTS_3D) {
      const px = rot[0] * sx + rot[1] * sy + rot[2] * sz;
      const py = rot[3] * sx + rot[4] * sy + rot[5] * sz;
      const pz = rot[6] * sx + rot[7] * sy + rot[8] * sz;
      if (pz <= 0.08) continue;
      // Foreshorten dot smoothly as it rolls toward the edge of the sphere!
      const alpha = Math.min(1, pz * 1.45);
      spinG
        .circle(px * r * 0.86, py * r * 0.86, spotR * (0.55 + 0.45 * pz))
        .fill({ color: spotColor, alpha });
    }
    return;
  }

  // 2. SNOOKER BALLS (solid glossy unnumbered spheres with subtle rotating micro-sheen glints)
  if (variant === "snooker") {
    for (const [sx, sy, sz] of [
      [0, 0, 1],
      [0, 0, -1],
    ] as const) {
      const px = rot[0] * sx + rot[1] * sy + rot[2] * sz;
      const py = rot[3] * sx + rot[4] * sy + rot[5] * sz;
      const pz = rot[6] * sx + rot[7] * sy + rot[8] * sz;
      if (pz <= 0.15) continue;
      spinG
        .circle(px * r * 0.72, py * r * 0.72, r * 0.16 * pz)
        .fill({ color: 0xffffff, alpha: 0.16 * pz });
    }
    return;
  }

  // 3. RUSSIAN PYRAMID IVORY BALLS (rolling vintage number medallion on BOTH opposite poles!)
  if (variant === "pyramid") {
    const sign = fz >= 0 ? 1 : -1;
    const px = fx * sign;
    const py = fy * sign;
    const pz = Math.abs(fz);
    if (pz > 0.18) {
      const cx = px * r * 0.82;
      const cy = py * r * 0.82;
      spinG
        .circle(cx, cy, r * 0.44 * (0.5 + 0.5 * pz))
        .stroke({ color: 0x78350f, width: 0.95, alpha: 0.48 * pz });
      if (labelTxt) {
        labelTxt.visible = true;
        labelTxt.position.set(cx, cy);
        labelTxt.scale.set(0.65 + 0.35 * pz, 0.55 + 0.45 * pz);
        labelTxt.rotation = Math.atan2(ey, ex) - Math.PI / 2;
        labelTxt.alpha = Math.min(1, pz * 1.35);
      }
    } else if (labelTxt) {
      labelTxt.visible = false;
    }
    return;
  }

  // 4. AMERICAN POOL (8-Ball & 9-Ball): Rolling 3D Stripe Band + Number Medallion!
  const style = POOL_BALL_STYLES[id] ?? POOL_BALL_STYLES[1]!;
  if (style.isStripe) {
    // Draw authentic rolling colored stripe band perpendicular to pole (ex, ey, ez)!
    const bandAngle = Math.atan2(ey, ex);
    const cosA = Math.cos(bandAngle);
    const sinA = Math.sin(bandAngle);
    const bandHalfW = r * (0.48 + 0.18 * (1 - Math.abs(ez)));
    const offset = ez * r * 0.52;
    const bx = cosA * offset;
    const by = sinA * offset;
    const perpX = -sinA * r * 1.15;
    const perpY = cosA * r * 1.15;
    const thickX = cosA * bandHalfW;
    const thickY = sinA * bandHalfW;

    spinG
      .poly([
        bx - perpX - thickX,
        by - perpY - thickY,
        bx + perpX - thickX,
        by + perpY - thickY,
        bx + perpX + thickX,
        by + perpY + thickY,
        bx - perpX + thickX,
        by - perpY + thickY,
      ])
      .fill(style.colorHex);
  }

  // Number disc appears on both opposite poles so you naturally watch it roll across the ball!
  const sign = fz >= 0 ? 1 : -1;
  const px = fx * sign;
  const py = fy * sign;
  const pz = Math.abs(fz);
  if (pz > 0.22) {
    const cx = px * r * 0.82;
    const cy = py * r * 0.82;
    const discR = r * 0.45 * (0.55 + 0.45 * pz);
    spinG.circle(cx, cy, discR).fill({ color: 0xf8fafc, alpha: Math.min(1, pz * 1.4) });
    if (labelTxt) {
      labelTxt.visible = true;
      labelTxt.position.set(cx, cy);
      labelTxt.scale.set(0.6 + 0.4 * pz, 0.55 + 0.45 * pz);
      labelTxt.rotation = Math.atan2(ey, ex) - Math.PI / 2;
      labelTxt.alpha = Math.min(1, pz * 1.45);
    }
  } else if (labelTxt) {
    labelTxt.visible = false;
  }
}

function createBallVisual(ballId: number, variant: BilliardsVariant): BallVisual {
  const root = new Container();
  const r = getBallRadius(variant);

  // 1. Static soft directional drop shadow on felt
  const shadow = new Graphics();
  shadow.ellipse(2.3, 4.2, r * 1.02, r * 0.9).fill({ color: 0x000000, alpha: 0.42 });
  root.addChild(shadow);

  // 2. Base spherical color disc
  const baseG = new Graphics();
  let baseHex = 0xf8fafc;
  let strokeHex = 0x090d16;
  if (variant === "pyramid") {
    baseHex = ballId === 0 ? 0x9f1239 : 0xfaf5e6;
    strokeHex = ballId === 0 ? 0x4c0519 : 0xb8ad94;
  } else if (variant === "snooker") {
    baseHex =
      ballId === 0
        ? 0xf8fafc
        : ballId >= 8
          ? 0xdc2626
          : (SNOOKER_COLOR_STYLES[ballId]?.colorHex ?? 0xdc2626);
    strokeHex = ballId === 0 ? 0x94a3b8 : 0x090d16;
  } else {
    const st = POOL_BALL_STYLES[ballId] ?? POOL_BALL_STYLES[1]!;
    baseHex = ballId === 0 || st.isStripe ? 0xf8fafc : st.colorHex;
    strokeHex = ballId === 0 ? 0x94a3b8 : 0x090d16;
  }
  baseG.circle(0, 0, r).fill(baseHex);
  root.addChild(baseG);

  // 3. Masked 3D-spinning surface container (stripes, Pro-Cup dots, rolling number medallion!)
  const spinContainer = new Container();
  const maskG = new Graphics();
  maskG.circle(0, 0, r - 0.5).fill(0xffffff);
  spinContainer.mask = maskG;
  root.addChild(maskG);

  const spinG = new Graphics();
  spinContainer.addChild(spinG);

  let labelTxt: Text | null = null;
  if (ballId !== 0 && variant !== "snooker") {
    labelTxt = new Text({
      text: String(ballId),
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: ballId >= 10 ? 8.5 : 9.5,
        fontWeight: "900",
        fill: variant === "pyramid" ? 0x3f2414 : 0x0f172a,
      }),
    });
    labelTxt.anchor.set(0.5);
    spinContainer.addChild(labelTxt);
  }
  root.addChild(spinContainer);

  // 4. Fixed overhead 3D spherical lighting overlay (rim shadow + glossy lamp specular highlight!)
  const glossG = new Graphics();
  glossG.circle(r * 0.2, r * 0.24, r * 0.78).fill({ color: 0x000000, alpha: 0.17 });
  glossG.ellipse(-r * 0.34, -r * 0.36, r * 0.31, r * 0.18).fill({ color: 0xffffff, alpha: 0.68 });
  glossG.circle(0, 0, r).stroke({ color: strokeHex, width: 1.35 });
  root.addChild(glossG);

  const bv: BallVisual = {
    id: ballId,
    variant,
    radius: r,
    root,
    spinG,
    labelTxt,
    rot: makeIdentityMat(),
    extraOmegaX: 0,
    extraOmegaY: 0,
    extraOmegaZ: 0,
    dropAnim: 0,
  };
  redrawBallSpinSurface(bv);
  return bv;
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
  let aimSpinX = 0;
  let aimSpinY = 0;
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

  const ballNodes = new Map<number, BallVisual>();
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

    // 5. Table Markings: Snooker Baulk Line + "D" Semicircle + 6 Color Spots OR Pool Head String
    if (variant === "snooker") {
      // Official Baulk Line
      g.moveTo(tx + SNOOKER_BAULK_X, ty + 4)
        .lineTo(tx + SNOOKER_BAULK_X, ty + TABLE_H - 4)
        .stroke({ color: 0xffffff, width: 1.6, alpha: 0.34 });
      // Official "D" Semicircle opening to the left!
      g.arc(
        tx + SNOOKER_BAULK_X,
        ty + TABLE_H / 2,
        SNOOKER_D_RADIUS,
        Math.PI / 2,
        (Math.PI * 3) / 2,
      ).stroke({ color: 0xffffff, width: 1.6, alpha: 0.36 });
      // Official spots for Yellow, Green, Brown, Blue, Pink, Black
      for (const sp of Object.values(SNOOKER_SPOTS)) {
        g.circle(tx + sp.x, ty + sp.y, 3.2).fill({ color: 0xffffff, alpha: 0.4 });
      }
    } else {
      g.moveTo(tx + HEAD_STRING_X, ty + 4)
        .lineTo(tx + HEAD_STRING_X, ty + TABLE_H - 4)
        .stroke({ color: 0xffffff, width: 1.5, alpha: 0.25 });
      g.circle(tx + FOOT_SPOT.x, ty + FOOT_SPOT.y, 4.5).fill({ color: 0xffffff, alpha: 0.35 });
      g.circle(tx + HEAD_STRING_X, ty + TABLE_H / 2, 3.5).fill({ color: 0xffffff, alpha: 0.3 });
    }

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
          : variant === "snooker"
            ? "SNOOKER • WPBSA"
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
      const bv = createBallVisual(b.id, state.variant);
      bv.root.position.set(FRAME_PAD_X + b.x, FRAME_PAD_Y + b.y);
      bv.root.visible = !b.potted;
      ballsLayer.addChild(bv.root);
      ballNodes.set(b.id, bv);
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
      } else if (state.variant === "snooker") {
        // Highlight required endgame color OR all 6 colors when on "color" shot!
        if (legalIds.length <= 6) {
          for (const lid of legalIds) {
            const tb = state.balls.find((b) => b.id === lid && !b.potted);
            if (!tb) continue;
            highlightG
              .circle(FRAME_PAD_X + tb.x, FRAME_PAD_Y + tb.y, r + 4 + pulse * 2)
              .stroke({ color: 0xfacc15, width: 2.1, alpha: 0.72 });
          }
        }
      }
    }

    // Show interactive Ball-in-Hand kitchen / Snooker "D" placement highlight
    if (canInteract() && state.ballInHand) {
      if (state.ballInHandKitchenOnly) {
        if (state.variant === "snooker") {
          aimGuideG
            .arc(
              FRAME_PAD_X + SNOOKER_BAULK_X,
              FRAME_PAD_Y + TABLE_H / 2,
              SNOOKER_D_RADIUS,
              Math.PI / 2,
              (Math.PI * 3) / 2,
            )
            .closePath()
            .fill({ color: 0x34d399, alpha: 0.16 })
            .stroke({ color: 0x34d399, width: 2, alpha: 0.6 });
        } else {
          aimGuideG
            .rect(FRAME_PAD_X + 2, FRAME_PAD_Y + 2, HEAD_STRING_X - 2, TABLE_H - 4)
            .fill({ color: 0x38bdf8, alpha: 0.08 });
        }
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

    // PRO SPIN-AWARE GHOST-BALL TRAJECTORY GUIDE!
    const preview = computeAimPreview(
      state.balls,
      cue.id,
      aimAngle,
      state.variant,
      aimSpinX,
      aimSpinY,
    );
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
          // Spin-aware Cue Ball deflection line (cyan = stun/follow, rose = backspin draw!)
          const cuePathCol = aimSpinY < -0.2 ? 0xf43f5e : aimSpinY > 0.2 ? 0x34d399 : 0x38bdf8;
          const cuePathLen = 78 + Math.abs(aimSpinY) * 44;
          aimGuideG
            .moveTo(gx, gy)
            .lineTo(gx + preview.cueDeflectX * cuePathLen, gy + preview.cueDeflectY * cuePathLen)
            .stroke({ color: cuePathCol, width: 2, alpha: 0.78 });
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
          const prev = displayBalls.get(id);
          const dx = prev ? x - prev.x : 0;
          const dy = prev ? y - prev.y : 0;
          displayBalls.set(id, { x, y, potted });

          const bv = ballNodes.get(id);
          if (bv) {
            bv.root.position.set(FRAME_PAD_X + x, FRAME_PAD_Y + y);
            if (potted) {
              // Silky shrink-into-pocket drop animation!
              bv.dropAnim = Math.min(1, bv.dropAnim + dt * 6.5);
              const sc = Math.max(0.35, 1 - bv.dropAnim * 0.65);
              bv.root.scale.set(sc);
              bv.root.alpha = Math.max(0, 1 - bv.dropAnim);
              bv.root.visible = bv.dropAnim < 1;
            } else {
              bv.dropAnim = 0;
              bv.root.scale.set(1);
              bv.root.alpha = 1;
              bv.root.visible = true;

              // REAL 3D ROLLING + CUE-TIP ENGLISH SPIN ROTATION!
              const distMoved = Math.hypot(dx, dy);
              let spun = false;
              if (distMoved > 0.04) {
                // Rolling axis on a flat table is perpendicular to velocity: (-dy/d, dx/d, 0)
                const ax = -dy / distMoved;
                const ay = dx / distMoved;
                rotateMat(bv.rot, ax, ay, 0, distMoved / bv.radius);
                spun = true;
              }
              if (
                Math.abs(bv.extraOmegaX) > 0.05 ||
                Math.abs(bv.extraOmegaY) > 0.05 ||
                Math.abs(bv.extraOmegaZ) > 0.05
              ) {
                const decay = Math.exp(-1.55 * dt);
                const wMag = Math.hypot(bv.extraOmegaX, bv.extraOmegaY, bv.extraOmegaZ);
                if (wMag > 0.05) {
                  rotateMat(
                    bv.rot,
                    bv.extraOmegaX / wMag,
                    bv.extraOmegaY / wMag,
                    bv.extraOmegaZ / wMag,
                    wMag * dt,
                  );
                  spun = true;
                }
                bv.extraOmegaX *= decay;
                bv.extraOmegaY *= decay;
                bv.extraOmegaZ *= decay;
              }
              if (spun) redrawBallSpinSurface(bv);
            }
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
        // Snap cleanly to authoritative final resting ball positions (including re-spotted cue/8/9/snooker color!)
        for (const b of currentState.balls) {
          displayBalls.set(b.id, { x: b.x, y: b.y, potted: b.potted });
          const bv = ballNodes.get(b.id);
          if (bv) {
            bv.root.position.set(FRAME_PAD_X + b.x, FRAME_PAD_Y + b.y);
            bv.root.scale.set(1);
            bv.root.alpha = 1;
            bv.dropAnim = b.potted ? 1 : 0;
            bv.extraOmegaX = 0;
            bv.extraOmegaY = 0;
            bv.extraOmegaZ = 0;
            bv.root.visible = !b.potted;
          }
        }
        options.onPlaybackStateChange?.(false);
      }
    } else {
      // Static resting sync
      for (const b of currentState.balls) {
        const bv = ballNodes.get(b.id);
        if (bv) {
          bv.root.position.set(FRAME_PAD_X + b.x, FRAME_PAD_Y + b.y);
          bv.root.scale.set(1);
          bv.root.alpha = 1;
          bv.root.visible = !b.potted;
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
        // Inject real visual 3D topspin/backspin/English angular velocity onto the struck cue ball!
        const cueVisual = ballNodes.get(nextState.lastShot.cueBallId);
        if (cueVisual) {
          const sx = nextState.lastShot.spinX;
          const sy = nextState.lastShot.spinY;
          const pwr = nextState.lastShot.power;
          const ang = nextState.lastShot.angle;
          // Longitudinal follow/draw axis is perpendicular to shot direction
          const rollAx = -Math.sin(ang);
          const rollAy = Math.cos(ang);
          const extraFollowRate = sy * pwr * 26;
          cueVisual.extraOmegaX = rollAx * extraFollowRate;
          cueVisual.extraOmegaY = rollAy * extraFollowRate;
          cueVisual.extraOmegaZ = sx * pwr * 28; // visible Z-axis side-spin twist!
        }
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

    setAimControl(angle, power, spinX = 0, spinY = 0) {
      aimAngle = angle;
      pullPower = Math.max(0, Math.min(1, power));
      aimSpinX = Math.max(-1, Math.min(1, spinX));
      aimSpinY = Math.max(-1, Math.min(1, spinY));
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

import { CASINO_THEME, PixiStage, drawRadialGlow } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  type PlinkoConfig,
  type PlinkoOutcome,
  type PlinkoRows,
  getPlinkoMultipliers,
} from "./logic.js";

export interface PlinkoRendererHandle {
  setConfig(config: PlinkoConfig): void;
  dropBall(outcome: PlinkoOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

interface ActiveBall {
  graphic: Graphics;
  outcome: PlinkoOutcome;
  /** Waypoints from drop entry through each peg bounce down into the landing bucket */
  waypoints: Array<{ x: number; y: number; row: number; col: number }>;
  segmentIndex: number;
  segmentElapsedMs: number;
  segmentDurationMs: number;
  resolve: () => void;
}

interface PegFlash {
  graphic: Graphics;
  lifeMs: number;
  maxLifeMs: number;
}

function getBucketColor(multiplier: number): number {
  if (multiplier >= 10) return CASINO_THEME.ruby;
  if (multiplier >= 3) return 0xf97316; // orange
  if (multiplier >= 1.2) return CASINO_THEME.gold;
  if (multiplier >= 1) return CASINO_THEME.emerald;
  return 0x334155;
}

function formatMultiplier(m: number, compact = false): string {
  if (m >= 100) return `${Math.round(m)}x`;
  if (compact) {
    if (m >= 10) return `${Math.round(m)}x`;
    if (Math.abs(m - Math.round(m)) < 0.05) return `${Math.round(m)}x`;
    return `${Number(m.toFixed(1))}x`;
  }
  if (m >= 10) return `${Number(m.toFixed(1))}x`;
  return `${Number(m.toFixed(2))}x`;
}

export async function mountPlinkoRenderer(options: {
  container: HTMLElement;
  initialConfig: PlinkoConfig;
  signal?: AbortSignal;
}): Promise<PlinkoRendererHandle> {
  let config: PlinkoConfig = options.initialConfig;
  let width = 800;
  let height = 460;

  const activeBalls: ActiveBall[] = [];
  const pegFlashes: PegFlash[] = [];
  const bucketContainers: Container[] = [];
  const bucketBounceTimers: number[] = [];
  const history: number[] = [];

  const root = new Container();
  const glow = drawRadialGlow(250, CASINO_THEME.violet, 0.16);
  const pegsLayer = new Container();
  const flashLayer = new Container();
  const bucketsLayer = new Container();
  const ballsLayer = new Container();
  const historyLayer = new Container();

  root.addChild(glow, pegsLayer, flashLayer, bucketsLayer, ballsLayer, historyLayer);

  const getBoardMetrics = (rows: PlinkoRows) => {
    const compact = width < 480;
    const topY = compact ? 44 : 58;
    const bottomY = height - (compact ? 54 : 62);
    const rowSpacing = (bottomY - topY) / rows;
    const maxSlots = rows + 2;
    const sidePad = compact ? 16 : 80;
    const colSpacing = Math.min(44, (width - sidePad) / maxSlots);
    const pegRadius = Math.max(2.4, Math.min(4.5, colSpacing * 0.12));
    return { topY, bottomY, rowSpacing, colSpacing, pegRadius };
  };

  /**
   * Coordinate of peg at (row, col), where row 0 has 3 pegs (col 0..2),
   * and row r has r + 3 pegs centered horizontally.
   */
  const getPegPos = (rows: PlinkoRows, row: number, col: number) => {
    const { topY, rowSpacing, colSpacing } = getBoardMetrics(rows);
    const pegsInRow = row + 3;
    const rowWidth = (pegsInRow - 1) * colSpacing;
    const x = width / 2 - rowWidth / 2 + col * colSpacing;
    const y = topY + row * rowSpacing;
    return { x, y };
  };

  const getBucketPos = (rows: PlinkoRows, bucketIndex: number) => {
    const { bottomY, colSpacing } = getBoardMetrics(rows);
    const count = rows + 1;
    const totalW = (count - 1) * colSpacing;
    const x = width / 2 - totalW / 2 + bucketIndex * colSpacing;
    return { x, y: bottomY + 18, colSpacing };
  };

  const renderBoard = () => {
    for (const c of pegsLayer.removeChildren()) c.destroy();
    for (const c of bucketsLayer.removeChildren()) c.destroy();
    bucketContainers.length = 0;
    bucketBounceTimers.length = 0;

    const { pegRadius, colSpacing } = getBoardMetrics(config.rows);

    // Draw peg pyramid
    const pegsGfx = new Graphics();
    for (let r = 0; r < config.rows; r++) {
      const count = r + 3;
      for (let c = 0; c < count; c++) {
        const { x, y } = getPegPos(config.rows, r, c);
        pegsGfx.circle(x, y, pegRadius).fill(0xe2e8f0);
      }
    }
    pegsLayer.addChild(pegsGfx);

    // Draw multiplier buckets (never wider than colSpacing - 2 so zero overlap on mobile!)
    const multipliers = getPlinkoMultipliers(config.rows, config.risk);
    const tight = colSpacing < 28;
    const bucketW = Math.max(14, Math.floor(colSpacing - (tight ? 2 : 4)));
    const bucketH = tight ? 26 : 30;
    const fontSize = tight ? 8.5 : config.rows >= 14 ? 9 : config.rows >= 12 ? 10 : 11;

    multipliers.forEach((mult, idx) => {
      const { x, y } = getBucketPos(config.rows, idx);
      const bucket = new Container();
      const color = getBucketColor(mult);
      const bg = new Graphics();
      bg.roundRect(-bucketW / 2, -bucketH / 2, bucketW, bucketH, tight ? 4 : 6)
        .fill(color)
        .stroke({ color: 0xffffff, width: 1, alpha: 0.2 });

      const label = new Text({
        text: formatMultiplier(mult, tight),
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize,
          fontWeight: "800",
          fill: mult >= 1 ? 0x0b0f19 : CASINO_THEME.textPrimary,
        }),
      });
      label.anchor.set(0.5);
      const maxLabelW = Math.max(10, bucketW - 3);
      if (label.width > maxLabelW) {
        label.scale.set(maxLabelW / label.width);
      }
      bucket.addChild(bg, label);
      bucket.position.set(x, y);
      bucketsLayer.addChild(bucket);
      bucketContainers.push(bucket);
      bucketBounceTimers.push(0);
    });
  };

  const renderHistory = () => {
    for (const c of historyLayer.removeChildren()) c.destroy();
    const compact = width < 480;
    const pillW = compact ? 38 : 54;
    const pillH = compact ? 20 : 24;
    const gap = compact ? 4 : 6;
    const maxVisible = Math.min(history.length, compact ? 4 : 8);
    const items = history.slice(0, maxVisible);
    const startX = width - (compact ? 10 : 16) - pillW;

    items.forEach((mult, idx) => {
      const pill = new Container();
      const color = getBucketColor(mult);
      const bg = new Graphics();
      bg.roundRect(0, 0, pillW, pillH, 6).fill({ color, alpha: 0.9 });
      const txt = new Text({
        text: formatMultiplier(mult, compact),
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: compact ? 8.5 : 10,
          fontWeight: "800",
          fill: mult >= 1 ? 0x0b0f19 : CASINO_THEME.textPrimary,
        }),
      });
      txt.anchor.set(0.5);
      if (txt.width > pillW - 4) {
        txt.scale.set((pillW - 4) / txt.width);
      }
      txt.position.set(pillW / 2, pillH / 2);
      pill.addChild(bg, txt);
      pill.position.set(startX, (compact ? 10 : 16) + idx * (pillH + gap));
      historyLayer.addChild(pill);
    });
  };

  const spawnPegFlash = (x: number, y: number) => {
    const g = new Graphics();
    g.circle(0, 0, 9).stroke({ color: CASINO_THEME.cyan, width: 2 });
    g.position.set(x, y);
    flashLayer.addChild(g);
    pegFlashes.push({ graphic: g, lifeMs: 0, maxLifeMs: 220 });
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;
    glow.position.set(w / 2, h * 0.45);
    renderBoard();
    renderHistory();
  };

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: CASINO_THEME.bgCanvas,
    signal: options.signal,
    onResize: layout,
    onTick: (deltaMs) => {
      // Update peg impact flashes
      for (let i = pegFlashes.length - 1; i >= 0; i--) {
        const f = pegFlashes[i]!;
        f.lifeMs += deltaMs;
        if (f.lifeMs >= f.maxLifeMs) {
          flashLayer.removeChild(f.graphic);
          f.graphic.destroy();
          pegFlashes.splice(i, 1);
          continue;
        }
        const p = f.lifeMs / f.maxLifeMs;
        f.graphic.scale.set(0.6 + p * 1.1);
        f.graphic.alpha = 1 - p;
      }

      // Update bucket landing spring animations
      const { bottomY } = getBoardMetrics(config.rows);
      for (let i = 0; i < bucketBounceTimers.length; i++) {
        const remaining = bucketBounceTimers[i]!;
        if (remaining > 0) {
          const next = Math.max(0, remaining - deltaMs);
          bucketBounceTimers[i] = next;
          const p = 1 - next / 220;
          const offset = Math.sin(p * Math.PI) * 7;
          const bucket = bucketContainers[i];
          if (bucket) {
            bucket.y = bottomY + 18 + offset;
          }
        }
      }

      // Update active falling balls
      for (let i = activeBalls.length - 1; i >= 0; i--) {
        const ball = activeBalls[i]!;
        ball.segmentElapsedMs += deltaMs;

        while (ball.segmentElapsedMs >= ball.segmentDurationMs) {
          ball.segmentElapsedMs -= ball.segmentDurationMs;
          ball.segmentIndex += 1;

          const landedNode = ball.waypoints[ball.segmentIndex];
          if (landedNode && ball.segmentIndex < ball.waypoints.length - 1) {
            spawnPegFlash(landedNode.x, landedNode.y);
            stage.sound.tick(0.95 + (ball.segmentIndex / ball.outcome.rows) * 0.45);
          }

          if (ball.segmentIndex >= ball.waypoints.length - 1) {
            // Reached final bucket!
            const finalPos = ball.waypoints[ball.waypoints.length - 1]!;
            ballsLayer.removeChild(ball.graphic);
            ball.graphic.destroy();
            activeBalls.splice(i, 1);

            if (ball.outcome.rows === config.rows) {
              bucketBounceTimers[ball.outcome.bucketIndex] = 220;
            }

            const mult = ball.outcome.multiplier;
            history.unshift(mult);
            if (history.length > 8) history.pop();
            renderHistory();

            if (mult >= 5) {
              stage.sound.bigWin();
              stage.particles.coinShower(width, height, 28);
            } else if (mult >= 1) {
              stage.sound.win();
            } else {
              stage.sound.click();
            }

            stage.particles.burst({
              x: finalPos.x,
              y: finalPos.y,
              count: mult >= 3 ? 24 : 10,
              shape: "diamond",
              colors: [getBucketColor(mult), 0xffffff, CASINO_THEME.goldBright],
            });

            ball.resolve();
            break;
          }
        }

        // Interpolate parabolic hop between waypoints
        if (ball.segmentIndex < ball.waypoints.length - 1) {
          const from = ball.waypoints[ball.segmentIndex]!;
          const to = ball.waypoints[ball.segmentIndex + 1]!;
          const t = Math.min(1, ball.segmentElapsedMs / ball.segmentDurationMs);
          const x = from.x + (to.x - from.x) * t;
          // Parabolic vertical arc simulating gravity bounce off peg
          const arcLift = Math.sin(t * Math.PI) * 11;
          const y = from.y + (to.y - from.y) * (t * t * 0.65 + t * 0.35) - arcLift;
          ball.graphic.position.set(x, y);
        }
      }
    },
  });

  stage.root.addChild(root);
  layout(stage.width, stage.height);

  return {
    setConfig(nextConfig: PlinkoConfig): void {
      if (nextConfig.rows !== config.rows || nextConfig.risk !== config.risk) {
        config = nextConfig;
        renderBoard();
      }
    },

    dropBall(outcome: PlinkoOutcome): Promise<void> {
      if (outcome.rows !== config.rows || outcome.risk !== config.risk) {
        config = { rows: outcome.rows, risk: outcome.risk };
        renderBoard();
      }

      stage.sound.bet();
      const { pegRadius, rowSpacing } = getBoardMetrics(outcome.rows);
      const ballRadius = Math.max(4.5, pegRadius * 1.45);

      const g = new Graphics();
      g.circle(0, 0, ballRadius)
        .fill(CASINO_THEME.goldBright)
        .stroke({ color: 0xffffff, width: 1.5 });
      ballsLayer.addChild(g);

      // Build exact deterministic peg-to-peg waypoints matching outcome.path
      const waypoints: Array<{ x: number; y: number; row: number; col: number }> = [];
      let col = 1; // Row 0 has 3 pegs (0, 1, 2) -> center peg is col 1
      const firstPeg = getPegPos(outcome.rows, 0, col);
      waypoints.push({ x: firstPeg.x, y: firstPeg.y - rowSpacing * 0.8, row: -1, col });
      waypoints.push({ x: firstPeg.x, y: firstPeg.y - ballRadius, row: 0, col });

      for (let r = 0; r < outcome.rows; r++) {
        const step = outcome.path[r]!;
        col += step;
        if (r + 1 < outcome.rows) {
          const nextPeg = getPegPos(outcome.rows, r + 1, col);
          // Slight natural horizontal jitter that still clears peg cleanly
          const jitter = (step === 1 ? 1 : -1) * 1.5;
          waypoints.push({
            x: nextPeg.x + jitter,
            y: nextPeg.y - ballRadius,
            row: r + 1,
            col,
          });
        }
      }

      const finalBucket = getBucketPos(outcome.rows, outcome.bucketIndex);
      waypoints.push({
        x: finalBucket.x,
        y: finalBucket.y,
        row: outcome.rows,
        col: outcome.bucketIndex,
      });

      const start = waypoints[0]!;
      g.position.set(start.x, start.y);

      const segmentDurationMs = Math.max(85, Math.round(1350 / (outcome.rows + 2)));

      return new Promise<void>((resolve) => {
        activeBalls.push({
          graphic: g,
          outcome,
          waypoints,
          segmentIndex: 0,
          segmentElapsedMs: 0,
          segmentDurationMs,
          resolve,
        });
      });
    },

    setMuted(muted: boolean): void {
      stage.sound.setMuted(muted);
    },

    destroy(): void {
      for (const b of activeBalls) {
        b.resolve();
      }
      activeBalls.length = 0;
      stage.destroy();
    },
  };
}

import { CASINO_THEME, PixiStage, drawRadialGlow } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { type CrashOutcome, elapsedMsForMultiplier, multiplierAtElapsedMs } from "./logic.js";

export interface CrashRendererHandle {
  setTargetMultiplier(target: number): void;
  playFlight(outcome: CrashOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

export async function mountCrashRenderer(options: {
  container: HTMLElement;
  initialTarget: number;
  signal?: AbortSignal;
}): Promise<CrashRendererHandle> {
  let width = 800;
  let height = 480;
  let targetMultiplier = options.initialTarget;

  // Live animation state
  let phase: "idle" | "flying" | "crashed" = "idle";
  let currentMultiplier = 1.0;
  let currentElapsedMs = 0;
  let activeOutcome: CrashOutcome | null = null;
  let cashedOutTriggered = false;
  let resolveFlight: (() => void) | null = null;
  let flameTimer = 0;
  let flightSpeed = 1;
  const history: number[] = [];

  const root = new Container();
  const glow = drawRadialGlow(230, CASINO_THEME.gold, 0.16);
  const graphAxes = new Graphics();
  const targetLine = new Graphics();
  const curveFill = new Graphics();
  const curveStroke = new Graphics();
  const rocket = new Container();
  const historyLayer = new Container();
  const yLabelsLayer = new Container();

  // Procedural glowing rocket pointing right (+X)
  const rocketGfx = new Graphics();
  rocketGfx
    .poly([18, 0, -10, -9, -5, 0, -10, 9])
    .fill(CASINO_THEME.goldBright)
    .stroke({ color: 0xffffff, width: 1.5 });
  rocketGfx.circle(2, 0, 3).fill(CASINO_THEME.cyan);
  rocket.addChild(rocketGfx);
  rocket.visible = false;

  const multiplierText = new Text({
    text: "1.00x",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 66,
      fontWeight: "800",
      fill: CASINO_THEME.textPrimary,
    }),
  });
  multiplierText.anchor.set(0.5);

  const bannerText = new Text({
    text: "SET TARGET & LAUNCH",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 13,
      fontWeight: "700",
      letterSpacing: 2,
      fill: CASINO_THEME.textSecondary,
    }),
  });
  bannerText.anchor.set(0.5);

  const targetBadge = new Text({
    text: `TARGET ${targetMultiplier.toFixed(2)}x`,
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 11,
      fontWeight: "700",
      fill: CASINO_THEME.goldBright,
    }),
  });

  root.addChild(
    glow,
    graphAxes,
    yLabelsLayer,
    curveFill,
    curveStroke,
    targetLine,
    targetBadge,
    rocket,
    historyLayer,
    multiplierText,
    bannerText,
  );

  const getChartRect = () => {
    const padLeft = 64;
    const padRight = 32;
    const padTop = 68;
    const padBottom = 46;
    return {
      x: padLeft,
      y: padTop,
      w: Math.max(200, width - padLeft - padRight),
      h: Math.max(140, height - padTop - padBottom),
    };
  };

  const renderHistory = () => {
    for (const c of historyLayer.removeChildren()) c.destroy();
    const pillW = 64;
    const gap = 8;
    const maxVisible = Math.min(
      history.length,
      Math.max(4, Math.floor((width - 60) / (pillW + gap))),
    );
    const items = history.slice(0, maxVisible);
    const totalW = items.length * pillW + Math.max(0, items.length - 1) * gap;
    const startX = width / 2 - totalW / 2;

    items.forEach((cp, idx) => {
      const pill = new Container();
      const color =
        cp >= 10 ? CASINO_THEME.gold : cp >= 2 ? CASINO_THEME.emerald : CASINO_THEME.ruby;
      const bg = new Graphics();
      bg.roundRect(0, 0, pillW, 26, 13)
        .fill({ color, alpha: 0.16 })
        .stroke({ color, width: 1.2, alpha: 0.7 });
      const txt = new Text({
        text: `${cp.toFixed(2)}x`,
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: 11,
          fontWeight: "700",
          fill:
            cp >= 10
              ? CASINO_THEME.goldBright
              : cp >= 2
                ? CASINO_THEME.emeraldBright
                : CASINO_THEME.rubyBright,
        }),
      });
      txt.anchor.set(0.5);
      txt.position.set(pillW / 2, 13);
      pill.addChild(bg, txt);
      pill.position.set(startX + idx * (pillW + gap), 18);
      historyLayer.addChild(pill);
    });
  };

  const renderChart = () => {
    const rect = getChartRect();
    const maxMult = Math.max(
      2.0,
      currentMultiplier * 1.25,
      Math.min(targetMultiplier * 1.2, currentMultiplier * 1.8 + 1.2),
    );
    const maxTimeMs = Math.max(4500, currentElapsedMs * 1.15);

    const toX = (ms: number) => rect.x + Math.min(1, ms / maxTimeMs) * rect.w;
    const toY = (m: number) =>
      rect.y + rect.h - ((Math.max(1, m) - 1) / Math.max(0.5, maxMult - 1)) * rect.h;

    // Axes & horizontal grid
    graphAxes.clear();
    for (const c of yLabelsLayer.removeChildren()) c.destroy();
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const ratio = i / steps;
      const mVal = 1 + (maxMult - 1) * ratio;
      const y = rect.y + rect.h - ratio * rect.h;
      graphAxes.moveTo(rect.x, y).lineTo(rect.x + rect.w, y);

      const lbl = new Text({
        text: `${mVal.toFixed(1)}x`,
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: 11,
          fill: CASINO_THEME.textMuted,
        }),
      });
      lbl.anchor.set(1, 0.5);
      lbl.position.set(rect.x - 10, y);
      yLabelsLayer.addChild(lbl);
    }
    graphAxes.stroke({ color: 0x1e293b, width: 1 });
    graphAxes
      .moveTo(rect.x, rect.y)
      .lineTo(rect.x, rect.y + rect.h)
      .lineTo(rect.x + rect.w, rect.y + rect.h)
      .stroke({ color: CASINO_THEME.borderSubtle, width: 2 });

    // Target line
    targetLine.clear();
    if (targetMultiplier <= maxMult) {
      const ty = toY(targetMultiplier);
      for (let dx = 0; dx < rect.w; dx += 14) {
        targetLine.moveTo(rect.x + dx, ty).lineTo(rect.x + Math.min(rect.w, dx + 8), ty);
      }
      targetLine.stroke({
        color: cashedOutTriggered ? CASINO_THEME.emeraldBright : CASINO_THEME.gold,
        width: 1.5,
        alpha: 0.7,
      });
      targetBadge.visible = true;
      targetBadge.text = `AUTO ${targetMultiplier.toFixed(2)}x`;
      targetBadge.style.fill = cashedOutTriggered
        ? CASINO_THEME.emeraldBright
        : CASINO_THEME.goldBright;
      targetBadge.position.set(rect.x + rect.w - targetBadge.width - 4, ty - 16);
    } else {
      targetBadge.visible = false;
    }

    // Exponential curve
    curveFill.clear();
    curveStroke.clear();
    if (currentElapsedMs > 0) {
      const sampleCount = 48;
      const accent =
        phase === "crashed"
          ? CASINO_THEME.ruby
          : cashedOutTriggered
            ? CASINO_THEME.emeraldBright
            : CASINO_THEME.goldBright;

      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= sampleCount; i++) {
        const ms = (currentElapsedMs * i) / sampleCount;
        const m = Math.min(currentMultiplier, multiplierAtElapsedMs(ms));
        pts.push({ x: toX(ms), y: toY(m) });
      }

      const first = pts[0]!;
      const last = pts[pts.length - 1]!;
      const prev = pts[Math.max(0, pts.length - 2)]!;

      curveFill.moveTo(first.x, rect.y + rect.h);
      for (const pt of pts) {
        curveFill.lineTo(pt.x, pt.y);
      }
      curveFill
        .lineTo(last.x, rect.y + rect.h)
        .closePath()
        .fill({ color: accent, alpha: 0.14 });

      curveStroke.moveTo(first.x, first.y);
      for (let i = 1; i < pts.length; i++) {
        curveStroke.lineTo(pts[i]!.x, pts[i]!.y);
      }
      curveStroke.stroke({ color: accent, width: 3.5 });

      if (phase === "flying") {
        rocket.visible = true;
        rocket.position.set(last.x, last.y);
        rocket.rotation = Math.atan2(last.y - prev.y, Math.max(1, last.x - prev.x));
      } else {
        rocket.visible = false;
      }
    } else {
      rocket.visible = false;
    }
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;
    glow.position.set(w / 2, h * 0.48);
    multiplierText.position.set(w / 2, h * 0.42);
    bannerText.position.set(w / 2, h * 0.56);
    renderChart();
    renderHistory();
  };

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: CASINO_THEME.bgCanvas,
    signal: options.signal,
    onResize: layout,
    onTick: (deltaMs) => {
      if (phase !== "flying" || !activeOutcome) return;

      const outcome = activeOutcome;
      // Speed up gently if the player already cashed out and the crash point is high
      if (cashedOutTriggered && outcome.crashPoint > targetMultiplier * 1.6) {
        flightSpeed = Math.min(8, flightSpeed + deltaMs * 0.004);
      }

      currentElapsedMs += deltaMs * flightSpeed;
      const computedMult = multiplierAtElapsedMs(currentElapsedMs);

      // Check auto-cashout trigger
      if (!cashedOutTriggered && outcome.won && computedMult >= outcome.targetMultiplier) {
        cashedOutTriggered = true;
        bannerText.text = `CASHED OUT @ ${outcome.targetMultiplier.toFixed(2)}x!`;
        bannerText.style.fill = CASINO_THEME.emeraldBright;
        if (outcome.targetMultiplier >= 5) {
          stage.sound.bigWin();
          stage.particles.coinShower(width, height, 30);
        } else {
          stage.sound.win();
        }
        stage.particles.burst({
          x: rocket.x,
          y: rocket.y,
          count: 22,
          shape: "diamond",
          colors: [CASINO_THEME.emeraldBright, CASINO_THEME.goldBright, 0xffffff],
        });
      }

      // Check crash trigger
      if (computedMult >= outcome.crashPoint) {
        currentMultiplier = outcome.crashPoint;
        currentElapsedMs = elapsedMsForMultiplier(outcome.crashPoint);
        phase = "crashed";
        multiplierText.text = `${outcome.crashPoint.toFixed(2)}x`;
        multiplierText.style.fill = outcome.won
          ? CASINO_THEME.emeraldBright
          : CASINO_THEME.rubyBright;
        bannerText.text = outcome.won
          ? `WON @ ${outcome.targetMultiplier.toFixed(2)}x  •  CRASHED @ ${outcome.crashPoint.toFixed(2)}x`
          : `CRASHED @ ${outcome.crashPoint.toFixed(2)}x`;
        bannerText.style.fill = outcome.won ? CASINO_THEME.emeraldBright : CASINO_THEME.rubyBright;

        renderChart();
        stage.sound.boom();
        stage.particles.burst({
          x: rocket.x || width / 2,
          y: rocket.y || height / 2,
          count: 34,
          speedMin: 120,
          speedMax: 380,
          colors: [CASINO_THEME.ruby, CASINO_THEME.gold, 0xf97316],
        });

        history.unshift(outcome.crashPoint);
        if (history.length > 12) history.pop();
        renderHistory();

        const done = resolveFlight;
        resolveFlight = null;
        done?.();
        return;
      }

      currentMultiplier = computedMult;
      multiplierText.text = `${currentMultiplier.toFixed(2)}x`;
      multiplierText.style.fill = cashedOutTriggered
        ? CASINO_THEME.emeraldBright
        : CASINO_THEME.textPrimary;
      renderChart();

      // Rocket exhaust sparks
      flameTimer += deltaMs;
      if (flameTimer >= 60 && rocket.visible) {
        flameTimer = 0;
        stage.particles.burst({
          x: rocket.x,
          y: rocket.y,
          count: 2,
          speedMin: 30,
          speedMax: 90,
          gravity: 100,
          sizeMin: 2,
          sizeMax: 4,
          lifeMs: 260,
          colors: [CASINO_THEME.goldBright, 0xf97316, CASINO_THEME.cyan],
        });
      }
    },
  });

  stage.root.addChild(root);
  layout(stage.width, stage.height);

  return {
    setTargetMultiplier(nextTarget: number): void {
      targetMultiplier = nextTarget;
      renderChart();
    },

    playFlight(outcome: CrashOutcome): Promise<void> {
      if (resolveFlight) {
        resolveFlight();
        resolveFlight = null;
      }

      targetMultiplier = outcome.targetMultiplier;
      activeOutcome = outcome;
      cashedOutTriggered = false;
      currentMultiplier = 1.0;
      currentElapsedMs = 0;
      flightSpeed = 1;
      phase = "flying";

      stage.sound.bet();
      multiplierText.text = "1.00x";
      multiplierText.style.fill = CASINO_THEME.textPrimary;
      bannerText.text = `FLYING TO ${outcome.targetMultiplier.toFixed(2)}x...`;
      bannerText.style.fill = CASINO_THEME.goldBright;

      // Instant crash at 1.00x
      if (outcome.crashPoint <= 1.0) {
        phase = "crashed";
        multiplierText.text = "1.00x";
        multiplierText.style.fill = CASINO_THEME.rubyBright;
        bannerText.text = "INSTANT CRASH @ 1.00x!";
        bannerText.style.fill = CASINO_THEME.rubyBright;
        stage.sound.boom();
        history.unshift(1.0);
        if (history.length > 12) history.pop();
        renderHistory();
        renderChart();
        return Promise.resolve();
      }

      return new Promise<void>((resolve) => {
        resolveFlight = resolve;
      });
    },

    setMuted(muted: boolean): void {
      stage.sound.setMuted(muted);
    },

    destroy(): void {
      resolveFlight?.();
      resolveFlight = null;
      stage.destroy();
    },
  };
}

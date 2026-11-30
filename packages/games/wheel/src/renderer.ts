import { CASINO_THEME, Easing, PixiStage, drawRadialGlow } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { type WheelConfig, type WheelOutcome, getWheelLayout } from "./logic.js";

export interface WheelRendererHandle {
  setConfig(config: WheelConfig): void;
  spin(outcome: WheelOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

const TWO_PI = Math.PI * 2;

function getSegmentColor(multiplier: number): number {
  if (multiplier === 0) return 0x1e293b;
  if (multiplier >= 9) return CASINO_THEME.gold;
  if (multiplier >= 3) return CASINO_THEME.violet;
  if (multiplier >= 2) return CASINO_THEME.cyan;
  if (multiplier >= 1.5) return CASINO_THEME.emerald;
  return 0x3b82f6;
}

export async function mountWheelRenderer(options: {
  container: HTMLElement;
  initialConfig: WheelConfig;
  signal?: AbortSignal;
}): Promise<WheelRendererHandle> {
  let config: WheelConfig = options.initialConfig;
  let width = 800;
  let height = 460;
  let wheelRadius = 170;
  let currentRotation = 0;
  let flapperVelocity = 0;
  let flapperAngle = 0;
  const history: number[] = [];

  const root = new Container();
  const glow = drawRadialGlow(230, CASINO_THEME.violet, 0.18);
  const wheelContainer = new Container();
  const wheelGraphic = new Graphics();
  const wheelLabels = new Container();
  const rimOverlay = new Graphics();
  const hubContainer = new Container();
  const hubGraphic = new Graphics();
  const pointerContainer = new Container();
  const pointerGraphic = new Graphics();
  const legendLayer = new Container();
  const historyLayer = new Container();

  wheelContainer.addChild(wheelGraphic, wheelLabels);

  const centerMultText = new Text({
    text: "SPIN",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 28,
      fontWeight: "800",
      fill: CASINO_THEME.textPrimary,
    }),
  });
  centerMultText.anchor.set(0.5);

  const centerSubText = new Text({
    text: "READY",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 1.5,
      fill: CASINO_THEME.textSecondary,
    }),
  });
  centerSubText.anchor.set(0.5);
  hubContainer.addChild(hubGraphic, centerMultText, centerSubText);

  // Top pointer flapper pivoting around (0, 0)
  pointerGraphic
    .poly([-12, -8, 12, -8, 0, 26])
    .fill(CASINO_THEME.goldBright)
    .stroke({ color: 0x0b0f19, width: 2 });
  pointerGraphic.circle(0, -4, 5).fill(0xffffff);
  pointerContainer.addChild(pointerGraphic);

  root.addChild(
    glow,
    wheelContainer,
    rimOverlay,
    hubContainer,
    pointerContainer,
    legendLayer,
    historyLayer,
  );

  const renderLegend = (layoutArr: readonly number[]) => {
    for (const c of legendLayer.removeChildren()) c.destroy();
    const unique = Array.from(new Set(layoutArr)).sort((a, b) => a - b);
    const pillW = 62;
    const gap = 8;
    const totalW = unique.length * pillW + Math.max(0, unique.length - 1) * gap;
    const startX = width / 2 - totalW / 2;
    const y = height - 34;

    unique.forEach((mult, idx) => {
      const pill = new Container();
      const color = getSegmentColor(mult);
      const bg = new Graphics();
      bg.roundRect(0, 0, pillW, 24, 8).fill(CASINO_THEME.bgPanel).stroke({ color, width: 1.5 });
      const dot = new Graphics();
      dot.circle(12, 12, 4).fill(color);
      const txt = new Text({
        text: `${mult}x`,
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: 11,
          fontWeight: "700",
          fill: CASINO_THEME.textPrimary,
        }),
      });
      txt.anchor.set(0.5);
      txt.position.set(38, 12);
      pill.addChild(bg, dot, txt);
      pill.position.set(startX + idx * (pillW + gap), y);
      legendLayer.addChild(pill);
    });
  };

  const renderHistory = () => {
    for (const c of historyLayer.removeChildren()) c.destroy();
    const pillW = 56;
    const gap = 6;
    const items = history.slice(0, 7);
    const startX = width - 16 - pillW;

    items.forEach((mult, idx) => {
      const pill = new Container();
      const color = getSegmentColor(mult);
      const bg = new Graphics();
      bg.roundRect(0, 0, pillW, 24, 8)
        .fill({ color, alpha: mult > 0 ? 0.9 : 0.65 })
        .stroke({ color: 0xffffff, width: 1, alpha: 0.15 });
      const txt = new Text({
        text: `${mult}x`,
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: 10,
          fontWeight: "800",
          fill: mult >= 1.5 ? 0x0b0f19 : CASINO_THEME.textPrimary,
        }),
      });
      txt.anchor.set(0.5);
      txt.position.set(pillW / 2, 12);
      pill.addChild(bg, txt);
      pill.position.set(startX, 16 + idx * (24 + gap));
      historyLayer.addChild(pill);
    });
  };

  const renderWheel = () => {
    const layoutArr = getWheelLayout(config.segments, config.risk);
    const sliceAngle = TWO_PI / config.segments;
    const outerR = wheelRadius;
    const innerR = wheelRadius * 0.42;

    wheelGraphic.clear();
    for (const c of wheelLabels.removeChildren()) c.destroy();

    // Draw segments starting from -PI/2 clockwise
    for (let i = 0; i < config.segments; i++) {
      const mult = layoutArr[i]!;
      const startA = i * sliceAngle - Math.PI / 2;
      const endA = startA + sliceAngle;
      const color = getSegmentColor(mult);

      wheelGraphic
        .moveTo(Math.cos(startA) * innerR, Math.sin(startA) * innerR)
        .lineTo(Math.cos(startA) * outerR, Math.sin(startA) * outerR)
        .arc(0, 0, outerR, startA, endA)
        .lineTo(Math.cos(endA) * innerR, Math.sin(endA) * innerR)
        .arc(0, 0, innerR, endA, startA, true)
        .closePath()
        .fill(color)
        .stroke({ color: 0x0b0f19, width: config.segments >= 40 ? 1 : 2 });

      // Rim peg stud at boundary
      wheelGraphic
        .circle(Math.cos(startA) * (outerR - 6), Math.sin(startA) * (outerR - 6), 2.8)
        .fill(0xf8fafc);

      // Show wedge multiplier text when segments <= 30 or on jackpot wedge
      if (config.segments <= 30 || mult >= 9) {
        const midA = startA + sliceAngle / 2;
        const labelR = innerR + (outerR - innerR) * 0.56;
        const t = new Text({
          text: `${mult}x`,
          style: new TextStyle({
            fontFamily: CASINO_THEME.fontMono,
            fontSize: config.segments <= 10 ? 14 : config.segments <= 20 ? 11 : 9,
            fontWeight: "800",
            fill: mult >= 1.5 ? 0x0b0f19 : CASINO_THEME.textSecondary,
          }),
        });
        t.anchor.set(0.5);
        t.position.set(Math.cos(midA) * labelR, Math.sin(midA) * labelR);
        t.rotation = midA + Math.PI / 2;
        wheelLabels.addChild(t);
      }
    }

    // Outer metallic ring
    rimOverlay.clear();
    rimOverlay.circle(0, 0, outerR + 5).stroke({ color: CASINO_THEME.borderSubtle, width: 8 });
    rimOverlay
      .circle(0, 0, outerR + 9)
      .stroke({ color: CASINO_THEME.gold, width: 1.5, alpha: 0.45 });

    // Center hub
    hubGraphic.clear();
    hubGraphic
      .circle(0, 0, innerR + 2)
      .fill(CASINO_THEME.bgDeep)
      .stroke({ color: CASINO_THEME.borderSubtle, width: 3 });

    centerMultText.position.set(0, -6);
    centerSubText.position.set(0, 20);

    renderLegend(layoutArr);
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;
    wheelRadius = Math.max(100, Math.min(w * 0.34, (h - 90) * 0.48));
    const cx = w / 2;
    const cy = h / 2 - 12;

    glow.position.set(cx, cy);
    wheelContainer.position.set(cx, cy);
    rimOverlay.position.set(cx, cy);
    hubContainer.position.set(cx, cy);
    pointerContainer.position.set(cx, cy - wheelRadius - 10);

    renderWheel();
    renderHistory();
  };

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: CASINO_THEME.bgCanvas,
    signal: options.signal,
    onResize: layout,
    onTick: (deltaMs) => {
      // Spring damper for top flapper pointer
      const dt = Math.min(0.05, deltaMs / 1000);
      flapperVelocity += -flapperAngle * 220 * dt;
      flapperVelocity *= 0.82;
      flapperAngle += flapperVelocity * dt;
      pointerContainer.rotation = flapperAngle;
    },
  });

  stage.root.addChild(root);
  layout(stage.width, stage.height);

  return {
    setConfig(nextConfig: WheelConfig): void {
      if (nextConfig.segments !== config.segments || nextConfig.risk !== config.risk) {
        config = nextConfig;
        currentRotation = 0;
        wheelContainer.rotation = 0;
        centerMultText.text = "SPIN";
        centerMultText.style.fill = CASINO_THEME.textPrimary;
        centerSubText.text = `${config.segments} SEGMENTS`;
        centerSubText.style.fill = CASINO_THEME.textSecondary;
        renderWheel();
      }
    },

    async spin(outcome: WheelOutcome): Promise<void> {
      if (outcome.segments !== config.segments || outcome.risk !== config.risk) {
        config = { segments: outcome.segments, risk: outcome.risk };
        renderWheel();
      }

      stage.sound.bet();
      centerMultText.text = "...";
      centerMultText.style.fill = CASINO_THEME.goldBright;
      centerSubText.text = "SPINNING";
      centerSubText.style.fill = CASINO_THEME.textSecondary;

      const sliceAngle = TWO_PI / outcome.segments;
      // Keep visual landing well within the winning wedge (±28% of wedge width)
      const safeJitter = (Math.random() - 0.5) * sliceAngle * 0.56;
      const targetMod =
        (((-(outcome.segmentIndex + 0.5) * sliceAngle + safeJitter) % TWO_PI) + TWO_PI) % TWO_PI;
      const startRotation = currentRotation;
      const startMod = ((startRotation % TWO_PI) + TWO_PI) % TWO_PI;
      const deltaMod = (targetMod - startMod + TWO_PI) % TWO_PI;
      const fullTurns = 5;
      const endRotation = startRotation + fullTurns * TWO_PI + deltaMod;

      let lastTickIndex = Math.floor(startRotation / sliceAngle);

      await stage.tweens.animate({
        durationMs: 3200,
        easing: Easing.easeOutQuint,
        onUpdate: (p) => {
          currentRotation = startRotation + (endRotation - startRotation) * p;
          wheelContainer.rotation = currentRotation;

          const tickIndex = Math.floor(currentRotation / sliceAngle);
          if (tickIndex !== lastTickIndex) {
            lastTickIndex = tickIndex;
            flapperAngle = -0.42;
            flapperVelocity = -2.5;
            stage.sound.tick(0.9 + (1 - p) * 0.35);
          }
        },
      });

      currentRotation = endRotation;
      wheelContainer.rotation = currentRotation;

      centerMultText.text = `${outcome.multiplier}x`;
      centerMultText.style.fill = outcome.won
        ? CASINO_THEME.emeraldBright
        : CASINO_THEME.rubyBright;
      centerSubText.text = outcome.won ? "WINNER!" : "TRY AGAIN";
      centerSubText.style.fill = outcome.won ? CASINO_THEME.emeraldBright : CASINO_THEME.rubyBright;

      history.unshift(outcome.multiplier);
      if (history.length > 7) history.pop();
      renderHistory();

      if (outcome.won) {
        if (outcome.multiplier >= 3) {
          stage.sound.bigWin();
          stage.particles.coinShower(width, height, 36);
        } else {
          stage.sound.win();
        }
        stage.particles.burst({
          x: width / 2,
          y: height / 2 - wheelRadius,
          count: 26,
          shape: "diamond",
          colors: [getSegmentColor(outcome.multiplier), CASINO_THEME.goldBright, 0xffffff],
        });
      } else {
        stage.sound.lose();
      }
    },

    setMuted(muted: boolean): void {
      stage.sound.setMuted(muted);
    },

    destroy(): void {
      stage.destroy();
    },
  };
}

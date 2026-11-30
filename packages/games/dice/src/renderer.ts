import { CASINO_THEME, Easing, PixiStage, drawRadialGlow, drawRoundedPanel } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  type DiceConfig,
  type DiceOutcome,
  calculateDiceMultiplier,
  calculateDiceWinChance,
} from "./logic.js";

export interface DiceRendererHandle {
  setConfig(config: DiceConfig): void;
  playRoll(outcome: DiceOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

export async function mountDiceRenderer(options: {
  container: HTMLElement;
  initialConfig: DiceConfig;
  signal?: AbortSignal;
}): Promise<DiceRendererHandle> {
  let config: DiceConfig = options.initialConfig;
  let currentRoll = 50;
  let hasRolled = false;
  let lastWon = true;
  let width = 800;
  let height = 480;
  const history: Array<{ roll: number; won: boolean }> = [];

  const root = new Container();
  const bgGrid = new Graphics();
  const glow = drawRadialGlow(220, CASINO_THEME.emerald, 0.18);
  const trackBg = new Graphics();
  const trackZones = new Graphics();
  const targetMarker = new Graphics();
  const historyLayer = new Container();
  const tickLabelsLayer = new Container();

  const rollValueText = new Text({
    text: "50.00",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 64,
      fontWeight: "800",
      fill: CASINO_THEME.textPrimary,
    }),
  });
  rollValueText.anchor.set(0.5);

  const statusText = new Text({
    text: "READY TO ROLL",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 13,
      fontWeight: "700",
      letterSpacing: 2,
      fill: CASINO_THEME.textSecondary,
    }),
  });
  statusText.anchor.set(0.5);

  const statsPanel = new Container();
  const statsBg = new Graphics();
  const statsText = new Text({
    text: "",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 13,
      fontWeight: "600",
      fill: CASINO_THEME.textSecondary,
    }),
  });
  statsText.anchor.set(0.5);
  statsPanel.addChild(statsBg, statsText);

  // Sliding result diamond marker
  const resultPin = new Container();
  const pinCard = drawRoundedPanel({
    width: 72,
    height: 36,
    radius: 10,
    fill: CASINO_THEME.bgPanel,
    stroke: CASINO_THEME.emerald,
    strokeWidth: 2,
  });
  pinCard.pivot.set(36, 18);
  const pinPointer = new Graphics();
  pinPointer.poly([-8, 18, 8, 18, 0, 28]).fill(CASINO_THEME.emerald);
  const pinLabel = new Text({
    text: "50.00",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 14,
      fontWeight: "800",
      fill: CASINO_THEME.textPrimary,
    }),
  });
  pinLabel.anchor.set(0.5);
  resultPin.addChild(pinCard, pinPointer, pinLabel);

  const tickTexts: Text[] = [];
  for (const val of [0, 25, 50, 75, 100]) {
    const t = new Text({
      text: `${val}`,
      style: new TextStyle({
        fontFamily: CASINO_THEME.fontMono,
        fontSize: 12,
        fontWeight: "600",
        fill: CASINO_THEME.textMuted,
      }),
    });
    t.anchor.set(0.5);
    tickTexts.push(t);
    tickLabelsLayer.addChild(t);
  }

  root.addChild(
    bgGrid,
    glow,
    historyLayer,
    rollValueText,
    statusText,
    trackBg,
    trackZones,
    targetMarker,
    tickLabelsLayer,
    resultPin,
    statsPanel,
  );

  const getTrackMetrics = () => {
    const margin = Math.max(44, Math.min(88, width * 0.1));
    const trackW = Math.max(220, width - margin * 2);
    const trackX = (width - trackW) / 2;
    const trackY = height * 0.62;
    return { trackX, trackY, trackW, trackH: 20 };
  };

  const renderTrack = () => {
    const { trackX, trackY, trackW, trackH } = getTrackMetrics();
    const splitX = trackX + (config.target / 100) * trackW;

    trackBg.clear();
    trackBg
      .roundRect(trackX - 10, trackY - 10, trackW + 20, trackH + 20, 20)
      .fill(CASINO_THEME.bgPanel)
      .stroke({ color: CASINO_THEME.borderSubtle, width: 1.5 });

    trackZones.clear();
    const leftColor = config.direction === "under" ? CASINO_THEME.emerald : CASINO_THEME.ruby;
    const rightColor = config.direction === "over" ? CASINO_THEME.emerald : CASINO_THEME.ruby;

    const leftW = Math.max(4, splitX - trackX);
    const rightW = Math.max(4, trackX + trackW - splitX);
    trackZones.roundRect(trackX, trackY, leftW, trackH, 10).fill(leftColor);
    trackZones.roundRect(splitX, trackY, rightW, trackH, 10).fill(rightColor);

    // Target handle line
    targetMarker.clear();
    targetMarker
      .roundRect(splitX - 3, trackY - 12, 6, trackH + 24, 3)
      .fill(0xffffff)
      .stroke({ color: CASINO_THEME.bgDeep, width: 1.5 });

    tickTexts.forEach((t, idx) => {
      const pct = idx * 0.25;
      t.position.set(trackX + pct * trackW, trackY + trackH + 24);
    });

    const mult = calculateDiceMultiplier(config.target, config.direction);
    const chance = (calculateDiceWinChance(config.target, config.direction) * 100).toFixed(2);
    const dirLabel = config.direction === "over" ? "ROLL OVER" : "ROLL UNDER";
    statsText.text = `${dirLabel} ${config.target.toFixed(2)}   •   WIN CHANCE ${chance}%   •   MULTIPLIER ${mult.toFixed(4)}x`;

    const panelW = Math.min(width - 40, Math.max(440, statsText.width + 44));
    statsBg.clear();
    statsBg
      .roundRect(-panelW / 2, -20, panelW, 40, 12)
      .fill(CASINO_THEME.bgPanel)
      .stroke({ color: CASINO_THEME.borderSubtle, width: 1 });
    statsPanel.position.set(width / 2, height * 0.85);
  };

  const renderPin = (rollValue: number, accent: number) => {
    const { trackX, trackY, trackW } = getTrackMetrics();
    const pinX = trackX + (Math.max(0, Math.min(100, rollValue)) / 100) * trackW;
    resultPin.position.set(pinX, trackY - 36);
    pinLabel.text = rollValue.toFixed(2);

    pinCard.clear();
    pinCard
      .roundRect(0, 0, 72, 36, 10)
      .fill(CASINO_THEME.bgPanel)
      .stroke({ color: accent, width: 2 });
    pinPointer.clear();
    pinPointer.poly([-8, 18, 8, 18, 0, 28]).fill(accent);
  };

  const renderHistory = () => {
    for (const c of historyLayer.removeChildren()) c.destroy();
    const pillW = 62;
    const gap = 8;
    const maxVisible = Math.min(
      history.length,
      Math.max(4, Math.floor((width - 60) / (pillW + gap))),
    );
    const items = history.slice(0, maxVisible);
    const totalW = items.length * pillW + Math.max(0, items.length - 1) * gap;
    const startX = width / 2 - totalW / 2;

    items.forEach((entry, idx) => {
      const pill = new Container();
      const color = entry.won ? CASINO_THEME.emerald : CASINO_THEME.ruby;
      const bg = new Graphics();
      bg.roundRect(0, 0, pillW, 28, 14)
        .fill({ color, alpha: 0.16 })
        .stroke({ color, width: 1.2, alpha: 0.7 });
      const label = new Text({
        text: entry.roll.toFixed(2),
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: 12,
          fontWeight: "700",
          fill: entry.won ? CASINO_THEME.emeraldBright : CASINO_THEME.rubyBright,
        }),
      });
      label.anchor.set(0.5);
      label.position.set(pillW / 2, 14);
      pill.addChild(bg, label);
      pill.position.set(startX + idx * (pillW + gap), 20);
      historyLayer.addChild(pill);
    });
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;

    bgGrid.clear();
    for (let x = 0; x <= w; x += 40) bgGrid.moveTo(x, 0).lineTo(x, h);
    for (let y = 0; y <= h; y += 40) bgGrid.moveTo(0, y).lineTo(w, y);
    bgGrid.stroke({ color: 0x1e293b, width: 1, alpha: 0.35 });

    glow.position.set(w / 2, h * 0.32);
    rollValueText.position.set(w / 2, h * 0.3);
    statusText.position.set(w / 2, h * 0.43);

    renderTrack();
    renderPin(
      currentRoll,
      hasRolled ? (lastWon ? CASINO_THEME.emerald : CASINO_THEME.ruby) : CASINO_THEME.borderActive,
    );
    renderHistory();
  };

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: CASINO_THEME.bgCanvas,
    signal: options.signal,
    onResize: layout,
  });

  stage.root.addChild(root);
  layout(stage.width, stage.height);

  return {
    setConfig(nextConfig: DiceConfig): void {
      config = nextConfig;
      renderTrack();
    },

    async playRoll(outcome: DiceOutcome): Promise<void> {
      config = { target: outcome.target, direction: outcome.direction };
      renderTrack();
      stage.sound.bet();

      const startRoll = currentRoll;
      const targetRoll = outcome.roll;
      hasRolled = true;
      lastWon = outcome.won;

      const accent = outcome.won ? CASINO_THEME.emerald : CASINO_THEME.ruby;
      statusText.text = "ROLLING...";
      statusText.style.fill = CASINO_THEME.textSecondary;

      await stage.tweens.animate({
        durationMs: 360,
        easing: Easing.easeOutCubic,
        onUpdate: (p) => {
          const val = startRoll + (targetRoll - startRoll) * p;
          currentRoll = val;
          rollValueText.text = val.toFixed(2);
          renderPin(val, CASINO_THEME.goldBright);
        },
      });

      currentRoll = targetRoll;
      rollValueText.text = targetRoll.toFixed(2);
      rollValueText.style.fill = outcome.won ? CASINO_THEME.emeraldBright : CASINO_THEME.rubyBright;
      renderPin(targetRoll, accent);

      statusText.text = outcome.won
        ? `WIN • ${outcome.multiplier.toFixed(2)}x MULTIPLIER`
        : "MISS • TRY AGAIN";
      statusText.style.fill = outcome.won ? CASINO_THEME.emeraldBright : CASINO_THEME.rubyBright;

      history.unshift({ roll: outcome.roll, won: outcome.won });
      if (history.length > 12) history.pop();
      renderHistory();

      if (outcome.won) {
        if (outcome.multiplier >= 5) {
          stage.sound.bigWin();
          stage.particles.coinShower(width, height, 30);
        } else {
          stage.sound.win();
        }
        stage.particles.burst({
          x: resultPin.x,
          y: resultPin.y,
          count: 24,
          shape: "diamond",
          colors: [CASINO_THEME.emeraldBright, CASINO_THEME.goldBright, CASINO_THEME.cyan],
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

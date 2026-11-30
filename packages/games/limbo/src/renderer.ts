import { CASINO_THEME, Easing, PixiStage, drawRadialGlow } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { type LimboOutcome, calculateLimboWinChance } from "./logic.js";

export interface LimboRendererHandle {
  setTarget(target: number): void;
  playRoll(outcome: LimboOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

export async function mountLimboRenderer(options: {
  container: HTMLElement;
  initialTarget: number;
  signal?: AbortSignal;
}): Promise<LimboRendererHandle> {
  let width = 800;
  let height = 460;
  let target = options.initialTarget;
  const history: Array<{ rolled: number; won: boolean }> = [];

  const root = new Container();
  const bgRings = new Graphics();
  const glow = drawRadialGlow(240, CASINO_THEME.cyan, 0.18);
  const historyLayer = new Container();

  const counterText = new Text({
    text: "1.00x",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 78,
      fontWeight: "900",
      fill: CASINO_THEME.textPrimary,
    }),
  });
  counterText.anchor.set(0.5);

  const statusText = new Text({
    text: "SET TARGET MULTIPLIER & LAUNCH",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 13,
      fontWeight: "800",
      letterSpacing: 2,
      fill: CASINO_THEME.textSecondary,
    }),
  });
  statusText.anchor.set(0.5);

  const infoPill = new Container();
  const infoBg = new Graphics();
  const infoText = new Text({
    text: "",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 12,
      fontWeight: "700",
      fill: CASINO_THEME.cyan,
    }),
  });
  infoText.anchor.set(0.5);
  infoPill.addChild(infoBg, infoText);

  root.addChild(bgRings, glow, historyLayer, counterText, statusText, infoPill);

  const renderInfo = () => {
    const chance = (calculateLimboWinChance(target) * 100).toFixed(4);
    infoText.text = `TARGET ${target.toFixed(2)}x   •   WIN CHANCE ${chance}%`;
    const w = Math.max(320, infoText.width + 40);
    infoBg.clear();
    infoBg
      .roundRect(-w / 2, -18, w, 36, 12)
      .fill(CASINO_THEME.bgPanel)
      .stroke({ color: CASINO_THEME.borderSubtle, width: 1.5 });
  };

  const renderHistory = () => {
    for (const c of historyLayer.removeChildren()) c.destroy({ children: true });
    const pillW = 68;
    const gap = 8;
    const maxItems = Math.min(
      history.length,
      Math.max(4, Math.floor((width - 60) / (pillW + gap))),
    );
    const items = history.slice(0, maxItems);
    const totalW = items.length * pillW + Math.max(0, items.length - 1) * gap;
    const startX = width / 2 - totalW / 2;

    items.forEach((entry, idx) => {
      const pill = new Container();
      const color = entry.won ? CASINO_THEME.emerald : CASINO_THEME.ruby;
      const bg = new Graphics();
      bg.roundRect(0, 0, pillW, 26, 13)
        .fill({ color, alpha: 0.16 })
        .stroke({ color, width: 1.2, alpha: 0.75 });
      const txt = new Text({
        text: `${entry.rolled >= 100 ? Math.round(entry.rolled) : entry.rolled.toFixed(2)}x`,
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: 11,
          fontWeight: "800",
          fill: entry.won ? CASINO_THEME.emeraldBright : CASINO_THEME.rubyBright,
        }),
      });
      txt.anchor.set(0.5);
      txt.position.set(pillW / 2, 13);
      pill.addChild(bg, txt);
      pill.position.set(startX + idx * (pillW + gap), 18);
      historyLayer.addChild(pill);
    });
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;
    bgRings.clear();
    for (const r of [90, 150, 210]) {
      bgRings.circle(w / 2, h * 0.46, r).stroke({ color: 0x1e293b, width: 1.5, alpha: 0.5 });
    }
    glow.position.set(w / 2, h * 0.46);
    counterText.position.set(w / 2, h * 0.44);
    statusText.position.set(w / 2, h * 0.63);
    infoPill.position.set(w / 2, h * 0.82);
    renderInfo();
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
    setTarget(nextTarget: number): void {
      target = nextTarget;
      renderInfo();
    },

    async playRoll(outcome: LimboOutcome): Promise<void> {
      target = outcome.targetMultiplier;
      renderInfo();
      stage.sound.bet();

      statusText.text = "SHOOTING...";
      statusText.style.fill = CASINO_THEME.cyan;
      counterText.style.fill = CASINO_THEME.textPrimary;

      const finalVal = outcome.rolledMultiplier;
      const logEnd = Math.log(Math.max(1, finalVal));

      await stage.tweens.animate({
        durationMs: 480,
        easing: Easing.easeOutQuart,
        onUpdate: (p) => {
          const val = Math.exp(logEnd * p);
          counterText.text = `${val >= 1000 ? Math.round(val).toLocaleString() : val.toFixed(2)}x`;
          counterText.scale.set(0.92 + 0.12 * Math.sin(p * Math.PI));
        },
      });

      counterText.scale.set(1);
      counterText.text = `${finalVal >= 1000 ? Math.round(finalVal).toLocaleString() : finalVal.toFixed(2)}x`;
      counterText.style.fill = outcome.won ? CASINO_THEME.emeraldBright : CASINO_THEME.rubyBright;
      statusText.text = outcome.won
        ? `TARGET ${outcome.targetMultiplier.toFixed(2)}x CLEARED!`
        : `MISSED TARGET ${outcome.targetMultiplier.toFixed(2)}x`;
      statusText.style.fill = outcome.won ? CASINO_THEME.emeraldBright : CASINO_THEME.rubyBright;

      history.unshift({ rolled: outcome.rolledMultiplier, won: outcome.won });
      if (history.length > 12) history.pop();
      renderHistory();

      if (outcome.won) {
        if (outcome.targetMultiplier >= 5) {
          stage.sound.bigWin();
          stage.particles.coinShower(width, height, 36);
        } else {
          stage.sound.win();
        }
        stage.particles.burst({
          x: width / 2,
          y: height * 0.44,
          count: 28,
          shape: "diamond",
          colors: [CASINO_THEME.emeraldBright, CASINO_THEME.cyan, CASINO_THEME.goldBright],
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

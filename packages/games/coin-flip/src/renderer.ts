import { CASINO_THEME, Easing, PixiStage, drawRadialGlow } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import type { CoinFlipPublicState, CoinSide } from "./logic.js";

export interface CoinFlipRendererHandle {
  playFlip(state: CoinFlipPublicState): Promise<void>;
  syncState(state: CoinFlipPublicState | null): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

function drawCoinFace(side: CoinSide, radius: number): Container {
  const c = new Container();
  const isHeads = side === "heads";
  const outerColor = isHeads ? CASINO_THEME.gold : CASINO_THEME.emerald;
  const innerColor = isHeads ? 0x451a03 : 0x064e3b;
  const accentColor = isHeads ? CASINO_THEME.goldBright : CASINO_THEME.emeraldBright;

  const g = new Graphics();
  g.circle(0, 4, radius).fill({ color: 0x000000, alpha: 0.35 });
  g.circle(0, 0, radius).fill(outerColor).stroke({ color: 0xffffff, width: 3, alpha: 0.55 });
  g.circle(0, 0, radius * 0.84)
    .fill(innerColor)
    .stroke({ color: accentColor, width: 2.5 });

  if (isHeads) {
    // Golden Crown emblem
    const s = radius * 0.42;
    g.poly([
      -s,
      s * 0.4,
      -s * 1.1,
      -s * 0.45,
      -s * 0.45,
      -s * 0.05,
      0,
      -s * 0.72,
      s * 0.45,
      -s * 0.05,
      s * 1.1,
      -s * 0.45,
      s,
      s * 0.4,
    ]).fill(CASINO_THEME.goldBright);
  } else {
    // Emerald Diamond emblem
    const s = radius * 0.48;
    g.poly([0, -s, s * 0.82, 0, 0, s, -s * 0.82, 0]).fill(CASINO_THEME.emeraldBright);
    g.poly([0, -s, s * 0.35, 0, 0, s, -s * 0.35, 0]).fill({ color: 0xffffff, alpha: 0.3 });
  }
  c.addChild(g);

  const label = new Text({
    text: isHeads ? "HEADS" : "TAILS",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: Math.round(radius * 0.2),
      fontWeight: "900",
      letterSpacing: 2,
      fill: accentColor,
    }),
  });
  label.anchor.set(0.5);
  label.position.set(0, radius * 0.56);
  c.addChild(label);

  return c;
}

export async function mountCoinFlipRenderer(options: {
  container: HTMLElement;
  signal?: AbortSignal;
}): Promise<CoinFlipRendererHandle> {
  let width = 800;
  let height = 460;
  let shownSide: CoinSide = "heads";
  let state: CoinFlipPublicState | null = null;

  const root = new Container();
  const glow = drawRadialGlow(220, CASINO_THEME.gold, 0.18);
  const coinHolder = new Container();
  const historyLayer = new Container();

  const multText = new Text({
    text: "1.98x",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 44,
      fontWeight: "900",
      fill: CASINO_THEME.textPrimary,
    }),
  });
  multText.anchor.set(0.5);

  const subText = new Text({
    text: "CALL HEADS OR TAILS TO START A STREAK",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 1.5,
      fill: CASINO_THEME.textSecondary,
    }),
  });
  subText.anchor.set(0.5);

  root.addChild(glow, historyLayer, coinHolder, multText, subText);

  const rebuildCoin = (side: CoinSide) => {
    shownSide = side;
    for (const c of coinHolder.removeChildren()) c.destroy({ children: true });
    const radius = Math.min(92, Math.max(68, Math.floor(height * 0.2)));
    coinHolder.addChild(drawCoinFace(side, radius));
  };

  const renderHistory = () => {
    for (const c of historyLayer.removeChildren()) c.destroy({ children: true });
    const items = state?.history.slice(-12) ?? [];
    if (items.length === 0) return;
    const size = 28;
    const gap = 8;
    const totalW = items.length * size + (items.length - 1) * gap;
    const startX = width / 2 - totalW / 2;

    items.forEach((entry, idx) => {
      const pill = new Container();
      const color = entry.result === "heads" ? CASINO_THEME.gold : CASINO_THEME.emerald;
      const bg = new Graphics();
      bg.circle(size / 2, size / 2, size / 2)
        .fill({ color, alpha: entry.won ? 0.95 : 0.35 })
        .stroke({ color: entry.won ? 0xffffff : CASINO_THEME.rubyBright, width: 1.5 });
      const txt = new Text({
        text: entry.result === "heads" ? "H" : "T",
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: 12,
          fontWeight: "900",
          fill: entry.won ? 0x0b0f19 : CASINO_THEME.rubyBright,
        }),
      });
      txt.anchor.set(0.5);
      txt.position.set(size / 2, size / 2);
      pill.addChild(bg, txt);
      pill.position.set(startX + idx * (size + gap), 18);
      historyLayer.addChild(pill);
    });
  };

  const updateHud = () => {
    if (!state) {
      multText.text = "1.98x";
      multText.style.fill = CASINO_THEME.textPrimary;
      subText.text = "CALL HEADS OR TAILS TO START A STREAK";
      subText.style.fill = CASINO_THEME.textSecondary;
      return;
    }

    if (state.lost) {
      multText.text = "0.00x";
      multText.style.fill = CASINO_THEME.rubyBright;
      subText.text = `LANDED ${state.lastFlip?.result.toUpperCase() ?? ""}  •  STREAK ENDED`;
      subText.style.fill = CASINO_THEME.rubyBright;
    } else if (!state.active) {
      multText.text = `${state.currentMultiplier.toFixed(2)}x`;
      multText.style.fill = CASINO_THEME.emeraldBright;
      subText.text = `CASHED OUT AFTER ${state.streak} STRAIGHT WIN${state.streak > 1 ? "S" : ""}!`;
      subText.style.fill = CASINO_THEME.emeraldBright;
    } else {
      multText.text = `${state.currentMultiplier.toFixed(2)}x`;
      multText.style.fill = CASINO_THEME.goldBright;
      subText.text = `STREAK ${state.streak}  •  NEXT FLIP ${state.nextMultiplier.toFixed(2)}x`;
      subText.style.fill = CASINO_THEME.emeraldBright;
    }
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;
    glow.position.set(w / 2, h * 0.42);
    coinHolder.position.set(w / 2, h * 0.42);
    multText.position.set(w / 2, h * 0.76);
    subText.position.set(w / 2, h * 0.88);
    rebuildCoin(shownSide);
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
    async playFlip(nextState: CoinFlipPublicState): Promise<void> {
      const targetSide = nextState.lastFlip?.result ?? "heads";
      stage.sound.bet();
      subText.text = "FLIPPING COIN...";
      subText.style.fill = CASINO_THEME.goldBright;

      const baseY = height * 0.42;
      const totalHalfTurns = 6; // 3 full rotations

      await stage.tweens.animate({
        durationMs: 680,
        easing: Easing.easeOutCubic,
        onUpdate: (p) => {
          if (coinHolder.destroyed) return;
          const angle = p * Math.PI * totalHalfTurns;
          const cosVal = Math.cos(angle);
          const absScale = Math.max(0.06, Math.abs(cosVal));
          coinHolder.scale.set(absScale, 1 + Math.sin(p * Math.PI) * 0.14);
          coinHolder.y = baseY - Math.sin(p * Math.PI) * 58;

          const desiredFace: CoinSide = p > 0.84 ? targetSide : cosVal >= 0 ? "heads" : "tails";
          if (desiredFace !== shownSide) {
            rebuildCoin(desiredFace);
          }
        },
      });

      coinHolder.scale.set(1, 1);
      coinHolder.y = baseY;
      rebuildCoin(targetSide);
      state = nextState;
      renderHistory();
      updateHud();

      if (nextState.lost) {
        stage.sound.lose();
      } else {
        stage.sound.gem(Math.max(0, nextState.streak - 1));
        stage.particles.burst({
          x: width / 2,
          y: baseY,
          count: 22,
          shape: "diamond",
          colors: [CASINO_THEME.goldBright, CASINO_THEME.emeraldBright, 0xffffff],
        });
      }
    },

    syncState(nextState: CoinFlipPublicState | null): void {
      const wasActive = state?.active ?? false;
      state = nextState;
      if (nextState?.lastFlip) {
        rebuildCoin(nextState.lastFlip.result);
      }
      renderHistory();
      updateHud();

      if (wasActive && nextState && !nextState.active && !nextState.lost) {
        if (nextState.currentMultiplier >= 4) {
          stage.sound.bigWin();
          stage.particles.coinShower(width, height, 36);
        } else {
          stage.sound.win();
        }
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

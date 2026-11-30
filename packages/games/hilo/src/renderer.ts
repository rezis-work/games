import {
  Easing,
  PixiStage,
  SoundEngine,
  createPlayingCard,
  drawRadialGlow,
  drawRoundedPanel,
} from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import type { HiLoPublicState } from "./logic.js";

export interface HiLoRendererOptions {
  readonly container: HTMLElement;
  readonly signal?: AbortSignal;
}

export interface HiLoRendererHandle {
  syncState(state: HiLoPublicState): void;
  playTransition(nextState: HiLoPublicState, kind: "guess" | "skip" | "cashout"): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

export async function mountHiLoRenderer(options: HiLoRendererOptions): Promise<HiLoRendererHandle> {
  const sound = new SoundEngine();
  let stageRef: PixiStage | null = null;
  let state: HiLoPublicState | null = null;

  const bgLayer = new Container();
  const hudLayer = new Container();
  const cardLayer = new Container();
  const trailLayer = new Container();

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x0b1024,
    signal: options.signal,
    onResize: () => layout(),
  });
  stageRef = stage;

  stage.root.addChild(bgLayer, hudLayer, cardLayer, trailLayer);

  function clearContainer(c: Container): void {
    const removed = c.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }
  }

  function renderHud(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    clearContainer(hudLayer);

    // Top status pill
    const pillW = Math.min(w - 40, 440);
    const pillX = (w - pillW) / 2;
    const pillY = 18;

    let label = "START A HI-LO ROUND • ACE LOW, KING HIGH";
    let stroke = 0x6366f1;
    let fill = 0x111827;
    let textColor = 0xc7d2fe;

    if (state) {
      if (state.lost) {
        label = `STREAK BUSTED • LANDED ${state.currentCard.rank}`;
        stroke = 0xf43f5e;
        fill = 0x2b101d;
        textColor = 0xfda4af;
      } else if (!state.active) {
        label = `CASHED OUT AT ${state.currentMultiplier.toFixed(2)}x • STREAK ${state.streak}`;
        stroke = 0x10b981;
        fill = 0x052e23;
        textColor = 0x6ee7b7;
      } else if (state.streak > 0) {
        label = `ACTIVE STREAK ${state.streak}  •  MULTIPLIER ${state.currentMultiplier.toFixed(2)}x`;
        stroke = 0x34d399;
        fill = 0x072620;
        textColor = 0x6ee7b7;
      } else {
        label = `ACTIVE CARD: ${state.currentCard.rank}  •  PREDICT HIGHER OR LOWER`;
        stroke = 0x818cf8;
        fill = 0x121936;
        textColor = 0xe0e7ff;
      }
    }

    const pill = drawRoundedPanel({
      width: pillW,
      height: 36,
      radius: 18,
      fill,
      stroke,
      strokeWidth: 1.5,
    });
    pill.position.set(pillX, pillY);
    hudLayer.addChild(pill);

    const text = new Text({
      text: label,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 12,
        fontWeight: "800",
        letterSpacing: 0.8,
        fill: textColor,
      }),
    });
    text.anchor.set(0.5);
    text.position.set(w / 2, pillY + 18);
    hudLayer.addChild(text);

    // Side odds plaques when active
    if (state?.active && w >= 540) {
      const boxW = 166;
      const boxH = 92;
      const centerY = 176;
      const leftX = Math.max(24, w / 2 - 260);
      const rightX = Math.min(w - boxW - 24, w / 2 + 94);

      // Higher Plaque
      const hiBox = drawRoundedPanel({
        width: boxW,
        height: boxH,
        radius: 14,
        fill: 0x07261f,
        stroke: 0x10b981,
        strokeWidth: 1.5,
      });
      hiBox.position.set(leftX, centerY - boxH / 2);
      hudLayer.addChild(hiBox);

      const hiTitle = new Text({
        text: `▲ ${state.odds.higherLabel.toUpperCase()}`,
        style: new TextStyle({
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 10.5,
          fontWeight: "900",
          fill: 0x34d399,
        }),
      });
      hiTitle.anchor.set(0.5);
      hiTitle.position.set(leftX + boxW / 2, centerY - 24);

      const hiMult = new Text({
        text: `${state.odds.higherNextMultiplier.toFixed(2)}x`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 22,
          fontWeight: "900",
          fill: 0xffffff,
        }),
      });
      hiMult.anchor.set(0.5);
      hiMult.position.set(leftX + boxW / 2, centerY + 2);

      const hiPct = new Text({
        text: `${(state.odds.higherChance * 100).toFixed(1)}% chance`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 10.5,
          fontWeight: "600",
          fill: 0x94a3b8,
        }),
      });
      hiPct.anchor.set(0.5);
      hiPct.position.set(leftX + boxW / 2, centerY + 28);
      hudLayer.addChild(hiTitle, hiMult, hiPct);

      // Lower Plaque
      const loBox = drawRoundedPanel({
        width: boxW,
        height: boxH,
        radius: 14,
        fill: 0x2a0f1c,
        stroke: 0xf43f5e,
        strokeWidth: 1.5,
      });
      loBox.position.set(rightX, centerY - boxH / 2);
      hudLayer.addChild(loBox);

      const loTitle = new Text({
        text: `▼ ${state.odds.lowerLabel.toUpperCase()}`,
        style: new TextStyle({
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 10.5,
          fontWeight: "900",
          fill: 0xfb7185,
        }),
      });
      loTitle.anchor.set(0.5);
      loTitle.position.set(rightX + boxW / 2, centerY - 24);

      const loMult = new Text({
        text: `${state.odds.lowerNextMultiplier.toFixed(2)}x`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 22,
          fontWeight: "900",
          fill: 0xffffff,
        }),
      });
      loMult.anchor.set(0.5);
      loMult.position.set(rightX + boxW / 2, centerY + 2);

      const loPct = new Text({
        text: `${(state.odds.lowerChance * 100).toFixed(1)}% chance`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 10.5,
          fontWeight: "600",
          fill: 0x94a3b8,
        }),
      });
      loPct.anchor.set(0.5);
      loPct.position.set(rightX + boxW / 2, centerY + 28);
      hudLayer.addChild(loTitle, loMult, loPct);
    }
  }

  function renderHeroCard(scaleX = 1): void {
    if (!stageRef) return;
    const w = stageRef.width;
    clearContainer(cardLayer);

    // Subtle stacked deck shadow behind hero card
    const stack = new Graphics();
    stack
      .roundRect(w / 2 - 58, 176 - 82, 122, 172, 12)
      .fill({ color: 0x1e293b, alpha: 0.7 })
      .stroke({ color: 0x475569, width: 1 });
    cardLayer.addChild(stack);

    const card = state
      ? createPlayingCard({
          rank: state.currentCard.rank,
          suit: state.currentCard.suit,
          width: 122,
          height: 172,
          faceUp: true,
        })
      : createPlayingCard({
          rank: "A",
          suit: "spades",
          width: 122,
          height: 172,
          faceUp: false,
        });

    card.position.set(w / 2, 176);
    card.scale.set(scaleX, 1);
    cardLayer.addChild(card);

    if (state && (state.lost || !state.active)) {
      const border = new Graphics();
      border
        .roundRect(w / 2 - 64, 176 - 89, 128, 178, 14)
        .stroke({ color: state.lost ? 0xf43f5e : 0x10b981, width: 3 });
      cardLayer.addChild(border);
    }
  }

  function renderTrail(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    clearContainer(trailLayer);

    const stripW = Math.min(w - 36, 760);
    const stripH = 122;
    const stripX = (w - stripW) / 2;
    const stripY = h - stripH - 14;

    const frame = drawRoundedPanel({
      width: stripW,
      height: stripH,
      radius: 16,
      fill: 0x0d1429,
      stroke: 0x1e293b,
    });
    frame.position.set(stripX, stripY);
    trailLayer.addChild(frame);

    const heading = new Text({
      text: "CARD TRAIL",
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 10,
        fontWeight: "800",
        letterSpacing: 1.5,
        fill: 0x64748b,
      }),
    });
    heading.position.set(stripX + 14, stripY + 8);
    trailLayer.addChild(heading);

    if (!state || state.trail.length === 0) {
      const empty = new Text({
        text: "DEAL TO BEGIN YOUR HI-LO STREAK",
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 11,
          fontWeight: "600",
          fill: 0x475569,
        }),
      });
      empty.anchor.set(0.5);
      empty.position.set(w / 2, stripY + stripH / 2 + 6);
      trailLayer.addChild(empty);
      return;
    }

    const maxVisible = Math.max(4, Math.floor((stripW - 28) / 68));
    const visible = state.trail.slice(-maxVisible);
    const startX = stripX + 46;
    const cardY = stripY + 62;

    for (let i = 0; i < visible.length; i++) {
      const item = visible[i]!;
      const cx = startX + i * 68;
      const mini = createPlayingCard({
        rank: item.card.rank,
        suit: item.card.suit,
        width: 50,
        height: 68,
        faceUp: true,
      });
      mini.position.set(cx, cardY);
      trailLayer.addChild(mini);

      const badgeLabel =
        item.action === "start"
          ? "START"
          : item.action === "skip"
            ? "SKIP"
            : item.action === "higher"
              ? "▲ HI"
              : "▼ LO";
      const badgeColor =
        item.action === "start"
          ? 0x64748b
          : item.action === "skip"
            ? 0xf59e0b
            : item.won
              ? 0x10b981
              : 0xf43f5e;

      const tag = new Text({
        text: badgeLabel,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 9,
          fontWeight: "900",
          fill: badgeColor,
        }),
      });
      tag.anchor.set(0.5);
      tag.position.set(cx, cardY + 44);
      trailLayer.addChild(tag);
    }
  }

  function layout(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    stageRef.tweens.clear();

    clearContainer(bgLayer);
    const glowColor = state?.lost ? 0xf43f5e : state && !state.active ? 0x10b981 : 0x6366f1;
    const glow = drawRadialGlow(Math.max(w * 0.44, 240), glowColor, 0.18);
    glow.position.set(w / 2, 176);
    bgLayer.addChild(glow);

    renderHud();
    renderHeroCard(1);
    renderTrail();
  }

  layout();

  return {
    syncState(nextState) {
      state = nextState;
      layout();
    },

    async playTransition(nextState, kind) {
      if (!stageRef) {
        state = nextState;
        return;
      }

      if (kind === "cashout") {
        state = nextState;
        layout();
        sound.bigWin();
        stageRef.particles.burst({
          x: stageRef.width / 2,
          y: 176,
          count: 34,
          colors: [0x10b981, 0xfde047, 0x34d399, 0xffffff],
          speedMin: 100,
          speedMax: 280,
        });
        return;
      }

      sound.cardFlip();
      // Fold out current card
      await stageRef.tweens.animate({
        durationMs: 130,
        easing: Easing.easeInQuad,
        onUpdate: (t) => {
          const hero = cardLayer.children[1];
          if (hero && !hero.destroyed) {
            hero.scale.x = Math.max(0.02, 1 - t);
          }
        },
      });

      state = nextState;
      renderHud();
      renderHeroCard(0.02);
      renderTrail();

      // Unfold new card
      await stageRef.tweens.animate({
        durationMs: 160,
        easing: Easing.easeOutBack,
        onUpdate: (t) => {
          const hero = cardLayer.children[1];
          if (hero && !hero.destroyed) {
            hero.scale.x = Math.min(1, 0.02 + 0.98 * t);
          }
        },
      });

      if (nextState.lost) {
        sound.lose();
      } else if (kind === "skip") {
        sound.click();
      } else {
        sound.gem(Math.min(nextState.streak, 12));
        stageRef.particles.burst({
          x: stageRef.width / 2,
          y: 176,
          count: 16,
          colors: [0x34d399, 0x818cf8, 0xffffff],
          speedMin: 70,
          speedMax: 180,
        });
      }
    },

    setMuted(muted) {
      sound.setMuted(muted);
    },

    destroy() {
      stage.destroy();
    },
  };
}

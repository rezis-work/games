import { Easing, PixiStage, SoundEngine, drawRadialGlow, drawRoundedPanel } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import type { SicBoOutcome } from "./logic.js";

export interface SicBoRendererOptions {
  readonly container: HTMLElement;
  readonly signal?: AbortSignal;
}

export interface SicBoRendererHandle {
  playShake(outcome: SicBoOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

const PIP_LAYOUTS: Record<number, readonly [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-0.28, -0.28],
    [0.28, 0.28],
  ],
  3: [
    [-0.28, -0.28],
    [0, 0],
    [0.28, 0.28],
  ],
  4: [
    [-0.28, -0.28],
    [0.28, -0.28],
    [-0.28, 0.28],
    [0.28, 0.28],
  ],
  5: [
    [-0.28, -0.28],
    [0.28, -0.28],
    [0, 0],
    [-0.28, 0.28],
    [0.28, 0.28],
  ],
  6: [
    [-0.28, -0.3],
    [0.28, -0.3],
    [-0.28, 0],
    [0.28, 0],
    [-0.28, 0.3],
    [0.28, 0.3],
  ],
};

function createCasinoDie(value: number, size = 62): Container {
  const c = new Container();
  const half = size / 2;

  const g = new Graphics();
  // Drop shadow
  g.roundRect(-half + 3, -half + 6, size, size, 12).fill({ color: 0x000000, alpha: 0.42 });
  // Ivory body + inner bevel
  g.roundRect(-half, -half, size, size, 12).fill(0xf8fafc).stroke({ color: 0xcbd5e1, width: 2 });
  g.roundRect(-half + 4, -half + 4, size - 8, size - 8, 9).fill(0xffffff);

  // Authentic Macau Sic Bo pip coloring: 1 and 4 are crimson red, others obsidian
  const pipColor = value === 1 || value === 4 ? 0xdc2626 : 0x0f172a;
  const pipRadius = value === 1 ? size * 0.14 : size * 0.095;
  const coords = PIP_LAYOUTS[value] ?? PIP_LAYOUTS[1]!;

  for (const [px, py] of coords) {
    g.circle(px * size, py * size, pipRadius).fill(pipColor);
  }

  c.addChild(g);
  return c;
}

export async function mountSicBoRenderer(
  options: SicBoRendererOptions,
): Promise<SicBoRendererHandle> {
  const sound = new SoundEngine();
  let stageRef: PixiStage | null = null;
  let currentDice: [number, number, number] = [2, 5, 6];
  let lastOutcome: SicBoOutcome | null = null;
  const history: SicBoOutcome[] = [];

  const bgLayer = new Container();
  const domeBackLayer = new Container();
  const diceLayer = new Container();
  const domeFrontLayer = new Container();
  const hudLayer = new Container();
  const historyLayer = new Container();

  let domeCenterX = 480;
  let domeCenterY = 205;

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x120912,
    signal: options.signal,
    onResize: () => layout(),
  });
  stageRef = stage;

  stage.root.addChild(bgLayer, domeBackLayer, diceLayer, domeFrontLayer, hudLayer, historyLayer);

  function clearContainer(c: Container): void {
    const removed = c.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }
  }

  function renderDice(
    values: readonly [number, number, number],
    offsets?: readonly { dx: number; dy: number; rot: number }[],
  ): void {
    clearContainer(diceLayer);
    const baseOffsets = [
      { x: -74, y: 12 },
      { x: 0, y: -12 },
      { x: 74, y: 12 },
    ];
    for (let i = 0; i < 3; i++) {
      const die = createCasinoDie(values[i]!, 60);
      const base = baseOffsets[i]!;
      const extra = offsets?.[i] ?? { dx: 0, dy: 0, rot: 0 };
      die.position.set(domeCenterX + base.x + extra.dx, domeCenterY + base.y + extra.dy);
      die.rotation = extra.rot;
      diceLayer.addChild(die);
    }
  }

  function renderHud(bannerText: string, accent: number): void {
    if (!stageRef) return;
    const w = stageRef.width;
    clearContainer(hudLayer);

    const pillW = Math.min(w - 40, 420);
    const pill = drawRoundedPanel({
      width: pillW,
      height: 36,
      radius: 18,
      fill: 0x1a0d16,
      stroke: accent,
      strokeWidth: 1.5,
    });
    pill.position.set((w - pillW) / 2, 16);
    hudLayer.addChild(pill);

    const txt = new Text({
      text: bannerText,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 12.5,
        fontWeight: "900",
        letterSpacing: 1.1,
        fill: accent,
      }),
    });
    txt.anchor.set(0.5);
    txt.position.set(w / 2, 34);
    hudLayer.addChild(txt);
  }

  function renderHistory(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    clearContainer(historyLayer);

    const recent = history.slice(0, 8);
    const y = h - 42;
    if (recent.length === 0) {
      const hint = new Text({
        text: "MACAU 3-DICE GLASS SHAKER • SMALL (4–10) • BIG (11–17) • TRIPLES PAY UP TO 181x",
        style: new TextStyle({
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 10.5,
          fontWeight: "700",
          letterSpacing: 1.2,
          fill: 0x94a3b8,
        }),
      });
      hint.anchor.set(0.5);
      hint.position.set(w / 2, y + 10);
      historyLayer.addChild(hint);
      return;
    }

    const chipW = 86;
    const gap = 8;
    const totalW = recent.length * (chipW + gap) - gap;
    const startX = (w - totalW) / 2;

    for (let i = 0; i < recent.length; i++) {
      const item = recent[i]!;
      const color =
        item.category === "triple" ? 0xfbbf24 : item.category === "big" ? 0xf43f5e : 0x38bdf8;
      const x = startX + i * (chipW + gap);
      const pill = new Graphics();
      pill
        .roundRect(x, y - 4, chipW, 28, 12)
        .fill({ color: 0x1e1120, alpha: 0.92 })
        .stroke({ color, width: 1.4, alpha: 0.85 });

      const label = new Text({
        text: `${item.total} ${item.category === "triple" ? "TRP" : item.category.toUpperCase()}`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 10.5,
          fontWeight: "900",
          fill: color,
        }),
      });
      label.anchor.set(0.5);
      label.position.set(x + chipW / 2, y + 10);
      historyLayer.addChild(pill, label);
    }
  }

  function layout(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    stageRef.tweens.clear();

    domeCenterX = w / 2;
    domeCenterY = Math.round(h * 0.5);

    clearContainer(bgLayer);
    const glow = drawRadialGlow(Math.max(w * 0.42, 260), 0xf43f5e, 0.17);
    glow.position.set(domeCenterX, domeCenterY);
    bgLayer.addChild(glow);

    // Pedestal & rear dome backdrop
    clearContainer(domeBackLayer);
    const back = new Graphics();
    // Outer brass pedestal ring
    back
      .ellipse(domeCenterX, domeCenterY + 62, 168, 44)
      .fill({ color: 0x451a03, alpha: 0.95 })
      .stroke({ color: 0xf59e0b, width: 2.5 });
    // Inner dark emerald felt plate where dice rest
    back
      .ellipse(domeCenterX, domeCenterY + 42, 146, 36)
      .fill(0x064e3b)
      .stroke({ color: 0xfbbf24, width: 1.5, alpha: 0.7 });
    // Rear dome tint
    back
      .circle(domeCenterX, domeCenterY - 4, 148)
      .fill({ color: 0x1e293b, alpha: 0.25 })
      .stroke({ color: 0x94a3b8, width: 1.5, alpha: 0.35 });
    domeBackLayer.addChild(back);

    // Front glass dome specular sheen
    clearContainer(domeFrontLayer);
    const front = new Graphics();
    front
      .circle(domeCenterX, domeCenterY - 4, 148)
      .stroke({ color: 0xe2e8f0, width: 2, alpha: 0.35 });
    // Curved specular highlight arc
    const r = 132;
    const a1 = -Math.PI * 0.78;
    const a2 = -Math.PI * 0.42;
    front
      .moveTo(domeCenterX + Math.cos(a1) * r, domeCenterY - 4 + Math.sin(a1) * r)
      .arc(domeCenterX, domeCenterY - 4, r, a1, a2)
      .stroke({ color: 0xffffff, width: 5, alpha: 0.24 });
    domeFrontLayer.addChild(front);

    renderDice(currentDice);

    if (lastOutcome) {
      const accent =
        lastOutcome.category === "triple"
          ? 0xfde047
          : lastOutcome.category === "big"
            ? 0xfb7185
            : 0x38bdf8;
      const text = lastOutcome.isTriple
        ? `TRIPLE ${lastOutcome.dice[0]}s • TOTAL ${lastOutcome.total}!`
        : `DICE [${lastOutcome.dice.join(" • ")}]  •  TOTAL ${lastOutcome.total} (${lastOutcome.category.toUpperCase()})`;
      renderHud(text, accent);
    } else {
      renderHud("PLACE CHIPS BELOW & SHAKE THE 3-DICE DOME", 0xfbbf24);
    }
    renderHistory();
  }

  layout();

  return {
    async playShake(outcome) {
      if (!stageRef) return;
      stageRef.tweens.clear();
      renderHud("SHAKING GLASS DOME...", 0xfbbf24);
      sound.bet();

      let lastTickStep = -1;
      await stageRef.tweens.animate({
        durationMs: 1150,
        easing: Easing.easeOutQuad,
        onUpdate: (t, raw) => {
          const step = Math.floor(raw * 14);
          const intensity = Math.max(0, 1 - t);
          if (step > lastTickStep) {
            lastTickStep = step;
            sound.tick(0.9 + (1 - raw) * 0.4);
          }

          const preview: [number, number, number] =
            raw < 0.85
              ? [((step * 3 + 1) % 6) + 1, ((step * 5 + 2) % 6) + 1, ((step * 2 + 4) % 6) + 1]
              : [outcome.dice[0], outcome.dice[1], outcome.dice[2]];

          const bounceY = -Math.abs(Math.sin(raw * Math.PI * 5)) * 78 * intensity;
          renderDice(preview, [
            {
              dx: Math.sin(raw * 24) * 18 * intensity,
              dy: bounceY,
              rot: Math.sin(raw * 20) * 1.4 * intensity,
            },
            {
              dx: Math.cos(raw * 28) * 16 * intensity,
              dy: bounceY * 1.15,
              rot: Math.cos(raw * 22) * 1.6 * intensity,
            },
            {
              dx: Math.sin(raw * 26 + 1) * 18 * intensity,
              dy: bounceY * 0.9,
              rot: Math.sin(raw * 24 + 2) * 1.4 * intensity,
            },
          ]);
        },
      });

      currentDice = [outcome.dice[0], outcome.dice[1], outcome.dice[2]];
      lastOutcome = outcome;
      history.unshift(outcome);
      if (history.length > 16) history.pop();

      renderDice(currentDice);
      const accent =
        outcome.category === "triple" ? 0xfde047 : outcome.category === "big" ? 0xfb7185 : 0x38bdf8;
      const text = outcome.isTriple
        ? `TRIPLE ${outcome.dice[0]}s • TOTAL ${outcome.total}!`
        : `DICE [${outcome.dice.join(" • ")}]  •  TOTAL ${outcome.total} (${outcome.category.toUpperCase()})`;
      renderHud(text, accent);
      renderHistory();

      const totalPayout = outcome.settlements.reduce((s, x) => s + x.payout, 0);
      const totalBet = outcome.settlements.reduce((s, x) => s + x.bet.amount, 0);
      if (totalPayout >= totalBet * 5) {
        sound.bigWin();
        stageRef.particles.burst({
          x: domeCenterX,
          y: domeCenterY,
          count: 40,
          colors: [0xfde047, 0xf43f5e, 0x38bdf8, 0xffffff],
          speedMin: 110,
          speedMax: 300,
        });
      } else if (totalPayout > 0) {
        sound.win();
        stageRef.particles.burst({
          x: domeCenterX,
          y: domeCenterY,
          count: 20,
          colors: [accent, 0xfde047, 0xffffff],
          speedMin: 80,
          speedMax: 210,
        });
      } else {
        sound.lose();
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

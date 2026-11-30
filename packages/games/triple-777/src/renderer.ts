import { Easing, PixiStage, SoundEngine, drawRadialGlow, drawRoundedPanel } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  RETRO_PAYLINES,
  RETRO_REEL_STRIPS,
  RETRO_SYMBOLS,
  type RetroSymbolId,
  type Triple777Outcome,
} from "./logic.js";

export interface Triple777RendererOptions {
  readonly container: HTMLElement;
  readonly signal?: AbortSignal;
}

export interface Triple777RendererHandle {
  playSpin(outcome: Triple777Outcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

const LINE_COLORS = [0xfde047, 0x38bdf8, 0x34d399, 0xf43f5e, 0xc084fc] as const;

const DEFAULT_REELS: readonly (readonly [RetroSymbolId, RetroSymbolId, RetroSymbolId])[] = [
  ["bar2", "seven_gold", "cherry"],
  ["bar3", "wild_5x", "bar1"],
  ["cherry", "seven_gold", "bar2"],
];

function drawSymbolTile(
  symId: RetroSymbolId,
  width: number,
  height: number,
  lit = false,
): Container {
  const def = RETRO_SYMBOLS[symId];
  const c = new Container();

  const card = new Graphics();
  card
    .roundRect(-width / 2 + 4, -height / 2 + 4, width - 8, height - 8, 12)
    .fill({ color: def.bg, alpha: 0.96 })
    .stroke({
      color: lit ? 0xfef08a : def.color,
      width: lit ? 3 : def.wildMultiplier > 0 ? 2 : 1.2,
      alpha: lit ? 1 : 0.78,
    });
  c.addChild(card);

  if (def.wildMultiplier > 0) {
    const top = new Text({
      text: `${def.wildMultiplier}×`,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 28,
        fontWeight: "900",
        fill: def.color,
        dropShadow: { color: 0x000000, alpha: 0.6, blur: 5, distance: 1 },
      }),
    });
    top.anchor.set(0.5);
    top.y = -11;

    const sub = new Text({
      text: "WILD",
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 11,
        fontWeight: "900",
        letterSpacing: 2,
        fill: 0xffffff,
      }),
    });
    sub.anchor.set(0.5);
    sub.y = 18;
    c.addChild(top, sub);
  } else {
    const fontSize =
      symId === "cherry" ? 34 : symId === "seven_gold" ? 32 : symId.startsWith("seven") ? 34 : 22;
    const txt = new Text({
      text: def.label,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize,
        fontWeight: "900",
        fill: def.color,
        dropShadow: { color: 0x000000, alpha: 0.55, blur: 4, distance: 1 },
      }),
    });
    txt.anchor.set(0.5);
    c.addChild(txt);
  }

  return c;
}

export async function mountTriple777Renderer(
  options: Triple777RendererOptions,
): Promise<Triple777RendererHandle> {
  const sound = new SoundEngine();
  let stageRef: PixiStage | null = null;
  let currentReels: readonly (readonly [RetroSymbolId, RetroSymbolId, RetroSymbolId])[] =
    DEFAULT_REELS;
  let lastOutcome: Triple777Outcome | null = null;
  let statusBanner = "CLASSIC VEGAS 3×3 STEPPER • 5 PAYLINES • 2×/3×/5× WILDS";

  const bgLayer = new Container();
  const cabinetLayer = new Container();
  const reelsLayer = new Container();
  const linesLayer = new Container();
  const hudLayer = new Container();

  let reelOriginX = 120;
  let reelOriginY = 82;
  let colW = 148;
  let rowH = 92;

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x120a09,
    signal: options.signal,
    onResize: () => layout(),
  });
  stageRef = stage;

  stage.root.addChild(bgLayer, cabinetLayer, reelsLayer, linesLayer, hudLayer);

  function clearContainer(c: Container): void {
    const removed = c.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }
  }

  function cellPos(col: number, row: number): { x: number; y: number } {
    return {
      x: reelOriginX + col * colW + colW / 2,
      y: reelOriginY + row * rowH + rowH / 2,
    };
  }

  function renderReels(
    reels: readonly (readonly [RetroSymbolId, RetroSymbolId, RetroSymbolId])[],
    litCells?: ReadonlySet<string>,
    bounceOffsets?: readonly [number, number, number],
  ): void {
    clearContainer(reelsLayer);
    for (let col = 0; col < 3; col++) {
      const dy = bounceOffsets?.[col] ?? 0;
      for (let row = 0; row < 3; row++) {
        const sym = reels[col]![row]!;
        const pos = cellPos(col, row);
        const tile = drawSymbolTile(
          sym,
          colW - 8,
          rowH - 6,
          litCells?.has(`${col}:${row}`) ?? false,
        );
        tile.position.set(pos.x, pos.y + dy);
        reelsLayer.addChild(tile);
      }
    }
  }

  function renderWinLines(outcome: Triple777Outcome | null): void {
    clearContainer(linesLayer);
    if (!outcome || outcome.lineWins.length === 0) return;

    const g = new Graphics();
    for (const win of outcome.lineWins) {
      const [r0, r1, r2] = RETRO_PAYLINES[win.lineIndex]!;
      const p0 = cellPos(0, r0);
      const p1 = cellPos(1, r1);
      const p2 = cellPos(2, r2);
      const color = LINE_COLORS[win.lineIndex % LINE_COLORS.length]!;
      g.moveTo(p0.x - colW * 0.34, p0.y)
        .lineTo(p1.x, p1.y)
        .lineTo(p2.x + colW * 0.34, p2.y)
        .stroke({ color, width: 4, alpha: 0.85 });
    }
    linesLayer.addChild(g);
  }

  function renderHud(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    clearContainer(hudLayer);

    // Bottom status bar
    const won = (lastOutcome?.totalMultiplier ?? 0) > 0;
    const status = new Text({
      text: statusBanner,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 12,
        fontWeight: "900",
        letterSpacing: 1,
        fill: won ? 0xfde047 : 0xfbbf24,
      }),
    });
    status.anchor.set(0.5);
    status.position.set(w / 2, h - 22);
    hudLayer.addChild(status);

    // Side retro paytable on wider screens
    if (w >= 720) {
      const ptX = reelOriginX + colW * 3 + 26;
      const ptW = Math.min(206, w - ptX - 18);
      if (ptW >= 150) {
        const ptH = rowH * 3 + 16;
        const panel = drawRoundedPanel({
          width: ptW,
          height: ptH,
          radius: 16,
          fill: 0x1a0e0c,
          stroke: 0xb45309,
          strokeWidth: 1.5,
        });
        panel.position.set(ptX, reelOriginY - 8);
        hudLayer.addChild(panel);

        const title = new Text({
          text: "5-LINE PAYTABLE",
          style: new TextStyle({
            fontFamily: "Inter, system-ui, sans-serif",
            fontSize: 10.5,
            fontWeight: "900",
            letterSpacing: 1.5,
            fill: 0xfde68a,
          }),
        });
        title.position.set(ptX + 14, reelOriginY + 4);
        hudLayer.addChild(title);

        const entries: readonly [string, string, number][] = [
          ["5× 5× 5× WILD", "2,500x", 0xfacc15],
          ["3× 3× 3× WILD", "120x", 0xe879f9],
          ["2× 2× 2× WILD", "40x", 0x22d3ee],
          ["777  777  777", "4.8x+", 0xfde047],
          ["77   77   77", "1.95x+", 0xf43f5e],
          ["7    7    7", "0.98x+", 0x60a5fa],
          ["3BAR / 2BAR", "0.54 / 0.32", 0x34d399],
          ["BAR / 🍒", "0.22 / 0.15", 0xfb7185],
        ];
        for (let i = 0; i < entries.length; i++) {
          const [lbl, pay, col] = entries[i]!;
          const ry = reelOriginY + 32 + i * 31;
          const left = new Text({
            text: lbl,
            style: new TextStyle({
              fontFamily: "JetBrains Mono, ui-monospace, monospace",
              fontSize: 10,
              fontWeight: "800",
              fill: col,
            }),
          });
          left.position.set(ptX + 14, ry);
          const right = new Text({
            text: pay,
            style: new TextStyle({
              fontFamily: "JetBrains Mono, ui-monospace, monospace",
              fontSize: 10,
              fontWeight: "800",
              fill: 0xffffff,
            }),
          });
          right.anchor.set(1, 0);
          right.position.set(ptX + ptW - 14, ry);
          hudLayer.addChild(left, right);
        }
      }
    }
  }

  function layout(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    stageRef.tweens.clear();

    const wide = w >= 720;
    const availW = wide ? w - 270 : w - 44;
    colW = Math.max(108, Math.min(156, Math.floor(availW / 3)));
    rowH = Math.max(76, Math.min(96, Math.floor((h - 134) / 3)));

    const totalReelsW = colW * 3;
    const totalReelsH = rowH * 3;
    reelOriginX = wide ? Math.max(28, (w - totalReelsW - 220) / 2) : (w - totalReelsW) / 2;
    reelOriginY = 76;

    clearContainer(bgLayer);
    const glow = drawRadialGlow(Math.max(w * 0.44, 260), 0xf59e0b, 0.2);
    glow.position.set(reelOriginX + totalReelsW / 2, reelOriginY + totalReelsH / 2);
    bgLayer.addChild(glow);

    clearContainer(cabinetLayer);
    // Marquee Header
    const marqueeW = totalReelsW + 24;
    const marquee = drawRoundedPanel({
      width: marqueeW,
      height: 40,
      radius: 14,
      fill: 0x451a03,
      stroke: 0xfbbf24,
      strokeWidth: 2,
    });
    marquee.position.set(reelOriginX - 12, 20);
    cabinetLayer.addChild(marquee);

    const marqueeTitle = new Text({
      text: "★  TRIPLE 777 RETRO  •  MULTIPLIER WILDS  ★",
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 13,
        fontWeight: "900",
        letterSpacing: 1.6,
        fill: 0xfef08a,
      }),
    });
    marqueeTitle.anchor.set(0.5);
    marqueeTitle.position.set(reelOriginX + totalReelsW / 2, 40);
    cabinetLayer.addChild(marqueeTitle);

    // Stepper Reel Chassis
    const chassis = drawRoundedPanel({
      width: totalReelsW + 24,
      height: totalReelsH + 20,
      radius: 18,
      fill: 0x0b0f1c,
      stroke: 0xf59e0b,
      strokeWidth: 2.5,
    });
    chassis.position.set(reelOriginX - 12, reelOriginY - 10);
    cabinetLayer.addChild(chassis);

    // Brass vertical dividers between reels
    const div = new Graphics();
    for (let c = 1; c < 3; c++) {
      div
        .moveTo(reelOriginX + c * colW, reelOriginY - 4)
        .lineTo(reelOriginX + c * colW, reelOriginY + totalReelsH + 4)
        .stroke({ color: 0xb45309, width: 2, alpha: 0.7 });
    }
    cabinetLayer.addChild(div);

    const lit = new Set<string>();
    if (lastOutcome) {
      for (const win of lastOutcome.lineWins) {
        const rows = RETRO_PAYLINES[win.lineIndex]!;
        lit.add(`0:${rows[0]}`);
        lit.add(`1:${rows[1]}`);
        lit.add(`2:${rows[2]}`);
      }
    }

    renderReels(currentReels, lit);
    renderWinLines(lastOutcome);
    renderHud();
  }

  layout();

  return {
    async playSpin(outcome) {
      if (!stageRef) return;
      stageRef.tweens.clear();
      lastOutcome = null;
      renderWinLines(null);
      statusBanner = "SPINNING MECHANICAL REELS...";
      renderHud();
      sound.bet();

      const stopThresholds = [0.52, 0.76, 1.0];
      const locked = [false, false, false];
      let stepCounter = 0;

      await stageRef.tweens.animate({
        durationMs: 1280,
        easing: Easing.linear,
        onUpdate: (_eased, raw) => {
          stepCounter++;
          const frameReels: [
            [RetroSymbolId, RetroSymbolId, RetroSymbolId],
            [RetroSymbolId, RetroSymbolId, RetroSymbolId],
            [RetroSymbolId, RetroSymbolId, RetroSymbolId],
          ] = [
            [outcome.reels[0]![0], outcome.reels[0]![1], outcome.reels[0]![2]],
            [outcome.reels[1]![0], outcome.reels[1]![1], outcome.reels[1]![2]],
            [outcome.reels[2]![0], outcome.reels[2]![1], outcome.reels[2]![2]],
          ];
          const bounces: [number, number, number] = [0, 0, 0];

          for (let col = 0; col < 3; col++) {
            const thresh = stopThresholds[col]!;
            if (raw < thresh) {
              const strip = RETRO_REEL_STRIPS[col]!;
              const idx = (stepCounter * (col + 2) + col * 7) % strip.length;
              frameReels[col] = [
                strip[(idx - 1 + strip.length) % strip.length]!,
                strip[idx]!,
                strip[(idx + 1) % strip.length]!,
              ];
              bounces[col] = Math.sin(raw * 40 + col) * 4;
            } else {
              if (!locked[col]) {
                locked[col] = true;
                sound.tick(0.85 + col * 0.2);
              }
              const sinceStop = Math.min(1, (raw - thresh) / 0.14);
              bounces[col] = (1 - Easing.easeOutBack(sinceStop)) * 10;
            }
          }

          renderReels(frameReels, undefined, bounces);
        },
      });

      currentReels = outcome.reels;
      lastOutcome = outcome;

      const lit = new Set<string>();
      for (const win of outcome.lineWins) {
        const rows = RETRO_PAYLINES[win.lineIndex]!;
        lit.add(`0:${rows[0]}`);
        lit.add(`1:${rows[1]}`);
        lit.add(`2:${rows[2]}`);
      }

      renderReels(currentReels, lit);
      renderWinLines(outcome);

      if (outcome.totalMultiplier >= 10) {
        statusBanner = `MEGA RETRO WIN • ${outcome.totalMultiplier.toFixed(2)}x (${outcome.lineWins[0]?.label ?? "JACKPOT"})!`;
        sound.bigWin();
        stageRef.particles.burst({
          x: reelOriginX + (colW * 3) / 2,
          y: reelOriginY + (rowH * 3) / 2,
          count: 48,
          colors: [0xfde047, 0xf59e0b, 0xf43f5e, 0x22d3ee, 0xffffff],
          speedMin: 120,
          speedMax: 340,
        });
      } else if (outcome.totalMultiplier > 0) {
        statusBanner = `WINNER • ${outcome.totalMultiplier.toFixed(2)}x (${outcome.lineWins.map((l) => l.label).join(" + ")})`;
        sound.win();
        stageRef.particles.burst({
          x: reelOriginX + (colW * 3) / 2,
          y: reelOriginY + (rowH * 3) / 2,
          count: 22,
          colors: [0xfde047, 0x34d399, 0xffffff],
          speedMin: 80,
          speedMax: 210,
        });
      } else {
        statusBanner = "NO PAYLINE MATCH • PULL AGAIN";
        sound.lose();
      }
      renderHud();
    },

    setMuted(muted) {
      sound.setMuted(muted);
    },

    destroy() {
      stage.destroy();
    },
  };
}

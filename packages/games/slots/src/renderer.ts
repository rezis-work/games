import { CASINO_THEME, Easing, PixiStage, drawRadialGlow } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  ALL_SLOT_SYMBOLS,
  SLOTS_REELS,
  SLOTS_ROWS,
  type SlotSymbol,
  type SlotsOutcome,
} from "./logic.js";

export interface SlotsRendererHandle {
  spin(outcome: SlotsOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

const PAYLINE_COLORS = [
  CASINO_THEME.goldBright,
  CASINO_THEME.emeraldBright,
  CASINO_THEME.cyan,
  CASINO_THEME.violet,
  0xf472b6,
  0xfb923c,
];

function createSymbolGraphic(symbol: SlotSymbol, cellW: number, cellH: number): Container {
  const c = new Container();
  const s = Math.min(cellW, cellH) * 0.36;
  const g = new Graphics();

  switch (symbol) {
    case "WILD": {
      // Golden Crown badge
      g.roundRect(-s * 1.15, -s * 0.85, s * 2.3, s * 1.7, 10)
        .fill(0x451a03)
        .stroke({ color: CASINO_THEME.goldBright, width: 2.5 });
      g.poly([
        -s * 0.72,
        s * 0.15,
        -s * 0.82,
        -s * 0.45,
        -s * 0.32,
        -s * 0.12,
        0,
        -s * 0.62,
        s * 0.32,
        -s * 0.12,
        s * 0.82,
        -s * 0.45,
        s * 0.72,
        s * 0.15,
      ]).fill(CASINO_THEME.goldBright);
      c.addChild(g);
      const t = new Text({
        text: "WILD",
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: Math.max(10, Math.round(s * 0.42)),
          fontWeight: "900",
          fill: 0xfef3c7,
        }),
      });
      t.anchor.set(0.5);
      t.position.set(0, s * 0.48);
      c.addChild(t);
      break;
    }
    case "SCATTER": {
      // Neon Bonus Star
      const pts: number[] = [];
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 === 0 ? s * 0.92 : s * 0.42;
        pts.push(Math.cos(a) * r, Math.sin(a) * r - s * 0.08);
      }
      g.poly(pts).fill(CASINO_THEME.violet).stroke({ color: 0xe9d5ff, width: 2 });
      c.addChild(g);
      const t = new Text({
        text: "STAR",
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: Math.max(9, Math.round(s * 0.36)),
          fontWeight: "800",
          fill: 0xffffff,
        }),
      });
      t.anchor.set(0.5);
      t.position.set(0, s * 0.62);
      c.addChild(t);
      break;
    }
    case "SEVEN": {
      g.circle(0, 0, s * 0.92)
        .fill({ color: CASINO_THEME.ruby, alpha: 0.22 })
        .stroke({ color: CASINO_THEME.rubyBright, width: 2 });
      c.addChild(g);
      const t = new Text({
        text: "7",
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontSans,
          fontSize: Math.round(s * 1.45),
          fontWeight: "900",
          fill: CASINO_THEME.rubyBright,
        }),
      });
      t.anchor.set(0.5);
      c.addChild(t);
      break;
    }
    case "DIAMOND": {
      g.poly([0, -s * 0.85, s * 0.85, -s * 0.15, 0, s * 0.9, -s * 0.85, -s * 0.15])
        .fill(CASINO_THEME.cyan)
        .stroke({ color: 0xcffafe, width: 2 });
      g.poly([0, -s * 0.85, s * 0.38, -s * 0.15, 0, s * 0.9, -s * 0.38, -s * 0.15]).fill({
        color: 0xffffff,
        alpha: 0.32,
      });
      c.addChild(g);
      break;
    }
    case "BAR": {
      g.roundRect(-s * 1.05, -s * 0.56, s * 2.1, s * 1.12, 8)
        .fill(0x1e293b)
        .stroke({ color: CASINO_THEME.gold, width: 2.5 });
      c.addChild(g);
      const t = new Text({
        text: "BAR",
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: Math.round(s * 0.68),
          fontWeight: "900",
          fill: CASINO_THEME.goldBright,
        }),
      });
      t.anchor.set(0.5);
      c.addChild(t);
      break;
    }
    case "BELL": {
      g.arc(0, -s * 0.1, s * 0.58, Math.PI, 0)
        .lineTo(s * 0.72, s * 0.52)
        .lineTo(-s * 0.72, s * 0.52)
        .closePath()
        .fill(CASINO_THEME.gold)
        .stroke({ color: 0xfef08a, width: 1.8 });
      g.circle(0, s * 0.64, s * 0.2).fill(CASINO_THEME.goldBright);
      c.addChild(g);
      break;
    }
    case "CHERRY": {
      g.moveTo(-s * 0.36, s * 0.1)
        .quadraticCurveTo(-s * 0.1, -s * 0.7, s * 0.2, -s * 0.75)
        .moveTo(s * 0.36, s * 0.18)
        .quadraticCurveTo(s * 0.35, -s * 0.55, s * 0.2, -s * 0.75)
        .stroke({ color: CASINO_THEME.emeraldBright, width: 2.5 });
      g.circle(-s * 0.38, s * 0.3, s * 0.4).fill(CASINO_THEME.ruby);
      g.circle(s * 0.36, s * 0.38, s * 0.4).fill(CASINO_THEME.rubyBright);
      g.circle(-s * 0.5, s * 0.18, s * 0.12).fill({ color: 0xffffff, alpha: 0.5 });
      g.circle(s * 0.24, s * 0.26, s * 0.12).fill({ color: 0xffffff, alpha: 0.5 });
      c.addChild(g);
      break;
    }
    case "LEMON": {
      g.ellipse(0, 0, s * 0.78, s * 0.58)
        .fill(0xfacc15)
        .stroke({ color: 0xfef9c3, width: 2 });
      g.circle(-s * 0.22, -s * 0.16, s * 0.14).fill({ color: 0xffffff, alpha: 0.45 });
      c.addChild(g);
      break;
    }
  }

  return c;
}

const DEFAULT_GRID: readonly (readonly SlotSymbol[])[] = [
  ["SEVEN", "WILD", "DIAMOND"],
  ["DIAMOND", "SEVEN", "CHERRY"],
  ["BAR", "SCATTER", "BELL"],
  ["BELL", "SEVEN", "LEMON"],
  ["CHERRY", "WILD", "DIAMOND"],
];

export async function mountSlotsRenderer(options: {
  container: HTMLElement;
  signal?: AbortSignal;
}): Promise<SlotsRendererHandle> {
  let width = 800;
  let height = 460;
  let currentGrid: readonly (readonly SlotSymbol[])[] = DEFAULT_GRID;
  let lastOutcome: SlotsOutcome | null = null;
  let cellW = 112;
  let cellH = 104;
  let boardX = 0;
  let boardY = 0;

  const root = new Container();
  const glow = drawRadialGlow(270, CASINO_THEME.gold, 0.16);
  const cabinetBg = new Graphics();
  const reelsViewport = new Container();
  const reelsMask = new Graphics();
  const reelColumns: Container[] = [];
  const winOverlay = new Graphics();
  const headerText = new Text({
    text: "NEON VAULT 5×3  •  20 PAYLINES",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 13,
      fontWeight: "800",
      letterSpacing: 2,
      fill: CASINO_THEME.goldBright,
    }),
  });
  headerText.anchor.set(0.5);

  const footerText = new Text({
    text: "HIT SPIN TO PLAY  •  3+ SCATTERS PAY ANYWHERE",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 12,
      fontWeight: "700",
      fill: CASINO_THEME.textSecondary,
    }),
  });
  footerText.anchor.set(0.5);

  for (let r = 0; r < SLOTS_REELS; r++) {
    const col = new Container();
    reelColumns.push(col);
    reelsViewport.addChild(col);
  }
  reelsViewport.mask = reelsMask;

  root.addChild(glow, cabinetBg, reelsViewport, reelsMask, winOverlay, headerText, footerText);

  const computeMetrics = () => {
    const maxBoardW = Math.min(620, width - 56);
    const maxBoardH = Math.min(320, height - 120);
    cellW = Math.floor(maxBoardW / SLOTS_REELS);
    cellH = Math.floor(maxBoardH / SLOTS_ROWS);
    const boardW = cellW * SLOTS_REELS;
    const boardH = cellH * SLOTS_ROWS;
    boardX = Math.floor((width - boardW) / 2);
    boardY = Math.floor((height - boardH) / 2);
    return { boardW, boardH };
  };

  const renderStaticReel = (reelIdx: number, symbols: readonly SlotSymbol[]) => {
    const col = reelColumns[reelIdx]!;
    for (const child of col.removeChildren()) child.destroy({ children: true });
    col.position.set(boardX + reelIdx * cellW, boardY);
    for (let row = 0; row < SLOTS_ROWS; row++) {
      const sym = createSymbolGraphic(symbols[row]!, cellW, cellH);
      sym.position.set(cellW / 2, row * cellH + cellH / 2);
      col.addChild(sym);
    }
  };

  const renderWins = (outcome: SlotsOutcome | null) => {
    winOverlay.clear();
    if (!outcome || !outcome.won) return;

    // Highlight winning paylines with glowing neon beams
    outcome.winningLines.slice(0, 6).forEach((line, idx) => {
      const color = PAYLINE_COLORS[idx % PAYLINE_COLORS.length]!;
      for (let i = 0; i < line.cells.length; i++) {
        const [r, row] = line.cells[i]!;
        const cx = boardX + r * cellW + cellW / 2;
        const cy = boardY + row * cellH + cellH / 2;
        if (i === 0) {
          winOverlay.moveTo(cx, cy);
        } else {
          winOverlay.lineTo(cx, cy);
        }
      }
      winOverlay.stroke({ color, width: 4, alpha: 0.9 });

      for (const [r, row] of line.cells) {
        winOverlay
          .roundRect(boardX + r * cellW + 5, boardY + row * cellH + 5, cellW - 10, cellH - 10, 10)
          .stroke({ color, width: 2.5, alpha: 0.85 });
      }
    });

    // Highlight winning scatters
    if (outcome.scatterMultiplier > 0) {
      for (const [r, row] of outcome.scatterCells) {
        winOverlay
          .roundRect(boardX + r * cellW + 4, boardY + row * cellH + 4, cellW - 8, cellH - 8, 10)
          .stroke({ color: CASINO_THEME.violet, width: 3 });
      }
    }
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;
    const { boardW, boardH } = computeMetrics();

    glow.position.set(w / 2, h / 2);
    headerText.position.set(w / 2, Math.max(24, boardY - 26));
    footerText.position.set(w / 2, Math.min(h - 22, boardY + boardH + 28));

    cabinetBg.clear();
    cabinetBg
      .roundRect(boardX - 12, boardY - 12, boardW + 24, boardH + 24, 18)
      .fill(0x0b1220)
      .stroke({ color: CASINO_THEME.gold, width: 2.5, alpha: 0.75 });

    // Column dividers
    for (let r = 1; r < SLOTS_REELS; r++) {
      const dx = boardX + r * cellW;
      cabinetBg.moveTo(dx, boardY + 6).lineTo(dx, boardY + boardH - 6);
    }
    cabinetBg.stroke({ color: CASINO_THEME.borderSubtle, width: 1.5 });

    reelsMask.clear();
    reelsMask.rect(boardX, boardY, boardW, boardH).fill(0xffffff);

    for (let r = 0; r < SLOTS_REELS; r++) {
      renderStaticReel(r, currentGrid[r]!);
    }
    renderWins(lastOutcome);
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
    async spin(outcome: SlotsOutcome): Promise<void> {
      lastOutcome = null;
      winOverlay.clear();
      stage.sound.bet();
      footerText.text = "SPINNING REELS...";
      footerText.style.fill = CASINO_THEME.goldBright;

      // Animate all 5 reels with staggered vertical strip scrolling + easeOutBack settle
      const spinPromises: Promise<void>[] = [];

      for (let r = 0; r < SLOTS_REELS; r++) {
        const col = reelColumns[r]!;
        for (const child of col.removeChildren()) child.destroy({ children: true });

        const extraSymbols = 12 + r * 4;
        const targetSymbols = outcome.grid[r]!;
        const stripNodes: SlotSymbol[] = [...targetSymbols];
        for (let i = 0; i < extraSymbols; i++) {
          stripNodes.push(ALL_SLOT_SYMBOLS[Math.floor(Math.random() * ALL_SLOT_SYMBOLS.length)]!);
        }
        // Bottom 3 cells match previous visible symbols so spin starts seamlessly
        stripNodes.push(...currentGrid[r]!);

        const totalScrollPx = (stripNodes.length - SLOTS_ROWS) * cellH;
        const startY = boardY - totalScrollPx;
        col.position.set(boardX + r * cellW, startY);

        for (let idx = 0; idx < stripNodes.length; idx++) {
          const sym = createSymbolGraphic(stripNodes[idx]!, cellW, cellH);
          sym.position.set(cellW / 2, idx * cellH + cellH / 2);
          col.addChild(sym);
        }

        const durationMs = 760 + r * 210;
        const p = stage.tweens
          .animate({
            durationMs,
            easing: Easing.easeOutBack,
            onUpdate: (progress) => {
              col.y = startY + totalScrollPx * progress;
            },
          })
          .then(() => {
            renderStaticReel(r, targetSymbols);
            stage.sound.tick(0.85 + r * 0.08);
          });

        spinPromises.push(p);
      }

      await Promise.all(spinPromises);
      currentGrid = outcome.grid;
      lastOutcome = outcome;
      renderWins(outcome);

      if (outcome.won) {
        const lineDesc =
          outcome.winningLines.length > 0
            ? `${outcome.winningLines.length} PAYLINE${outcome.winningLines.length > 1 ? "S" : ""}`
            : "";
        const scatterDesc = outcome.scatterMultiplier > 0 ? `${outcome.scatterCount} SCATTERS` : "";
        const joined = [lineDesc, scatterDesc].filter(Boolean).join(" + ");
        footerText.text = `WIN ${outcome.totalMultiplier.toFixed(2)}x  •  ${joined}`;
        footerText.style.fill = CASINO_THEME.emeraldBright;

        if (outcome.totalMultiplier >= 5) {
          stage.sound.bigWin();
          stage.particles.coinShower(width, height, 42);
        } else {
          stage.sound.win();
          stage.particles.burst({
            x: width / 2,
            y: height / 2,
            count: 24,
            shape: "diamond",
            colors: [CASINO_THEME.goldBright, CASINO_THEME.emeraldBright, CASINO_THEME.cyan],
          });
        }
      } else {
        footerText.text = "NO WINNING LINES  •  SPIN AGAIN";
        footerText.style.fill = CASINO_THEME.textSecondary;
        stage.sound.click();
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

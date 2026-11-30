import { Easing, PixiStage, SoundEngine, drawRadialGlow, drawRoundedPanel } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  SCRATCH_SYMBOLS,
  SCRATCH_SYMBOL_MAP,
  type ScratchCardOutcome,
  type ScratchSymbolDef,
} from "./logic.js";

export interface ScratchCardRendererOptions {
  readonly container: HTMLElement;
  readonly signal?: AbortSignal;
}

export interface ScratchCardRendererHandle {
  loadTicket(outcome: ScratchCardOutcome, onComplete: () => void): void;
  revealAll(): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

interface CellNode {
  index: number;
  container: Container;
  foil: Container;
  highlight: Graphics;
  centerX: number;
  centerY: number;
  size: number;
}

function buildFoilCover(size: number, active: boolean): Container {
  const foil = new Container();
  const g = new Graphics();
  g.roundRect(-size / 2, -size / 2, size, size, 12)
    .fill({ color: active ? 0xd97706 : 0x78350f, alpha: 0.98 })
    .stroke({ color: active ? 0xfde047 : 0xb45309, width: 2, alpha: 0.9 });

  // Diagonal metallic sheen bands
  g.poly([
    -size / 2 + 12,
    -size / 2 + 2,
    -size / 2 + 34,
    -size / 2 + 2,
    -size / 2 + 2,
    -size / 2 + 34,
    -size / 2 + 2,
    -size / 2 + 12,
  ]).fill({ color: 0xfef08a, alpha: active ? 0.34 : 0.14 });

  g.poly([
    size / 2 - 42,
    size / 2 - 2,
    size / 2 - 14,
    size / 2 - 2,
    size / 2 - 2,
    size / 2 - 14,
    size / 2 - 2,
    size / 2 - 42,
  ]).fill({ color: 0xfef08a, alpha: active ? 0.25 : 0.1 });

  // Inner embossed gold stamp
  g.roundRect(-size / 2 + 8, -size / 2 + 8, size - 16, size - 16, 8).stroke({
    color: 0xfef08a,
    width: 1,
    alpha: 0.35,
  });

  const label = new Text({
    text: active ? "SCRATCH" : "GOLD",
    style: new TextStyle({
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 11,
      fontWeight: "900",
      letterSpacing: 1.5,
      fill: active ? 0x451a03 : 0xfde68a,
    }),
  });
  label.anchor.set(0.5);
  label.y = 14;

  const mark = new Text({
    text: active ? "✦" : "★",
    style: new TextStyle({
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 22,
      fontWeight: "900",
      fill: active ? 0xfef9c3 : 0xfbbf24,
    }),
  });
  mark.anchor.set(0.5);
  mark.y = -10;

  foil.addChild(g, mark, label);
  return foil;
}

function buildPrizeUnderlay(sym: ScratchSymbolDef, size: number): Container {
  const c = new Container();
  const bg = new Graphics();
  bg.roundRect(-size / 2, -size / 2, size, size, 12)
    .fill({ color: sym.bg, alpha: 0.98 })
    .stroke({ color: sym.accent, width: 1.5, alpha: 0.7 });

  const glyph = new Text({
    text: sym.glyph,
    style: new TextStyle({
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: sym.id === "jackpot" ? 24 : 28,
      fontWeight: "900",
      fill: sym.accent,
    }),
  });
  glyph.anchor.set(0.5);
  glyph.y = -12;

  const mult = new Text({
    text: sym.label,
    style: new TextStyle({
      fontFamily: "JetBrains Mono, ui-monospace, monospace",
      fontSize: 15,
      fontWeight: "900",
      fill: sym.multiplier >= 15 ? 0xfef08a : 0xf8fafc,
    }),
  });
  mult.anchor.set(0.5);
  mult.y = 22;

  c.addChild(bg, glyph, mult);
  return c;
}

export async function mountScratchCardRenderer(
  options: ScratchCardRendererOptions,
): Promise<ScratchCardRendererHandle> {
  const sound = new SoundEngine();
  let stageRef: PixiStage | null = null;
  let activeOutcome: ScratchCardOutcome | null = null;
  let onTicketComplete: (() => void) | null = null;
  let revealed = new Set<number>();
  let completed = false;
  let pointerDown = false;
  let cells: CellNode[] = [];

  const bgLayer = new Container();
  const ticketLayer = new Container();
  const gridLayer = new Container();
  const legendLayer = new Container();
  const statusLayer = new Container();

  const statusText = new Text({
    text: "BUY A GOLD TICKET TO START SCRATCHING",
    style: new TextStyle({
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 12.5,
      fontWeight: "800",
      letterSpacing: 1.4,
      fill: 0xfbbf24,
    }),
  });
  statusText.anchor.set(0.5);
  statusLayer.addChild(statusText);

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x0b0f1c,
    signal: options.signal,
    onResize: () => layout(),
  });
  stageRef = stage;

  stage.root.addChild(bgLayer, ticketLayer, gridLayer, legendLayer, statusLayer);

  // Enable pointer drag-to-scratch across the entire stage
  stage.root.eventMode = "static";
  stage.root.on("pointerdown", (e) => {
    pointerDown = true;
    const pos = e.getLocalPosition(stage.root);
    scratchAtPoint(pos.x, pos.y);
  });
  stage.root.on("pointermove", (e) => {
    if (!pointerDown) return;
    const pos = e.getLocalPosition(stage.root);
    scratchAtPoint(pos.x, pos.y);
  });
  const endPointer = () => {
    pointerDown = false;
  };
  stage.root.on("pointerup", endPointer);
  stage.root.on("pointerupoutside", endPointer);

  function clearContainer(c: Container): void {
    const removed = c.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }
  }

  function scratchAtPoint(x: number, y: number): void {
    if (!activeOutcome || completed) return;
    for (const cell of cells) {
      if (revealed.has(cell.index)) continue;
      const half = cell.size / 2;
      if (
        x >= cell.centerX - half &&
        x <= cell.centerX + half &&
        y >= cell.centerY - half &&
        y <= cell.centerY + half
      ) {
        scratchCell(cell.index);
      }
    }
  }

  function finishTicket(): void {
    if (!activeOutcome || completed) return;
    completed = true;
    const outcome = activeOutcome;

    if (outcome.won && outcome.winningSymbol) {
      const sym = SCRATCH_SYMBOL_MAP[outcome.winningSymbol];
      for (const idx of outcome.winningIndices) {
        const node = cells[idx];
        if (node && !node.highlight.destroyed) {
          node.highlight.visible = true;
        }
      }
      statusText.text = `MATCHED 3× ${sym.label} • ${sym.multiplier >= 15 ? "GOLD JACKPOT!" : "WINNER!"}`;
      statusText.style.fill = 0xfde047;

      if (sym.multiplier >= 15) {
        sound.bigWin();
      } else {
        sound.win();
      }

      if (stageRef) {
        stageRef.particles.burst({
          x: stageRef.width * 0.42,
          y: stageRef.height * 0.5,
          count: sym.multiplier >= 15 ? 46 : 26,
          colors: [0xfde047, 0xf59e0b, sym.accent, 0xffffff],
          speedMin: 110,
          speedMax: 300,
        });
      }
    } else {
      statusText.text = "NO 3-OF-A-KIND MATCH • TRY ANOTHER TICKET";
      statusText.style.fill = 0x94a3b8;
      sound.lose();
    }

    const cb = onTicketComplete;
    onTicketComplete = null;
    if (cb) cb();
  }

  function scratchCell(index: number): void {
    if (!activeOutcome || revealed.has(index)) return;
    const node = cells[index];
    if (!node) return;

    revealed.add(index);
    sound.cardFlip();
    sound.gem(revealed.size - 1);

    if (stageRef) {
      stageRef.particles.burst({
        x: node.centerX,
        y: node.centerY,
        count: 10,
        colors: [0xfde047, 0xf59e0b, 0xfef9c3],
        speedMin: 55,
        speedMax: 150,
      });

      const foil = node.foil;
      void stageRef.tweens.animate({
        durationMs: 200,
        easing: Easing.easeOutCubic,
        onUpdate: (t) => {
          if (foil.destroyed) return;
          foil.alpha = 1 - t;
          foil.scale.set(1 + t * 0.16);
          if (t >= 1) {
            foil.visible = false;
          }
        },
      });
    } else if (!node.foil.destroyed) {
      node.foil.visible = false;
    }

    const remaining = 9 - revealed.size;
    if (remaining > 0) {
      statusText.text = `DRAG OR TAP TO SCRATCH • ${remaining} LEFT`;
      statusText.style.fill = 0xfde68a;
    } else {
      finishTicket();
    }
  }

  function layout(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    stageRef.tweens.clear();

    // Update hit area on root so drag works everywhere
    stageRef.root.hitArea = {
      contains: (px: number, py: number) => px >= 0 && py >= 0 && px <= w && py <= h,
    };

    clearContainer(bgLayer);
    const glow = drawRadialGlow(Math.max(w * 0.42, 240), 0xf59e0b, 0.16);
    glow.position.set(w * 0.45, h * 0.48);
    bgLayer.addChild(glow);

    const wide = w >= 660;
    const cardW = wide ? 360 : Math.min(w - 32, 340);
    const cardH = 356;
    const cardX = wide ? Math.max(24, (w - cardW - 210) / 2) : (w - cardW) / 2;
    const cardY = Math.max(22, (h - cardH - 36) / 2);

    // Embossed gold ticket container
    clearContainer(ticketLayer);
    const ticketBg = drawRoundedPanel({
      width: cardW,
      height: cardH,
      radius: 20,
      fill: 0x111827,
      stroke: 0xf59e0b,
      strokeWidth: 2,
    });
    ticketBg.position.set(cardX, cardY);
    ticketLayer.addChild(ticketBg);

    const headerBar = new Graphics();
    headerBar
      .roundRect(cardX + 12, cardY + 12, cardW - 24, 38, 12)
      .fill({ color: 0x78350f, alpha: 0.55 })
      .stroke({ color: 0xfbbf24, width: 1, alpha: 0.45 });
    ticketLayer.addChild(headerBar);

    const title = new Text({
      text: "✦ GOLD VAULT SCRATCH • MATCH 3 ✦",
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 12,
        fontWeight: "900",
        letterSpacing: 1.5,
        fill: 0xfef08a,
      }),
    });
    title.anchor.set(0.5);
    title.position.set(cardX + cardW / 2, cardY + 31);
    ticketLayer.addChild(title);

    // 3x3 Grid
    clearContainer(gridLayer);
    cells = [];
    const gap = 12;
    const cellSize = Math.min(88, Math.floor((cardW - 44 - gap * 2) / 3));
    const gridTotalW = cellSize * 3 + gap * 2;
    const gridStartX = cardX + (cardW - gridTotalW) / 2;
    const gridStartY = cardY + 64;

    for (let i = 0; i < 9; i++) {
      const row = Math.floor(i / 3);
      const col = i % 3;
      const cx = gridStartX + col * (cellSize + gap) + cellSize / 2;
      const cy = gridStartY + row * (cellSize + gap) + cellSize / 2;

      const cellContainer = new Container();
      cellContainer.position.set(cx, cy);

      if (activeOutcome) {
        const sym = SCRATCH_SYMBOL_MAP[activeOutcome.cells[i]!];
        cellContainer.addChild(buildPrizeUnderlay(sym, cellSize));
      } else {
        const placeholder = new Graphics();
        placeholder
          .roundRect(-cellSize / 2, -cellSize / 2, cellSize, cellSize, 12)
          .fill(0x0f172a)
          .stroke({ color: 0x334155, width: 1 });
        cellContainer.addChild(placeholder);
      }

      const highlight = new Graphics();
      highlight
        .roundRect(-cellSize / 2 - 2, -cellSize / 2 - 2, cellSize + 4, cellSize + 4, 14)
        .stroke({ color: 0xfde047, width: 3.5 });
      highlight.visible =
        completed && activeOutcome !== null && activeOutcome.winningIndices.includes(i);
      cellContainer.addChild(highlight);

      const foil = buildFoilCover(cellSize, activeOutcome !== null);
      foil.visible = !activeOutcome || !revealed.has(i);
      cellContainer.addChild(foil);

      gridLayer.addChild(cellContainer);
      cells.push({
        index: i,
        container: cellContainer,
        foil,
        highlight,
        centerX: cx,
        centerY: cy,
        size: cellSize,
      });
    }

    // Prize Legend panel on the right (on wide screens)
    clearContainer(legendLayer);
    if (wide) {
      const legW = 190;
      const legX = cardX + cardW + 20;
      const legY = cardY;
      const legBg = drawRoundedPanel({
        width: legW,
        height: cardH,
        radius: 18,
        fill: 0x0f172a,
        stroke: 0x1e293b,
      });
      legBg.position.set(legX, legY);
      legendLayer.addChild(legBg);

      const legTitle = new Text({
        text: "PRIZE PAYTABLE (3×)",
        style: new TextStyle({
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 10.5,
          fontWeight: "800",
          letterSpacing: 1.2,
          fill: 0x94a3b8,
        }),
      });
      legTitle.position.set(legX + 16, legY + 18);
      legendLayer.addChild(legTitle);

      const ordered = [...SCRATCH_SYMBOLS].reverse();
      for (let i = 0; i < ordered.length; i++) {
        const sym = ordered[i]!;
        const ry = legY + 48 + i * 48;
        const rowBox = new Graphics();
        rowBox
          .roundRect(legX + 12, ry, legW - 24, 40, 10)
          .fill({ color: sym.bg, alpha: 0.75 })
          .stroke({ color: sym.accent, width: 1, alpha: 0.45 });
        legendLayer.addChild(rowBox);

        const icon = new Text({
          text: sym.glyph,
          style: new TextStyle({
            fontFamily: "Inter, system-ui, sans-serif",
            fontSize: sym.id === "jackpot" ? 13 : 16,
            fontWeight: "900",
            fill: sym.accent,
          }),
        });
        icon.anchor.set(0, 0.5);
        icon.position.set(legX + 24, ry + 20);

        const mult = new Text({
          text: sym.label,
          style: new TextStyle({
            fontFamily: "JetBrains Mono, ui-monospace, monospace",
            fontSize: 14,
            fontWeight: "900",
            fill: sym.multiplier >= 15 ? 0xfef08a : 0xf8fafc,
          }),
        });
        mult.anchor.set(1, 0.5);
        mult.position.set(legX + legW - 24, ry + 20);
        legendLayer.addChild(icon, mult);
      }
    }

    statusText.position.set(w / 2, cardY + cardH + 24);
  }

  layout();

  return {
    loadTicket(outcome, onComplete) {
      activeOutcome = outcome;
      onTicketComplete = onComplete;
      revealed = new Set<number>();
      completed = false;
      statusText.text = "DRAG OR TAP ACROSS THE GOLD FOIL • 9 LEFT";
      statusText.style.fill = 0xfde68a;
      sound.bet();
      layout();
    },

    async revealAll() {
      if (!activeOutcome || completed) return;
      for (let i = 0; i < 9; i++) {
        if (!revealed.has(i)) {
          scratchCell(i);
          if (stageRef) {
            await stageRef.tweens.delay(45);
          }
        }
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

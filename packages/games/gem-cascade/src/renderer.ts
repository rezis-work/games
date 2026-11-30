import { Easing, PixiStage, SoundEngine, drawRadialGlow, drawRoundedPanel } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  GEM_COLS,
  GEM_DEFS,
  GEM_MAP,
  GEM_ROWS,
  type GemCascadeOutcome,
  type GemDef,
  type GemId,
} from "./logic.js";

export interface GemCascadeRendererOptions {
  readonly container: HTMLElement;
  readonly signal?: AbortSignal;
}

export interface GemCascadeRendererHandle {
  playSpin(outcome: GemCascadeOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

function drawGemNode(def: GemDef, size: number, highlight = false): Container {
  const c = new Container();
  const r = size * 0.4;

  const cell = new Graphics();
  cell
    .roundRect(-size / 2 + 2, -size / 2 + 2, size - 4, size - 4, 11)
    .fill({ color: highlight ? def.color : 0x11172a, alpha: highlight ? 0.38 : 0.85 })
    .stroke({
      color: highlight ? 0xfef08a : def.color,
      width: highlight ? 2.5 : 1,
      alpha: highlight ? 1 : 0.35,
    });
  c.addChild(cell);

  const g = new Graphics();
  switch (def.shape) {
    case "hex":
      g.poly([
        0,
        -r,
        r * 0.88,
        -r * 0.5,
        r * 0.88,
        r * 0.5,
        0,
        r,
        -r * 0.88,
        r * 0.5,
        -r * 0.88,
        -r * 0.5,
      ])
        .fill(def.color)
        .stroke({ color: def.highlight, width: 1.8 });
      break;
    case "drop":
      g.poly([0, -r, r * 0.82, r * 0.15, r * 0.5, r * 0.9, -r * 0.5, r * 0.9, -r * 0.82, r * 0.15])
        .fill(def.color)
        .stroke({ color: def.highlight, width: 1.8 });
      break;
    case "oct":
      g.roundRect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7, 6)
        .fill(def.color)
        .stroke({ color: def.highlight, width: 1.8 });
      break;
    case "kite":
      g.poly([0, -r * 1.05, r * 0.82, -r * 0.15, 0, r * 1.05, -r * 0.82, -r * 0.15])
        .fill(def.color)
        .stroke({ color: def.highlight, width: 1.8 });
      break;
    case "prism":
      g.poly([0, -r, r * 0.95, r * 0.82, -r * 0.95, r * 0.82])
        .fill(def.color)
        .stroke({ color: def.highlight, width: 1.8 });
      break;
    case "heart":
      g.poly([
        0,
        r * 0.98,
        -r * 0.95,
        -r * 0.1,
        -r * 0.55,
        -r * 0.88,
        0,
        -r * 0.45,
        r * 0.55,
        -r * 0.88,
        r * 0.95,
        -r * 0.1,
      ])
        .fill(def.color)
        .stroke({ color: def.highlight, width: 1.8 });
      break;
    case "diamond":
      g.poly([
        -r * 0.55,
        -r * 0.85,
        r * 0.55,
        -r * 0.85,
        r * 1.02,
        -r * 0.2,
        0,
        r * 0.98,
        -r * 1.02,
        -r * 0.2,
      ])
        .fill(def.color)
        .stroke({ color: def.highlight, width: 2 });
      break;
    case "crown":
      g.poly([
        -r * 0.95,
        r * 0.72,
        -r * 1.0,
        -r * 0.55,
        -r * 0.4,
        0,
        0,
        -r * 0.95,
        r * 0.4,
        0,
        r * 1.0,
        -r * 0.55,
        r * 0.95,
        r * 0.72,
      ])
        .fill(def.color)
        .stroke({ color: def.highlight, width: 2 });
      break;
  }

  // Inner specular glint
  g.circle(-r * 0.24, -r * 0.26, Math.max(2.5, r * 0.18)).fill({ color: 0xffffff, alpha: 0.65 });
  c.addChild(g);
  return c;
}

const DEFAULT_PREVIEW_GRID: readonly GemId[] = [
  "amber",
  "sapphire",
  "emerald",
  "ruby",
  "diamond",
  "teal",
  "emerald",
  "crown",
  "teal",
  "amber",
  "amethyst",
  "sapphire",
  "ruby",
  "teal",
  "diamond",
  "emerald",
  "amber",
  "amethyst",
  "sapphire",
  "amber",
  "amethyst",
  "crown",
  "teal",
  "ruby",
  "teal",
  "emerald",
  "ruby",
  "sapphire",
  "amber",
  "diamond",
];

export async function mountGemCascadeRenderer(
  options: GemCascadeRendererOptions,
): Promise<GemCascadeRendererHandle> {
  const sound = new SoundEngine();
  let stageRef: PixiStage | null = null;
  let currentGrid: readonly GemId[] = DEFAULT_PREVIEW_GRID;
  let comboDisplay = 1;
  let winDisplay = 0;
  let statusLine = "MATCH 8+ GEMS ANYWHERE • CASCADING COMBO MULTIPLIERS";

  const bgLayer = new Container();
  const boardLayer = new Container();
  const gemsLayer = new Container();
  const sideHudLayer = new Container();

  let gridOriginX = 40;
  let gridOriginY = 42;
  let cellSize = 68;

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x0b0a1a,
    signal: options.signal,
    onResize: () => layout(),
  });
  stageRef = stage;

  stage.root.addChild(bgLayer, boardLayer, gemsLayer, sideHudLayer);

  function clearContainer(c: Container): void {
    const removed = c.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }
  }

  function cellCenter(idx: number): { x: number; y: number } {
    const row = Math.floor(idx / GEM_COLS);
    const col = idx % GEM_COLS;
    return {
      x: gridOriginX + col * cellSize + cellSize / 2,
      y: gridOriginY + row * cellSize + cellSize / 2,
    };
  }

  function renderGems(
    grid: readonly GemId[],
    highlightSet?: ReadonlySet<number>,
    dropProgress = 1,
  ): void {
    clearContainer(gemsLayer);
    for (let i = 0; i < grid.length; i++) {
      const def = GEM_MAP[grid[i]!];
      const pos = cellCenter(i);
      const col = i % GEM_COLS;
      const node = drawGemNode(def, cellSize, highlightSet?.has(i) ?? false);
      const colLag = Math.max(0, Math.min(1, dropProgress * 1.25 - col * 0.05));
      const eased = Easing.easeOutBounce(colLag);
      node.position.set(pos.x, pos.y - (1 - eased) * 140);
      node.alpha = Math.min(1, colLag * 2);
      gemsLayer.addChild(node);
    }
  }

  function renderSideHud(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    clearContainer(sideHudLayer);

    // Bottom status bar
    const status = new Text({
      text: statusLine,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 11.5,
        fontWeight: "800",
        letterSpacing: 1,
        fill: winDisplay > 0 ? 0xfde047 : 0x94a3b8,
      }),
    });
    status.anchor.set(0.5);
    status.position.set(w / 2, h - 18);
    sideHudLayer.addChild(status);

    if (w < 680) return;

    const boardRight = gridOriginX + GEM_COLS * cellSize;
    const hudX = boardRight + 22;
    const hudW = Math.min(220, w - hudX - 20);
    if (hudW < 140) return;

    // Combo Multiplier Box
    const comboBox = drawRoundedPanel({
      width: hudW,
      height: 102,
      radius: 16,
      fill: comboDisplay > 1 ? 0x2e1065 : 0x111827,
      stroke: comboDisplay > 1 ? 0xfde047 : 0x6366f1,
      strokeWidth: comboDisplay > 1 ? 2 : 1.5,
    });
    comboBox.position.set(hudX, gridOriginY);
    sideHudLayer.addChild(comboBox);

    const comboLbl = new Text({
      text: "CASCADE COMBO",
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 10,
        fontWeight: "800",
        letterSpacing: 1.4,
        fill: 0xc4b5fd,
      }),
    });
    comboLbl.anchor.set(0.5);
    comboLbl.position.set(hudX + hudW / 2, gridOriginY + 22);

    const comboVal = new Text({
      text: `${comboDisplay}x`,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 36,
        fontWeight: "900",
        fill: comboDisplay >= 5 ? 0xfde047 : 0xffffff,
      }),
    });
    comboVal.anchor.set(0.5);
    comboVal.position.set(hudX + hudW / 2, gridOriginY + 64);
    sideHudLayer.addChild(comboLbl, comboVal);

    // Running Spin Win Box
    const winY = gridOriginY + 114;
    const winBox = drawRoundedPanel({
      width: hudW,
      height: 76,
      radius: 16,
      fill: winDisplay > 0 ? 0x064e3b : 0x111827,
      stroke: winDisplay > 0 ? 0x34d399 : 0x334155,
      strokeWidth: 1.5,
    });
    winBox.position.set(hudX, winY);
    sideHudLayer.addChild(winBox);

    const winLbl = new Text({
      text: "SPIN WIN",
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 10,
        fontWeight: "800",
        letterSpacing: 1.4,
        fill: 0x94a3b8,
      }),
    });
    winLbl.anchor.set(0.5);
    winLbl.position.set(hudX + hudW / 2, winY + 20);

    const winVal = new Text({
      text: `${winDisplay.toFixed(2)}x`,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 22,
        fontWeight: "900",
        fill: winDisplay > 0 ? 0x6ee7b7 : 0x64748b,
      }),
    });
    winVal.anchor.set(0.5);
    winVal.position.set(hudX + hudW / 2, winY + 49);
    sideHudLayer.addChild(winLbl, winVal);

    // Compact Top-4 Gem Paytable
    const ptY = winY + 88;
    const ptH = GEM_ROWS * cellSize - (ptY - gridOriginY);
    if (ptH >= 110) {
      const ptBox = drawRoundedPanel({
        width: hudW,
        height: ptH,
        radius: 14,
        fill: 0x0f172a,
        stroke: 0x1e293b,
      });
      ptBox.position.set(hudX, ptY);
      sideHudLayer.addChild(ptBox);

      const topGems = [...GEM_DEFS].reverse().slice(0, 4);
      const rowH = Math.floor((ptH - 16) / 4);
      for (let i = 0; i < topGems.length; i++) {
        const gDef = topGems[i]!;
        const ry = ptY + 8 + i * rowH + rowH / 2;
        const dot = new Graphics();
        dot
          .circle(hudX + 20, ry, 7)
          .fill(gDef.color)
          .stroke({ color: gDef.highlight, width: 1.2 });
        const name = new Text({
          text: gDef.name,
          style: new TextStyle({
            fontFamily: "Inter, system-ui, sans-serif",
            fontSize: 11,
            fontWeight: "700",
            fill: 0xe2e8f0,
          }),
        });
        name.anchor.set(0, 0.5);
        name.position.set(hudX + 34, ry);

        const pay = new Text({
          text: `${gDef.pays[2]}x`,
          style: new TextStyle({
            fontFamily: "JetBrains Mono, ui-monospace, monospace",
            fontSize: 11,
            fontWeight: "800",
            fill: 0xfde047,
          }),
        });
        pay.anchor.set(1, 0.5);
        pay.position.set(hudX + hudW - 14, ry);
        sideHudLayer.addChild(dot, name, pay);
      }
    }
  }

  function layout(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    stageRef.tweens.clear();

    const wide = w >= 680;
    const maxBoardW = wide ? w - 280 : w - 36;
    const maxBoardH = h - 70;
    cellSize = Math.max(
      46,
      Math.min(72, Math.floor(Math.min(maxBoardW / GEM_COLS, maxBoardH / GEM_ROWS))),
    );

    const boardW = cellSize * GEM_COLS;
    const boardH = cellSize * GEM_ROWS;
    gridOriginX = wide ? Math.max(24, (w - boardW - 230) / 2) : (w - boardW) / 2;
    gridOriginY = Math.max(20, Math.floor((h - 32 - boardH) / 2));

    clearContainer(bgLayer);
    const glow = drawRadialGlow(Math.max(w * 0.45, 260), 0x9333ea, 0.19);
    glow.position.set(gridOriginX + boardW / 2, gridOriginY + boardH / 2);
    bgLayer.addChild(glow);

    clearContainer(boardLayer);
    const frame = drawRoundedPanel({
      width: boardW + 16,
      height: boardH + 16,
      radius: 18,
      fill: 0x0f1229,
      stroke: 0x7e22ce,
      strokeWidth: 2,
    });
    frame.position.set(gridOriginX - 8, gridOriginY - 8);
    boardLayer.addChild(frame);

    renderGems(currentGrid);
    renderSideHud();
  }

  layout();

  return {
    async playSpin(outcome) {
      if (!stageRef) return;
      stageRef.tweens.clear();
      comboDisplay = 1;
      winDisplay = 0;
      statusLine = "DROPPING 30 VAULT GEMS...";
      currentGrid = outcome.initialGrid;
      renderSideHud();
      sound.bet();

      // Drop initial 6x5 grid
      await stageRef.tweens.animate({
        durationMs: 420,
        easing: Easing.linear,
        onUpdate: (t) => {
          renderGems(outcome.initialGrid, undefined, t);
        },
      });
      renderGems(outcome.initialGrid);

      // Animate each winning cascade
      let runningWin = 0;
      for (let i = 0; i < outcome.cascades.length; i++) {
        const step = outcome.cascades[i]!;
        const winSet = new Set(step.winningIndices);
        comboDisplay = step.comboMultiplier;
        statusLine = `CASCADE #${i + 1} • ${step.comboMultiplier}x COMBO (+${step.stepMultiplier.toFixed(2)}x)`;
        renderGems(step.gridBefore, winSet);
        renderSideHud();

        sound.gem(i + 2);
        await stageRef.tweens.delay(320);

        // Explode winning gems with colored particle bursts
        for (let idx = 0; idx < step.winningIndices.length; idx += 2) {
          const cellIdx = step.winningIndices[idx]!;
          const pos = cellCenter(cellIdx);
          const def = GEM_MAP[step.gridBefore[cellIdx]!];
          stageRef.particles.burst({
            x: pos.x,
            y: pos.y,
            count: 6,
            colors: [def.color, def.highlight, 0xfde047],
            speedMin: 60,
            speedMax: 180,
          });
        }

        runningWin = Math.round((runningWin + step.stepMultiplier) * 100) / 100;
        winDisplay = runningWin;
        currentGrid = step.gridAfter;
        renderSideHud();

        // Gravity drop new grid
        await stageRef.tweens.animate({
          durationMs: 320,
          easing: Easing.linear,
          onUpdate: (t) => {
            renderGems(step.gridAfter, undefined, 0.35 + t * 0.65);
          },
        });
        renderGems(step.gridAfter);
        await stageRef.tweens.delay(140);
      }

      currentGrid = outcome.finalGrid;
      winDisplay = outcome.totalMultiplier;
      renderGems(currentGrid);

      if (outcome.totalMultiplier >= 10) {
        statusLine = `MEGA CASCADE WIN • ${outcome.totalMultiplier.toFixed(2)}x (${outcome.cascades.length} TUMBLES)!`;
        sound.bigWin();
        stageRef.particles.burst({
          x: gridOriginX + (cellSize * GEM_COLS) / 2,
          y: gridOriginY + (cellSize * GEM_ROWS) / 2,
          count: 46,
          colors: [0xfde047, 0xc084fc, 0x38bdf8, 0x34d399, 0xffffff],
          speedMin: 120,
          speedMax: 320,
        });
      } else if (outcome.totalMultiplier > 0) {
        statusLine = `CASCADE WIN • ${outcome.totalMultiplier.toFixed(2)}x (${outcome.cascades.length} TUMBLE${outcome.cascades.length > 1 ? "S" : ""})`;
        sound.win();
      } else {
        statusLine = "NO 8+ GEM CLUSTER • SPIN AGAIN";
        sound.lose();
      }
      renderSideHud();
    },

    setMuted(muted) {
      sound.setMuted(muted);
    },

    destroy() {
      stage.destroy();
    },
  };
}

import { CASINO_THEME, Easing, PixiStage, drawRadialGlow } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { MINES_GRID_SIZE, type MinesPublicState } from "./logic.js";

export interface MinesRendererHandle {
  syncState(state: MinesPublicState | null): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

interface TileVisual {
  index: number;
  container: Container;
  bg: Graphics;
  icon: Graphics;
  hovered: boolean;
}

function drawGemIcon(g: Graphics, radius: number, dimmed: boolean): void {
  g.clear();
  const alpha = dimmed ? 0.5 : 1;
  g.poly([
    0,
    -radius,
    radius * 0.78,
    -radius * 0.25,
    radius * 0.55,
    radius * 0.85,
    -radius * 0.55,
    radius * 0.85,
    -radius * 0.78,
    -radius * 0.25,
  ]).fill({ color: CASINO_THEME.emerald, alpha });
  g.poly([
    0,
    -radius,
    radius * 0.45,
    -radius * 0.15,
    0,
    radius * 0.85,
    -radius * 0.45,
    -radius * 0.15,
  ]).fill({
    color: CASINO_THEME.emeraldBright,
    alpha: alpha * 0.85,
  });
  g.poly([0, -radius, radius * 0.35, -radius * 0.3, -radius * 0.2, -radius * 0.3]).fill({
    color: 0xffffff,
    alpha: alpha * 0.55,
  });
}

function drawBombIcon(g: Graphics, radius: number, exploded: boolean): void {
  g.clear();
  const color = exploded ? CASINO_THEME.rubyBright : CASINO_THEME.ruby;
  const alpha = exploded ? 1 : 0.65;
  // Spikes
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    g.moveTo(Math.cos(a) * radius * 0.55, Math.sin(a) * radius * 0.55)
      .lineTo(Math.cos(a) * radius * 0.98, Math.sin(a) * radius * 0.98)
      .stroke({ color, width: 3.5, alpha });
  }
  g.circle(0, 0, radius * 0.62).fill({ color: 0x1f2937, alpha });
  g.circle(0, 0, radius * 0.62).stroke({ color, width: 2.5, alpha });
  g.circle(-radius * 0.18, -radius * 0.18, radius * 0.18).fill({
    color: 0xffffff,
    alpha: alpha * 0.45,
  });
  if (exploded) {
    g.circle(0, 0, radius * 0.25).fill(CASINO_THEME.goldBright);
  }
}

export async function mountMinesRenderer(options: {
  container: HTMLElement;
  onTileClick: (tileIndex: number) => void;
  signal?: AbortSignal;
}): Promise<MinesRendererHandle> {
  let state: MinesPublicState | null = null;
  let prevRevealedCount = 0;
  let prevHitMine: number | null = null;
  let width = 800;
  let height = 480;
  let tileSize = 68;

  const root = new Container();
  const boardContainer = new Container();
  const glow = drawRadialGlow(230, CASINO_THEME.cyan, 0.15);

  const hudText = new Text({
    text: "START A ROUND TO REVEAL TILES",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 13,
      fontWeight: "700",
      letterSpacing: 1.5,
      fill: CASINO_THEME.textSecondary,
    }),
  });
  hudText.anchor.set(0.5);

  const tiles: TileVisual[] = [];
  for (let i = 0; i < MINES_GRID_SIZE; i++) {
    const tileContainer = new Container();
    const bg = new Graphics();
    const icon = new Graphics();
    tileContainer.addChild(bg, icon);
    tileContainer.eventMode = "static";

    const tv: TileVisual = {
      index: i,
      container: tileContainer,
      bg,
      icon,
      hovered: false,
    };

    tileContainer.on("pointerover", () => {
      tv.hovered = true;
      renderTile(tv);
    });
    tileContainer.on("pointerout", () => {
      tv.hovered = false;
      renderTile(tv);
    });
    tileContainer.on("pointerdown", () => {
      if (state?.active && !state.revealedSafe.includes(i)) {
        options.onTileClick(i);
      }
    });

    tiles.push(tv);
    boardContainer.addChild(tileContainer);
  }

  root.addChild(glow, hudText, boardContainer);

  const renderTile = (tv: TileVisual) => {
    const half = tileSize / 2;
    const radius = Math.max(8, Math.round(tileSize * 0.16));
    tv.bg.clear();
    tv.icon.clear();

    const isRevealedSafe = state?.revealedSafe.includes(tv.index) ?? false;
    const isHitMine = state?.hitMine === tv.index;
    const isRevealedMine = state?.mines?.includes(tv.index) ?? false;
    const isInteractive = Boolean(state?.active && !isRevealedSafe);
    tv.container.cursor = isInteractive ? "pointer" : "default";

    if (isHitMine) {
      tv.bg
        .roundRect(-half, -half, tileSize, tileSize, radius)
        .fill(0x450a0a)
        .stroke({ color: CASINO_THEME.rubyBright, width: 2.5 });
      drawBombIcon(tv.icon, tileSize * 0.34, true);
    } else if (isRevealedSafe) {
      tv.bg
        .roundRect(-half, -half, tileSize, tileSize, radius)
        .fill(0x064e3b)
        .stroke({ color: CASINO_THEME.emeraldBright, width: 2 });
      drawGemIcon(tv.icon, tileSize * 0.3, false);
    } else if (isRevealedMine) {
      tv.bg
        .roundRect(-half, -half, tileSize, tileSize, radius)
        .fill(0x271219)
        .stroke({ color: CASINO_THEME.ruby, width: 1.5, alpha: 0.7 });
      drawBombIcon(tv.icon, tileSize * 0.3, false);
    } else if (state && !state.active) {
      // Unrevealed safe tile after round ends
      tv.bg
        .roundRect(-half, -half, tileSize, tileSize, radius)
        .fill({ color: CASINO_THEME.bgPanel, alpha: 0.6 })
        .stroke({ color: CASINO_THEME.borderSubtle, width: 1 });
      drawGemIcon(tv.icon, tileSize * 0.22, true);
    } else {
      const fill = tv.hovered && isInteractive ? CASINO_THEME.bgPanelHover : CASINO_THEME.bgPanel;
      const stroke = tv.hovered && isInteractive ? CASINO_THEME.cyan : CASINO_THEME.borderSubtle;
      tv.bg
        .roundRect(-half, -half, tileSize, tileSize, radius)
        .fill(fill)
        .stroke({ color: stroke, width: tv.hovered && isInteractive ? 2 : 1.5 });
      // Subtle inner sheen
      tv.bg
        .roundRect(-half + 4, -half + 4, tileSize - 8, tileSize * 0.22, radius * 0.5)
        .fill({ color: 0xffffff, alpha: tv.hovered && isInteractive ? 0.08 : 0.04 });
    }
  };

  const renderAllTiles = () => {
    for (const tv of tiles) {
      renderTile(tv);
    }
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;

    glow.position.set(w / 2, h / 2);
    hudText.position.set(w / 2, 28);

    const available = Math.min(w - 56, h - 78);
    const gap = Math.max(8, Math.round(available * 0.028));
    tileSize = Math.max(38, Math.floor((available - gap * 4) / 5));
    const gridTotal = tileSize * 5 + gap * 4;
    const startX = -gridTotal / 2 + tileSize / 2;
    const startY = -gridTotal / 2 + tileSize / 2;

    boardContainer.position.set(w / 2, h / 2 + 16);

    for (let i = 0; i < MINES_GRID_SIZE; i++) {
      const row = Math.floor(i / 5);
      const col = i % 5;
      tiles[i]!.container.position.set(
        startX + col * (tileSize + gap),
        startY + row * (tileSize + gap),
      );
    }

    renderAllTiles();
  };

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: CASINO_THEME.bgCanvas,
    signal: options.signal,
    onResize: layout,
  });

  stage.root.addChild(root);
  layout(stage.width, stage.height);

  const animatePop = (tv: TileVisual) => {
    tv.container.scale.set(0.65);
    void stage.tweens.animate({
      durationMs: 220,
      easing: Easing.easeOutBack,
      onUpdate: (p) => {
        tv.container.scale.set(0.65 + 0.35 * p);
      },
    });
  };

  return {
    syncState(nextState: MinesPublicState | null): void {
      const wasActive = state?.active ?? false;
      state = nextState;

      if (!nextState) {
        prevRevealedCount = 0;
        prevHitMine = null;
        hudText.text = "START A ROUND TO REVEAL TILES";
        hudText.style.fill = CASINO_THEME.textSecondary;
        renderAllTiles();
        return;
      }

      const newlyRevealedSafe =
        nextState.revealedSafe.length > prevRevealedCount
          ? nextState.revealedSafe[nextState.revealedSafe.length - 1]
          : undefined;
      const newlyHitMine =
        nextState.hitMine !== null && prevHitMine === null ? nextState.hitMine : null;

      renderAllTiles();

      if (newlyRevealedSafe !== undefined) {
        const tv = tiles[newlyRevealedSafe]!;
        animatePop(tv);
        stage.sound.gem(nextState.revealedSafe.length - 1);
        stage.particles.burst({
          x: boardContainer.x + tv.container.x,
          y: boardContainer.y + tv.container.y,
          count: 16,
          shape: "diamond",
          colors: [CASINO_THEME.emeraldBright, CASINO_THEME.cyan, 0xffffff],
        });
      }

      if (newlyHitMine !== null) {
        const tv = tiles[newlyHitMine]!;
        animatePop(tv);
        stage.sound.boom();
        stage.particles.burst({
          x: boardContainer.x + tv.container.x,
          y: boardContainer.y + tv.container.y,
          count: 34,
          speedMin: 120,
          speedMax: 360,
          colors: [CASINO_THEME.ruby, CASINO_THEME.gold, 0xf97316],
        });
        // Subtle board shake
        const originX = boardContainer.x;
        void stage.tweens.animate({
          durationMs: 260,
          easing: Easing.linear,
          onUpdate: (p) => {
            const decay = 1 - p;
            boardContainer.x = originX + Math.sin(p * Math.PI * 8) * 9 * decay;
          },
        });
      } else if (wasActive && !nextState.active && nextState.hitMine === null) {
        if (nextState.currentMultiplier >= 3) {
          stage.sound.bigWin();
          stage.particles.coinShower(width, height, 34);
        } else {
          stage.sound.win();
        }
      }

      if (nextState.active) {
        hudText.text = `CURRENT ${nextState.currentMultiplier.toFixed(2)}x   •   NEXT GEM ${nextState.nextMultiplier.toFixed(2)}x   •   MINES ${nextState.mineCount}`;
        hudText.style.fill = CASINO_THEME.cyan;
      } else if (nextState.hitMine !== null) {
        hudText.text = "BOOM! HIT A MINE";
        hudText.style.fill = CASINO_THEME.rubyBright;
      } else {
        hudText.text = `CASHED OUT AT ${nextState.currentMultiplier.toFixed(2)}x!`;
        hudText.style.fill = CASINO_THEME.emeraldBright;
      }

      prevRevealedCount = nextState.revealedSafe.length;
      prevHitMine = nextState.hitMine;
    },

    setMuted(muted: boolean): void {
      stage.sound.setMuted(muted);
    },

    destroy(): void {
      stage.destroy();
    },
  };
}

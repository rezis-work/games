import { CASINO_THEME, PixiStage, drawRadialGlow } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  DIFFICULTY_SPECS,
  DRAGON_TOWER_FLOORS,
  type DragonTowerDifficulty,
  type DragonTowerPublicState,
  getDragonTowerLadder,
} from "./logic.js";

export interface DragonTowerRendererHandle {
  setPreviewDifficulty(difficulty: DragonTowerDifficulty): void;
  syncState(state: DragonTowerPublicState | null): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

function fmtMult(m: number): string {
  if (m >= 1000) return `${Math.round(m).toLocaleString()}x`;
  if (m >= 100) return `${Math.round(m)}x`;
  return `${Number(m.toFixed(2))}x`;
}

function drawDragonEgg(g: Graphics, r: number, bright: boolean): void {
  const alpha = bright ? 1 : 0.45;
  g.ellipse(0, 1, r * 0.72, r * 0.94)
    .fill({ color: bright ? CASINO_THEME.gold : CASINO_THEME.emerald, alpha })
    .stroke({ color: 0xfef3c7, width: bright ? 2 : 1, alpha });
  g.ellipse(-r * 0.2, -r * 0.25, r * 0.18, r * 0.28).fill({ color: 0xffffff, alpha: alpha * 0.55 });
}

function drawSkull(g: Graphics, r: number, exploded: boolean): void {
  const color = exploded ? CASINO_THEME.rubyBright : CASINO_THEME.ruby;
  const alpha = exploded ? 1 : 0.55;
  g.circle(0, -r * 0.1, r * 0.68)
    .fill({ color: 0x1f2937, alpha })
    .stroke({ color, width: exploded ? 2.5 : 1.5, alpha });
  // Eyes
  g.circle(-r * 0.24, -r * 0.14, r * 0.16).fill({ color, alpha });
  g.circle(r * 0.24, -r * 0.14, r * 0.16).fill({ color, alpha });
  // Jaw
  g.roundRect(-r * 0.34, r * 0.34, r * 0.68, r * 0.32, 3).fill({ color, alpha });
}

export async function mountDragonTowerRenderer(options: {
  container: HTMLElement;
  initialDifficulty: DragonTowerDifficulty;
  onPickCol: (col: number) => void;
  signal?: AbortSignal;
}): Promise<DragonTowerRendererHandle> {
  let width = 800;
  let height = 460;
  let difficulty: DragonTowerDifficulty = options.initialDifficulty;
  let state: DragonTowerPublicState | null = null;
  let prevCleared = 0;
  let prevHit: number | null = null;
  let stageRef: PixiStage | null = null;

  const root = new Container();
  const glow = drawRadialGlow(250, 0xf97316, 0.16);
  const towerLayer = new Container();
  const hudText = new Text({
    text: "START A CLIMB TO ENTER THE DRAGON TOWER",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 12,
      fontWeight: "800",
      letterSpacing: 1.5,
      fill: CASINO_THEME.textSecondary,
    }),
  });
  hudText.anchor.set(0.5);

  root.addChild(glow, hudText, towerLayer);

  const renderTower = () => {
    stageRef?.tweens.clear();
    for (const c of towerLayer.removeChildren()) c.destroy({ children: true });

    const activeDiff = state?.difficulty ?? difficulty;
    const cols = DIFFICULTY_SPECS[activeDiff].cols;
    const ladder = state?.multiplierLadder ?? getDragonTowerLadder(activeDiff);

    const topPad = 44;
    const botPad = 18;
    const gapY = 6;
    const gapX = 10;
    const rowH = Math.min(
      38,
      Math.floor(
        (height - topPad - botPad - gapY * (DRAGON_TOWER_FLOORS - 1)) / DRAGON_TOWER_FLOORS,
      ),
    );
    const maxGridW = Math.min(440, width - 150);
    const tileW = Math.floor((maxGridW - gapX * (cols - 1)) / cols);
    const gridW = tileW * cols + gapX * (cols - 1);
    const startX = Math.floor(width / 2 - gridW / 2 + 24);
    const totalH = rowH * DRAGON_TOWER_FLOORS + gapY * (DRAGON_TOWER_FLOORS - 1);
    const baseTopY = Math.floor((height - totalH) / 2) + 12;

    for (let floor = 0; floor < DRAGON_TOWER_FLOORS; floor++) {
      // Floor 0 is bottom, Floor 8 is top
      const visualRow = DRAGON_TOWER_FLOORS - 1 - floor;
      const y = baseTopY + visualRow * (rowH + gapY);
      const isCurrentActiveFloor = Boolean(state?.active && state.currentFloor === floor);
      const isCleared = Boolean(state && floor < state.picks.length);
      const isHitFloor = Boolean(state && state.hitCol !== null && state.currentFloor === floor);

      // Left multiplier label
      const multLabel = new Text({
        text: fmtMult(ladder[floor]!),
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: 11,
          fontWeight: "800",
          fill: isCurrentActiveFloor
            ? CASINO_THEME.goldBright
            : isCleared
              ? CASINO_THEME.emeraldBright
              : isHitFloor
                ? CASINO_THEME.rubyBright
                : CASINO_THEME.textMuted,
        }),
      });
      multLabel.anchor.set(1, 0.5);
      multLabel.position.set(startX - 14, y + rowH / 2);
      towerLayer.addChild(multLabel);

      for (let col = 0; col < cols; col++) {
        const x = startX + col * (tileW + gapX);
        const cellContainer = new Container();
        cellContainer.position.set(x + tileW / 2, y + rowH / 2);

        const bg = new Graphics();
        const icon = new Graphics();

        const pickedThis = isCleared && state!.picks[floor] === col;
        const hitThis = isHitFloor && state!.hitCol === col;
        const revealedCell = state?.revealedRows?.[floor]?.[col];

        if (hitThis) {
          bg.roundRect(-tileW / 2, -rowH / 2, tileW, rowH, 8)
            .fill(0x450a0a)
            .stroke({ color: CASINO_THEME.rubyBright, width: 2.5 });
          drawSkull(icon, rowH * 0.36, true);
        } else if (pickedThis) {
          bg.roundRect(-tileW / 2, -rowH / 2, tileW, rowH, 8)
            .fill(0x064e3b)
            .stroke({ color: CASINO_THEME.goldBright, width: 2 });
          drawDragonEgg(icon, rowH * 0.34, true);
        } else if (revealedCell === "skull") {
          bg.roundRect(-tileW / 2, -rowH / 2, tileW, rowH, 8)
            .fill(0x271219)
            .stroke({ color: CASINO_THEME.ruby, width: 1, alpha: 0.6 });
          drawSkull(icon, rowH * 0.3, false);
        } else if (revealedCell === "egg") {
          bg.roundRect(-tileW / 2, -rowH / 2, tileW, rowH, 8)
            .fill({ color: CASINO_THEME.bgPanel, alpha: 0.65 })
            .stroke({ color: CASINO_THEME.borderSubtle, width: 1 });
          drawDragonEgg(icon, rowH * 0.28, false);
        } else if (isCurrentActiveFloor) {
          bg.roundRect(-tileW / 2, -rowH / 2, tileW, rowH, 8)
            .fill(0x1e293b)
            .stroke({ color: 0xf97316, width: 2 });
          bg.roundRect(-tileW / 2 + 4, -rowH / 2 + 3, tileW - 8, rowH * 0.25, 4).fill({
            color: 0xfbbf24,
            alpha: 0.14,
          });
          cellContainer.eventMode = "static";
          cellContainer.cursor = "pointer";
          cellContainer.on("pointerover", () => {
            if (!cellContainer.destroyed) cellContainer.scale.set(1.03);
          });
          cellContainer.on("pointerout", () => {
            if (!cellContainer.destroyed) cellContainer.scale.set(1);
          });
          cellContainer.on("pointerdown", () => {
            options.onPickCol(col);
          });
        } else {
          bg.roundRect(-tileW / 2, -rowH / 2, tileW, rowH, 8)
            .fill({ color: CASINO_THEME.bgPanel, alpha: 0.55 })
            .stroke({ color: CASINO_THEME.borderSubtle, width: 1, alpha: 0.6 });
        }

        cellContainer.addChild(bg, icon);
        towerLayer.addChild(cellContainer);
      }
    }
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;
    glow.position.set(w / 2, h / 2);
    hudText.position.set(w / 2, 22);
    renderTower();
  };

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: CASINO_THEME.bgCanvas,
    signal: options.signal,
    onResize: layout,
  });
  stageRef = stage;
  stage.root.addChild(root);
  layout(stage.width, stage.height);

  return {
    setPreviewDifficulty(nextDiff: DragonTowerDifficulty): void {
      difficulty = nextDiff;
      if (!state?.active) {
        renderTower();
      }
    },

    syncState(nextState: DragonTowerPublicState | null): void {
      const wasActive = state?.active ?? false;
      state = nextState;

      if (!nextState) {
        prevCleared = 0;
        prevHit = null;
        hudText.text = "START A CLIMB TO ENTER THE DRAGON TOWER";
        hudText.style.fill = CASINO_THEME.textSecondary;
        renderTower();
        return;
      }

      difficulty = nextState.difficulty;
      renderTower();

      if (nextState.picks.length > prevCleared) {
        stage.sound.gem(nextState.picks.length - 1);
        stage.particles.burst({
          x: width / 2,
          y: height * 0.5,
          count: 16,
          shape: "diamond",
          colors: [CASINO_THEME.goldBright, 0xf97316, CASINO_THEME.emeraldBright],
        });
      }

      if (nextState.hitCol !== null && prevHit === null) {
        stage.sound.boom();
        stage.particles.burst({
          x: width / 2,
          y: height * 0.5,
          count: 34,
          speedMin: 120,
          speedMax: 360,
          colors: [CASINO_THEME.ruby, 0xf97316, CASINO_THEME.gold],
        });
      } else if (wasActive && !nextState.active && nextState.hitCol === null) {
        if (nextState.currentMultiplier >= 4) {
          stage.sound.bigWin();
          stage.particles.coinShower(width, height, 38);
        } else {
          stage.sound.win();
        }
      }

      if (nextState.active) {
        hudText.text = `FLOOR ${nextState.currentFloor + 1}/9  •  CURRENT ${fmtMult(nextState.currentMultiplier)}  •  NEXT ${fmtMult(nextState.nextMultiplier)}`;
        hudText.style.fill = 0xfb923c;
      } else if (nextState.hitCol !== null) {
        hudText.text = `DRAGON SKULL ON FLOOR ${nextState.currentFloor + 1}!`;
        hudText.style.fill = CASINO_THEME.rubyBright;
      } else {
        hudText.text = `CONQUERED AT ${fmtMult(nextState.currentMultiplier)}!`;
        hudText.style.fill = CASINO_THEME.emeraldBright;
      }

      prevCleared = nextState.picks.length;
      prevHit = nextState.hitCol;
    },

    setMuted(muted: boolean): void {
      stage.sound.setMuted(muted);
    },

    destroy(): void {
      stage.destroy();
    },
  };
}

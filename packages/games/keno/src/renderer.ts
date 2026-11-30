import { CASINO_THEME, Easing, PixiStage, drawRadialGlow } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { KENO_BOARD_SIZE, type KenoOutcome, type KenoRisk, getKenoPaytable } from "./logic.js";

export interface KenoRendererHandle {
  setSelection(picks: readonly number[], risk: KenoRisk): void;
  playDraw(outcome: KenoOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

interface KenoTile {
  num: number;
  container: Container;
  bg: Graphics;
  label: Text;
  hovered: boolean;
}

const COLS = 8;
const ROWS = 5;

function fmtMult(m: number): string {
  if (m === 0) return "0x";
  if (m >= 100) return `${Math.round(m)}x`;
  if (m >= 10) return `${Number(m.toFixed(1))}x`;
  return `${Number(m.toFixed(2))}x`;
}

export async function mountKenoRenderer(options: {
  container: HTMLElement;
  initialPicks: readonly number[];
  initialRisk: KenoRisk;
  onToggleNumber: (num: number) => void;
  signal?: AbortSignal;
}): Promise<KenoRendererHandle> {
  let picks = new Set<number>(options.initialPicks);
  let risk: KenoRisk = options.initialRisk;
  let drawnSet = new Set<number>();
  let drawing = false;
  let activeHitCount = -1;
  let width = 800;
  let height = 460;
  let tileW = 70;
  let tileH = 54;

  const root = new Container();
  const glow = drawRadialGlow(250, 0x14b8a6, 0.14);
  const boardLayer = new Container();
  const ladderLayer = new Container();

  const headerText = new Text({
    text: "PICK 1–10 NUMBERS ON THE BOARD",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 13,
      fontWeight: "700",
      letterSpacing: 1.5,
      fill: CASINO_THEME.textSecondary,
    }),
  });
  headerText.anchor.set(0.5);

  const tiles: KenoTile[] = [];
  for (let n = 1; n <= KENO_BOARD_SIZE; n++) {
    const tileContainer = new Container();
    const bg = new Graphics();
    const label = new Text({
      text: `${n}`,
      style: new TextStyle({
        fontFamily: CASINO_THEME.fontMono,
        fontSize: 16,
        fontWeight: "800",
        fill: CASINO_THEME.textPrimary,
      }),
    });
    label.anchor.set(0.5);
    tileContainer.addChild(bg, label);
    tileContainer.eventMode = "static";
    tileContainer.cursor = "pointer";

    const tile: KenoTile = { num: n, container: tileContainer, bg, label, hovered: false };
    tileContainer.on("pointerover", () => {
      tile.hovered = true;
      renderTile(tile);
    });
    tileContainer.on("pointerout", () => {
      tile.hovered = false;
      renderTile(tile);
    });
    tileContainer.on("pointerdown", () => {
      if (!drawing) {
        options.onToggleNumber(n);
      }
    });

    tiles.push(tile);
    boardLayer.addChild(tileContainer);
  }

  root.addChild(glow, headerText, boardLayer, ladderLayer);

  const renderTile = (tile: KenoTile) => {
    const isPicked = picks.has(tile.num);
    const isDrawn = drawnSet.has(tile.num);
    const isHit = isPicked && isDrawn;

    tile.container.cursor = drawing ? "default" : "pointer";
    tile.bg.clear();
    const hw = tileW / 2;
    const hh = tileH / 2;

    if (isHit) {
      tile.bg
        .roundRect(-hw, -hh, tileW, tileH, 10)
        .fill(0x064e3b)
        .stroke({ color: CASINO_THEME.emeraldBright, width: 2.5 });
      tile.label.style.fill = CASINO_THEME.goldBright;
    } else if (isDrawn) {
      tile.bg
        .roundRect(-hw, -hh, tileW, tileH, 10)
        .fill(0x3b1219)
        .stroke({ color: CASINO_THEME.ruby, width: 1.8 });
      tile.label.style.fill = CASINO_THEME.rubyBright;
    } else if (isPicked) {
      tile.bg
        .roundRect(-hw, -hh, tileW, tileH, 10)
        .fill(0x134e4a)
        .stroke({ color: 0x2dd4bf, width: 2 });
      tile.label.style.fill = 0xffffff;
    } else {
      tile.bg
        .roundRect(-hw, -hh, tileW, tileH, 10)
        .fill(tile.hovered && !drawing ? CASINO_THEME.bgPanelHover : CASINO_THEME.bgPanel)
        .stroke({
          color: tile.hovered && !drawing ? 0x2dd4bf : CASINO_THEME.borderSubtle,
          width: 1.2,
        });
      tile.label.style.fill = CASINO_THEME.textSecondary;
    }
  };

  const renderAllTiles = () => {
    for (const tile of tiles) renderTile(tile);
  };

  const renderLadder = () => {
    for (const c of ladderLayer.removeChildren()) c.destroy({ children: true });
    if (picks.size === 0) return;

    const paytable = getKenoPaytable(picks.size, risk);
    const count = paytable.length;
    const gap = 6;
    const maxW = width - 48;
    const boxW = Math.min(68, Math.floor((maxW - gap * (count - 1)) / count));
    const boxH = 40;
    const totalW = count * boxW + (count - 1) * gap;
    const startX = width / 2 - totalW / 2;
    const y = height - boxH - 16;

    paytable.forEach((mult, hits) => {
      const active = activeHitCount === hits;
      const box = new Container();
      const bg = new Graphics();
      bg.roundRect(0, 0, boxW, boxH, 8)
        .fill(active ? (mult > 0 ? 0x065f46 : 0x450a0a) : CASINO_THEME.bgPanel)
        .stroke({
          color: active
            ? mult > 0
              ? CASINO_THEME.emeraldBright
              : CASINO_THEME.rubyBright
            : CASINO_THEME.borderSubtle,
          width: active ? 2 : 1,
        });

      const multTxt = new Text({
        text: fmtMult(mult),
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: count >= 9 ? 10 : 11,
          fontWeight: "800",
          fill: mult > 0 ? CASINO_THEME.goldBright : CASINO_THEME.textMuted,
        }),
      });
      multTxt.anchor.set(0.5);
      multTxt.position.set(boxW / 2, 13);

      const hitTxt = new Text({
        text: `${hits}×`,
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: 9,
          fontWeight: "600",
          fill: active ? 0xffffff : CASINO_THEME.textMuted,
        }),
      });
      hitTxt.anchor.set(0.5);
      hitTxt.position.set(boxW / 2, 29);

      box.addChild(bg, multTxt, hitTxt);
      box.position.set(startX + hits * (boxW + gap), y);
      ladderLayer.addChild(box);
    });
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;
    glow.position.set(w / 2, h * 0.45);
    headerText.position.set(w / 2, 24);

    const gap = 8;
    const usableW = w - 56;
    const usableH = h - 122;
    tileW = Math.min(76, Math.floor((usableW - gap * (COLS - 1)) / COLS));
    tileH = Math.min(58, Math.floor((usableH - gap * (ROWS - 1)) / ROWS));

    const gridW = COLS * tileW + (COLS - 1) * gap;
    const gridH = ROWS * tileH + (ROWS - 1) * gap;
    boardLayer.position.set(w / 2, 46 + gridH / 2);

    const startX = -gridW / 2 + tileW / 2;
    const startY = -gridH / 2 + tileH / 2;
    for (let i = 0; i < KENO_BOARD_SIZE; i++) {
      const r = Math.floor(i / COLS);
      const c = i % COLS;
      tiles[i]!.container.position.set(startX + c * (tileW + gap), startY + r * (tileH + gap));
    }

    renderAllTiles();
    renderLadder();
  };

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: CASINO_THEME.bgCanvas,
    signal: options.signal,
    onResize: layout,
  });

  stage.root.addChild(root);
  layout(stage.width, stage.height);

  const popTile = (tile: KenoTile) => {
    tile.container.scale.set(0.72);
    void stage.tweens.animate({
      durationMs: 200,
      easing: Easing.easeOutBack,
      onUpdate: (p) => {
        tile.container.scale.set(0.72 + 0.28 * p);
      },
    });
  };

  return {
    setSelection(nextPicks: readonly number[], nextRisk: KenoRisk): void {
      picks = new Set(nextPicks);
      risk = nextRisk;
      if (!drawing) {
        drawnSet = new Set();
        activeHitCount = -1;
        headerText.text =
          picks.size > 0
            ? `${picks.size} SELECTED (${risk.toUpperCase()} RISK)  •  READY TO DRAW`
            : "CLICK 1–10 NUMBERS ON THE BOARD";
        headerText.style.fill = CASINO_THEME.textSecondary;
      }
      renderAllTiles();
      renderLadder();
    },

    async playDraw(outcome: KenoOutcome): Promise<void> {
      drawing = true;
      picks = new Set(outcome.picks);
      risk = outcome.risk;
      drawnSet = new Set();
      activeHitCount = 0;
      renderAllTiles();
      renderLadder();

      stage.sound.bet();
      headerText.text = "DRAWING 10 NUMBERS...";
      headerText.style.fill = 0x2dd4bf;

      let hitsSoFar = 0;
      for (const num of outcome.drawn) {
        if (stage.isDestroyed) return;
        drawnSet.add(num);
        const tile = tiles[num - 1]!;
        const isHit = picks.has(num);

        renderTile(tile);
        popTile(tile);

        if (isHit) {
          hitsSoFar += 1;
          activeHitCount = hitsSoFar;
          stage.sound.gem(hitsSoFar - 1);
          stage.particles.burst({
            x: boardLayer.x + tile.container.x,
            y: boardLayer.y + tile.container.y,
            count: 16,
            shape: "diamond",
            colors: [CASINO_THEME.emeraldBright, CASINO_THEME.goldBright, 0xffffff],
          });
        } else {
          stage.sound.tick(0.95);
        }
        renderLadder();
        await stage.tweens.delay(105);
      }

      drawing = false;
      activeHitCount = outcome.hitCount;
      renderAllTiles();
      renderLadder();

      if (outcome.won) {
        headerText.text = `${outcome.hitCount} HIT${outcome.hitCount === 1 ? "" : "S"}  •  WON ${fmtMult(outcome.multiplier)}!`;
        headerText.style.fill = CASINO_THEME.emeraldBright;
        if (outcome.multiplier >= 5) {
          stage.sound.bigWin();
          stage.particles.coinShower(width, height, 34);
        } else {
          stage.sound.win();
        }
      } else {
        headerText.text = `${outcome.hitCount} HIT${outcome.hitCount === 1 ? "" : "S"}  •  NO PAYOUT`;
        headerText.style.fill = CASINO_THEME.rubyBright;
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

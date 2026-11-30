import { Easing, PixiStage, SoundEngine, drawRadialGlow, drawRoundedPanel } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { SLIDE_TABLES, type SlideOutcome, type SlideRisk, type SlideTier } from "./logic.js";

export interface SlideRendererOptions {
  readonly container: HTMLElement;
  readonly initialRisk?: SlideRisk;
  readonly signal?: AbortSignal;
}

export interface SlideRendererHandle {
  setRisk(risk: SlideRisk): void;
  playSlide(outcome: SlideOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

const TILE_W = 116;
const TILE_H = 148;
const TILE_GAP = 10;
const TILE_STRIDE = TILE_W + TILE_GAP;
const TOTAL_TILES = 64;
const WIN_INDEX = 50;

function seededNext(state: { s: number }): number {
  state.s = (Math.imul(state.s, 1664525) + 1013904223) >>> 0;
  return state.s / 0x100000000;
}

function buildVisualRibbon(risk: SlideRisk, winningTier: SlideTier, seed: number): SlideTier[] {
  const tiers = SLIDE_TABLES[risk];
  const state = { s: (seed ^ 0x9e3779b9) >>> 0 };
  const result: SlideTier[] = [];

  // Visual showcase weights keep common tiers dominant while occasionally
  // letting rare 25x / 100x / 250x tiles flash past for suspense.
  const visualWeights = tiers.map((t) => Math.max(t.weight, 140));
  const totalVisual = visualWeights.reduce((a, b) => a + b, 0);

  for (let i = 0; i < TOTAL_TILES; i++) {
    if (i === WIN_INDEX) {
      result.push(winningTier);
      continue;
    }
    const r = seededNext(state) * totalVisual;
    let acc = 0;
    let picked = tiers[0]!;
    for (let j = 0; j < tiers.length; j++) {
      acc += visualWeights[j]!;
      if (r < acc) {
        picked = tiers[j]!;
        break;
      }
    }
    result.push(picked);
  }
  return result;
}

function rarityTag(tier: SlideTier): string {
  switch (tier.rarity) {
    case "bust":
      return "EMPTY";
    case "common":
      return "COMMON";
    case "uncommon":
      return "UNCOMMON";
    case "rare":
      return "RARE";
    case "epic":
      return "EPIC";
    case "mythic":
      return "MYTHIC";
    case "rosegold":
      return "ROSE";
    case "gold":
      return "GOLD";
    case "vault":
      return "VAULT";
    case "obsidian":
      return "JACKPOT";
  }
}

function buildTileGraphic(tier: SlideTier, highlight = false): Container {
  const card = new Container();

  const bg = new Graphics();
  bg.roundRect(-TILE_W / 2, -TILE_H / 2, TILE_W, TILE_H, 14)
    .fill({ color: tier.color, alpha: 0.96 })
    .stroke({
      color: highlight ? 0xfef08a : tier.accent,
      width: highlight ? 3.5 : 1.8,
      alpha: highlight ? 1 : 0.78,
    });

  // Top & bottom rarity bars
  bg.roundRect(-TILE_W / 2 + 12, -TILE_H / 2 + 6, TILE_W - 24, 4, 2).fill({
    color: tier.accent,
    alpha: 0.95,
  });
  bg.roundRect(-TILE_W / 2 + 12, TILE_H / 2 - 10, TILE_W - 24, 4, 2).fill({
    color: tier.accent,
    alpha: 0.95,
  });

  // Subtle center diamond emblem
  const emblem = new Graphics();
  const r = tier.multiplier >= 25 ? 24 : 18;
  emblem
    .poly([0, -r - 12, r * 0.85, -12, 0, r - 12, -r * 0.85, -12])
    .fill({ color: tier.accent, alpha: tier.multiplier >= 10 ? 0.34 : 0.18 })
    .stroke({ color: tier.accent, width: 1.5, alpha: 0.7 });

  const multText = new Text({
    text: tier.label,
    style: new TextStyle({
      fontFamily: "JetBrains Mono, ui-monospace, monospace",
      fontSize: tier.label.length >= 4 ? 22 : 25,
      fontWeight: "900",
      fill: tier.multiplier >= 25 ? 0xfef08a : 0xf8fafc,
      dropShadow: { color: 0x000000, alpha: 0.5, blur: 4, distance: 1 },
    }),
  });
  multText.anchor.set(0.5);
  multText.y = 14;

  const badge = new Text({
    text: rarityTag(tier),
    style: new TextStyle({
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 1.4,
      fill: tier.accent,
    }),
  });
  badge.anchor.set(0.5);
  badge.y = 46;

  card.addChild(bg, emblem, multText, badge);
  return card;
}

export async function mountSlideRenderer(
  options: SlideRendererOptions,
): Promise<SlideRendererHandle> {
  const sound = new SoundEngine();
  let risk: SlideRisk = options.initialRisk ?? "standard";
  let history: SlideTier[] = [];
  let activeOutcome: SlideOutcome | null = null;
  let stageRef: PixiStage | null = null;
  let ribbonTrack: Container | null = null;
  let ribbonCenterX = 480;
  let currentTrackX = 0;

  const bgLayer = new Container();
  const historyLayer = new Container();
  const windowLayer = new Container();
  const pointerLayer = new Container();
  const statusLayer = new Container();
  const paytableLayer = new Container();
  let ribbonContainer: Container | null = null;

  const statusText = new Text({
    text: "CHOOSE RISK & SPIN THE CASE RIBBON",
    style: new TextStyle({
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 13,
      fontWeight: "800",
      letterSpacing: 1.4,
      fill: 0x94a3b8,
    }),
  });
  statusText.anchor.set(0.5);
  statusLayer.addChild(statusText);

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x090e1c,
    signal: options.signal,
    onResize: () => layout(),
  });
  stageRef = stage;

  stage.root.addChild(bgLayer, historyLayer, windowLayer, pointerLayer, statusLayer, paytableLayer);

  function clearContainer(c: Container): void {
    const removed = c.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }
  }

  function populateRibbon(tiles: SlideTier[], highlightIndex = -1): void {
    if (!ribbonTrack || ribbonTrack.destroyed) return;
    clearContainer(ribbonTrack);
    for (let i = 0; i < tiles.length; i++) {
      const card = buildTileGraphic(tiles[i]!, i === highlightIndex);
      card.x = i * TILE_STRIDE;
      card.y = 0;
      ribbonTrack.addChild(card);
    }
  }

  function renderHistory(w: number): void {
    clearContainer(historyLayer);
    const recent = history.slice(0, 9);
    const pillW = 58;
    const gap = 8;
    const totalW = recent.length * (pillW + gap) - gap;
    const startX = (w - totalW) / 2;

    for (let i = 0; i < recent.length; i++) {
      const tier = recent[i]!;
      const pill = new Graphics();
      pill
        .roundRect(startX + i * (pillW + gap), 16, pillW, 24, 12)
        .fill({ color: tier.color, alpha: 0.9 })
        .stroke({ color: tier.accent, width: 1.2, alpha: 0.8 });
      const label = new Text({
        text: tier.label,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 11,
          fontWeight: "800",
          fill: tier.multiplier >= 10 ? 0xfef08a : 0xf8fafc,
        }),
      });
      label.anchor.set(0.5);
      label.position.set(startX + i * (pillW + gap) + pillW / 2, 28);
      historyLayer.addChild(pill, label);
    }
  }

  function renderPaytable(w: number, h: number): void {
    clearContainer(paytableLayer);
    const tiers = SLIDE_TABLES[risk];
    const padX = Math.max(20, (w - 760) / 2);
    const availW = w - padX * 2;
    const gap = 6;
    const cellW = Math.floor((availW - gap * (tiers.length - 1)) / tiers.length);
    const y = h - 64;

    for (let i = 0; i < tiers.length; i++) {
      const tier = tiers[i]!;
      const x = padX + i * (cellW + gap);
      const isWinner = activeOutcome !== null && activeOutcome.tier.id === tier.id;
      const box = new Graphics();
      box
        .roundRect(x, y, cellW, 46, 10)
        .fill({ color: tier.color, alpha: isWinner ? 0.95 : 0.45 })
        .stroke({
          color: isWinner ? 0xfef08a : tier.accent,
          width: isWinner ? 2 : 1,
          alpha: isWinner ? 1 : 0.45,
        });

      const mult = new Text({
        text: tier.label,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 12,
          fontWeight: "800",
          fill: tier.multiplier >= 25 ? 0xfef08a : 0xf8fafc,
        }),
      });
      mult.anchor.set(0.5);
      mult.position.set(x + cellW / 2, y + 15);

      const pct = new Text({
        text: `${(tier.weight / 100).toFixed(tier.weight < 10 ? 2 : 1)}%`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 9.5,
          fontWeight: "600",
          fill: 0xcbd5e1,
        }),
      });
      pct.anchor.set(0.5);
      pct.position.set(x + cellW / 2, y + 33);

      paytableLayer.addChild(box, mult, pct);
    }
  }

  function layout(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    stageRef.tweens.clear();

    clearContainer(bgLayer);
    const glowColor = activeOutcome ? activeOutcome.tier.accent : 0xf59e0b;
    const glow = drawRadialGlow(Math.max(w * 0.46, 260), glowColor, 0.16);
    glow.position.set(w / 2, h * 0.44);
    bgLayer.addChild(glow);

    // Subtle horizontal scanlines
    const grid = new Graphics();
    for (let y = 40; y < h; y += 36) {
      grid.moveTo(0, y).lineTo(w, y).stroke({ color: 0x1e293b, width: 1, alpha: 0.25 });
    }
    bgLayer.addChild(grid);

    // Ribbon window frame
    const winW = Math.min(w - 40, 820);
    const winH = TILE_H + 34;
    const winX = (w - winW) / 2;
    const winY = Math.max(58, h * 0.44 - winH / 2);
    ribbonCenterX = winX + winW / 2;

    if (ribbonContainer) {
      ribbonContainer.mask = null;
      ribbonContainer = null;
      ribbonTrack = null;
    }
    clearContainer(windowLayer);
    const frame = drawRoundedPanel({
      width: winW,
      height: winH,
      radius: 18,
      fill: 0x0b1224,
      stroke: 0x334155,
    });
    frame.position.set(winX, winY);
    windowLayer.addChild(frame);

    const mask = new Graphics();
    mask.roundRect(winX + 4, winY + 4, winW - 8, winH - 8, 15).fill(0xffffff);
    windowLayer.addChild(mask);

    ribbonContainer = new Container();
    ribbonTrack = new Container();
    ribbonTrack.y = winY + winH / 2;
    ribbonContainer.addChild(ribbonTrack);
    ribbonContainer.mask = mask;
    windowLayer.addChild(ribbonContainer);

    // Left/right edge shade gradients
    const shade = new Graphics();
    shade.rect(winX + 4, winY + 4, 64, winH - 8).fill({ color: 0x090e1c, alpha: 0.65 });
    shade.rect(winX + winW - 68, winY + 4, 64, winH - 8).fill({ color: 0x090e1c, alpha: 0.65 });
    windowLayer.addChild(shade);

    // Center golden pointer + top/bottom triangles
    clearContainer(pointerLayer);
    const pointer = new Graphics();
    pointer
      .moveTo(ribbonCenterX, winY - 2)
      .lineTo(ribbonCenterX, winY + winH + 2)
      .stroke({ color: 0xfbbf24, width: 3, alpha: 0.95 });
    // Top chevron
    pointer
      .poly([ribbonCenterX - 11, winY - 10, ribbonCenterX + 11, winY - 10, ribbonCenterX, winY + 6])
      .fill(0xfbbf24);
    // Bottom chevron
    pointer
      .poly([
        ribbonCenterX - 11,
        winY + winH + 10,
        ribbonCenterX + 11,
        winY + winH + 10,
        ribbonCenterX,
        winY + winH - 6,
      ])
      .fill(0xfbbf24);
    pointerLayer.addChild(pointer);

    statusText.position.set(w / 2, winY + winH + 34);

    // Populate initial / settled ribbon
    if (activeOutcome) {
      const tiles = buildVisualRibbon(
        activeOutcome.risk,
        activeOutcome.tier,
        activeOutcome.visualSeed,
      );
      populateRibbon(tiles, WIN_INDEX);
      currentTrackX = ribbonCenterX - (WIN_INDEX + activeOutcome.stopOffsetRatio) * TILE_STRIDE;
      ribbonTrack.x = currentTrackX;
    } else {
      const idleTiles = buildVisualRibbon(
        risk,
        SLIDE_TABLES[risk][3] ?? SLIDE_TABLES[risk][0]!,
        42,
      );
      populateRibbon(idleTiles, -1);
      currentTrackX = ribbonCenterX - 10 * TILE_STRIDE;
      ribbonTrack.x = currentTrackX;
    }

    renderHistory(w);
    renderPaytable(w, h);
  }

  layout();

  return {
    setRisk(nextRisk) {
      risk = nextRisk;
      activeOutcome = null;
      statusText.text = `${nextRisk.toUpperCase()} CASE READY • SPIN TO REVEAL`;
      statusText.style.fill = 0x94a3b8;
      layout();
    },

    async playSlide(outcome) {
      risk = outcome.risk;
      activeOutcome = null;
      statusText.text = "SLIDING CASE RIBBON...";
      statusText.style.fill = 0xfbbf24;

      const tiles = buildVisualRibbon(outcome.risk, outcome.tier, outcome.visualSeed);
      populateRibbon(tiles, -1);

      const startIdx = 4;
      const startX = ribbonCenterX - startIdx * TILE_STRIDE;
      const targetX = ribbonCenterX - (WIN_INDEX + outcome.stopOffsetRatio) * TILE_STRIDE;
      currentTrackX = startX;

      if (ribbonTrack) {
        ribbonTrack.x = startX;
      }

      sound.click();
      let lastCrossed = startIdx;

      await stage.tweens.animate({
        durationMs: 2500,
        easing: Easing.easeOutQuint,
        onUpdate: (t) => {
          if (!ribbonTrack || ribbonTrack.destroyed) return;
          const x = startX + (targetX - startX) * t;
          ribbonTrack.x = x;
          currentTrackX = x;

          const currentTileIdx = Math.floor((ribbonCenterX - x) / TILE_STRIDE + 0.5);
          if (currentTileIdx > lastCrossed) {
            lastCrossed = currentTileIdx;
            const passed = tiles[Math.min(tiles.length - 1, Math.max(0, currentTileIdx))];
            const pitch = passed && passed.multiplier >= 10 ? 1.45 : 0.8 + (1 - t) * 0.45;
            sound.tick(pitch);
          }
        },
      });

      activeOutcome = outcome;
      history = [outcome.tier, ...history].slice(0, 12);

      // Highlight winning tile in place without moving track
      populateRibbon(tiles, WIN_INDEX);
      if (ribbonTrack && !ribbonTrack.destroyed) {
        ribbonTrack.x = targetX;
      }

      if (outcome.tier.multiplier >= 10) {
        statusText.text = `${outcome.tier.label} • ${rarityTag(outcome.tier)} JACKPOT!`;
        statusText.style.fill = 0xfde047;
        sound.bigWin();
        stage.particles.burst({
          x: ribbonCenterX,
          y: stage.height * 0.44,
          count: 42,
          colors: [0xfde047, 0xfbbf24, outcome.tier.accent, 0xffffff],
          speedMin: 120,
          speedMax: 340,
        });
      } else if (outcome.tier.multiplier >= 1) {
        statusText.text = `${outcome.tier.label} • ${rarityTag(outcome.tier)} WIN`;
        statusText.style.fill = 0x34d399;
        sound.win();
        stage.particles.burst({
          x: ribbonCenterX,
          y: stage.height * 0.44,
          count: 20,
          colors: [0x34d399, outcome.tier.accent, 0xffffff],
          speedMin: 90,
          speedMax: 220,
        });
      } else {
        statusText.text = `${outcome.tier.label} • ${rarityTag(outcome.tier)}`;
        statusText.style.fill = 0x94a3b8;
        sound.lose();
      }

      renderHistory(stage.width);
      renderPaytable(stage.width, stage.height);
    },

    setMuted(muted) {
      sound.setMuted(muted);
    },

    destroy() {
      stage.destroy();
    },
  };
}

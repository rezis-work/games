import {
  Easing,
  PixiStage,
  SoundEngine,
  createPlayingCard,
  drawRadialGlow,
  drawRoundedPanel,
} from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import type { BaccaratCard, BaccaratOutcome, BaccaratWinner } from "./logic.js";

export interface BaccaratRendererOptions {
  readonly container: HTMLElement;
  readonly signal?: AbortSignal;
}

export interface BaccaratRendererHandle {
  playDeal(outcome: BaccaratOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

interface RoadEntry {
  readonly winner: BaccaratWinner;
  readonly natural: boolean;
}

export async function mountBaccaratRenderer(
  options: BaccaratRendererOptions,
): Promise<BaccaratRendererHandle> {
  const sound = new SoundEngine();
  let stageRef: PixiStage | null = null;
  let lastOutcome: BaccaratOutcome | null = null;
  const roadmap: RoadEntry[] = [];

  const bgLayer = new Container();
  const tableLayer = new Container();
  const cardsLayer = new Container();
  const hudLayer = new Container();
  const roadLayer = new Container();

  let playerZoneX = 240;
  let bankerZoneX = 640;
  let cardRowY = 180;
  let bannerY = 290;

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x051c16,
    signal: options.signal,
    onResize: () => layout(),
  });
  stageRef = stage;

  stage.root.addChild(bgLayer, tableLayer, cardsLayer, hudLayer, roadLayer);

  function clearContainer(c: Container): void {
    const removed = c.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }
  }

  function renderHud(
    playerScore: number | null,
    bankerScore: number | null,
    bannerText: string,
    bannerColor: number,
    winner: BaccaratWinner | null,
  ): void {
    if (!stageRef) return;
    const w = stageRef.width;
    clearContainer(hudLayer);

    // Player header + score pill
    const pBadge = drawRoundedPanel({
      width: 170,
      height: 36,
      radius: 18,
      fill: winner === "player" ? 0x1d4ed8 : 0x0f172a,
      stroke: winner === "player" ? 0x93c5fd : 0x3b82f6,
      strokeWidth: winner === "player" ? 2.5 : 1.5,
    });
    pBadge.position.set(playerZoneX - 85, 30);
    hudLayer.addChild(pBadge);

    const pTitle = new Text({
      text: playerScore === null ? "PLAYER" : `PLAYER  •  ${playerScore}`,
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 13,
        fontWeight: "900",
        letterSpacing: 1.2,
        fill: winner === "player" ? 0xffffff : 0x93c5fd,
      }),
    });
    pTitle.anchor.set(0.5);
    pTitle.position.set(playerZoneX, 48);
    hudLayer.addChild(pTitle);

    // Banker header + score pill
    const bBadge = drawRoundedPanel({
      width: 170,
      height: 36,
      radius: 18,
      fill: winner === "banker" ? 0xb91c1c : 0x0f172a,
      stroke: winner === "banker" ? 0xfca5a5 : 0xef4444,
      strokeWidth: winner === "banker" ? 2.5 : 1.5,
    });
    bBadge.position.set(bankerZoneX - 85, 30);
    hudLayer.addChild(bBadge);

    const bTitle = new Text({
      text: bankerScore === null ? "BANKER" : `BANKER  •  ${bankerScore}`,
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 13,
        fontWeight: "900",
        letterSpacing: 1.2,
        fill: winner === "banker" ? 0xffffff : 0xfca5a5,
      }),
    });
    bTitle.anchor.set(0.5);
    bTitle.position.set(bankerZoneX, 48);
    hudLayer.addChild(bTitle);

    // Center result callout
    const banner = new Text({
      text: bannerText,
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 14,
        fontWeight: "900",
        letterSpacing: 1.4,
        fill: bannerColor,
      }),
    });
    banner.anchor.set(0.5);
    banner.position.set(w / 2, bannerY);
    hudLayer.addChild(banner);
  }

  function renderRoadmap(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    clearContainer(roadLayer);

    const boardW = Math.min(w - 36, 720);
    const boardH = 98;
    const boardX = (w - boardW) / 2;
    const boardY = h - boardH - 14;

    const frame = drawRoundedPanel({
      width: boardW,
      height: boardH,
      radius: 14,
      fill: 0x071511,
      stroke: 0x134e4a,
    });
    frame.position.set(boardX, boardY);
    roadLayer.addChild(frame);

    const pCount = roadmap.filter((r) => r.winner === "player").length;
    const bCount = roadmap.filter((r) => r.winner === "banker").length;
    const tCount = roadmap.filter((r) => r.winner === "tie").length;

    const header = new Text({
      text: `BEAD ROAD   •   P: ${pCount}   B: ${bCount}   T: ${tCount}`,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 10,
        fontWeight: "700",
        letterSpacing: 1.1,
        fill: 0x94a3b8,
      }),
    });
    header.position.set(boardX + 14, boardY + 8);
    roadLayer.addChild(header);

    // 3-row Bead Road grid
    const rows = 3;
    const cellSize = 22;
    const gap = 3;
    const cols = Math.floor((boardW - 28) / (cellSize + gap));
    const maxCells = rows * cols;
    const visible = roadmap.slice(-maxCells);
    const startX = boardX + 14;
    const startY = boardY + 26;

    const gridG = new Graphics();
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        gridG
          .roundRect(
            startX + c * (cellSize + gap),
            startY + r * (cellSize + gap),
            cellSize,
            cellSize,
            5,
          )
          .fill({ color: 0x0b221b, alpha: 0.9 })
          .stroke({ color: 0x115e59, width: 0.6, alpha: 0.4 });
      }
    }
    roadLayer.addChild(gridG);

    for (let i = 0; i < visible.length; i++) {
      const entry = visible[i]!;
      const col = Math.floor(i / rows);
      const row = i % rows;
      const cx = startX + col * (cellSize + gap) + cellSize / 2;
      const cy = startY + row * (cellSize + gap) + cellSize / 2;

      const color =
        entry.winner === "player" ? 0x2563eb : entry.winner === "banker" ? 0xdc2626 : 0x10b981;
      const letter = entry.winner === "player" ? "P" : entry.winner === "banker" ? "B" : "T";

      const bead = new Graphics();
      bead.circle(cx, cy, 8.5).fill(color);
      if (entry.natural) {
        bead.circle(cx + 6, cy - 6, 2.5).fill(0xfde047);
      }
      const txt = new Text({
        text: letter,
        style: new TextStyle({
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 9.5,
          fontWeight: "900",
          fill: 0xffffff,
        }),
      });
      txt.anchor.set(0.5);
      txt.position.set(cx, cy);
      roadLayer.addChild(bead, txt);
    }
  }

  function cardPosition(
    side: "player" | "banker",
    index: number,
  ): { x: number; y: number; rot: number } {
    const center = side === "player" ? playerZoneX : bankerZoneX;
    if (index === 0) return { x: center - 46, y: cardRowY, rot: 0 };
    if (index === 1) return { x: center + 46, y: cardRowY, rot: 0 };
    // Classic Punto Banco 3rd card placed slightly offset and angled
    return {
      x: side === "player" ? center - 122 : center + 122,
      y: cardRowY + 12,
      rot: side === "player" ? -Math.PI / 2 : Math.PI / 2,
    };
  }

  function renderSettledCards(outcome: BaccaratOutcome): void {
    clearContainer(cardsLayer);
    for (let i = 0; i < outcome.playerCards.length; i++) {
      const c = outcome.playerCards[i]!;
      const pos = cardPosition("player", i);
      const sprite = createPlayingCard({ rank: c.rank, suit: c.suit, width: 78, height: 112 });
      sprite.position.set(pos.x, pos.y);
      sprite.rotation = pos.rot;
      cardsLayer.addChild(sprite);
    }
    for (let i = 0; i < outcome.bankerCards.length; i++) {
      const c = outcome.bankerCards[i]!;
      const pos = cardPosition("banker", i);
      const sprite = createPlayingCard({ rank: c.rank, suit: c.suit, width: 78, height: 112 });
      sprite.position.set(pos.x, pos.y);
      sprite.rotation = pos.rot;
      cardsLayer.addChild(sprite);
    }
  }

  function layout(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    stageRef.tweens.clear();

    playerZoneX = Math.max(150, w * 0.28);
    bankerZoneX = Math.min(w - 150, w * 0.72);
    cardRowY = 166;
    bannerY = 278;

    clearContainer(bgLayer);
    const glow = drawRadialGlow(Math.max(w * 0.48, 280), 0x10b981, 0.18);
    glow.position.set(w / 2, h * 0.36);
    bgLayer.addChild(glow);

    clearContainer(tableLayer);
    const feltW = Math.min(w - 36, 860);
    const feltH = 296;
    const feltX = (w - feltW) / 2;
    const feltY = 14;

    const felt = drawRoundedPanel({
      width: feltW,
      height: feltH,
      radius: 28,
      fill: 0x063d2d,
      stroke: 0xd97706,
      strokeWidth: 2,
    });
    felt.position.set(feltX, feltY);
    tableLayer.addChild(felt);

    // Inner gold felt trim & divider
    const trim = new Graphics();
    trim
      .roundRect(feltX + 10, feltY + 10, feltW - 20, feltH - 20, 20)
      .stroke({ color: 0xfbbf24, width: 1, alpha: 0.32 });
    trim
      .moveTo(w / 2, feltY + 36)
      .lineTo(w / 2, feltY + feltH - 54)
      .stroke({ color: 0xfbbf24, width: 1, alpha: 0.22 });
    tableLayer.addChild(trim);

    const watermark = new Text({
      text: "PUNTO BANCO • 8 DECKS",
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 11,
        fontWeight: "800",
        letterSpacing: 3,
        fill: 0x34d399,
      }),
    });
    watermark.alpha = 0.28;
    watermark.anchor.set(0.5);
    watermark.position.set(w / 2, feltY + 26);
    tableLayer.addChild(watermark);

    if (lastOutcome) {
      renderSettledCards(lastOutcome);
      const label =
        lastOutcome.winner === "player"
          ? `PLAYER WINS ${lastOutcome.playerTotal} – ${lastOutcome.bankerTotal}${lastOutcome.natural ? " • NATURAL!" : ""}`
          : lastOutcome.winner === "banker"
            ? `BANKER WINS ${lastOutcome.bankerTotal} – ${lastOutcome.playerTotal}${lastOutcome.natural ? " • NATURAL!" : ""}`
            : `TIE ${lastOutcome.playerTotal} – ${lastOutcome.bankerTotal} • PLAYER/BANKER PUSH`;
      const color =
        lastOutcome.winner === "player"
          ? 0x60a5fa
          : lastOutcome.winner === "banker"
            ? 0xf87171
            : 0x34d399;
      renderHud(lastOutcome.playerTotal, lastOutcome.bankerTotal, label, color, lastOutcome.winner);
    } else {
      clearContainer(cardsLayer);
      // Show sleek placeholder card outlines
      for (const side of ["player", "banker"] as const) {
        for (const idx of [0, 1]) {
          const pos = cardPosition(side, idx);
          const slot = new Graphics();
          slot
            .roundRect(pos.x - 39, pos.y - 56, 78, 112, 10)
            .stroke({ color: 0xfbbf24, width: 1.2, alpha: 0.25 });
          cardsLayer.addChild(slot);
        }
      }
      renderHud(null, null, "PLACE CHIPS ON PLAYER, BANKER, OR TIE & DEAL", 0xfde68a, null);
    }

    renderRoadmap();
  }

  async function animateDealCard(
    card: BaccaratCard,
    side: "player" | "banker",
    index: number,
  ): Promise<void> {
    if (!stageRef) return;
    const pos = cardPosition(side, index);
    const sprite = createPlayingCard({ rank: card.rank, suit: card.suit, width: 78, height: 112 });
    const startX = stageRef.width / 2;
    const startY = -50;
    sprite.position.set(startX, startY);
    sprite.scale.set(0.6);
    sprite.alpha = 0.2;
    cardsLayer.addChild(sprite);
    sound.cardFlip();

    await stageRef.tweens.animate({
      durationMs: 260,
      easing: Easing.easeOutCubic,
      onUpdate: (t) => {
        if (sprite.destroyed) return;
        sprite.x = startX + (pos.x - startX) * t;
        sprite.y = startY + (pos.y - startY) * t;
        sprite.rotation = pos.rot * t;
        sprite.scale.set(0.6 + 0.4 * t);
        sprite.alpha = 0.2 + 0.8 * t;
      },
    });
  }

  layout();

  return {
    async playDeal(outcome) {
      if (!stageRef) return;
      stageRef.tweens.clear();
      clearContainer(cardsLayer);
      renderHud(0, 0, "DEALING FROM 8-DECK SHOE...", 0xfde68a, null);

      const dealOrder: { card: BaccaratCard; side: "player" | "banker"; idx: number }[] = [
        { card: outcome.playerCards[0]!, side: "player", idx: 0 },
        { card: outcome.bankerCards[0]!, side: "banker", idx: 0 },
        { card: outcome.playerCards[1]!, side: "player", idx: 1 },
        { card: outcome.bankerCards[1]!, side: "banker", idx: 1 },
      ];
      if (outcome.playerCards[2]) {
        dealOrder.push({ card: outcome.playerCards[2], side: "player", idx: 2 });
      }
      if (outcome.bankerCards[2]) {
        dealOrder.push({ card: outcome.bankerCards[2], side: "banker", idx: 2 });
      }

      let pSum = 0;
      let bSum = 0;
      for (const step of dealOrder) {
        await animateDealCard(step.card, step.side, step.idx);
        if (step.side === "player") {
          pSum = (pSum + step.card.value) % 10;
        } else {
          bSum = (bSum + step.card.value) % 10;
        }
        renderHud(pSum, bSum, "DEALING...", 0xfde68a, null);
        await stageRef.tweens.delay(90);
      }

      lastOutcome = outcome;
      roadmap.push({ winner: outcome.winner, natural: outcome.natural });

      const label =
        outcome.winner === "player"
          ? `PLAYER WINS ${outcome.playerTotal} – ${outcome.bankerTotal}${outcome.natural ? " • NATURAL!" : ""}`
          : outcome.winner === "banker"
            ? `BANKER WINS ${outcome.bankerTotal} – ${outcome.playerTotal}${outcome.natural ? " • NATURAL!" : ""}`
            : `TIE ${outcome.playerTotal} – ${outcome.bankerTotal} • PLAYER/BANKER PUSH`;
      const color =
        outcome.winner === "player" ? 0x60a5fa : outcome.winner === "banker" ? 0xf87171 : 0x34d399;

      renderHud(outcome.playerTotal, outcome.bankerTotal, label, color, outcome.winner);
      renderRoadmap();

      const totalBet = outcome.bets.player + outcome.bets.banker + outcome.bets.tie;
      const totalPayout =
        outcome.payoutBreakdown.player +
        outcome.payoutBreakdown.banker +
        outcome.payoutBreakdown.tie;

      if (totalPayout > totalBet) {
        if (outcome.winner === "tie" && outcome.bets.tie > 0) {
          sound.bigWin();
        } else {
          sound.win();
        }
        stageRef.particles.burst({
          x:
            outcome.winner === "player"
              ? playerZoneX
              : outcome.winner === "banker"
                ? bankerZoneX
                : stageRef.width / 2,
          y: cardRowY,
          count: 28,
          colors: [color, 0xfde047, 0xffffff],
          speedMin: 90,
          speedMax: 240,
        });
      } else if (totalPayout === totalBet) {
        sound.click();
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

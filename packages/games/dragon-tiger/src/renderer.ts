import {
  Easing,
  PixiStage,
  SoundEngine,
  createPlayingCard,
  drawRadialGlow,
  drawRoundedPanel,
} from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import type { DTCard, DTWinner, DragonTigerOutcome } from "./logic.js";

export interface DragonTigerRendererOptions {
  readonly container: HTMLElement;
  readonly signal?: AbortSignal;
}

export interface DragonTigerRendererHandle {
  playShowdown(outcome: DragonTigerOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

export async function mountDragonTigerRenderer(
  options: DragonTigerRendererOptions,
): Promise<DragonTigerRendererHandle> {
  const sound = new SoundEngine();
  let stageRef: PixiStage | null = null;
  let lastOutcome: DragonTigerOutcome | null = null;
  const history: { winner: DTWinner; suited: boolean }[] = [];

  const bgLayer = new Container();
  const arenaLayer = new Container();
  const cardsLayer = new Container();
  const hudLayer = new Container();
  const roadLayer = new Container();

  let dragonX = 240;
  let tigerX = 640;
  let cardY = 188;

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x10090d,
    signal: options.signal,
    onResize: () => layout(),
  });
  stageRef = stage;

  stage.root.addChild(bgLayer, arenaLayer, cardsLayer, hudLayer, roadLayer);

  function clearContainer(c: Container): void {
    const removed = c.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }
  }

  function renderHud(banner: string, color: number, winner: DTWinner | null): void {
    if (!stageRef) return;
    const w = stageRef.width;
    clearContainer(hudLayer);

    // Dragon badge
    const dBadge = drawRoundedPanel({
      width: 170,
      height: 36,
      radius: 18,
      fill: winner === "dragon" ? 0xbe123c : 0x260c14,
      stroke: winner === "dragon" ? 0xfda4af : 0xf43f5e,
      strokeWidth: winner === "dragon" ? 2.5 : 1.5,
    });
    dBadge.position.set(dragonX - 85, 36);
    hudLayer.addChild(dBadge);

    const dText = new Text({
      text: "🐉  DRAGON",
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 13,
        fontWeight: "900",
        letterSpacing: 1.5,
        fill: winner === "dragon" ? 0xffffff : 0xfda4af,
      }),
    });
    dText.anchor.set(0.5);
    dText.position.set(dragonX, 54);
    hudLayer.addChild(dText);

    // Tiger badge
    const tBadge = drawRoundedPanel({
      width: 170,
      height: 36,
      radius: 18,
      fill: winner === "tiger" ? 0xd97706 : 0x261708,
      stroke: winner === "tiger" ? 0xfef08a : 0xf59e0b,
      strokeWidth: winner === "tiger" ? 2.5 : 1.5,
    });
    tBadge.position.set(tigerX - 85, 36);
    hudLayer.addChild(tBadge);

    const tText = new Text({
      text: "🐯  TIGER",
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 13,
        fontWeight: "900",
        letterSpacing: 1.5,
        fill: winner === "tiger" ? 0xffffff : 0xfde68a,
      }),
    });
    tText.anchor.set(0.5);
    tText.position.set(tigerX, 54);
    hudLayer.addChild(tText);

    // Callout banner
    const callout = new Text({
      text: banner,
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 14,
        fontWeight: "900",
        letterSpacing: 1.4,
        fill: color,
      }),
    });
    callout.anchor.set(0.5);
    callout.position.set(w / 2, 316);
    hudLayer.addChild(callout);
  }

  function renderRoadmap(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    clearContainer(roadLayer);

    const barW = Math.min(w - 36, 740);
    const barH = 58;
    const barX = (w - barW) / 2;
    const barY = h - barH - 14;

    const frame = drawRoundedPanel({
      width: barW,
      height: barH,
      radius: 14,
      fill: 0x140c14,
      stroke: 0x3f2336,
    });
    frame.position.set(barX, barY);
    roadLayer.addChild(frame);

    const dCount = history.filter((x) => x.winner === "dragon").length;
    const tCount = history.filter((x) => x.winner === "tiger").length;
    const tieCount = history.filter((x) => x.winner === "tie").length;

    const stats = new Text({
      text: `D ${dCount} • T ${tCount} • = ${tieCount}`,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 10.5,
        fontWeight: "800",
        fill: 0x94a3b8,
      }),
    });
    stats.anchor.set(0, 0.5);
    stats.position.set(barX + 14, barY + barH / 2);
    roadLayer.addChild(stats);

    const maxBeads = Math.max(6, Math.floor((barW - 150) / 28));
    const visible = history.slice(-maxBeads);
    const startX = barX + 142;

    for (let i = 0; i < visible.length; i++) {
      const item = visible[i]!;
      const cx = startX + i * 28;
      const cy = barY + barH / 2;
      const color =
        item.winner === "dragon" ? 0xe11d48 : item.winner === "tiger" ? 0xf59e0b : 0x10b981;
      const letter = item.winner === "dragon" ? "D" : item.winner === "tiger" ? "T" : "=";

      const bead = new Graphics();
      bead.circle(cx, cy, 10.5).fill(color);
      if (item.suited) {
        bead.circle(cx, cy, 10.5).stroke({ color: 0xfde047, width: 2 });
      }
      const txt = new Text({
        text: letter,
        style: new TextStyle({
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 10,
          fontWeight: "900",
          fill: 0xffffff,
        }),
      });
      txt.anchor.set(0.5);
      txt.position.set(cx, cy);
      roadLayer.addChild(bead, txt);
    }
  }

  function renderCards(
    dragonCard: DTCard | null,
    tigerCard: DTCard | null,
    winner: DTWinner | null,
  ): void {
    clearContainer(cardsLayer);
    const dSprite = dragonCard
      ? createPlayingCard({
          rank: dragonCard.rank,
          suit: dragonCard.suit,
          width: 112,
          height: 158,
          faceUp: true,
        })
      : createPlayingCard({
          rank: "K",
          suit: "hearts",
          width: 112,
          height: 158,
          faceUp: false,
        });
    dSprite.position.set(dragonX, cardY);

    const tSprite = tigerCard
      ? createPlayingCard({
          rank: tigerCard.rank,
          suit: tigerCard.suit,
          width: 112,
          height: 158,
          faceUp: true,
        })
      : createPlayingCard({
          rank: "K",
          suit: "spades",
          width: 112,
          height: 158,
          faceUp: false,
        });
    tSprite.position.set(tigerX, cardY);

    cardsLayer.addChild(dSprite, tSprite);

    if (winner === "dragon" || winner === "tie") {
      const glow = new Graphics();
      glow
        .roundRect(dragonX - 60, cardY - 83, 120, 166, 14)
        .stroke({ color: winner === "tie" ? 0x10b981 : 0xf43f5e, width: 3.5 });
      cardsLayer.addChild(glow);
    }
    if (winner === "tiger" || winner === "tie") {
      const glow = new Graphics();
      glow
        .roundRect(tigerX - 60, cardY - 83, 120, 166, 14)
        .stroke({ color: winner === "tie" ? 0x10b981 : 0xf59e0b, width: 3.5 });
      cardsLayer.addChild(glow);
    }
  }

  function layout(): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;
    stageRef.tweens.clear();

    dragonX = Math.max(145, w * 0.28);
    tigerX = Math.min(w - 145, w * 0.72);
    cardY = 186;

    clearContainer(bgLayer);
    const dGlow = drawRadialGlow(210, 0xe11d48, 0.22);
    dGlow.position.set(dragonX, cardY);
    const tGlow = drawRadialGlow(210, 0xf59e0b, 0.22);
    tGlow.position.set(tigerX, cardY);
    bgLayer.addChild(dGlow, tGlow);

    clearContainer(arenaLayer);
    const arenaW = Math.min(w - 36, 860);
    const arenaH = 336;
    const arenaX = (w - arenaW) / 2;
    const arenaY = 16;

    const frame = drawRoundedPanel({
      width: arenaW,
      height: arenaH,
      radius: 24,
      fill: 0x160b13,
      stroke: 0xb45309,
      strokeWidth: 2,
    });
    frame.position.set(arenaX, arenaY);
    arenaLayer.addChild(frame);

    // Center clash divider + VS medallion
    const clash = new Graphics();
    clash
      .moveTo(w / 2, arenaY + 26)
      .lineTo(w / 2, arenaY + arenaH - 54)
      .stroke({ color: 0xf59e0b, width: 1.5, alpha: 0.28 });
    clash
      .circle(w / 2, cardY, 26)
      .fill(0x1f111c)
      .stroke({ color: 0xfbbf24, width: 2 });
    arenaLayer.addChild(clash);

    const vs = new Text({
      text: "VS",
      style: new TextStyle({
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 14,
        fontWeight: "900",
        fill: 0xfde047,
      }),
    });
    vs.anchor.set(0.5);
    vs.position.set(w / 2, cardY);
    arenaLayer.addChild(vs);

    if (lastOutcome) {
      renderCards(lastOutcome.dragonCard, lastOutcome.tigerCard, lastOutcome.winner);
      const label =
        lastOutcome.winner === "dragon"
          ? `DRAGON WINS • ${lastOutcome.dragonCard.rank} BEATS ${lastOutcome.tigerCard.rank}`
          : lastOutcome.winner === "tiger"
            ? `TIGER WINS • ${lastOutcome.tigerCard.rank} BEATS ${lastOutcome.dragonCard.rank}`
            : lastOutcome.isSuitedTie
              ? `SUITED TIE 51x • ${lastOutcome.dragonCard.rank} – ${lastOutcome.tigerCard.rank}!`
              : `TIE 12x • ${lastOutcome.dragonCard.rank} – ${lastOutcome.tigerCard.rank} (HALF STAKE RETURNED)`;
      const color =
        lastOutcome.winner === "dragon"
          ? 0xfb7185
          : lastOutcome.winner === "tiger"
            ? 0xfbbf24
            : 0x34d399;
      renderHud(label, color, lastOutcome.winner);
    } else {
      renderCards(null, null, null);
      renderHud("PLACE CHIPS ON DRAGON, TIGER, OR TIE & DEAL", 0xfde68a, null);
    }

    renderRoadmap();
  }

  layout();

  return {
    async playShowdown(outcome) {
      if (!stageRef) return;
      stageRef.tweens.clear();
      renderCards(null, null, null);
      renderHud("DEALING DRAGON & TIGER...", 0xfde68a, null);

      // Flip Dragon card
      sound.cardFlip();
      await stageRef.tweens.animate({
        durationMs: 140,
        easing: Easing.easeInQuad,
        onUpdate: (t) => {
          const d = cardsLayer.children[0];
          if (d && !d.destroyed) d.scale.x = Math.max(0.02, 1 - t);
        },
      });
      renderCards(outcome.dragonCard, null, null);
      await stageRef.tweens.animate({
        durationMs: 150,
        easing: Easing.easeOutBack,
        onUpdate: (t) => {
          const d = cardsLayer.children[0];
          if (d && !d.destroyed) d.scale.x = Math.min(1, 0.02 + 0.98 * t);
        },
      });

      await stageRef.tweens.delay(140);

      // Flip Tiger card
      sound.cardFlip();
      await stageRef.tweens.animate({
        durationMs: 140,
        easing: Easing.easeInQuad,
        onUpdate: (t) => {
          const tCard = cardsLayer.children[1];
          if (tCard && !tCard.destroyed) tCard.scale.x = Math.max(0.02, 1 - t);
        },
      });
      renderCards(outcome.dragonCard, outcome.tigerCard, outcome.winner);
      await stageRef.tweens.animate({
        durationMs: 150,
        easing: Easing.easeOutBack,
        onUpdate: (t) => {
          const tCard = cardsLayer.children[1];
          if (tCard && !tCard.destroyed) tCard.scale.x = Math.min(1, 0.02 + 0.98 * t);
        },
      });

      lastOutcome = outcome;
      history.push({ winner: outcome.winner, suited: outcome.isSuitedTie });

      const label =
        outcome.winner === "dragon"
          ? `DRAGON WINS • ${outcome.dragonCard.rank} BEATS ${outcome.tigerCard.rank}`
          : outcome.winner === "tiger"
            ? `TIGER WINS • ${outcome.tigerCard.rank} BEATS ${outcome.dragonCard.rank}`
            : outcome.isSuitedTie
              ? `SUITED TIE 51x • ${outcome.dragonCard.rank} – ${outcome.tigerCard.rank}!`
              : `TIE 12x • ${outcome.dragonCard.rank} – ${outcome.tigerCard.rank} (HALF STAKE RETURNED)`;
      const color =
        outcome.winner === "dragon" ? 0xfb7185 : outcome.winner === "tiger" ? 0xfbbf24 : 0x34d399;

      renderHud(label, color, outcome.winner);
      renderRoadmap();

      const totalBet =
        outcome.bets.dragon + outcome.bets.tiger + outcome.bets.tie + outcome.bets.suitedTie;
      const totalPayout =
        outcome.payoutBreakdown.dragon +
        outcome.payoutBreakdown.tiger +
        outcome.payoutBreakdown.tie +
        outcome.payoutBreakdown.suitedTie;

      if (totalPayout >= totalBet * 5) {
        sound.bigWin();
        stageRef.particles.burst({
          x: stageRef.width / 2,
          y: cardY,
          count: 42,
          colors: [0x34d399, 0xfde047, 0xf43f5e, 0xffffff],
          speedMin: 110,
          speedMax: 300,
        });
      } else if (totalPayout > totalBet) {
        sound.win();
        stageRef.particles.burst({
          x: outcome.winner === "dragon" ? dragonX : tigerX,
          y: cardY,
          count: 24,
          colors: [color, 0xfde047, 0xffffff],
          speedMin: 85,
          speedMax: 220,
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

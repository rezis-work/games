import {
  CASINO_THEME,
  type CardSuit,
  Easing,
  PixiStage,
  createCasinoChip,
  createPlayingCard,
  drawRadialGlow,
  drawRoundedPanel,
} from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";

export interface DemoSceneHandle {
  triggerWinCelebration(): void;
  triggerCardDeal(): void;
  triggerGemStep(): void;
  triggerBoom(): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

/**
 * Phase 0 interactive showcase verifying PixiJS v8 rendering, HiDPI resizing,
 * procedural cards/chips, tween animations, particle bursts, and WebAudio SFX.
 */
export async function mountDemoScene(
  container: HTMLElement,
  signal?: AbortSignal,
): Promise<DemoSceneHandle> {
  const sceneContainer = new Container();
  const cardsLayer = new Container();
  const chipsLayer = new Container();
  const hudLayer = new Container();
  let gemStep = 0;
  let elapsed = 0;
  let currentWidth = 800;
  let currentHeight = 520;

  const cards: Container[] = [];
  const chips: Container[] = [];

  const title = new Text({
    text: "PIXIJS v8 CASINO ENGINE READY",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontSans,
      fontSize: 22,
      fontWeight: "800",
      letterSpacing: 2,
      fill: CASINO_THEME.textPrimary,
    }),
  });
  title.anchor.set(0.5);

  const subtitle = new Text({
    text: "Procedural Vector Cards • Chips • Tweens • Particle FX • WebAudio Synth",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontSans,
      fontSize: 13,
      fill: CASINO_THEME.textSecondary,
    }),
  });
  subtitle.anchor.set(0.5);

  const glow = drawRadialGlow(230, CASINO_THEME.emerald, 0.22);
  const bgGrid = new Graphics();

  const cardSpecs: Array<{ rank: string; suit: CardSuit }> = [
    { rank: "A", suit: "spades" },
    { rank: "K", suit: "hearts" },
    { rank: "Q", suit: "diamonds" },
    { rank: "J", suit: "clubs" },
  ];

  const chipSpecs = [
    { label: "$5", color: CASINO_THEME.ruby },
    { label: "$25", color: CASINO_THEME.emerald },
    { label: "$100", color: CASINO_THEME.violet },
    { label: "$500", color: CASINO_THEME.gold },
  ];

  for (const spec of cardSpecs) {
    const card = createPlayingCard({ rank: spec.rank, suit: spec.suit, width: 88, height: 124 });
    cards.push(card);
    cardsLayer.addChild(card);
  }

  for (const spec of chipSpecs) {
    const chip = createCasinoChip({ label: spec.label, color: spec.color, radius: 28 });
    chips.push(chip);
    chipsLayer.addChild(chip);
  }

  const badge = drawRoundedPanel({
    width: 240,
    height: 36,
    radius: 18,
    fill: CASINO_THEME.bgPanel,
    stroke: CASINO_THEME.emerald,
    strokeWidth: 1.5,
  });
  badge.pivot.set(120, 18);

  const badgeText = new Text({
    text: "PHASE 0 • ENGINE ONLINE",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 11,
      fontWeight: "700",
      letterSpacing: 1.5,
      fill: CASINO_THEME.emeraldBright,
    }),
  });
  badgeText.anchor.set(0.5);

  hudLayer.addChild(badge, badgeText, title, subtitle);
  sceneContainer.addChild(bgGrid, glow, cardsLayer, chipsLayer, hudLayer);

  const layout = (w: number, h: number): void => {
    currentWidth = w;
    currentHeight = h;

    bgGrid.clear();
    const step = 40;
    for (let x = 0; x <= w; x += step) {
      bgGrid.moveTo(x, 0).lineTo(x, h);
    }
    for (let y = 0; y <= h; y += step) {
      bgGrid.moveTo(0, y).lineTo(w, y);
    }
    bgGrid.stroke({ color: 0x1e293b, width: 1, alpha: 0.45 });

    glow.position.set(w / 2, h / 2);
    badge.position.set(w / 2, 48);
    badgeText.position.set(w / 2, 48);
    title.position.set(w / 2, 92);
    subtitle.position.set(w / 2, 120);

    const cardSpacing = Math.min(110, (w - 80) / 4);
    const startX = w / 2 - ((cards.length - 1) * cardSpacing) / 2;
    const cardY = h * 0.52;
    cards.forEach((card, i) => {
      card.position.set(startX + i * cardSpacing, cardY);
      card.rotation = (i - 1.5) * 0.08;
    });

    const chipSpacing = 74;
    const chipStartX = w / 2 - ((chips.length - 1) * chipSpacing) / 2;
    const chipY = h * 0.82;
    chips.forEach((chip, i) => {
      chip.position.set(chipStartX + i * chipSpacing, chipY);
    });
  };

  const stage = await PixiStage.create({
    container,
    backgroundColor: CASINO_THEME.bgCanvas,
    signal,
    onResize: layout,
    onTick: (deltaMs) => {
      elapsed += deltaMs / 1000;
      cards.forEach((card, i) => {
        card.y = currentHeight * 0.52 + Math.sin(elapsed * 2.2 + i * 0.8) * 6;
      });
      chips.forEach((chip, i) => {
        chip.rotation = Math.sin(elapsed * 1.5 + i) * 0.14;
      });
    },
  });

  stage.root.addChild(sceneContainer);
  layout(stage.width, stage.height);

  return {
    triggerWinCelebration(): void {
      stage.sound.bigWin();
      stage.particles.coinShower(currentWidth, currentHeight, 44);
      stage.particles.burst({
        x: currentWidth / 2,
        y: currentHeight * 0.48,
        count: 34,
        shape: "diamond",
        colors: [CASINO_THEME.goldBright, CASINO_THEME.emeraldBright, CASINO_THEME.cyan],
      });
    },

    triggerCardDeal(): void {
      stage.sound.cardFlip();
      cards.forEach((card, i) => {
        const targetX = card.x;
        const startX = currentWidth / 2;
        card.scale.set(0.75);
        void stage.tweens.animate({
          durationMs: 360 + i * 70,
          easing: Easing.easeOutBack,
          onUpdate: (p) => {
            card.x = startX + (targetX - startX) * p;
            card.scale.set(0.75 + 0.25 * p);
          },
        });
      });
    },

    triggerGemStep(): void {
      stage.sound.gem(gemStep);
      gemStep = (gemStep + 1) % 10;
      stage.particles.burst({
        x: currentWidth / 2 + (Math.random() - 0.5) * 240,
        y: currentHeight * 0.5 + (Math.random() - 0.5) * 80,
        count: 20,
        shape: "diamond",
        colors: [CASINO_THEME.emeraldBright, CASINO_THEME.cyan, 0xffffff],
      });
    },

    triggerBoom(): void {
      stage.sound.boom();
      gemStep = 0;
      stage.particles.burst({
        x: currentWidth / 2,
        y: currentHeight * 0.52,
        count: 38,
        speedMin: 140,
        speedMax: 420,
        colors: [CASINO_THEME.ruby, CASINO_THEME.gold, 0xf97316],
      });
    },

    setMuted(muted: boolean): void {
      stage.sound.setMuted(muted);
    },

    destroy(): void {
      stage.destroy();
    },
  };
}

import { CASINO_THEME, Easing, PixiStage, createPlayingCard, drawRadialGlow } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { JACKS_OR_BETTER_PAYTABLE, type VideoPokerPublicState } from "./logic.js";

export interface VideoPokerRendererHandle {
  syncState(state: VideoPokerPublicState | null, localHolds: readonly boolean[]): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

export async function mountVideoPokerRenderer(options: {
  container: HTMLElement;
  onToggleHold: (index: number) => void;
  signal?: AbortSignal;
}): Promise<VideoPokerRendererHandle> {
  let width = 800;
  let height = 460;
  let state: VideoPokerPublicState | null = null;
  let holds: boolean[] = [false, false, false, false, false];
  let stageRef: PixiStage | null = null;

  const root = new Container();
  const glow = drawRadialGlow(260, CASINO_THEME.borderActive, 0.16);
  const paytableLayer = new Container();
  const cardsLayer = new Container();

  const statusText = new Text({
    text: "CLICK DEAL TO START A 9/6 JACKS OR BETTER HAND",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 13,
      fontWeight: "800",
      letterSpacing: 1.5,
      fill: CASINO_THEME.textSecondary,
    }),
  });
  statusText.anchor.set(0.5);

  root.addChild(glow, paytableLayer, statusText, cardsLayer);

  const renderPaytable = () => {
    for (const c of paytableLayer.removeChildren()) c.destroy({ children: true });
    const tableW = Math.min(680, width - 40);
    const colW = Math.floor((tableW - 12) / 2);
    const rowH = 22;
    const startX = Math.floor((width - tableW) / 2);
    const startY = 18;
    const activeRank = state?.evaluation.handRank ?? "nothing";

    const frame = new Graphics();
    frame
      .roundRect(startX - 8, startY - 6, tableW + 16, rowH * 5 + 14, 12)
      .fill(0x0b1220)
      .stroke({ color: CASINO_THEME.borderActive, width: 1.5, alpha: 0.6 });
    paytableLayer.addChild(frame);

    JACKS_OR_BETTER_PAYTABLE.forEach((row, idx) => {
      const col = idx < 5 ? 0 : 1;
      const r = idx < 5 ? idx : idx - 5;
      const x = startX + col * (colW + 12);
      const y = startY + r * rowH;
      const highlighted = activeRank === row.rank;

      if (highlighted) {
        const hl = new Graphics();
        hl.roundRect(x, y, colW, rowH - 2, 5).fill(
          state?.active ? { color: CASINO_THEME.gold, alpha: 0.25 } : CASINO_THEME.emerald,
        );
        paytableLayer.addChild(hl);
      }

      const nameTxt = new Text({
        text: row.label.toUpperCase(),
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: 11,
          fontWeight: "800",
          fill: highlighted
            ? state?.active
              ? CASINO_THEME.goldBright
              : 0x0b0f19
            : CASINO_THEME.textSecondary,
        }),
      });
      nameTxt.position.set(x + 8, y + 3);

      const multTxt = new Text({
        text: `${row.multiplier}x`,
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: 11,
          fontWeight: "900",
          fill: highlighted
            ? state?.active
              ? CASINO_THEME.goldBright
              : 0x0b0f19
            : CASINO_THEME.goldBright,
        }),
      });
      multTxt.anchor.set(1, 0);
      multTxt.position.set(x + colW - 8, y + 3);

      paytableLayer.addChild(nameTxt, multTxt);
    });
  };

  const renderCards = (animateRedraw: boolean) => {
    stageRef?.tweens.clear();
    for (const c of cardsLayer.removeChildren()) c.destroy({ children: true });
    const cardW = Math.min(108, Math.max(72, Math.floor((width - 80) / 5.6)));
    const cardH = Math.round(cardW * 1.42);
    const gap = Math.min(20, Math.max(10, Math.floor(cardW * 0.16)));
    const totalW = cardW * 5 + gap * 4;
    const startX = width / 2 - totalW / 2 + cardW / 2;
    const baseY = height * 0.68;

    for (let i = 0; i < 5; i++) {
      const slot = new Container();
      const cardData = state?.cards[i];
      const isHeld = Boolean(state?.active && holds[i]);
      const isWinnerCard = Boolean(
        state && !state.active && state.evaluation.winningIndices.includes(i),
      );

      const cardSprite = createPlayingCard({
        rank: cardData?.rank ?? "A",
        suit: cardData?.suit ?? "spades",
        faceUp: Boolean(cardData),
        width: cardW,
        height: cardH,
      });

      if (isHeld || isWinnerCard) {
        const ring = new Graphics();
        ring.roundRect(-cardW / 2 - 4, -cardH / 2 - 4, cardW + 8, cardH + 8, 13).stroke({
          color: isWinnerCard ? CASINO_THEME.emeraldBright : CASINO_THEME.goldBright,
          width: 3,
        });
        slot.addChild(ring);
      }

      slot.addChild(cardSprite);

      if (isHeld) {
        const badge = new Graphics();
        badge.roundRect(-34, -cardH / 2 - 30, 68, 22, 8).fill(CASINO_THEME.goldBright);
        const holdTxt = new Text({
          text: "HOLD",
          style: new TextStyle({
            fontFamily: CASINO_THEME.fontMono,
            fontSize: 11,
            fontWeight: "900",
            fill: 0x0b0f19,
          }),
        });
        holdTxt.anchor.set(0.5);
        holdTxt.position.set(0, -cardH / 2 - 19);
        slot.addChild(badge, holdTxt);
      }

      slot.position.set(startX + i * (cardW + gap), baseY + (isHeld ? -12 : 0));

      if (state?.active) {
        slot.eventMode = "static";
        slot.cursor = "pointer";
        slot.on("pointerdown", () => {
          stage.sound.click();
          options.onToggleHold(i);
        });
      }

      if (animateRedraw && (!state?.holds[i] || state.active)) {
        slot.scale.set(0.78);
        void stage.tweens.animate({
          durationMs: 220 + i * 35,
          easing: Easing.easeOutBack,
          onUpdate: (p) => {
            if (!slot.destroyed) {
              slot.scale.set(0.78 + 0.22 * p);
            }
          },
        });
      }

      cardsLayer.addChild(slot);
    }
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;
    glow.position.set(w / 2, h * 0.62);
    statusText.position.set(w / 2, 162);
    renderPaytable();
    renderCards(false);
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
    syncState(nextState: VideoPokerPublicState | null, localHolds: readonly boolean[]): void {
      const prevCardsJson = state ? JSON.stringify(state.cards) : "";
      const nextCardsJson = nextState ? JSON.stringify(nextState.cards) : "";
      const cardsChanged = prevCardsJson !== nextCardsJson;

      state = nextState;
      holds = [...localHolds];

      if (!nextState) {
        statusText.text = "CLICK DEAL TO START A 9/6 JACKS OR BETTER HAND";
        statusText.style.fill = CASINO_THEME.textSecondary;
        renderPaytable();
        renderCards(false);
        return;
      }

      if (cardsChanged) {
        stage.sound.cardFlip();
      }

      if (nextState.active) {
        statusText.text =
          nextState.evaluation.multiplier > 0
            ? `DEALT ${nextState.evaluation.label.toUpperCase()} — CLICK CARDS TO HOLD, THEN DRAW`
            : "CLICK CARDS TO HOLD, THEN CLICK DRAW";
        statusText.style.fill = CASINO_THEME.goldBright;
      } else if (nextState.evaluation.multiplier > 0) {
        statusText.text = `${nextState.evaluation.label.toUpperCase()}  •  WON ${nextState.evaluation.multiplier}x!`;
        statusText.style.fill = CASINO_THEME.emeraldBright;
        if (cardsChanged) {
          if (nextState.evaluation.multiplier >= 6) {
            stage.sound.bigWin();
            stage.particles.coinShower(width, height, 40);
          } else {
            stage.sound.win();
            stage.particles.burst({
              x: width / 2,
              y: height * 0.65,
              count: 22,
              shape: "diamond",
              colors: [CASINO_THEME.emeraldBright, CASINO_THEME.goldBright, 0xffffff],
            });
          }
        }
      } else {
        statusText.text = "NO WINNING HAND  •  DEAL AGAIN";
        statusText.style.fill = CASINO_THEME.rubyBright;
        if (cardsChanged) {
          stage.sound.lose();
        }
      }

      renderPaytable();
      renderCards(cardsChanged);
    },

    setMuted(muted: boolean): void {
      stage.sound.setMuted(muted);
    },

    destroy(): void {
      stage.destroy();
    },
  };
}

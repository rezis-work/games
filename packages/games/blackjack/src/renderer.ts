import { CASINO_THEME, Easing, PixiStage, createPlayingCard, drawRadialGlow } from "@casino/engine";
import { formatMoney } from "@casino/game-sdk";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import type { BlackjackPublicState, HandOutcome } from "./logic.js";

export interface BlackjackRendererHandle {
  syncState(state: BlackjackPublicState | null): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

function outcomeBadgeStyle(outcome: HandOutcome): { text: string; color: number } | null {
  switch (outcome) {
    case "blackjack":
      return { text: "BLACKJACK 3:2!", color: CASINO_THEME.goldBright };
    case "win":
      return { text: "WIN", color: CASINO_THEME.emeraldBright };
    case "push":
      return { text: "PUSH", color: CASINO_THEME.cyan };
    case "bust":
      return { text: "BUST", color: CASINO_THEME.rubyBright };
    case "lose":
      return { text: "DEALER WINS", color: CASINO_THEME.rubyBright };
    case "active":
      return null;
  }
}

export async function mountBlackjackRenderer(options: {
  container: HTMLElement;
  signal?: AbortSignal;
}): Promise<BlackjackRendererHandle> {
  let width = 800;
  let height = 460;
  let state: BlackjackPublicState | null = null;
  let prevTotalCards = 0;
  let stageRef: PixiStage | null = null;

  const root = new Container();
  const tableGfx = new Graphics();
  const glow = drawRadialGlow(260, CASINO_THEME.feltGreen, 0.22);
  const cardsLayer = new Container();

  const tableBanner = new Text({
    text: "BLACKJACK PAYS 3 TO 2   •   DEALER STANDS ON ALL 17s",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 11,
      fontWeight: "700",
      letterSpacing: 1.8,
      fill: CASINO_THEME.gold,
    }),
  });
  tableBanner.anchor.set(0.5);
  tableBanner.alpha = 0.65;

  const idlePrompt = new Text({
    text: "PLACE YOUR BET & CLICK DEAL",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 14,
      fontWeight: "800",
      letterSpacing: 2,
      fill: CASINO_THEME.textSecondary,
    }),
  });
  idlePrompt.anchor.set(0.5);

  root.addChild(tableGfx, glow, tableBanner, idlePrompt, cardsLayer);

  const drawTableFelt = () => {
    tableGfx.clear();
    tableGfx
      .roundRect(14, 14, width - 28, height - 28, 22)
      .fill(CASINO_THEME.feltDark)
      .stroke({ color: CASINO_THEME.gold, width: 2, alpha: 0.45 });

    const cx = width / 2;
    const cy = -height * 0.25;
    const r = Math.min(width * 0.62, height * 0.72);
    const a1 = Math.PI * 0.28;
    const a2 = Math.PI * 0.72;
    tableGfx
      .moveTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r)
      .arc(cx, cy, r, a1, a2)
      .stroke({ color: CASINO_THEME.gold, width: 1.5, alpha: 0.28 });
  };

  const renderState = (animateNew: boolean) => {
    stageRef?.tweens.clear();
    for (const c of cardsLayer.removeChildren()) c.destroy({ children: true });
    idlePrompt.visible = state === null;
    if (!state) return;

    const cardW = Math.min(82, Math.max(62, Math.floor(width * 0.095)));
    const cardH = Math.round(cardW * 1.4);
    const overlap = Math.round(cardW * 0.42);

    // Dealer Hand (top)
    const dealerY = height * 0.25;
    const dealerCount = state.dealerCards.length;
    const dealerSpan = (dealerCount - 1) * overlap;
    const dealerStartX = width / 2 - dealerSpan / 2;

    state.dealerCards.forEach((card, i) => {
      const sprite = createPlayingCard({
        rank: card?.rank ?? "A",
        suit: card?.suit ?? "spades",
        faceUp: card !== null,
        width: cardW,
        height: cardH,
      });
      sprite.position.set(dealerStartX + i * overlap, dealerY);
      cardsLayer.addChild(sprite);
    });

    // Dealer score pill
    const dealerPill = new Container();
    const dBg = new Graphics();
    const dLabel = state.dealerRevealed
      ? `DEALER  ${state.dealerTotal}`
      : `DEALER  ${state.dealerTotal} + ?`;
    const dText = new Text({
      text: dLabel,
      style: new TextStyle({
        fontFamily: CASINO_THEME.fontMono,
        fontSize: 12,
        fontWeight: "800",
        fill: CASINO_THEME.textPrimary,
      }),
    });
    dText.anchor.set(0.5);
    const dpW = dText.width + 26;
    dBg
      .roundRect(-dpW / 2, -13, dpW, 26, 13)
      .fill(0x0b0f19)
      .stroke({ color: CASINO_THEME.borderSubtle, width: 1.5 });
    dealerPill.addChild(dBg, dText);
    dealerPill.position.set(width / 2, dealerY - cardH / 2 - 22);
    cardsLayer.addChild(dealerPill);

    // Player Hand(s) (bottom)
    const handCount = state.hands.length;
    const playerY = height * 0.72;

    state.hands.forEach((hand, hIdx) => {
      const centerX =
        handCount === 1 ? width / 2 : width / 2 + (hIdx === 0 ? -width * 0.21 : width * 0.21);
      const isActiveHand = state!.active && hIdx === state!.activeHandIndex;
      const span = (hand.cards.length - 1) * overlap;
      const startX = centerX - span / 2;

      if (isActiveHand && handCount > 1) {
        const ring = new Graphics();
        ring
          .roundRect(
            startX - cardW / 2 - 10,
            playerY - cardH / 2 - 10,
            span + cardW + 20,
            cardH + 20,
            14,
          )
          .stroke({ color: CASINO_THEME.goldBright, width: 2.5 });
        cardsLayer.addChild(ring);
      }

      hand.cards.forEach((card, cIdx) => {
        const sprite = createPlayingCard({
          rank: card.rank,
          suit: card.suit,
          faceUp: true,
          width: cardW,
          height: cardH,
        });
        sprite.position.set(startX + cIdx * overlap, playerY);
        cardsLayer.addChild(sprite);

        if (animateNew && cIdx === hand.cards.length - 1) {
          sprite.scale.set(0.75);
          void stage.tweens.animate({
            durationMs: 220,
            easing: Easing.easeOutBack,
            onUpdate: (p) => {
              if (!sprite.destroyed) {
                sprite.scale.set(0.75 + 0.25 * p);
              }
            },
          });
        }
      });

      // Player hand score + stake badge
      const pPill = new Container();
      const scoreLabel = `${hand.soft && hand.total < 21 ? "SOFT " : ""}${hand.total}  •  ${formatMoney(hand.wager)}`;
      const pText = new Text({
        text: scoreLabel,
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: 12,
          fontWeight: "800",
          fill: isActiveHand ? CASINO_THEME.goldBright : CASINO_THEME.textPrimary,
        }),
      });
      pText.anchor.set(0.5);
      const ppW = pText.width + 24;
      const pBg = new Graphics();
      pBg
        .roundRect(-ppW / 2, -13, ppW, 26, 13)
        .fill(0x0b0f19)
        .stroke({
          color: isActiveHand ? CASINO_THEME.goldBright : CASINO_THEME.emerald,
          width: 1.5,
        });
      pPill.addChild(pBg, pText);
      pPill.position.set(centerX, playerY + cardH / 2 + 22);
      cardsLayer.addChild(pPill);

      const badge = outcomeBadgeStyle(hand.outcome);
      if (badge) {
        const bPill = new Container();
        const bText = new Text({
          text:
            hand.payout > 0 && hand.outcome !== "push"
              ? `${badge.text} +${formatMoney(hand.payout)}`
              : badge.text,
          style: new TextStyle({
            fontFamily: CASINO_THEME.fontMono,
            fontSize: 12,
            fontWeight: "900",
            fill: 0x0b0f19,
          }),
        });
        bText.anchor.set(0.5);
        const bw = bText.width + 22;
        const bBg = new Graphics();
        bBg.roundRect(-bw / 2, -13, bw, 26, 13).fill(badge.color);
        bPill.addChild(bBg, bText);
        bPill.position.set(centerX, playerY - cardH / 2 - 20);
        cardsLayer.addChild(bPill);
      }
    });
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;
    glow.position.set(w / 2, h / 2);
    tableBanner.position.set(w / 2, h * 0.49);
    idlePrompt.position.set(w / 2, h * 0.56);
    const maxTextW = Math.max(160, w - 52);
    tableBanner.scale.set(1);
    if (tableBanner.width > maxTextW) {
      tableBanner.scale.set(maxTextW / tableBanner.width);
    }
    idlePrompt.scale.set(1);
    if (idlePrompt.width > maxTextW) {
      idlePrompt.scale.set(maxTextW / idlePrompt.width);
    }
    drawTableFelt();
    renderState(false);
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
    syncState(nextState: BlackjackPublicState | null): void {
      const wasActive = state?.active ?? false;
      state = nextState;

      if (!nextState) {
        prevTotalCards = 0;
        renderState(false);
        return;
      }

      const cardCount =
        nextState.dealerCards.length + nextState.hands.reduce((sum, h) => sum + h.cards.length, 0);
      const dealtNew = cardCount !== prevTotalCards;
      prevTotalCards = cardCount;

      if (dealtNew) {
        stage.sound.cardFlip();
      }
      renderState(dealtNew);

      if (!nextState.active && (wasActive || cardCount === 4)) {
        const anyBj = nextState.hands.some((h) => h.outcome === "blackjack");
        const totalStake = nextState.hands.reduce((s, h) => s + h.wager, 0);
        if (anyBj) {
          stage.sound.bigWin();
          stage.particles.coinShower(width, height, 38);
        } else if (nextState.totalPayout > totalStake) {
          stage.sound.win();
          stage.particles.burst({
            x: width / 2,
            y: height * 0.65,
            count: 24,
            shape: "diamond",
            colors: [CASINO_THEME.emeraldBright, CASINO_THEME.goldBright, 0xffffff],
          });
        } else if (nextState.totalPayout === totalStake) {
          stage.sound.click();
        } else {
          stage.sound.lose();
        }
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

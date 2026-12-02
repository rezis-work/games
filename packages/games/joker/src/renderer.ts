import { PixiStage, SoundEngine, drawRoundedPanel } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  JOKER_SUIT_SYMBOL,
  type JokerCard,
  type JokerPlayerView,
  type JokerSeat,
  type JokerSuit,
  type JokerTrickPlay,
} from "./logic.js";

export interface JokerSeatMeta {
  seat: JokerSeat;
  label: string;
  isBot?: boolean;
}

export interface JokerRendererOptions {
  readonly container: HTMLElement;
  readonly onSelectCard?: (card: JokerCard) => void;
  readonly signal?: AbortSignal;
}

export interface JokerRendererHandle {
  updateState(
    view: JokerPlayerView | null,
    canAct: boolean,
    seats?: JokerSeatMeta[],
    selectedCardId?: string | null,
  ): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

function isRedSuit(suit: JokerSuit): boolean {
  return suit === "hearts" || suit === "diamonds";
}

function drawJokerCardFace(
  card: JokerCard,
  w: number,
  h: number,
  options: {
    isTrump: boolean;
    playable?: boolean;
    selected?: boolean;
    dimmed?: boolean;
    winnerGlow?: boolean;
  },
): Container {
  const wrap = new Container();
  const radius = Math.max(7, w * 0.11);

  const shadow = new Graphics();
  shadow.roundRect(-w / 2 + 3, -h / 2 + 5, w, h, radius);
  shadow.fill({ color: 0x000000, alpha: 0.45 });
  wrap.addChild(shadow);

  if (options.selected || options.winnerGlow || options.playable) {
    const glow = new Graphics();
    const glowColor = options.winnerGlow
      ? 0xfbbf24
      : options.selected
        ? 0xc084fc
        : card.isJoker
          ? 0xa855f7
          : options.isTrump
            ? 0xf59e0b
            : 0x34d399;
    glow.roundRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, radius + 2);
    glow.fill({
      color: glowColor,
      alpha: options.selected || options.winnerGlow ? 0.52 : 0.28,
    });
    wrap.addChild(glow);
  }

  if (card.isJoker) {
    // Special royal amethyst & gold Joker card
    const body = new Graphics();
    body.roundRect(-w / 2, -h / 2, w, h, radius);
    body.fill({ color: 0x1e1038 });
    body.stroke({
      width: options.selected ? 3 : options.playable ? 2.4 : 1.8,
      color: options.selected ? 0xfbbf24 : 0xd946ef,
    });
    wrap.addChild(body);

    const inner = new Graphics();
    inner.roundRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, Math.max(4, radius - 3));
    inner.fill({ color: 0x2e1065, alpha: 0.65 });
    inner.stroke({ width: 1.2, color: 0xfbbf24, alpha: 0.72 });
    wrap.addChild(inner);

    const cornerText = new Text({
      text: "★",
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: Math.max(12, Math.round(w * 0.22)),
        fontWeight: "900",
        fill: 0xfbbf24,
      }),
    });
    cornerText.position.set(-w / 2 + 6, -h / 2 + 4);
    wrap.addChild(cornerText);

    const subSuit = new Text({
      text: `6${JOKER_SUIT_SYMBOL[card.suit]}`,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: Math.max(9, Math.round(w * 0.14)),
        fontWeight: "800",
        fill: 0xe9d5ff,
      }),
    });
    subSuit.anchor.set(1, 0);
    subSuit.position.set(w / 2 - 5, -h / 2 + 5);
    wrap.addChild(subSuit);

    const crown = new Text({
      text: "🃏",
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: Math.max(18, Math.round(w * 0.36)),
      }),
    });
    crown.anchor.set(0.5);
    crown.position.set(0, -4);
    wrap.addChild(crown);

    const jLabel = new Text({
      text: "JOKER",
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: Math.max(9, Math.round(w * 0.15)),
        fontWeight: "900",
        letterSpacing: 1,
        fill: 0xfde68a,
      }),
    });
    jLabel.anchor.set(0.5);
    jLabel.position.set(0, h * 0.24);
    wrap.addChild(jLabel);

    if (options.dimmed) {
      wrap.alpha = 0.65;
    }
    return wrap;
  }

  // Standard 6-A card face
  const body = new Graphics();
  body.roundRect(-w / 2, -h / 2, w, h, radius);
  body.fill({ color: options.isTrump ? 0xfffbeb : 0xfdfcf8 });
  body.stroke({
    width: options.selected ? 3 : options.playable || options.winnerGlow ? 2.2 : 1.2,
    color: options.winnerGlow
      ? 0xf59e0b
      : options.selected
        ? 0xa855f7
        : options.playable
          ? 0x34d399
          : options.isTrump
            ? 0xd97706
            : 0xcbd5e1,
  });
  wrap.addChild(body);

  if (options.isTrump) {
    const inner = new Graphics();
    inner.roundRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, Math.max(4, radius - 3));
    inner.stroke({ width: 1, color: 0xf59e0b, alpha: 0.45 });
    wrap.addChild(inner);
  }

  const inkColor = isRedSuit(card.suit) ? 0xdc2626 : 0x0f172a;
  const suitSym = JOKER_SUIT_SYMBOL[card.suit];

  const rankFont = Math.max(11, Math.round(w * 0.23));
  const rankText = new Text({
    text: card.rank,
    style: new TextStyle({
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontSize: rankFont,
      fontWeight: "900",
      fill: inkColor,
    }),
  });
  rankText.position.set(-w / 2 + 5, -h / 2 + 4);
  wrap.addChild(rankText);

  const cornerSuit = new Text({
    text: suitSym,
    style: new TextStyle({
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontSize: Math.max(10, Math.round(w * 0.2)),
      fontWeight: "700",
      fill: inkColor,
    }),
  });
  cornerSuit.position.set(-w / 2 + 5, -h / 2 + 4 + rankFont);
  wrap.addChild(cornerSuit);

  const centerSuit = new Text({
    text: suitSym,
    style: new TextStyle({
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontSize: Math.max(20, Math.round(w * 0.44)),
      fontWeight: "800",
      fill: inkColor,
    }),
  });
  centerSuit.anchor.set(0.5);
  centerSuit.position.set(0, 4);
  wrap.addChild(centerSuit);

  if (options.isTrump) {
    const badge = new Text({
      text: "★",
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: Math.max(9, Math.round(w * 0.16)),
        fontWeight: "900",
        fill: 0xd97706,
      }),
    });
    badge.anchor.set(1, 0);
    badge.position.set(w / 2 - 4, -h / 2 + 4);
    wrap.addChild(badge);
  }

  const bottomRank = new Text({
    text: card.rank,
    style: new TextStyle({
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontSize: Math.max(10, Math.round(w * 0.18)),
      fontWeight: "900",
      fill: inkColor,
    }),
  });
  bottomRank.anchor.set(0.5);
  bottomRank.rotation = Math.PI;
  bottomRank.position.set(w / 2 - 10, h / 2 - 11);
  wrap.addChild(bottomRank);

  if (options.dimmed) {
    wrap.alpha = 0.62;
  }

  return wrap;
}

function drawCardBack(w: number, h: number): Container {
  const wrap = new Container();
  const radius = Math.max(5, w * 0.12);

  const shadow = new Graphics();
  shadow.roundRect(-w / 2 + 2, -h / 2 + 3, w, h, radius);
  shadow.fill({ color: 0x000000, alpha: 0.35 });
  wrap.addChild(shadow);

  const body = new Graphics();
  body.roundRect(-w / 2, -h / 2, w, h, radius);
  body.fill({ color: 0x1e1338 });
  body.stroke({ width: 1.5, color: 0xd4af37, alpha: 0.8 });
  wrap.addChild(body);

  const inner = new Graphics();
  inner.roundRect(-w / 2 + 3.5, -h / 2 + 3.5, w - 7, h - 7, Math.max(2, radius - 3));
  inner.fill({ color: 0x2d1b54 });
  inner.stroke({ width: 0.9, color: 0xc084fc, alpha: 0.38 });
  wrap.addChild(inner);

  const d = Math.min(w, h) * 0.2;
  const crest = new Graphics();
  crest.poly([0, -d, d * 0.72, 0, 0, d, -d * 0.72, 0]);
  crest.fill({ color: 0xfbbf24, alpha: 0.8 });
  wrap.addChild(crest);

  return wrap;
}

function drawJokerBadge(play: JokerTrickPlay, cardW: number): Container | null {
  if (!play.card.isJoker || !play.jokerMode) return null;
  const wrap = new Container();
  const isHigh = play.jokerMode === "high";
  const suitSym = play.declaredSuit ? ` ${JOKER_SUIT_SYMBOL[play.declaredSuit]}` : "";
  const label = `${isHigh ? "▲" : "▼"} ${isHigh ? "HIGH" : "LOW"}${suitSym}`;

  const pillW = Math.max(cardW + 6, 62);
  const pillH = 18;
  const bg = new Graphics();
  bg.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, 9);
  bg.fill({ color: isHigh ? 0x581c87 : 0x1e293b, alpha: 0.95 });
  bg.stroke({ width: 1.2, color: isHigh ? 0xfbbf24 : 0x94a3b8 });
  wrap.addChild(bg);

  const txt = new Text({
    text: label,
    style: new TextStyle({
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontSize: 9.5,
      fontWeight: "900",
      fill: isHigh ? 0xfde68a : 0xe2e8f0,
    }),
  });
  txt.anchor.set(0.5);
  wrap.addChild(txt);
  return wrap;
}

export async function mountJokerRenderer(
  options: JokerRendererOptions,
): Promise<JokerRendererHandle> {
  const sound = new SoundEngine();
  let view: JokerPlayerView | null = null;
  let canAct = false;
  let seatsMeta: JokerSeatMeta[] = [
    { seat: 0, label: "Seat 1" },
    { seat: 1, label: "Seat 2" },
    { seat: 2, label: "Seat 3" },
    { seat: 3, label: "Seat 4" },
  ];
  let selectedCardId: string | null = null;
  let hoveredCardId: string | null = null;
  let prevTurnNumber = -1;
  let prevTrickCount = 0;

  const root = new Container();
  const tableLayer = new Container();
  const seatLayer = new Container();
  const trickLayer = new Container();
  const handLayer = new Container();
  const hudLayer = new Container();

  root.addChild(tableLayer, seatLayer, trickLayer, handLayer, hudLayer);

  let stageRef: PixiStage | null = null;

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x090814,
    signal: options.signal,
    onResize: () => render(),
  });
  stageRef = stage;
  stage.root.addChild(root);

  function getSeatLabel(seat: JokerSeat): string {
    const found = seatsMeta.find((s) => s.seat === seat);
    if (!found) return `P${seat + 1}`;
    const trimmed = found.label.length > 11 ? `${found.label.slice(0, 10)}…` : found.label;
    return found.isBot ? `🤖 ${trimmed}` : trimmed;
  }

  /** Relative seat offset from bottom (0=bottom/me, 1=left, 2=top, 3=right) */
  function relPos(seat: JokerSeat, mySeat: JokerSeat): 0 | 1 | 2 | 3 {
    return ((seat - mySeat + 4) % 4) as 0 | 1 | 2 | 3;
  }

  function renderSeatBadge(
    seat: JokerSeat,
    x: number,
    y: number,
    compact: boolean,
    currentView: JokerPlayerView,
  ) {
    const isActive = currentView.phase !== "finished" && currentView.activeSeat === seat;
    const isDealer = currentView.dealer === seat;
    const bid = currentView.bids[seat];
    const taken = currentView.tricksTaken[seat];
    const total = currentView.totals[seat];

    const badgeW = compact ? 104 : 138;
    const badgeH = compact ? 44 : 50;
    const wrap = new Container();
    wrap.position.set(x, y);

    const bg = new Graphics();
    bg.roundRect(-badgeW / 2, -badgeH / 2, badgeW, badgeH, 12);
    bg.fill({ color: isActive ? 0x2e1065 : 0x0f172a, alpha: 0.92 });
    bg.stroke({
      width: isActive ? 2.2 : 1.2,
      color: isActive ? 0xfbbf24 : 0x475569,
    });
    wrap.addChild(bg);

    const nameText = new Text({
      text: `${getSeatLabel(seat)}${isDealer ? " [D]" : ""}`,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: compact ? 10 : 11.5,
        fontWeight: "800",
        fill: isActive ? 0xfde68a : 0xf8fafc,
      }),
    });
    nameText.anchor.set(0.5, 0);
    nameText.position.set(0, -badgeH / 2 + 5);
    wrap.addChild(nameText);

    const bidStr = bid === null ? "—" : `${taken}/${bid}`;
    const statsText = new Text({
      text: `${bidStr}  •  ${total >= 0 ? "+" : ""}${total}`,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: compact ? 9.5 : 10.5,
        fontWeight: "700",
        fill:
          bid !== null && taken === bid && currentView.phase === "playing"
            ? 0x34d399
            : bid !== null && taken > bid
              ? 0xfb923c
              : 0xcbd5e1,
      }),
    });
    statsText.anchor.set(0.5, 1);
    statsText.position.set(0, badgeH / 2 - 5);
    wrap.addChild(statsText);

    seatLayer.addChild(wrap);
  }

  function render() {
    if (!stageRef) return;
    const W = stageRef.width;
    const H = stageRef.height;

    tableLayer.removeChildren();
    seatLayer.removeChildren();
    trickLayer.removeChildren();
    handLayer.removeChildren();
    hudLayer.removeChildren();

    const compact = W < 640;
    const pad = compact ? 6 : 12;

    // 1. Luxury Royal Amethyst & Emerald Velvet Table Felt
    const felt = drawRoundedPanel({
      width: W - pad * 2,
      height: H - pad * 2,
      radius: compact ? 16 : 24,
      fill: 0x13162b,
      stroke: 0xc49a45,
      strokeWidth: compact ? 2 : 2.5,
    });
    felt.position.set(pad, pad);
    tableLayer.addChild(felt);

    const innerBorder = new Graphics();
    innerBorder.roundRect(
      pad + 8,
      pad + 8,
      W - (pad + 8) * 2,
      H - (pad + 8) * 2,
      compact ? 12 : 18,
    );
    innerBorder.stroke({ width: 1, color: 0xfbbf24, alpha: 0.22 });
    tableLayer.addChild(innerBorder);

    // Subtle center arena oval
    const cx = W / 2;
    const cy = H * (compact ? 0.43 : 0.44);
    const oval = new Graphics();
    oval.ellipse(cx, cy, Math.min(W * 0.34, 210), Math.min(H * 0.24, 125));
    oval.fill({ color: 0x1d1338, alpha: 0.55 });
    oval.stroke({ width: 1.4, color: 0xa855f7, alpha: 0.3 });
    tableLayer.addChild(oval);

    if (!view) {
      const waitText = new Text({
        text: "ჯოკერი • GEORGIAN JOKER",
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 16 : 22,
          fontWeight: "900",
          letterSpacing: 2,
          fill: 0xfbbf24,
        }),
      });
      waitText.anchor.set(0.5);
      waitText.position.set(cx, H / 2);
      hudLayer.addChild(waitText);
      return;
    }

    const v = view;
    const mySeat = v.mySeat;

    // 2. Top-left Trump & Pulka Medallion
    const medalW = compact ? 108 : 138;
    const medalH = compact ? 48 : 56;
    const medal = new Container();
    medal.position.set(pad + 14 + medalW / 2, pad + 14 + medalH / 2);
    const medalBg = new Graphics();
    medalBg.roundRect(-medalW / 2, -medalH / 2, medalW, medalH, 12);
    medalBg.fill({ color: 0x0b0f1e, alpha: 0.88 });
    medalBg.stroke({ width: 1.4, color: 0xfbbf24, alpha: 0.65 });
    medal.addChild(medalBg);

    const trumpLabel =
      v.phase === "calling_trump"
        ? "TRUMP: ?"
        : v.trumpSuit === null
          ? "NO TRUMP"
          : `TRUMP ${JOKER_SUIT_SYMBOL[v.trumpSuit]}`;
    const trumpColor =
      v.trumpSuit === null ? 0xc084fc : isRedSuit(v.trumpSuit) ? 0xf87171 : 0xf8fafc;
    const tTxt = new Text({
      text: trumpLabel,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: compact ? 10.5 : 12.5,
        fontWeight: "900",
        fill: trumpColor,
      }),
    });
    tTxt.anchor.set(0.5, 0);
    tTxt.position.set(0, -medalH / 2 + 7);
    medal.addChild(tTxt);

    const roundInfo = new Text({
      text: `P${v.pulkaIndex + 1} • H${v.handIndex + 1}/${v.totalHands} • ${v.cardsDealt}c`,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: compact ? 9 : 10,
        fontWeight: "700",
        fill: 0x94a3b8,
      }),
    });
    roundInfo.anchor.set(0.5, 1);
    roundInfo.position.set(0, medalH / 2 - 6);
    medal.addChild(roundInfo);
    hudLayer.addChild(medal);

    // Optional mini flipped trump card next to medallion (1-8 card hands)
    if (v.trumpCard && !compact) {
      const miniCard = drawJokerCardFace(v.trumpCard, 38, 54, {
        isTrump: true,
      });
      miniCard.position.set(pad + 14 + medalW + 28, pad + 14 + medalH / 2);
      hudLayer.addChild(miniCard);
    }

    // 3. Opponent Seats (Top, Left, Right) + Mini Card Fans
    const topSeat = ((mySeat + 2) % 4) as JokerSeat;
    const leftSeat = ((mySeat + 1) % 4) as JokerSeat;
    const rightSeat = ((mySeat + 3) % 4) as JokerSeat;

    // Top seat
    const topY = pad + (compact ? 36 : 42);
    renderSeatBadge(topSeat, cx, topY, compact, v);
    const topCount = v.handCounts[topSeat];
    if (topCount > 0) {
      const bw = compact ? 20 : 26;
      const bh = compact ? 30 : 38;
      const step = Math.min(12, (compact ? 86 : 130) / Math.max(1, topCount));
      const startX = cx - ((topCount - 1) * step) / 2;
      for (let i = 0; i < topCount; i++) {
        const back = drawCardBack(bw, bh);
        back.position.set(startX + i * step, topY + (compact ? 36 : 42));
        seatLayer.addChild(back);
      }
    }

    // Left seat
    const leftX = pad + (compact ? 60 : 88);
    const sideY = cy;
    renderSeatBadge(leftSeat, leftX, sideY - (compact ? 22 : 28), compact, v);
    const leftCount = v.handCounts[leftSeat];
    if (leftCount > 0) {
      const bw = compact ? 18 : 24;
      const bh = compact ? 26 : 34;
      const step = Math.min(10, (compact ? 68 : 96) / Math.max(1, leftCount));
      const startX = leftX - ((leftCount - 1) * step) / 2;
      for (let i = 0; i < leftCount; i++) {
        const back = drawCardBack(bw, bh);
        back.position.set(startX + i * step, sideY + (compact ? 18 : 22));
        seatLayer.addChild(back);
      }
    }

    // Right seat
    const rightX = W - pad - (compact ? 60 : 88);
    renderSeatBadge(rightSeat, rightX, sideY - (compact ? 22 : 28), compact, v);
    const rightCount = v.handCounts[rightSeat];
    if (rightCount > 0) {
      const bw = compact ? 18 : 24;
      const bh = compact ? 26 : 34;
      const step = Math.min(10, (compact ? 68 : 96) / Math.max(1, rightCount));
      const startX = rightX - ((rightCount - 1) * step) / 2;
      for (let i = 0; i < rightCount; i++) {
        const back = drawCardBack(bw, bh);
        back.position.set(startX + i * step, sideY + (compact ? 18 : 22));
        seatLayer.addChild(back);
      }
    }

    // Bottom (My Seat) status pill right above hand
    const handY = H - pad - (compact ? 58 : 74);
    renderSeatBadge(mySeat, cx, handY - (compact ? 70 : 84), compact, v);

    // 4. Center Trick Cards (current trick or previous completed trick dimmed)
    const activePlays =
      v.currentTrick.length > 0
        ? v.currentTrick
        : v.lastCompletedTrick
          ? v.lastCompletedTrick.plays
          : [];
    const showingLastTrick = v.currentTrick.length === 0 && v.lastCompletedTrick !== null;
    const lastWinner = showingLastTrick ? v.lastCompletedTrick?.winner : null;

    const trickCardW = compact ? 48 : 64;
    const trickCardH = Math.round(trickCardW * 1.42);
    const offsetX = compact ? 42 : 66;
    const offsetY = compact ? 26 : 38;

    const trickOffsets: Record<0 | 1 | 2 | 3, { x: number; y: number }> = {
      0: { x: 0, y: offsetY }, // bottom (me)
      1: { x: -offsetX, y: 0 }, // left
      2: { x: 0, y: -offsetY }, // top
      3: { x: offsetX, y: 0 }, // right
    };

    for (const play of activePlays) {
      const rp = relPos(play.seat, mySeat);
      const pos = trickOffsets[rp];
      const isWinnerCard = showingLastTrick && lastWinner === play.seat;
      const cardNode = drawJokerCardFace(play.card, trickCardW, trickCardH, {
        isTrump: !play.card.isJoker && v.trumpSuit !== null && play.card.suit === v.trumpSuit,
        winnerGlow: isWinnerCard,
        dimmed: showingLastTrick && !isWinnerCard,
      });
      cardNode.position.set(cx + pos.x, cy + pos.y);
      trickLayer.addChild(cardNode);

      const jBadge = drawJokerBadge(play, trickCardW);
      if (jBadge) {
        jBadge.position.set(cx + pos.x, cy + pos.y + trickCardH / 2 + 8);
        trickLayer.addChild(jBadge);
      }
    }

    if (showingLastTrick && v.lastCompletedTrick) {
      const prevLabel = new Text({
        text: `★ ${getSeatLabel(v.lastCompletedTrick.winner)}`,
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 10 : 11,
          fontWeight: "800",
          fill: 0xfde68a,
        }),
      });
      prevLabel.anchor.set(0.5);
      prevLabel.position.set(cx, cy - offsetY - trickCardH / 2 - 10);
      trickLayer.addChild(prevLabel);
    }

    // 5. My Fanned Hand (Bottom)
    const hand = v.myHand;
    const legalSet = new Set(v.legalCardIds);
    const isPlayPhase = v.phase === "playing" && v.activeSeat === mySeat && canAct;

    if (hand.length > 0) {
      const cardW = compact ? Math.min(60, Math.max(44, (W - 36) / 6.2)) : 76;
      const cardH = Math.round(cardW * 1.42);
      const maxSpread = W - pad * 2 - cardW - (compact ? 18 : 64);
      const step =
        hand.length <= 1 ? 0 : Math.min(cardW * 0.78, maxSpread / Math.max(1, hand.length - 1));
      const startX = cx - ((hand.length - 1) * step) / 2;

      hand.forEach((card, idx) => {
        const playable = isPlayPhase && legalSet.has(card.id);
        const isSelected = selectedCardId === card.id;
        const isHovered = hoveredCardId === card.id;
        const lift = isSelected ? 20 : isHovered && playable ? 14 : playable ? 6 : 0;

        const node = drawJokerCardFace(card, cardW, cardH, {
          isTrump: !card.isJoker && v.trumpSuit !== null && card.suit === v.trumpSuit,
          playable,
          selected: isSelected,
          dimmed: isPlayPhase && !playable,
        });

        const norm = hand.length <= 1 ? 0 : (idx / (hand.length - 1) - 0.5) * 2;
        const arcY = Math.abs(norm) * (compact ? 6 : 10);
        node.position.set(startX + idx * step, handY + arcY - lift);
        node.rotation = norm * (compact ? 0.05 : 0.07);

        if (playable) {
          node.eventMode = "static";
          node.cursor = "pointer";
          node.on("pointerover", () => {
            hoveredCardId = card.id;
            render();
          });
          node.on("pointerout", () => {
            if (hoveredCardId === card.id) {
              hoveredCardId = null;
              render();
            }
          });
          node.on("pointertap", () => {
            sound.click();
            options.onSelectCard?.(card);
          });
        }
        handLayer.addChild(node);
      });
    }
  }

  render();

  return {
    updateState(nextView, nextCanAct, seats, nextSelectedCardId) {
      if (seats && seats.length === 4) {
        seatsMeta = seats;
      }
      if (nextSelectedCardId !== undefined) {
        selectedCardId = nextSelectedCardId;
      }
      if (nextView && prevTurnNumber >= 0 && nextView.turnNumber !== prevTurnNumber) {
        if (nextView.phase === "finished") {
          sound.bigWin();
        } else if (nextView.currentTrick.length === 0 && prevTrickCount > 0) {
          sound.win();
        } else {
          sound.cardFlip();
        }
      }
      prevTurnNumber = nextView ? nextView.turnNumber : -1;
      prevTrickCount = nextView ? nextView.currentTrick.length : 0;
      view = nextView;
      canAct = nextCanAct;
      render();
    },
    setMuted(muted) {
      sound.setMuted(muted);
    },
    destroy() {
      stage.destroy();
    },
  };
}

import { PixiStage, SoundEngine, drawRoundedPanel } from "@casino/engine";
import {
  Container,
  type FederatedPointerEvent,
  Graphics,
  Rectangle,
  Text,
  TextStyle,
} from "pixi.js";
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
  botIcon?: string;
}

export interface JokerPlaybackOverlay {
  readonly trickPlays: JokerTrickPlay[];
  readonly trickWinnerSeat?: JokerSeat | null;
  readonly sweepingToWinner?: boolean;
  readonly callout?: { readonly seat: JokerSeat; readonly text: string } | null;
  readonly activeSeat?: JokerSeat;
  readonly hiddenMyCardIds?: readonly string[];
  readonly bannerText?: string | null;
  /** True while holding the previous hand's end-of-round state before dealing the next hand */
  readonly hideMyHand?: boolean;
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
    playback?: JokerPlaybackOverlay | null,
    locale?: "en" | "ka",
  ): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

function isRedSuit(suit: JokerSuit): boolean {
  return suit === "hearts" || suit === "diamonds";
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

function easeInCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * c;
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
  const radius = Math.max(7, w * 0.12);

  const shadow = new Graphics();
  shadow.roundRect(-w / 2 + 3, -h / 2 + 5, w, h, radius);
  shadow.fill({ color: 0x000000, alpha: 0.48 });
  wrap.addChild(shadow);

  if (options.selected || options.winnerGlow || options.playable) {
    const glow = new Graphics();
    const glowColor = options.winnerGlow
      ? 0xfbbf24
      : options.selected
        ? 0xe879f9
        : card.isJoker
          ? 0xc084fc
          : options.isTrump
            ? 0xf59e0b
            : 0x34d399;
    const padGlow = options.winnerGlow ? 5 : 3;
    glow.roundRect(
      -w / 2 - padGlow,
      -h / 2 - padGlow,
      w + padGlow * 2,
      h + padGlow * 2,
      radius + 3,
    );
    glow.fill({
      color: glowColor,
      alpha: options.winnerGlow ? 0.62 : options.selected ? 0.52 : 0.3,
    });
    wrap.addChild(glow);
  }

  if (card.isJoker) {
    const body = new Graphics();
    body.roundRect(-w / 2, -h / 2, w, h, radius);
    body.fill({ color: 0x1e1038 });
    body.stroke({
      width: options.selected || options.winnerGlow ? 3 : options.playable ? 2.4 : 1.8,
      color: options.selected || options.winnerGlow ? 0xfbbf24 : 0xd946ef,
    });
    wrap.addChild(body);

    const inner = new Graphics();
    inner.roundRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, Math.max(4, radius - 3));
    inner.fill({ color: 0x2e1065, alpha: 0.68 });
    inner.stroke({ width: 1.2, color: 0xfbbf24, alpha: 0.78 });
    wrap.addChild(inner);

    const cornerText = new Text({
      text: "★",
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: Math.max(12, Math.round(w * 0.23)),
        fontWeight: "900",
        fill: 0xfbbf24,
      }),
    });
    cornerText.position.set(-w / 2 + 5, -h / 2 + 3);
    wrap.addChild(cornerText);

    const subSuit = new Text({
      text: `6${JOKER_SUIT_SYMBOL[card.suit]}`,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: Math.max(9.5, Math.round(w * 0.15)),
        fontWeight: "800",
        fill: 0xe9d5ff,
      }),
    });
    subSuit.anchor.set(1, 0);
    subSuit.position.set(w / 2 - 5, -h / 2 + 4);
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
    jLabel.position.set(0, h * 0.25);
    wrap.addChild(jLabel);

    if (options.dimmed) wrap.alpha = 0.58;
    return wrap;
  }

  const body = new Graphics();
  body.roundRect(-w / 2, -h / 2, w, h, radius);
  body.fill({ color: options.isTrump ? 0xfffbeb : 0xfdfcf8 });
  body.stroke({
    width: options.selected || options.winnerGlow ? 3 : options.playable ? 2.4 : 1.2,
    color: options.winnerGlow
      ? 0xf59e0b
      : options.selected
        ? 0xa855f7
        : options.playable
          ? 0x10b981
          : options.isTrump
            ? 0xd97706
            : 0xcbd5e1,
  });
  wrap.addChild(body);

  if (options.isTrump) {
    const inner = new Graphics();
    inner.roundRect(-w / 2 + 3.5, -h / 2 + 3.5, w - 7, h - 7, Math.max(4, radius - 3));
    inner.stroke({ width: 1, color: 0xf59e0b, alpha: 0.45 });
    wrap.addChild(inner);
  }

  const inkColor = isRedSuit(card.suit) ? 0xdc2626 : 0x0f172a;
  const suitSym = JOKER_SUIT_SYMBOL[card.suit];

  const rankFont = Math.max(12, Math.round(w * 0.25));
  const rankText = new Text({
    text: card.rank,
    style: new TextStyle({
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontSize: rankFont,
      fontWeight: "900",
      fill: inkColor,
    }),
  });
  rankText.position.set(-w / 2 + 5, -h / 2 + 3);
  wrap.addChild(rankText);

  const cornerSuit = new Text({
    text: suitSym,
    style: new TextStyle({
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontSize: Math.max(11, Math.round(w * 0.21)),
      fontWeight: "700",
      fill: inkColor,
    }),
  });
  cornerSuit.position.set(-w / 2 + 5, -h / 2 + 3 + rankFont);
  wrap.addChild(cornerSuit);

  const centerSuit = new Text({
    text: suitSym,
    style: new TextStyle({
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontSize: Math.max(21, Math.round(w * 0.45)),
      fontWeight: "800",
      fill: inkColor,
    }),
  });
  centerSuit.anchor.set(0.5);
  centerSuit.position.set(0, 5);
  wrap.addChild(centerSuit);

  if (options.isTrump) {
    const badge = new Text({
      text: "★",
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: Math.max(9.5, Math.round(w * 0.16)),
        fontWeight: "900",
        fill: 0xd97706,
      }),
    });
    badge.anchor.set(1, 0);
    badge.position.set(w / 2 - 4, -h / 2 + 3);
    wrap.addChild(badge);
  }

  const bottomRank = new Text({
    text: card.rank,
    style: new TextStyle({
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontSize: Math.max(10, Math.round(w * 0.19)),
      fontWeight: "900",
      fill: inkColor,
    }),
  });
  bottomRank.anchor.set(0.5);
  bottomRank.rotation = Math.PI;
  bottomRank.position.set(w / 2 - 10, h / 2 - 11);
  wrap.addChild(bottomRank);

  if (options.dimmed) wrap.alpha = 0.56;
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
  body.stroke({ width: 1.4, color: 0xd4af37, alpha: 0.8 });
  wrap.addChild(body);

  const inner = new Graphics();
  inner.roundRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, Math.max(2, radius - 2));
  inner.fill({ color: 0x2d1b54 });
  inner.stroke({ width: 0.8, color: 0xc084fc, alpha: 0.38 });
  wrap.addChild(inner);

  const d = Math.min(w, h) * 0.2;
  const crest = new Graphics();
  crest.poly([0, -d, d * 0.72, 0, 0, d, -d * 0.72, 0]);
  crest.fill({ color: 0xfbbf24, alpha: 0.8 });
  wrap.addChild(crest);

  return wrap;
}

function drawJokerBadge(
  play: JokerTrickPlay,
  cardW: number,
  locale: "en" | "ka",
): Container | null {
  if (!play.card.isJoker || !play.jokerMode) return null;
  const wrap = new Container();
  const isHigh = play.jokerMode === "high";
  const suitSym = play.declaredSuit ? ` ${JOKER_SUIT_SYMBOL[play.declaredSuit]}` : "";
  const modeWord = locale === "ka" ? (isHigh ? "მაღალი" : "დაბალი") : isHigh ? "HIGH" : "LOW";
  const label = `${isHigh ? "▲" : "▼"} ${modeWord}${suitSym}`;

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

  const pillW = Math.max(cardW + 8, txt.width + 14);
  const pillH = 18;
  const bg = new Graphics();
  bg.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, 9);
  bg.fill({ color: isHigh ? 0x581c87 : 0x1e293b, alpha: 0.96 });
  bg.stroke({ width: 1.2, color: isHigh ? 0xfbbf24 : 0x94a3b8 });
  wrap.addChild(bg, txt);
  return wrap;
}

interface CardTween {
  readonly node: Container;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  readonly fromRot: number;
  readonly toRot: number;
  readonly fromScale: number;
  readonly toScale: number;
  readonly fadeOut: boolean;
  readonly fadeIn: boolean;
  delay: number;
  elapsed: number;
  readonly duration: number;
  readonly onStartSound?: () => void;
  started?: boolean;
}

interface DragState {
  readonly card: JokerCard;
  readonly node: Container;
  readonly homeX: number;
  readonly homeY: number;
  readonly homeRot: number;
  readonly homeZIndex: number;
  readonly startPointerX: number;
  readonly startPointerY: number;
  readonly dropThresholdY: number;
  dragging: boolean;
  overDropZone: boolean;
}

export async function mountJokerRenderer(
  options: JokerRendererOptions,
): Promise<JokerRendererHandle> {
  const sound = new SoundEngine();
  let view: JokerPlayerView | null = null;
  let canAct = false;
  let locale: "en" | "ka" = "en";
  let playback: JokerPlaybackOverlay | null = null;
  let seatsMeta: JokerSeatMeta[] = [
    { seat: 0, label: "Seat 1" },
    { seat: 1, label: "Seat 2" },
    { seat: 2, label: "Seat 3" },
    { seat: 3, label: "Seat 4" },
  ];
  let selectedCardId: string | null = null;

  // Animation & deal bookkeeping
  let prevRenderedTrickIds = new Set<string>();
  let prevWinnerKey: string | null = null;
  let prevSweeping = false;
  let prevDealtHandIndex = -1;
  let prevDealtHandLen = 0;
  let prevDealtCardIds = new Set<string>();
  let lastRenderSig = "";
  let lastTableW = 0;
  let lastTableH = 0;
  let lastTableLocale: "en" | "ka" | null = null;
  let activeTweens: CardTween[] = [];
  let dragState: DragState | null = null;
  const lastPlayedOrigin = new Map<string, { x: number; y: number }>();

  const root = new Container();
  const tableLayer = new Container();
  const dropZoneLayer = new Container();
  const seatLayer = new Container();
  const trickLayer = new Container();
  const handLayer = new Container();
  handLayer.sortableChildren = true;
  const hudLayer = new Container();

  root.addChild(tableLayer, dropZoneLayer, seatLayer, trickLayer, handLayer, hudLayer);

  let stageRef: PixiStage | null = null;
  let dropZoneGraphic: Container | null = null;
  let dropZoneGlowGraphic: Graphics | null = null;

  function stepTweens(deltaMs: number) {
    if (activeTweens.length === 0) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    const remaining: CardTween[] = [];
    for (const anim of activeTweens) {
      if (anim.node.destroyed) continue;
      if (anim.delay > 0) {
        anim.delay -= dt;
        remaining.push(anim);
        continue;
      }
      if (!anim.started) {
        anim.started = true;
        anim.onStartSound?.();
      }
      anim.elapsed += dt;
      const rawT = Math.min(1, anim.elapsed / anim.duration);
      const t = anim.fadeOut ? easeInCubic(rawT) : easeOutCubic(rawT);
      anim.node.position.set(
        anim.fromX + (anim.toX - anim.fromX) * t,
        anim.fromY + (anim.toY - anim.fromY) * t,
      );
      anim.node.rotation = anim.fromRot + (anim.toRot - anim.fromRot) * t;
      const sc = anim.fromScale + (anim.toScale - anim.fromScale) * t;
      anim.node.scale.set(sc);
      if (anim.fadeOut) {
        anim.node.alpha = Math.max(0, 1 - rawT * 1.15);
      } else if (anim.fadeIn) {
        anim.node.alpha = Math.min(1, rawT * 2.2);
      }
      if (rawT < 1) {
        remaining.push(anim);
      }
    }
    activeTweens = remaining;
  }

  // IMPORTANT: Register onTick directly inside PixiStage.create so AbortSignal cleanup is 100% crash-free!
  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x090814,
    signal: options.signal,
    onResize: () => render(),
    onTick: (deltaMs) => stepTweens(deltaMs),
  });
  stageRef = stage;
  stage.root.addChild(root);

  // Stage-level pointer tracking for silky Drag-and-Drop (desktop mouse + mobile touch!)
  stage.app.stage.eventMode = "static";

  function setDropZoneVisual(visible: boolean, hot: boolean) {
    if (!dropZoneGraphic) return;
    dropZoneGraphic.visible = visible;
    if (dropZoneGlowGraphic) {
      dropZoneGlowGraphic.alpha = hot ? 0.95 : 0.45;
    }
  }

  function handleStagePointerMove(e: FederatedPointerEvent) {
    if (!dragState || dragState.node.destroyed) return;
    const pos = e.getLocalPosition(root);
    const dx = pos.x - dragState.startPointerX;
    const dy = pos.y - dragState.startPointerY;
    const dist = Math.hypot(dx, dy);

    if (!dragState.dragging && dist > 10) {
      dragState.dragging = true;
      dragState.node.zIndex = 999;
      // Remove any spring/deal tween targeting this node
      activeTweens = activeTweens.filter((t) => t.node !== dragState?.node);
    }

    if (dragState.dragging) {
      dragState.node.position.set(pos.x, pos.y - 16);
      dragState.node.rotation = Math.max(-0.22, Math.min(0.22, dx * 0.0014));
      const inZone = pos.y < dragState.dropThresholdY;
      dragState.overDropZone = inZone;
      dragState.node.scale.set(inZone ? 1.16 : 1.08);
      setDropZoneVisual(true, inZone);
    }
  }

  function finishDrag(e: FederatedPointerEvent) {
    if (!dragState) return;
    const ds = dragState;
    dragState = null;
    setDropZoneVisual(false, false);

    if (ds.node.destroyed) return;
    const pos = e.getLocalPosition(root);
    const dx = pos.x - ds.startPointerX;
    const dy = pos.y - ds.startPointerY;
    const dist = Math.hypot(dx, dy);

    const isTap = !ds.dragging && dist <= 12;
    const isDroppedInCenter = ds.dragging && (pos.y < ds.dropThresholdY || dy < -56);

    if (isTap || isDroppedInCenter) {
      lastPlayedOrigin.set(ds.card.id, {
        x: ds.dragging ? ds.node.x : ds.homeX,
        y: ds.dragging ? ds.node.y : ds.homeY,
      });
      sound.click();
      options.onSelectCard?.(ds.card);
      return;
    }

    // Cancelled drag -> silky spring-back to resting slot in hand!
    ds.node.zIndex = ds.homeZIndex;
    activeTweens.push({
      node: ds.node,
      fromX: ds.node.x,
      fromY: ds.node.y,
      toX: ds.homeX,
      toY: ds.homeY,
      fromRot: ds.node.rotation,
      toRot: ds.homeRot,
      fromScale: ds.node.scale.x,
      toScale: 1,
      fadeOut: false,
      fadeIn: false,
      delay: 0,
      elapsed: 0,
      duration: 0.22,
    });
  }

  stage.app.stage.on("pointermove", handleStagePointerMove);
  stage.app.stage.on("pointerup", finishDrag);
  stage.app.stage.on("pointerupoutside", finishDrag);

  function getSeatLabel(seat: JokerSeat): string {
    const found = seatsMeta.find((s) => s.seat === seat);
    if (!found) return `P${seat + 1}`;
    const clean = found.label.replace(" Bot", "");
    const trimmed = clean.length > 10 ? `${clean.slice(0, 9)}…` : clean;
    return found.isBot ? `${found.botIcon ?? "🤖"} ${trimmed}` : trimmed;
  }

  function relPos(seat: JokerSeat, mySeat: JokerSeat): 0 | 1 | 2 | 3 {
    return ((seat - mySeat + 4) % 4) as 0 | 1 | 2 | 3;
  }

  function renderSeatBadge(
    seat: JokerSeat,
    x: number,
    y: number,
    compact: boolean,
    currentView: JokerPlayerView,
    activeSeatOverride?: JokerSeat,
  ) {
    const effectiveActive = activeSeatOverride ?? currentView.activeSeat;
    const isActive = currentView.phase !== "finished" && effectiveActive === seat;
    const isDealer = currentView.dealer === seat;
    const isPairs = currentView.teamMode === "pairs";
    const isSameTeamAsMe = seat % 2 === currentView.mySeat % 2;
    const isMyPartner = isPairs && seat === (currentView.mySeat + 2) % 4;
    const bid = currentView.bids[seat];
    const taken = currentView.tricksTaken[seat];
    const total = currentView.totals[seat];

    const badgeW = compact ? 98 : 138;
    const badgeH = compact ? 40 : 48;
    const wrap = new Container();
    wrap.position.set(x, y);

    const bg = new Graphics();
    bg.roundRect(-badgeW / 2, -badgeH / 2, badgeW, badgeH, 11);
    bg.fill({
      color: isActive ? 0x3b0764 : isPairs ? (isSameTeamAsMe ? 0x0c2427 : 0x261224) : 0x0f172a,
      alpha: 0.94,
    });
    bg.stroke({
      width: isActive ? 2.4 : isPairs ? 1.5 : 1.1,
      color: isActive ? 0xfbbf24 : isPairs ? (isSameTeamAsMe ? 0x10b981 : 0xf43f5e) : 0x475569,
    });
    wrap.addChild(bg);

    const partnerPrefix = isMyPartner ? "🤝 " : "";
    const nameText = new Text({
      text: `${partnerPrefix}${getSeatLabel(seat)}${isDealer ? " [D]" : ""}`,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: compact ? 9.5 : 11.5,
        fontWeight: "800",
        fill: isActive ? 0xfde68a : isMyPartner ? 0x6ee7b7 : 0xf8fafc,
      }),
    });
    nameText.anchor.set(0.5, 0);
    nameText.position.set(0, -badgeH / 2 + 4);
    wrap.addChild(nameText);

    const bidStr = bid === null ? "—" : `${taken}/${bid}`;
    const statsText = new Text({
      text: `${bidStr} • ${total >= 0 ? "+" : ""}${total}`,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: compact ? 9 : 10.5,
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
    statsText.position.set(0, badgeH / 2 - 4);
    wrap.addChild(statsText);

    seatLayer.addChild(wrap);
  }

  function renderCallout(text: string, x: number, y: number, compact: boolean) {
    const label = new Text({
      text,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: compact ? 10 : 11,
        fontWeight: "900",
        fill: 0x0f172a,
      }),
    });
    label.anchor.set(0.5);
    const pw = label.width + 18;
    const ph = 22;
    const pill = new Container();
    pill.position.set(x, y);
    const bg = new Graphics();
    bg.roundRect(-pw / 2, -ph / 2, pw, ph, 11);
    bg.fill({ color: 0xfde047, alpha: 0.98 });
    bg.stroke({ width: 1.5, color: 0xffffff });
    pill.addChild(bg, label);
    hudLayer.addChild(pill);
  }

  function render() {
    if (!stageRef) return;
    const W = stageRef.width;
    const H = stageRef.height;

    stageRef.app.stage.hitArea = new Rectangle(0, 0, W, H);
    dragState = null;
    activeTweens = [];
    seatLayer.removeChildren();
    trickLayer.removeChildren();
    handLayer.removeChildren();
    hudLayer.removeChildren();

    const compact = W < 640;
    const pad = compact ? 5 : 12;
    const cx = W / 2;
    const cy = H * (compact ? 0.42 : 0.44);

    // 1. Royal Amethyst Velvet Table Felt (cached — only rebuilt on resize or locale change!)
    if (lastTableW !== W || lastTableH !== H || lastTableLocale !== locale) {
      lastTableW = W;
      lastTableH = H;
      lastTableLocale = locale;
      tableLayer.removeChildren();
      dropZoneLayer.removeChildren();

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
        pad + 7,
        pad + 7,
        W - (pad + 7) * 2,
        H - (pad + 7) * 2,
        compact ? 12 : 18,
      );
      innerBorder.stroke({ width: 1, color: 0xfbbf24, alpha: 0.22 });
      tableLayer.addChild(innerBorder);

      const ovalRx = Math.min(W * 0.35, 220);
      const ovalRy = Math.min(H * 0.22, 122);
      const oval = new Graphics();
      oval.ellipse(cx, cy, ovalRx, ovalRy);
      oval.fill({ color: 0x1d1338, alpha: 0.58 });
      oval.stroke({ width: 1.4, color: 0xa855f7, alpha: 0.32 });
      tableLayer.addChild(oval);

      // Interactive Drag-and-Drop Zone Highlight Ring (shown while dragging a card!)
      const dzWrap = new Container();
      dzWrap.visible = false;
      const dzGlow = new Graphics();
      dzGlow.ellipse(cx, cy, ovalRx - 6, ovalRy - 6);
      dzGlow.fill({ color: 0x10b981, alpha: 0.14 });
      dzGlow.stroke({ width: 2.5, color: 0x34d399, alpha: 0.9 });
      const dzText = new Text({
        text: locale === "ka" ? "⬇ ჩამოდი აქ ⬇" : "⬇ DROP CARD HERE ⬇",
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 11 : 13,
          fontWeight: "900",
          letterSpacing: 1.2,
          fill: 0x6ee7b7,
        }),
      });
      dzText.anchor.set(0.5);
      dzText.position.set(cx, cy);
      dzWrap.addChild(dzGlow, dzText);
      dropZoneLayer.addChild(dzWrap);
      dropZoneGraphic = dzWrap;
      dropZoneGlowGraphic = dzGlow;
    }

    if (!view) {
      const waitText = new Text({
        text: "ჯოკერი • GEORGIAN JOKER",
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 15 : 22,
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
    const medalW = compact ? 96 : 138;
    const medalH = compact ? 42 : 54;
    const medal = new Container();
    medal.position.set(pad + 10 + medalW / 2, pad + 10 + medalH / 2);
    const medalBg = new Graphics();
    medalBg.roundRect(-medalW / 2, -medalH / 2, medalW, medalH, 11);
    medalBg.fill({ color: 0x0b0f1e, alpha: 0.9 });
    medalBg.stroke({ width: 1.4, color: 0xfbbf24, alpha: 0.65 });
    medal.addChild(medalBg);

    const trumpLabel =
      v.phase === "calling_trump"
        ? locale === "ka"
          ? "კოზირი: ?"
          : "TRUMP: ?"
        : v.trumpSuit === null
          ? locale === "ka"
            ? "უკოზირო"
            : "NO TRUMP"
          : `${locale === "ka" ? "კოზირი" : "TRUMP"} ${JOKER_SUIT_SYMBOL[v.trumpSuit]}`;
    const trumpColor =
      v.trumpSuit === null ? 0xc084fc : isRedSuit(v.trumpSuit) ? 0xf87171 : 0xf8fafc;
    const tTxt = new Text({
      text: trumpLabel,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: compact ? 9.5 : 12,
        fontWeight: "900",
        fill: trumpColor,
      }),
    });
    tTxt.anchor.set(0.5, 0);
    tTxt.position.set(0, -medalH / 2 + 6);
    medal.addChild(tTxt);

    const roundInfo = new Text({
      text:
        locale === "ka"
          ? `პ${v.pulkaIndex + 1} • ხ${v.handIndex + 1}/${v.totalHands} • ${v.cardsDealt}`
          : `P${v.pulkaIndex + 1} • H${v.handIndex + 1}/${v.totalHands} • ${v.cardsDealt}c`,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: compact ? 8.5 : 10,
        fontWeight: "700",
        fill: 0x94a3b8,
      }),
    });
    roundInfo.anchor.set(0.5, 1);
    roundInfo.position.set(0, medalH / 2 - 5);
    medal.addChild(roundInfo);
    hudLayer.addChild(medal);

    if (v.trumpCard && !compact) {
      const miniCard = drawJokerCardFace(v.trumpCard, 36, 52, { isTrump: true });
      miniCard.position.set(pad + 14 + medalW + 26, pad + 10 + medalH / 2);
      hudLayer.addChild(miniCard);
    }

    // 3. Seat Coordinates & Opponent Card Fans
    const topSeat = ((mySeat + 2) % 4) as JokerSeat;
    const leftSeat = ((mySeat + 1) % 4) as JokerSeat;
    const rightSeat = ((mySeat + 3) % 4) as JokerSeat;

    const topY = pad + (compact ? 31 : 40);
    const leftX = pad + (compact ? 54 : 86);
    const rightX = W - pad - (compact ? 54 : 86);
    const sideY = cy;
    const handY = H - pad - (compact ? 50 : 70);

    const seatAnchor: Record<0 | 1 | 2 | 3, { x: number; y: number }> = {
      0: { x: cx, y: handY },
      1: { x: leftX, y: sideY + 12 },
      2: { x: cx, y: topY + 26 },
      3: { x: rightX, y: sideY + 12 },
    };

    // Detect fresh deal ONLY when a new hand starts OR hand grows (3->9 card second deal on 9-card hand)!
    // Playing a card shrinks myHand and must NEVER trigger a fresh-deal animation!
    const visibleMyHand = playback?.hideMyHand
      ? []
      : v.myHand.filter((c) => !(playback?.hiddenMyCardIds ?? []).includes(c.id));
    const handChanged = v.handIndex !== prevDealtHandIndex;
    const handGrew = v.myHand.length > prevDealtHandLen;
    const isFreshDeal = !playback?.hideMyHand && v.myHand.length > 0 && (handChanged || handGrew);
    const newlyDealtIds = new Set<string>();
    if (isFreshDeal) {
      for (const c of visibleMyHand) {
        if (handChanged || !prevDealtCardIds.has(c.id)) {
          newlyDealtIds.add(c.id);
        }
      }
      prevDealtHandIndex = v.handIndex;
      prevDealtHandLen = v.myHand.length;
      prevDealtCardIds = new Set(v.myHand.map((c) => c.id));
    } else if (!playback?.hideMyHand) {
      prevDealtHandLen = v.myHand.length;
    }

    const renderOppFan = (
      count: number,
      targetX: number,
      targetY: number,
      bw: number,
      bh: number,
      maxWidth: number,
      delayOffset: number,
    ) => {
      if (count <= 0) return;
      const step = Math.min(11, maxWidth / Math.max(1, count));
      const startX = targetX - ((count - 1) * step) / 2;
      for (let i = 0; i < count; i++) {
        const back = drawCardBack(bw, bh);
        const tx = startX + i * step;
        if (isFreshDeal && newlyDealtIds.size > 0) {
          back.position.set(cx, cy);
          back.scale.set(0.45);
          back.alpha = 0;
          activeTweens.push({
            node: back,
            fromX: cx,
            fromY: cy,
            toX: tx,
            toY: targetY,
            fromRot: -0.3,
            toRot: 0,
            fromScale: 0.45,
            toScale: 1,
            fadeOut: false,
            fadeIn: true,
            delay: delayOffset + i * 0.032,
            elapsed: 0,
            duration: 0.26,
          });
        } else {
          back.position.set(tx, targetY);
        }
        seatLayer.addChild(back);
      }
    };

    renderSeatBadge(topSeat, cx, topY, compact, v, playback?.activeSeat);
    renderOppFan(
      v.handCounts[topSeat],
      cx,
      topY + (compact ? 30 : 40),
      compact ? 16 : 24,
      compact ? 24 : 36,
      compact ? 76 : 124,
      0.06,
    );

    renderSeatBadge(leftSeat, leftX, sideY - (compact ? 18 : 26), compact, v, playback?.activeSeat);
    renderOppFan(
      v.handCounts[leftSeat],
      leftX,
      sideY + (compact ? 14 : 20),
      compact ? 15 : 22,
      compact ? 22 : 32,
      compact ? 56 : 90,
      0.03,
    );

    renderSeatBadge(
      rightSeat,
      rightX,
      sideY - (compact ? 18 : 26),
      compact,
      v,
      playback?.activeSeat,
    );
    renderOppFan(
      v.handCounts[rightSeat],
      rightX,
      sideY + (compact ? 14 : 20),
      compact ? 15 : 22,
      compact ? 22 : 32,
      compact ? 56 : 90,
      0.09,
    );

    // Bottom (My Seat) status pill cleanly separated above lifted playable cards
    renderSeatBadge(mySeat, cx, handY - (compact ? 84 : 94), compact, v, playback?.activeSeat);

    if (playback?.callout) {
      const rp = relPos(playback.callout.seat, mySeat);
      const pos =
        rp === 0
          ? { x: cx, y: handY - (compact ? 114 : 126) }
          : rp === 1
            ? { x: leftX + (compact ? 10 : 20), y: sideY - (compact ? 48 : 60) }
            : rp === 2
              ? { x: cx, y: topY + (compact ? 52 : 68) }
              : { x: rightX - (compact ? 10 : 20), y: sideY - (compact ? 48 : 60) };
      renderCallout(playback.callout.text, pos.x, pos.y, compact);
    }

    // 4. Center Trick Cards with Smooth Flight & Sweep-to-Winner Animations!
    const activePlays = playback ? playback.trickPlays : v.currentTrick;
    const winnerSeat = playback?.trickWinnerSeat ?? null;
    const sweeping = Boolean(playback?.sweepingToWinner && winnerSeat !== null);

    const trickCardW = compact ? 50 : 66;
    const trickCardH = Math.round(trickCardW * 1.42);
    const offsetX = compact ? 42 : 68;
    const offsetY = compact ? 24 : 36;

    const trickOffsets: Record<0 | 1 | 2 | 3, { x: number; y: number; rot: number }> = {
      0: { x: 0, y: offsetY, rot: 0 },
      1: { x: -offsetX, y: 0, rot: -0.06 },
      2: { x: 0, y: -offsetY, rot: 0.03 },
      3: { x: offsetX, y: 0, rot: 0.06 },
    };

    const nextTrickIds = new Set<string>();
    const winnerPos = winnerSeat !== null ? seatAnchor[relPos(winnerSeat, mySeat)] : null;

    for (const play of activePlays) {
      nextTrickIds.add(play.card.id);
      const rp = relPos(play.seat, mySeat);
      const slot = trickOffsets[rp];
      const targetX = cx + slot.x;
      const targetY = cy + slot.y;
      const isWinnerCard = winnerSeat !== null && winnerSeat === play.seat;

      const cardWrap = new Container();
      const cardNode = drawJokerCardFace(play.card, trickCardW, trickCardH, {
        isTrump: !play.card.isJoker && v.trumpSuit !== null && play.card.suit === v.trumpSuit,
        winnerGlow: isWinnerCard,
        dimmed: winnerSeat !== null && !isWinnerCard && !sweeping,
      });
      cardWrap.addChild(cardNode);

      const jBadge = drawJokerBadge(play, trickCardW, locale);
      if (jBadge) {
        jBadge.position.set(0, trickCardH / 2 + 8);
        cardWrap.addChild(jBadge);
      }

      const isNewCard = !prevRenderedTrickIds.has(play.card.id);

      if (sweeping && winnerPos) {
        cardWrap.position.set(targetX, targetY);
        cardWrap.rotation = slot.rot;
        activeTweens.push({
          node: cardWrap,
          fromX: targetX,
          fromY: targetY,
          toX: winnerPos.x,
          toY: winnerPos.y,
          fromRot: slot.rot,
          toRot: slot.rot + (rp === 1 ? -0.35 : 0.35),
          fromScale: isWinnerCard ? 1.07 : 1,
          toScale: 0.42,
          fadeOut: true,
          fadeIn: false,
          delay: 0,
          elapsed: 0,
          duration: 0.34,
        });
      } else if (isNewCard) {
        const origin =
          rp === 0 && lastPlayedOrigin.has(play.card.id)
            ? lastPlayedOrigin.get(play.card.id)!
            : seatAnchor[rp];
        cardWrap.position.set(origin.x, origin.y);
        cardWrap.scale.set(rp === 0 ? 1.15 : 0.72);
        activeTweens.push({
          node: cardWrap,
          fromX: origin.x,
          fromY: origin.y,
          toX: targetX,
          toY: targetY,
          fromRot: rp === 0 ? 0.1 : rp === 1 ? -0.42 : rp === 3 ? 0.42 : -0.18,
          toRot: slot.rot,
          fromScale: rp === 0 ? 1.15 : 0.72,
          toScale: isWinnerCard ? 1.07 : 1,
          fadeOut: false,
          fadeIn: false,
          delay: 0,
          elapsed: 0,
          duration: 0.28,
          onStartSound: () => sound.cardFlip(),
        });
      } else {
        cardWrap.position.set(targetX, targetY);
        cardWrap.rotation = slot.rot;
        if (isWinnerCard) cardWrap.scale.set(1.07);
      }

      trickLayer.addChild(cardWrap);
    }

    // Celebrate Trick Winner with golden particles + floating banner!
    const winnerKey =
      winnerSeat !== null && activePlays.length === 4
        ? `${v.handIndex}:${activePlays.map((p) => p.card.id).join(",")}`
        : null;
    if (winnerSeat !== null && !sweeping) {
      const bannerTxt = playback?.bannerText ?? `★ ${getSeatLabel(winnerSeat)} +1`;
      const lbl = new Text({
        text: bannerTxt,
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 10.5 : 12,
          fontWeight: "900",
          fill: 0xfde68a,
        }),
      });
      lbl.anchor.set(0.5);
      const bw = lbl.width + 20;
      const pill = new Graphics();
      pill.roundRect(cx - bw / 2, cy - offsetY - trickCardH / 2 - 28, bw, 22, 11);
      pill.fill({ color: 0x3b0764, alpha: 0.94 });
      pill.stroke({ width: 1.5, color: 0xfbbf24 });
      lbl.position.set(cx, cy - offsetY - trickCardH / 2 - 17);
      hudLayer.addChild(pill, lbl);

      if (winnerKey && winnerKey !== prevWinnerKey) {
        const wSlot = trickOffsets[relPos(winnerSeat, mySeat)];
        stageRef.particles.burst({
          x: cx + wSlot.x,
          y: cy + wSlot.y,
          count: 26,
          colors: [0xfbbf24, 0xfde047, 0xe879f9, 0x34d399],
          speedMin: 60,
          speedMax: 190,
        });
        sound.win();
      }
    } else if (playback?.bannerText && !sweeping) {
      const lbl = new Text({
        text: playback.bannerText,
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 10 : 11,
          fontWeight: "800",
          fill: 0xe2e8f0,
        }),
      });
      lbl.anchor.set(0.5);
      const bw = lbl.width + 18;
      const pill = new Graphics();
      pill.roundRect(cx - bw / 2, cy - offsetY - trickCardH / 2 - 26, bw, 20, 10);
      pill.fill({ color: 0x0f172a, alpha: 0.88 });
      pill.stroke({ width: 1, color: 0x64748b });
      lbl.position.set(cx, cy - offsetY - trickCardH / 2 - 16);
      hudLayer.addChild(pill, lbl);
    }

    if (sweeping && !prevSweeping) {
      sound.tick(1.2);
    }

    prevRenderedTrickIds = sweeping ? new Set<string>() : nextTrickIds;
    prevWinnerKey = winnerKey;
    prevSweeping = sweeping;

    // 5. My Fanned Hand (Bottom) — Staggered Dealing Animation + Drag-and-Drop + Zero-Flicker Hover!
    const legalSet = new Set(v.legalCardIds);
    const isPlayPhase = !playback && v.phase === "playing" && v.activeSeat === mySeat && canAct;

    if (visibleMyHand.length > 0) {
      const cardW = compact ? Math.min(68, Math.max(50, (W - 22) / 5.4)) : 80;
      const cardH = Math.round(cardW * 1.42);
      const maxSpread = W - pad * 2 - cardW - (compact ? 10 : 56);
      const step =
        visibleMyHand.length <= 1
          ? 0
          : Math.min(cardW * 0.78, maxSpread / Math.max(1, visibleMyHand.length - 1));
      const startX = cx - ((visibleMyHand.length - 1) * step) / 2;
      const dropThresholdY = handY - cardH * 0.58;

      let dealIdx = 0;
      visibleMyHand.forEach((card, idx) => {
        const playable = isPlayPhase && legalSet.has(card.id);
        const isSelected = selectedCardId === card.id;
        const baseLift = isSelected ? 22 : playable ? 8 : 0;

        const node = drawJokerCardFace(card, cardW, cardH, {
          isTrump: !card.isJoker && v.trumpSuit !== null && card.suit === v.trumpSuit,
          playable,
          selected: isSelected,
          dimmed: isPlayPhase && !playable,
        });

        const norm = visibleMyHand.length <= 1 ? 0 : (idx / (visibleMyHand.length - 1) - 0.5) * 2;
        const arcY = Math.abs(norm) * (compact ? 6 : 10);
        const homeX = startX + idx * step;
        const homeY = handY + arcY - baseLift;
        const homeRot = norm * (compact ? 0.05 : 0.07);
        node.zIndex = idx;

        if (newlyDealtIds.has(card.id)) {
          // Cool staggered dealing flight from center deck into fanned hand!
          node.position.set(cx, cy);
          node.scale.set(0.45);
          node.alpha = 0;
          const myDelay = dealIdx * 0.055;
          dealIdx += 1;
          activeTweens.push({
            node,
            fromX: cx,
            fromY: cy,
            toX: homeX,
            toY: homeY,
            fromRot: -0.35,
            toRot: homeRot,
            fromScale: 0.45,
            toScale: 1,
            fadeOut: false,
            fadeIn: true,
            delay: myDelay,
            elapsed: 0,
            duration: 0.3,
            onStartSound: () => sound.cardFlip(),
          });
        } else {
          node.position.set(homeX, homeY);
          node.rotation = homeRot;
        }

        if (playable) {
          node.eventMode = "static";
          node.cursor = "grab";

          // Zero-flicker hover lift (mutates transform directly — NO full-board re-render!)
          node.on("pointerover", () => {
            if (dragState) return;
            node.y = homeY - 12;
            node.scale.set(1.04);
            node.zIndex = 100 + idx;
          });
          node.on("pointerout", () => {
            if (dragState?.node === node) return;
            node.y = homeY;
            node.scale.set(1);
            node.zIndex = idx;
          });

          // Press down starts tap-or-drag interaction!
          node.on("pointerdown", (e: FederatedPointerEvent) => {
            e.stopPropagation();
            const pos = e.getLocalPosition(root);
            dragState = {
              card,
              node,
              homeX,
              homeY,
              homeRot,
              homeZIndex: idx,
              startPointerX: pos.x,
              startPointerY: pos.y,
              dropThresholdY,
              dragging: false,
              overDropZone: false,
            };
          });
        }
        handLayer.addChild(node);
      });
    }
  }

  render();

  return {
    updateState(nextView, nextCanAct, seats, nextSelectedCardId, nextPlayback, nextLocale) {
      const resolvedSeats = seats && seats.length === 4 ? seats : seatsMeta;
      const resolvedSelected =
        nextSelectedCardId !== undefined ? nextSelectedCardId : selectedCardId;
      const resolvedPlayback = nextPlayback !== undefined ? nextPlayback : playback;
      const resolvedLocale = nextLocale ?? locale;

      const pbSig = resolvedPlayback
        ? [
            resolvedPlayback.trickPlays
              .map((p) => `${p.seat}:${p.card.id}:${p.jokerMode ?? ""}:${p.declaredSuit ?? ""}`)
              .join(","),
            resolvedPlayback.trickWinnerSeat ?? "",
            resolvedPlayback.sweepingToWinner ? 1 : 0,
            resolvedPlayback.activeSeat ?? "",
            resolvedPlayback.callout
              ? `${resolvedPlayback.callout.seat}:${resolvedPlayback.callout.text}`
              : "",
            resolvedPlayback.bannerText ?? "",
            resolvedPlayback.hideMyHand ? 1 : 0,
            (resolvedPlayback.hiddenMyCardIds ?? []).join(","),
          ].join("|")
        : "";
      const viewSig = nextView
        ? [
            nextView.handIndex,
            nextView.phase,
            resolvedPlayback?.activeSeat ?? nextView.activeSeat,
            nextView.trumpSuit ?? "nt",
            nextView.bids.join(","),
            nextView.tricksTaken.join(","),
            nextView.totals.join(","),
            nextView.handCounts.join(","),
            resolvedPlayback?.hideMyHand
              ? ""
              : nextView.myHand
                  .filter((c) => !(resolvedPlayback?.hiddenMyCardIds ?? []).includes(c.id))
                  .map((c) => c.id)
                  .join(","),
            nextCanAct && !resolvedPlayback ? nextView.legalCardIds.join(",") : "",
            resolvedPlayback
              ? ""
              : nextView.currentTrick.map((p) => `${p.seat}:${p.card.id}`).join(","),
          ].join("|")
        : "null";
      const seatsSig = resolvedSeats.map((s) => `${s.seat}:${s.label}`).join(",");
      const sig = `${viewSig}#${nextCanAct ? 1 : 0}#${resolvedSelected ?? ""}#${resolvedLocale}#${seatsSig}#${pbSig}`;
      if (sig === lastRenderSig) {
        return;
      }
      lastRenderSig = sig;

      seatsMeta = resolvedSeats;
      selectedCardId = resolvedSelected;
      playback = resolvedPlayback;
      locale = resolvedLocale;

      if (nextView && view && nextView.handIndex !== view.handIndex) {
        prevRenderedTrickIds = new Set<string>();
        prevWinnerKey = null;
        prevSweeping = false;
        if (nextView.handIndex < view.handIndex) {
          prevDealtHandIndex = -1;
          prevDealtHandLen = 0;
          prevDealtCardIds = new Set<string>();
        }
      }
      if (nextView?.phase === "finished" && view?.phase !== "finished") {
        sound.bigWin();
      }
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

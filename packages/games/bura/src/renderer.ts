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
  BURA_RAISE_INFO,
  BURA_SUIT_SYMBOL,
  type BuraAction,
  type BuraCard,
  type BuraPlayerView,
  type BuraSeat,
  type BuraSuit,
  canDefenseBeatAttack,
} from "./logic.js";

export interface BuraPlaybackOverlay {
  readonly attackCards: readonly BuraCard[];
  readonly defenseCards?: readonly BuraCard[];
  readonly defenseCount?: number;
  readonly defenseFaceDown?: boolean;
  readonly attackSeat?: BuraSeat;
  readonly trickWinner?: "me" | "opp" | null;
  readonly sweepTo?: "me" | "opp" | null;
  readonly bannerText?: string | null;
  readonly bannerTone?: "win" | "loss" | "bura" | "raise" | "info";
  readonly holdHands?: boolean;
}

export interface BuraRendererOptions {
  readonly container: HTMLElement;
  readonly onAction?: (action: BuraAction) => void;
  readonly signal?: AbortSignal;
}

export interface BuraRendererHandle {
  updateState(
    view: BuraPlayerView | null,
    canAct: boolean,
    locale?: "en" | "ka",
    playback?: BuraPlaybackOverlay | null,
  ): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

function isRedSuit(suit: BuraSuit): boolean {
  return suit === "hearts" || suit === "diamonds";
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

function drawBuraCardFace(
  card: BuraCard,
  w: number,
  h: number,
  options: {
    isTrump: boolean;
    playable?: boolean;
    selected?: boolean;
    winnerGlow?: boolean;
    dimmed?: boolean;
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
        ? 0x34d399
        : options.isTrump
          ? 0xf59e0b
          : 0x38bdf8;
    glow.roundRect(-w / 2 - 3.5, -h / 2 - 3.5, w + 7, h + 7, radius + 2.5);
    glow.fill({
      color: glowColor,
      alpha: options.selected || options.winnerGlow ? 0.5 : 0.22,
    });
    wrap.addChild(glow);
  }

  const body = new Graphics();
  body.roundRect(-w / 2, -h / 2, w, h, radius);
  body.fill({ color: options.isTrump ? 0xfffbeb : 0xfdfcf8 });
  body.stroke({
    width: options.selected || options.winnerGlow ? 3 : options.playable ? 2.2 : 1.2,
    color: options.winnerGlow
      ? 0xf59e0b
      : options.selected
        ? 0x10b981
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
  const suitSym = BURA_SUIT_SYMBOL[card.suit];

  const rankFont = Math.max(13, Math.round(w * 0.25));
  const rankText = new Text({
    text: card.rank,
    style: new TextStyle({
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontSize: rankFont,
      fontWeight: "900",
      fill: inkColor,
    }),
  });
  rankText.position.set(-w / 2 + 6, -h / 2 + 4);
  wrap.addChild(rankText);

  const cornerSuit = new Text({
    text: suitSym,
    style: new TextStyle({
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontSize: Math.max(11, Math.round(w * 0.22)),
      fontWeight: "700",
      fill: inkColor,
    }),
  });
  cornerSuit.position.set(-w / 2 + 6, -h / 2 + 4 + rankFont);
  wrap.addChild(cornerSuit);

  const centerSuit = new Text({
    text: suitSym,
    style: new TextStyle({
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontSize: Math.max(24, Math.round(w * 0.45)),
      fontWeight: "800",
      fill: inkColor,
    }),
  });
  centerSuit.anchor.set(0.5);
  centerSuit.position.set(0, 3);
  wrap.addChild(centerSuit);

  // Subtle card point chip on scoring cards (A=11, 10=10, K=4, Q=3, J=2)
  if (card.points > 0) {
    const ptTxt = new Text({
      text: `+${card.points}`,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: Math.max(9, Math.round(w * 0.145)),
        fontWeight: "900",
        fill: 0xb45309,
      }),
    });
    ptTxt.anchor.set(1, 0);
    ptTxt.position.set(w / 2 - 5, -h / 2 + 5);
    wrap.addChild(ptTxt);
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
  bottomRank.position.set(w / 2 - 11, h / 2 - 12);
  wrap.addChild(bottomRank);

  if (options.dimmed) {
    wrap.alpha = 0.62;
  }

  return wrap;
}

function drawBuraCardBack(w: number, h: number): Container {
  const wrap = new Container();
  const radius = Math.max(6, w * 0.11);

  const shadow = new Graphics();
  shadow.roundRect(-w / 2 + 2, -h / 2 + 4, w, h, radius);
  shadow.fill({ color: 0x000000, alpha: 0.42 });
  wrap.addChild(shadow);

  const body = new Graphics();
  body.roundRect(-w / 2, -h / 2, w, h, radius);
  body.fill({ color: 0x3b0a1a });
  body.stroke({ width: 1.8, color: 0xd4af37, alpha: 0.88 });
  wrap.addChild(body);

  const inner = new Graphics();
  inner.roundRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, Math.max(3, radius - 3));
  inner.fill({ color: 0x581128 });
  inner.stroke({ width: 1, color: 0xfbbf24, alpha: 0.42 });
  wrap.addChild(inner);

  const d = Math.min(w, h) * 0.22;
  const crest = new Graphics();
  crest.poly([0, -d, d * 0.72, 0, 0, d, -d * 0.72, 0]);
  crest.fill({ color: 0xfbbf24, alpha: 0.85 });
  wrap.addChild(crest);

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
  readonly fadeIn: boolean;
  readonly fadeOut?: boolean;
  delay: number;
  elapsed: number;
  readonly duration: number;
  readonly onStartSound?: () => void;
  started?: boolean;
}

interface DragState {
  readonly card: BuraCard;
  readonly node: Container;
  readonly homeX: number;
  readonly homeY: number;
  readonly homeRot: number;
  readonly homeZIndex: number;
  readonly startPointerX: number;
  readonly startPointerY: number;
  readonly dropThresholdY: number;
  dragging: boolean;
}

export async function mountBuraRenderer(options: BuraRendererOptions): Promise<BuraRendererHandle> {
  const sound = new SoundEngine();
  let view: BuraPlayerView | null = null;
  let playback: BuraPlaybackOverlay | null = null;
  let canAct = false;
  let locale: "en" | "ka" = "en";
  let selectedIds: string[] = [];

  let prevTurnNumber = -1;
  let prevRoundNumber = -1;
  let prevPhase: string | null = null;
  let prevHandCardIds = new Set<string>();
  let heldMyHand: readonly BuraCard[] = [];
  let heldOppCount = 0;
  let prevOppCount = 0;
  let prevTableCardIds = new Set<string>();
  let lastRenderSig = "";
  let lastTableW = 0;
  let lastTableH = 0;
  let lastTableLocale: "en" | "ka" | null = null;
  let activeTweens: CardTween[] = [];
  let dragState: DragState | null = null;
  const lastPlayedOrigin = new Map<string, { x: number; y: number }>();
  let optimisticHiddenIds = new Set<string>();

  const root = new Container();
  const tableLayer = new Container();
  const dropZoneLayer = new Container();
  const deckLayer = new Container();
  const oppLayer = new Container();
  const battleLayer = new Container();
  const handLayer = new Container();
  handLayer.sortableChildren = true;
  const hudLayer = new Container();

  root.addChild(tableLayer, dropZoneLayer, deckLayer, oppLayer, battleLayer, handLayer, hudLayer);

  let stageRef: PixiStage | null = null;
  let dropZoneWrap: Container | null = null;
  let dropZoneGlow: Graphics | null = null;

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
      const t = easeOutCubic(rawT);
      anim.node.position.set(
        anim.fromX + (anim.toX - anim.fromX) * t,
        anim.fromY + (anim.toY - anim.fromY) * t,
      );
      anim.node.rotation = anim.fromRot + (anim.toRot - anim.fromRot) * t;
      const sc = anim.fromScale + (anim.toScale - anim.fromScale) * t;
      anim.node.scale.set(sc);
      if (anim.fadeIn) {
        anim.node.alpha = Math.min(1, rawT * 2.2);
      } else if (anim.fadeOut) {
        anim.node.alpha = Math.max(0, 1 - rawT * 1.15);
      }
      if (rawT < 1) {
        remaining.push(anim);
      }
    }
    activeTweens = remaining;
  }

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x12070c,
    signal: options.signal,
    onResize: (w, h) => {
      if (Math.abs(w - lastTableW) < 2 && Math.abs(h - lastTableH) < 2) return;
      render();
    },
    onTick: (deltaMs) => stepTweens(deltaMs),
  });
  stageRef = stage;
  stage.root.addChild(root);
  stage.app.stage.eventMode = "static";

  function setDropZoneVisual(visible: boolean, hot: boolean) {
    if (!dropZoneWrap) return;
    dropZoneWrap.visible = visible;
    if (dropZoneGlow) {
      dropZoneGlow.alpha = hot ? 0.95 : 0.45;
    }
  }

  function submitSelectedCards(
    overrideCardIds?: string[],
    dropOrigin?: { x: number; y: number },
    faceDown?: boolean,
  ) {
    if (!view || !canAct || playback) return;
    const ids = overrideCardIds ?? selectedIds;
    if (ids.length === 0) return;

    if (dropOrigin) {
      for (const id of ids) {
        lastPlayedOrigin.set(id, dropOrigin);
      }
    }

    const legal = view.legalActions;
    if (legal.canAttack) {
      selectedIds = [];
      optimisticHiddenIds = new Set(ids);
      sound.click();
      render();
      options.onAction?.({ type: "attack", cardIds: ids });
    } else if (legal.canDefend && ids.length === legal.requiredDefenseCount) {
      const chosenCards = ids
        .map((id) => view!.myHand.find((c) => c.id === id))
        .filter((c): c is BuraCard => Boolean(c));
      const canBeat = canDefenseBeatAttack(view.tableAttack, chosenCards, view.trumpSuit);
      const resolvedFaceDown = faceDown !== undefined ? faceDown : !canBeat;
      selectedIds = [];
      optimisticHiddenIds = new Set(ids);
      sound.click();
      render();
      options.onAction?.({ type: "defend", cardIds: ids, faceDown: resolvedFaceDown });
    }
  }

  function toggleCardSelection(card: BuraCard) {
    if (!view || !canAct || playback) return;
    const legal = view.legalActions;
    const already = selectedIds.includes(card.id);

    if (legal.canAttack) {
      if (already) {
        selectedIds = selectedIds.filter((id) => id !== card.id);
      } else {
        // Keep only cards of the SAME suit as the newly tapped card (official Bura multi-card attack rule!)
        const sameSuitSelected = selectedIds.filter((id) => {
          const c = view!.myHand.find((h) => h.id === id);
          return c?.suit === card.suit;
        });
        const maxAttack = Math.min(3, view.opponentHandCount);
        if (sameSuitSelected.length < maxAttack) {
          selectedIds = [...sameSuitSelected, card.id];
        } else {
          selectedIds = [card.id];
        }
      }
      sound.click();
      render();
      return;
    }

    if (legal.canDefend) {
      const req = legal.requiredDefenseCount;
      // Always let defender pick card(s) and choose Beat vs Give Face-Down (even for 1-card defenses!)
      if (already) {
        selectedIds = selectedIds.filter((id) => id !== card.id);
      } else if (selectedIds.length < req) {
        selectedIds = [...selectedIds, card.id];
      } else {
        selectedIds = [...selectedIds.slice(1), card.id];
      }
      sound.click();
      render();
    }
  }

  stage.app.stage.on("pointermove", (e: FederatedPointerEvent) => {
    if (!dragState || dragState.node.destroyed) return;
    const pos = e.getLocalPosition(root);
    const dx = pos.x - dragState.startPointerX;
    const dy = pos.y - dragState.startPointerY;
    const dist = Math.hypot(dx, dy);

    if (!dragState.dragging && dist > 10) {
      dragState.dragging = true;
      dragState.node.zIndex = 999;
      activeTweens = activeTweens.filter((t) => t.node !== dragState?.node);
    }

    if (dragState.dragging) {
      dragState.node.position.set(pos.x, pos.y - 16);
      dragState.node.rotation = Math.max(-0.22, Math.min(0.22, dx * 0.0014));
      const inZone = pos.y < dragState.dropThresholdY;
      dragState.node.scale.set(inZone ? 1.14 : 1.06);
      setDropZoneVisual(true, inZone);
    }
  });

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

    if (isTap) {
      toggleCardSelection(ds.card);
      return;
    }

    if (isDroppedInCenter && view && canAct && !playback) {
      const legal = view.legalActions;
      if (legal.canAttack) {
        // If user dragged one of their already-selected same-suit cards, drop the WHOLE selected bundle!
        const bundle =
          selectedIds.includes(ds.card.id) && selectedIds.length > 0 ? selectedIds : [ds.card.id];
        submitSelectedCards(bundle, { x: ds.node.x, y: ds.node.y });
        return;
      }
      if (legal.canDefend) {
        const req = legal.requiredDefenseCount;
        if (req === 1) {
          submitSelectedCards([ds.card.id], { x: ds.node.x, y: ds.node.y });
          return;
        }
        if (selectedIds.includes(ds.card.id) && selectedIds.length === req) {
          submitSelectedCards(selectedIds, { x: ds.node.x, y: ds.node.y });
          return;
        }
        // Otherwise select it and snap back cleanly
        toggleCardSelection(ds.card);
        return;
      }
    }

    // Spring back to hand slot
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
      fadeIn: false,
      delay: 0,
      elapsed: 0,
      duration: 0.2,
    });
  }

  stage.app.stage.on("pointerup", finishDrag);
  stage.app.stage.on("pointerupoutside", finishDrag);

  function render() {
    if (!stageRef) return;
    const W = stageRef.width;
    const H = stageRef.height;

    stageRef.app.stage.hitArea = new Rectangle(0, 0, W, H);
    dragState = null;
    activeTweens = [];
    deckLayer.removeChildren();
    oppLayer.removeChildren();
    battleLayer.removeChildren();
    handLayer.removeChildren();
    hudLayer.removeChildren();

    const compact = W < 640;
    const pad = compact ? 6 : 12;
    const centerY = H * (compact ? 0.45 : 0.44);

    // 1. Georgian Burgundy Velvet & Gold Felt Table (cached — only rebuilt on resize/locale!)
    if (lastTableW !== W || lastTableH !== H || lastTableLocale !== locale) {
      lastTableW = W;
      lastTableH = H;
      lastTableLocale = locale;
      tableLayer.removeChildren();
      dropZoneLayer.removeChildren();

      const felt = drawRoundedPanel({
        width: W - pad * 2,
        height: H - pad * 2,
        radius: compact ? 16 : 22,
        fill: 0x260c18,
        stroke: 0xd4a348,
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
        compact ? 11 : 16,
      );
      innerBorder.stroke({ width: 1, color: 0xfbbf24, alpha: 0.25 });
      tableLayer.addChild(innerBorder);

      const ovalRx = Math.min(W * 0.34, 215);
      const ovalRy = Math.min(H * 0.2, 110);
      const oval = new Graphics();
      oval.ellipse(W / 2, centerY, ovalRx, ovalRy);
      oval.fill({ color: 0x3b1224, alpha: 0.55 });
      oval.stroke({ width: 1.3, color: 0xf59e0b, alpha: 0.3 });
      tableLayer.addChild(oval);

      const dzWrap = new Container();
      dzWrap.visible = false;
      const dzGlow = new Graphics();
      dzGlow.ellipse(W / 2, centerY, ovalRx - 4, ovalRy - 4);
      dzGlow.fill({ color: 0x10b981, alpha: 0.16 });
      dzGlow.stroke({ width: 2.5, color: 0x34d399, alpha: 0.92 });
      const dzLabel = new Text({
        text: locale === "ka" ? "⬇ ჩამოდი აქ ⬇" : "⬇ DROP CARD HERE ⬇",
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 11 : 13,
          fontWeight: "900",
          letterSpacing: 1.2,
          fill: 0x6ee7b7,
        }),
      });
      dzLabel.anchor.set(0.5);
      dzLabel.position.set(W / 2, centerY);
      dzWrap.addChild(dzGlow, dzLabel);
      dropZoneLayer.addChild(dzWrap);
      dropZoneWrap = dzWrap;
      dropZoneGlow = dzGlow;
    }

    if (!view) {
      const waitText = new Text({
        text: "3-CARD BURA • 3 კარტა ბურა",
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 15 : 22,
          fontWeight: "900",
          letterSpacing: 2,
          fill: 0xfde68a,
        }),
      });
      waitText.anchor.set(0.5);
      waitText.position.set(W / 2, H / 2);
      hudLayer.addChild(waitText);
      return;
    }

    const v = view;
    const effectiveCanAct = canAct && !playback;
    const holdHands = Boolean(playback?.holdHands);

    const handCardW = compact ? 70 : Math.min(88, Math.max(72, W * 0.088));
    const handCardH = Math.round(handCardW * 1.42);
    const battleCardW = compact ? 56 : Math.min(76, Math.max(62, W * 0.072));
    const battleCardH = Math.round(battleCardW * 1.42);
    const oppCardW = compact ? 36 : 48;
    const oppCardH = Math.round(oppCardW * 1.4);

    const deckOriginX = compact ? pad + 44 : pad + 82;
    const deckOriginY = compact ? pad + 44 : centerY;
    const oppY = pad + (compact ? 42 : 48);
    const handY = H - pad - handCardH * 0.56;

    // 2. Top Zone: Opponent Fanned 3-Card Hand + Won Cards Pill (points strictly hidden in memory!)
    const activeAtkPreview = playback ? playback.attackCards : v.tableAttack;
    const activeDefPreview = playback?.defenseCards ?? [];
    const activeDefCountPreview = playback
      ? Math.max(activeDefPreview.length, playback.defenseCount ?? 0)
      : 0;
    const atkSeatPreview = playback?.attackSeat ?? v.leader;
    const oppCardsOnFelt =
      holdHands && playback
        ? (atkSeatPreview !== v.mySeat ? activeAtkPreview.length : 0) +
          (atkSeatPreview === v.mySeat ? activeDefCountPreview : 0)
        : 0;
    const oppCount = holdHands ? Math.max(0, heldOppCount - oppCardsOnFelt) : v.opponentHandCount;
    if (!holdHands) heldOppCount = v.opponentHandCount;
    const oppNewlyDrawn = holdHands ? 0 : Math.max(0, oppCount - prevOppCount);
    if (oppCount > 0) {
      const spacing = compact ? 26 : 36;
      const startX = W / 2 - ((oppCount - 1) * spacing) / 2;
      for (let i = 0; i < oppCount; i++) {
        const back = drawBuraCardBack(oppCardW, oppCardH);
        const norm = oppCount > 1 ? i / (oppCount - 1) - 0.5 : 0;
        const tx = startX + i * spacing;
        const ty = oppY + Math.abs(norm) * 5;
        const rot = norm * 0.14;
        if (oppNewlyDrawn > 0 && i >= oppCount - oppNewlyDrawn) {
          back.position.set(deckOriginX, deckOriginY);
          back.scale.set(0.5);
          back.alpha = 0;
          activeTweens.push({
            node: back,
            fromX: deckOriginX,
            fromY: deckOriginY,
            toX: tx,
            toY: ty,
            fromRot: -0.35,
            toRot: rot,
            fromScale: 0.5,
            toScale: 1,
            fadeIn: true,
            delay: (i - (oppCount - oppNewlyDrawn)) * 0.06,
            elapsed: 0,
            duration: 0.28,
          });
        } else {
          back.position.set(tx, ty);
          back.rotation = rot;
        }
        oppLayer.addChild(back);
      }
    }
    if (!holdHands) prevOppCount = oppCount;

    const oppPillTxt = new Text({
      text: compact
        ? `${locale === "ka" ? "მეტოქე" : "OPP"} • ${locale === "ka" ? "მოგებ." : "WON"} ${v.oppWonCount}`
        : `${locale === "ka" ? "მეტოქე" : "OPPONENT"} • ${v.oppWonCount} ${locale === "ka" ? "კარტი მოგებული" : "WON CARDS"}`,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: compact ? 9 : 10,
        fontWeight: "800",
        fill: v.leader !== v.mySeat ? 0xfbbf24 : 0x94a3b8,
      }),
    });
    oppPillTxt.anchor.set(0.5);
    const oppBg = drawRoundedPanel({
      width: oppPillTxt.width + 18,
      height: 19,
      radius: 9,
      fill: 0x160912,
      stroke: v.leader !== v.mySeat ? 0xf59e0b : 0x475569,
      strokeWidth: 1,
    });
    oppBg.position.set(W / 2 - (oppPillTxt.width + 18) / 2, pad + 6);
    oppPillTxt.position.set(W / 2, pad + 15.5);
    oppLayer.addChild(oppBg, oppPillTxt);

    // 3. Left Stock + Face-Up Trump Card & Right Doubling Cube + Won Pile
    const raiseInfo = BURA_RAISE_INFO[v.stakeLevel];
    if (compact) {
      const leftLabel =
        v.deckCount > 0
          ? `★ ${v.trumpCard.rank}${BURA_SUIT_SYMBOL[v.trumpSuit]} • ${v.deckCount}`
          : `★ ${BURA_SUIT_SYMBOL[v.trumpSuit]} • 0`;
      const leftTxt = new Text({
        text: leftLabel,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 10,
          fontWeight: "900",
          fill: isRedSuit(v.trumpSuit) ? 0xfca5a5 : 0xfde68a,
        }),
      });
      const leftBg = drawRoundedPanel({
        width: leftTxt.width + 14,
        height: 24,
        radius: 8,
        fill: 0x120911,
        stroke: 0xf59e0b,
        strokeWidth: 1.2,
      });
      leftBg.position.set(pad + 10, pad + 32);
      leftTxt.position.set(pad + 17, pad + 38);
      deckLayer.addChild(leftBg, leftTxt);

      const cubeTxt = new Text({
        text: locale === "ka" ? raiseInfo.ka : raiseInfo.en,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 10,
          fontWeight: "900",
          fill: v.stakeLevel > 1 ? 0xfef08a : 0x94a3b8,
        }),
      });
      const cubeW = cubeTxt.width + 14;
      const cubeBg = drawRoundedPanel({
        width: cubeW,
        height: 24,
        radius: 8,
        fill: v.stakeLevel > 1 ? 0x451a03 : 0x120911,
        stroke: v.stakeLevel > 1 ? 0xfbbf24 : 0x475569,
        strokeWidth: 1.2,
      });
      cubeBg.position.set(W - pad - 10 - cubeW, pad + 32);
      cubeTxt.position.set(W - pad - 10 - cubeW + 7, pad + 38);
      deckLayer.addChild(cubeBg, cubeTxt);
    } else {
      const deckX = pad + 82;
      const deckY = centerY;
      if (v.deckCount > 0) {
        const trumpSprite = drawBuraCardFace(v.trumpCard, battleCardW * 0.88, battleCardH * 0.88, {
          isTrump: true,
        });
        trumpSprite.rotation = Math.PI / 2;
        trumpSprite.position.set(deckX + battleCardW * 0.34, deckY + 6);
        deckLayer.addChild(trumpSprite);

        if (v.deckCount > 1) {
          const layers = Math.min(4, v.deckCount - 1);
          for (let i = 0; i < layers; i++) {
            const stackCard = drawBuraCardBack(battleCardW * 0.86, battleCardH * 0.86);
            stackCard.position.set(deckX - i * 1.5, deckY - i * 2);
            deckLayer.addChild(stackCard);
          }
        }

        const deckBadge = new Text({
          text: `${v.deckCount} ${locale === "ka" ? "დარჩა" : "LEFT"}`,
          style: new TextStyle({
            fontFamily: "JetBrains Mono, ui-monospace, monospace",
            fontSize: 11,
            fontWeight: "900",
            fill: 0xfde68a,
          }),
        });
        deckBadge.anchor.set(0.5);
        const bBg = drawRoundedPanel({
          width: deckBadge.width + 16,
          height: 20,
          radius: 8,
          fill: 0x140811,
          stroke: 0xf59e0b,
          strokeWidth: 1.2,
        });
        bBg.position.set(deckX - (deckBadge.width + 16) / 2, deckY + battleCardH * 0.54);
        deckBadge.position.set(deckX, deckY + battleCardH * 0.54 + 10);
        deckLayer.addChild(bBg, deckBadge);
      } else {
        const med = new Graphics();
        med.circle(deckX, deckY, 32);
        med.fill({ color: 0x1a0b15, alpha: 0.9 });
        med.stroke({ width: 2, color: 0xf59e0b, alpha: 0.7 });
        const suitMark = new Text({
          text: BURA_SUIT_SYMBOL[v.trumpSuit],
          style: new TextStyle({
            fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
            fontSize: 28,
            fontWeight: "900",
            fill: isRedSuit(v.trumpSuit) ? 0xf87171 : 0xf8fafc,
          }),
        });
        suitMark.anchor.set(0.5);
        suitMark.position.set(deckX, deckY - 1);
        deckLayer.addChild(med, suitMark);
      }

      // Right Side: Doubling Cube Medallion + My Won Pile Count
      const rightX = W - pad - 76;
      const cubeCard = drawRoundedPanel({
        width: 92,
        height: 54,
        radius: 12,
        fill: v.stakeLevel > 1 ? 0x451a03 : 0x170b14,
        stroke: v.stakeLevel > 1 ? 0xfbbf24 : 0x64748b,
        strokeWidth: v.stakeLevel > 1 ? 2 : 1.2,
      });
      cubeCard.position.set(rightX - 46, centerY - 56);
      const cubeHead = new Text({
        text: locale === "ka" ? "ფსონი" : "STAKE",
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: 9,
          fontWeight: "800",
          letterSpacing: 1,
          fill: 0x94a3b8,
        }),
      });
      cubeHead.anchor.set(0.5);
      cubeHead.position.set(rightX, centerY - 43);
      const cubeVal = new Text({
        text: locale === "ka" ? raiseInfo.ka : raiseInfo.en,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 13,
          fontWeight: "900",
          fill: v.stakeLevel > 1 ? 0xfef08a : 0xf1f5f9,
        }),
      });
      cubeVal.anchor.set(0.5);
      cubeVal.position.set(rightX, centerY - 22);
      deckLayer.addChild(cubeCard, cubeHead, cubeVal);

      const wonPill = new Text({
        text: `${locale === "ka" ? "შენი მოგ." : "YOUR WON"}: ${v.myWonCount}`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 10,
          fontWeight: "800",
          fill: 0x6ee7b7,
        }),
      });
      wonPill.anchor.set(0.5);
      wonPill.position.set(rightX, centerY + 18);
      deckLayer.addChild(wonPill);
    }

    // 4. Center Battle Arena (Attack Cards + Defense Cards [Face-Up or Face-Down!] + Trick Sweep!)
    const activeAtk = playback ? playback.attackCards : v.tableAttack;
    const activeDef = playback?.defenseCards ?? [];
    const activeDefCount = playback ? Math.max(activeDef.length, playback.defenseCount ?? 0) : 0;
    const defenseFaceDown = Boolean(playback?.defenseFaceDown);
    const sweepTo = playback?.sweepTo ?? null;
    const sweepDestX = W / 2;
    const sweepDestY = sweepTo === "me" ? handY : oppY;
    const nextTableIds = new Set<string>();

    if (activeAtk.length === 0) {
      const prompt = playback
        ? ""
        : v.phase === "finished"
          ? v.winnerSeat === v.mySeat
            ? locale === "ka"
              ? "🏆 გამარჯვება!"
              : "🏆 VICTORY!"
            : locale === "ka"
              ? "მატჩი დასრულდა"
              : "MATCH COMPLETE"
          : v.phase === "responding_raise"
            ? v.pendingRaise?.from === v.mySeat
              ? locale === "ka"
                ? "ველოდებით მეტოქის პასუხს..."
                : "Waiting for opponent to Accept or Fold..."
              : locale === "ka"
                ? "მეტოქე გთავაზობს აწევას — მიიღე ან პასი!"
                : "Opponent raised stakes — Accept or Fold!"
            : v.leader === v.mySeat
              ? locale === "ka"
                ? "შენი სვლაა — აირჩიე 1–3 ერთი მასტის კარტი"
                : "YOUR LEAD — Tap or drag 1–3 cards of the same suit"
              : locale === "ka"
                ? "ველოდებით მეტოქის შეტევას..."
                : "Waiting for opponent to lead...";

      if (prompt) {
        const promptTxt = new Text({
          text: prompt,
          style: new TextStyle({
            fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
            fontSize: compact ? 11.5 : 14,
            fontWeight: "700",
            fill: v.leader === v.mySeat ? 0x6ee7b7 : 0xcbd5e1,
          }),
        });
        promptTxt.anchor.set(0.5);
        promptTxt.position.set(W / 2, centerY);
        battleLayer.addChild(promptTxt);
      }
    } else {
      const count = activeAtk.length;
      const gap = compact ? battleCardW + 18 : battleCardW + 34;
      const atkSeat = playback?.attackSeat ?? v.leader;
      const atkFromMe = atkSeat === v.mySeat;
      const defFromMe = !atkFromMe;
      const winnerSide = playback?.trickWinner ?? null;

      for (let i = 0; i < count; i++) {
        const atk = activeAtk[i]!;
        const px = W / 2 + (i - (count - 1) / 2) * gap;
        const py = centerY - (activeDef.length > 0 ? 10 : 0);
        nextTableIds.add(atk.id);

        const atkSprite = drawBuraCardFace(atk, battleCardW, battleCardH, {
          isTrump: atk.suit === v.trumpSuit,
          winnerGlow:
            winnerSide !== null &&
            ((winnerSide === "me" && atkFromMe) || (winnerSide === "opp" && !atkFromMe)),
        });

        if (sweepTo) {
          atkSprite.position.set(px, py);
          activeTweens.push({
            node: atkSprite,
            fromX: px,
            fromY: py,
            toX: sweepDestX,
            toY: sweepDestY,
            fromRot: 0,
            toRot: sweepTo === "me" ? 0.2 : -0.2,
            fromScale: 1,
            toScale: 0.45,
            fadeIn: false,
            fadeOut: true,
            delay: i * 0.035,
            elapsed: 0,
            duration: 0.4,
            onStartSound: i === 0 ? () => sound.cardFlip() : undefined,
          });
        } else if (!prevTableCardIds.has(atk.id)) {
          const origin =
            atkFromMe && lastPlayedOrigin.has(atk.id)
              ? lastPlayedOrigin.get(atk.id)!
              : { x: W / 2, y: atkFromMe ? handY : oppY };
          atkSprite.position.set(origin.x, origin.y);
          atkSprite.scale.set(atkFromMe ? 1.12 : 0.72);
          activeTweens.push({
            node: atkSprite,
            fromX: origin.x,
            fromY: origin.y,
            toX: px,
            toY: py,
            fromRot: atkFromMe ? 0.1 : -0.22,
            toRot: 0,
            fromScale: atkFromMe ? 1.12 : 0.72,
            toScale: 1,
            fadeIn: false,
            delay: i * 0.04,
            elapsed: 0,
            duration: 0.28,
            onStartSound: i === 0 ? () => sound.cardFlip() : undefined,
          });
        } else {
          atkSprite.position.set(px, py);
        }
        battleLayer.addChild(atkSprite);

        const def = activeDef[i];
        const hasDefCard = Boolean(def) || (defenseFaceDown && i < activeDefCount);
        if (hasDefCard) {
          const defKey = def ? def.id : `hidden-def-${i}-${activeAtk[i]?.id ?? i}`;
          nextTableIds.add(defKey);
          let defSprite: Container;
          if (defenseFaceDown) {
            defSprite = drawBuraCardBack(battleCardW, battleCardH);
            // Subtle gold HIDDEN tag on top of face-down sloughed card
            const hidTag = new Text({
              text: locale === "ka" ? "დაფარული" : "HIDDEN",
              style: new TextStyle({
                fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
                fontSize: compact ? 7.5 : 8.5,
                fontWeight: "900",
                fill: 0xfde68a,
              }),
            });
            hidTag.anchor.set(0.5);
            const tagBg = drawRoundedPanel({
              width: hidTag.width + 10,
              height: 15,
              radius: 5,
              fill: 0x1a0811,
              stroke: 0xf59e0b,
              strokeWidth: 1,
            });
            tagBg.position.set(-(hidTag.width + 10) / 2, battleCardH * 0.22 - 7.5);
            hidTag.position.set(0, battleCardH * 0.22);
            defSprite.addChild(tagBg, hidTag);
          } else {
            defSprite = drawBuraCardFace(def!, battleCardW, battleCardH, {
              isTrump: def!.suit === v.trumpSuit,
              winnerGlow:
                winnerSide !== null &&
                ((winnerSide === "me" && defFromMe) || (winnerSide === "opp" && !defFromMe)),
            });
          }
          const tx = px + 13;
          const ty = py + 18;
          if (sweepTo) {
            defSprite.position.set(tx, ty);
            defSprite.rotation = 0.1;
            activeTweens.push({
              node: defSprite,
              fromX: tx,
              fromY: ty,
              toX: sweepDestX,
              toY: sweepDestY,
              fromRot: 0.1,
              toRot: sweepTo === "me" ? 0.3 : -0.3,
              fromScale: 1,
              toScale: 0.45,
              fadeIn: false,
              fadeOut: true,
              delay: i * 0.035 + 0.02,
              elapsed: 0,
              duration: 0.4,
            });
          } else if (!prevTableCardIds.has(defKey)) {
            const origin =
              defFromMe && def && lastPlayedOrigin.has(def.id)
                ? lastPlayedOrigin.get(def.id)!
                : { x: W / 2, y: defFromMe ? handY : oppY };
            defSprite.position.set(origin.x, origin.y);
            defSprite.scale.set(defFromMe ? 1.12 : 0.72);
            activeTweens.push({
              node: defSprite,
              fromX: origin.x,
              fromY: origin.y,
              toX: tx,
              toY: ty,
              fromRot: defFromMe ? -0.14 : 0.25,
              toRot: 0.1,
              fromScale: defFromMe ? 1.12 : 0.72,
              toScale: 1,
              fadeIn: false,
              delay: i * 0.04,
              elapsed: 0,
              duration: 0.28,
              onStartSound: i === 0 ? () => sound.cardFlip() : undefined,
            });
          } else {
            defSprite.position.set(tx, ty);
            defSprite.rotation = 0.1;
          }
          battleLayer.addChild(defSprite);
        }
      }
    }
    prevTableCardIds = sweepTo ? new Set() : nextTableIds;

    // Floating On-Felt Banner (Trick Won / Bura / Davi!)
    if (playback?.bannerText) {
      const tone = playback.bannerTone ?? "info";
      const fillCol =
        tone === "bura"
          ? 0x451a03
          : tone === "win"
            ? 0x064e3b
            : tone === "loss"
              ? 0x4c0519
              : tone === "raise"
                ? 0x3b0764
                : 0x0f172a;
      const strokeCol =
        tone === "bura"
          ? 0xfbbf24
          : tone === "win"
            ? 0x34d399
            : tone === "loss"
              ? 0xfb7185
              : tone === "raise"
                ? 0xc084fc
                : 0x64748b;
      const txtCol =
        tone === "bura"
          ? 0xfef08a
          : tone === "win"
            ? 0xa7f3d0
            : tone === "loss"
              ? 0xfecdd3
              : 0xf8fafc;
      const bTxt = new Text({
        text: playback.bannerText,
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 11 : 13,
          fontWeight: "900",
          letterSpacing: 0.5,
          fill: txtCol,
        }),
      });
      bTxt.anchor.set(0.5);
      const bW = Math.min(W - pad * 4, bTxt.width + 28);
      const bH = compact ? 28 : 32;
      const bBg = drawRoundedPanel({
        width: bW,
        height: bH,
        radius: 12,
        fill: fillCol,
        stroke: strokeCol,
        strokeWidth: 2,
      });
      const bY = pad + (compact ? 64 : 84);
      bBg.position.set(W / 2 - bW / 2, bY);
      bTxt.position.set(W / 2, bY + bH / 2);
      hudLayer.addChild(bBg, bTxt);
    }

    // 5. On-board Confirm Play Buttons (Attack OR Defense: Beat vs Give Face-Down!)
    const canConfirmAttack = effectiveCanAct && v.legalActions.canAttack && selectedIds.length >= 1;
    const canConfirmDefend =
      effectiveCanAct &&
      v.legalActions.canDefend &&
      selectedIds.length === v.legalActions.requiredDefenseCount;

    const buildBoardBtn = (opts: {
      label: string;
      fill: number;
      stroke: number;
      textColor: number;
      onClick: () => void;
    }): { container: Container; width: number } => {
      const lbl = new Text({
        text: opts.label,
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 10.5 : 12,
          fontWeight: "900",
          fill: opts.textColor,
        }),
      });
      lbl.anchor.set(0.5);
      const btnW = Math.max(compact ? 118 : 140, lbl.width + 24);
      const btnH = 34;
      const btn = new Container();
      const bg = drawRoundedPanel({
        width: btnW,
        height: btnH,
        radius: 11,
        fill: opts.fill,
        stroke: opts.stroke,
        strokeWidth: 2,
      });
      lbl.position.set(btnW / 2, btnH / 2);
      btn.addChild(bg, lbl);
      btn.eventMode = "static";
      btn.cursor = "pointer";
      btn.on("pointertap", opts.onClick);
      return { container: btn, width: btnW };
    };

    const btnY = H - handCardH - 64;
    if (canConfirmAttack) {
      const atkBtn = buildBoardBtn({
        label:
          locale === "ka" ? `⚔️ ჩასვლა (${selectedIds.length})` : `⚔️ ATTACK (${selectedIds.length})`,
        fill: 0x10b981,
        stroke: 0x6ee7b7,
        textColor: 0x052e16,
        onClick: () => submitSelectedCards(),
      });
      atkBtn.container.position.set(W / 2 - atkBtn.width / 2, btnY);
      hudLayer.addChild(atkBtn.container);
    } else if (canConfirmDefend) {
      const chosenCards = selectedIds
        .map((id) => v.myHand.find((c) => c.id === id))
        .filter((c): c is BuraCard => Boolean(c));
      const canBeat = canDefenseBeatAttack(v.tableAttack, chosenCards, v.trumpSuit);

      const primaryBtn = canBeat
        ? buildBoardBtn({
            label:
              locale === "ka"
                ? `⚔️ გაჭრა (${selectedIds.length})`
                : `⚔️ BEAT (${selectedIds.length})`,
            fill: 0x10b981,
            stroke: 0x6ee7b7,
            textColor: 0x052e16,
            onClick: () => submitSelectedCards(selectedIds, undefined, false),
          })
        : buildBoardBtn({
            label:
              locale === "ka"
                ? `🂠 დაფარულად (${selectedIds.length})`
                : `🂠 GIVE HIDDEN (${selectedIds.length})`,
            fill: 0xf59e0b,
            stroke: 0xfde68a,
            textColor: 0x1c1917,
            onClick: () => submitSelectedCards(selectedIds, undefined, true),
          });

      const secondaryBtn = canBeat
        ? buildBoardBtn({
            label: locale === "ka" ? "🂠 დაფარულად" : "🂠 GIVE HIDDEN",
            fill: 0x3b1322,
            stroke: 0xf59e0b,
            textColor: 0xfde68a,
            onClick: () => submitSelectedCards(selectedIds, undefined, true),
          })
        : buildBoardBtn({
            label: locale === "ka" ? "👁 ღიად მიცემა" : "👁 SHOW & GIVE",
            fill: 0x1e293b,
            stroke: 0x64748b,
            textColor: 0xe2e8f0,
            onClick: () => submitSelectedCards(selectedIds, undefined, false),
          });

      const gap = 10;
      const totalW = primaryBtn.width + gap + secondaryBtn.width;
      primaryBtn.container.position.set(W / 2 - totalW / 2, btnY);
      secondaryBtn.container.position.set(W / 2 - totalW / 2 + primaryBtn.width + gap, btnY);
      hudLayer.addChild(primaryBtn.container, secondaryBtn.container);
    }

    // 6. Bottom Zone: My Interactive Hand (Cards played to felt immediately leave hand!)
    const onTableIds = new Set<string>([
      ...activeAtk.map((c) => c.id),
      ...activeDef.map((c) => c.id),
    ]);
    const rawHand = holdHands ? heldMyHand : v.myHand;
    if (!holdHands) heldMyHand = v.myHand;
    const myHand = rawHand.filter((c) => !onTableIds.has(c.id) && !optimisticHiddenIds.has(c.id));

    const newlyDrawnIds = new Set<string>();
    if (!holdHands) {
      for (const c of myHand) {
        if (!prevHandCardIds.has(c.id)) newlyDrawnIds.add(c.id);
      }
      prevHandCardIds = new Set(myHand.map((c) => c.id));
    } else {
      // Remove cards currently played onto the felt from prevHandCardIds so replacements fly cleanly from deck!
      for (const id of onTableIds) {
        prevHandCardIds.delete(id);
      }
    }

    const canInteractWithCards =
      effectiveCanAct && (v.legalActions.canAttack || v.legalActions.canDefend);

    if (myHand.length > 0) {
      const spacing = handCardW * (compact ? 0.98 : 1.06);
      const startX = W / 2 - ((myHand.length - 1) * spacing) / 2;
      const dropThresholdY = handY - handCardH * 0.56;

      let dealIdx = 0;
      for (let i = 0; i < myHand.length; i++) {
        const card = myHand[i]!;
        const isSelected = selectedIds.includes(card.id);
        const norm = myHand.length > 1 ? i / (myHand.length - 1) - 0.5 : 0;

        const cardSprite = drawBuraCardFace(card, handCardW, handCardH, {
          isTrump: card.suit === v.trumpSuit,
          playable: canInteractWithCards,
          selected: isSelected,
          dimmed: effectiveCanAct && !canInteractWithCards,
        });

        const baseLift = isSelected ? -24 : canInteractWithCards ? -6 : 0;
        const homeX = startX + i * spacing;
        const homeY = handY + Math.abs(norm) * 8 + baseLift;
        const homeRot = norm * 0.1;
        cardSprite.zIndex = isSelected ? 50 + i : i;

        if (newlyDrawnIds.has(card.id)) {
          cardSprite.position.set(deckOriginX, deckOriginY);
          cardSprite.scale.set(0.48);
          cardSprite.alpha = 0;
          const myDelay = dealIdx * 0.06;
          dealIdx += 1;
          activeTweens.push({
            node: cardSprite,
            fromX: deckOriginX,
            fromY: deckOriginY,
            toX: homeX,
            toY: homeY,
            fromRot: -0.35,
            toRot: homeRot,
            fromScale: 0.48,
            toScale: 1,
            fadeIn: true,
            delay: myDelay,
            elapsed: 0,
            duration: 0.3,
            onStartSound: () => sound.cardFlip(),
          });
        } else {
          cardSprite.position.set(homeX, homeY);
          cardSprite.rotation = homeRot;
        }

        if (canInteractWithCards) {
          cardSprite.eventMode = "static";
          cardSprite.cursor = "grab";

          cardSprite.on("pointerover", (e: FederatedPointerEvent) => {
            if (dragState || e.pointerType !== "mouse") return;
            cardSprite.y = homeY - 12;
            cardSprite.scale.set(1.04);
            cardSprite.zIndex = 100 + i;
          });
          cardSprite.on("pointerout", (e: FederatedPointerEvent) => {
            if (dragState?.node === cardSprite || e.pointerType !== "mouse") return;
            cardSprite.y = homeY;
            cardSprite.scale.set(1);
            cardSprite.zIndex = isSelected ? 50 + i : i;
          });

          cardSprite.on("pointerdown", (e: FederatedPointerEvent) => {
            e.stopPropagation();
            const pos = e.getLocalPosition(root);
            dragState = {
              card,
              node: cardSprite,
              homeX,
              homeY,
              homeRot,
              homeZIndex: isSelected ? 50 + i : i,
              startPointerX: pos.x,
              startPointerY: pos.y,
              dropThresholdY,
              dragging: false,
            };
          });
        }

        handLayer.addChild(cardSprite);
      }
    }

    // 7. Top-right Round & Target Score Pill (desktop)
    if (!compact) {
      const roundBadge = new Text({
        text: `${locale === "ka" ? "რაუნდი" : "ROUND"} #${v.roundNumber} • ${locale === "ka" ? "კოზირი" : "TRUMP"} ${BURA_SUIT_SYMBOL[v.trumpSuit]} • ${locale === "ka" ? "მიზანი" : "TO"} ${v.targetScore}`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 10,
          fontWeight: "800",
          fill: 0xfde68a,
        }),
      });
      roundBadge.anchor.set(1, 0);
      roundBadge.position.set(W - pad - 14, pad + 10);
      hudLayer.addChild(roundBadge);
    }
  }

  render();

  return {
    updateState(nextView, nextCanAct, nextLocale, nextPlayback = null) {
      const resolvedLocale = nextLocale ?? locale;
      const pbKey = nextPlayback
        ? [
            nextPlayback.attackCards.map((c) => c.id).join(","),
            (nextPlayback.defenseCards ?? []).map((c) => c.id).join(","),
            nextPlayback.defenseCount ?? 0,
            nextPlayback.defenseFaceDown ? 1 : 0,
            nextPlayback.attackSeat ?? "",
            nextPlayback.trickWinner ?? "",
            nextPlayback.sweepTo ?? "",
            nextPlayback.bannerText ?? "",
            nextPlayback.bannerTone ?? "",
            nextPlayback.holdHands ? 1 : 0,
          ].join("|")
        : "";
      const viewKey = nextView
        ? [
            nextView.roundNumber,
            nextView.turnNumber,
            nextView.phase,
            nextView.leader,
            nextView.stakeLevel,
            nextView.deckCount,
            nextView.myWonCount,
            nextView.oppWonCount,
            nextView.opponentHandCount,
            nextView.myHand.map((c) => c.id).join(","),
            nextView.tableAttack.map((c) => c.id).join(","),
            nextView.pendingRaise?.nextLevel ?? 0,
          ].join("|")
        : "null";
      const sig = `${viewKey}#${nextCanAct ? 1 : 0}#${resolvedLocale}#${pbKey}`;
      if (sig === lastRenderSig) return;
      lastRenderSig = sig;

      const isRematchOrNewRound =
        nextView !== null &&
        ((prevTurnNumber > 0 && nextView.turnNumber < prevTurnNumber) ||
          (prevRoundNumber > 0 && nextView.roundNumber !== prevRoundNumber));
      if (isRematchOrNewRound && !nextPlayback?.holdHands) {
        prevHandCardIds = new Set();
        prevTableCardIds = new Set();
        prevOppCount = 0;
        heldMyHand = [];
        heldOppCount = 0;
        lastPlayedOrigin.clear();
        selectedIds = [];
      }

      const justFinished =
        nextView !== null && nextView.phase === "finished" && prevPhase !== "finished";

      const turnAdvanced = nextView === null || nextView.turnNumber !== prevTurnNumber;
      // Avoid redundant full-scene re-render while an optimistic play is in-flight and only canAct flipped true -> false!
      if (
        optimisticHiddenIds.size > 0 &&
        !turnAdvanced &&
        nextPlayback === null &&
        !nextCanAct &&
        resolvedLocale === locale
      ) {
        canAct = false;
        return;
      }
      if (turnAdvanced || nextPlayback !== null || nextCanAct) {
        optimisticHiddenIds = new Set();
      }
      locale = resolvedLocale;
      view = nextView;
      playback = nextPlayback;
      canAct = nextCanAct;
      prevTurnNumber = nextView?.turnNumber ?? -1;
      prevRoundNumber = nextView?.roundNumber ?? -1;
      prevPhase = nextView?.phase ?? null;

      if (!canAct || playback || !nextView) {
        selectedIds = [];
      } else {
        selectedIds = selectedIds.filter((id) => nextView.myHand.some((c) => c.id === id));
      }

      render();

      if (justFinished && stageRef && nextView && !playback) {
        if (nextView.winnerSeat === nextView.mySeat) {
          sound.bigWin();
          stageRef.particles.burst({
            x: stageRef.width / 2,
            y: stageRef.height / 2,
            count: 52,
            colors: [0xfde047, 0x34d399, 0xfb7185, 0xffffff],
            speedMin: 120,
            speedMax: 320,
          });
        } else {
          sound.lose();
        }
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

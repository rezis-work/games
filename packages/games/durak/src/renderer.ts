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
  type DurakAction,
  type DurakCard,
  type DurakPlayerView,
  type DurakSeat,
  type DurakSuit,
  type DurakTablePair,
  SUIT_SYMBOL,
} from "./logic.js";

export interface DurakPlaybackOverlay {
  readonly table: readonly DurakTablePair[];
  readonly sweepTo?: "bita" | "me" | "opp" | null;
  readonly bannerText?: string | null;
  readonly bannerTone?: "bita" | "take" | "info";
  readonly holdHands?: boolean;
  readonly attackerSeat?: DurakSeat;
}

export interface DurakRendererOptions {
  readonly container: HTMLElement;
  readonly onAction?: (action: DurakAction) => void;
  readonly signal?: AbortSignal;
}

export interface DurakRendererHandle {
  updateState(
    view: DurakPlayerView | null,
    canAct: boolean,
    locale?: "en" | "ka",
    playback?: DurakPlaybackOverlay | null,
  ): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

function isRedSuit(suit: DurakSuit): boolean {
  return suit === "hearts" || suit === "diamonds";
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

function drawCardFace(
  card: DurakCard,
  w: number,
  h: number,
  options: {
    isTrump: boolean;
    playable?: boolean;
    selected?: boolean;
    targetGlow?: boolean;
    dimmed?: boolean;
  },
): Container {
  const wrap = new Container();
  const radius = Math.max(7, w * 0.11);

  const shadow = new Graphics();
  shadow.roundRect(-w / 2 + 3, -h / 2 + 5, w, h, radius);
  shadow.fill({ color: 0x000000, alpha: 0.44 });
  wrap.addChild(shadow);

  if (options.selected || options.targetGlow || options.playable) {
    const glow = new Graphics();
    const glowColor = options.selected
      ? 0xfbbf24
      : options.targetGlow
        ? 0x34d399
        : options.isTrump
          ? 0xf59e0b
          : 0x10b981;
    glow.roundRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, radius + 2);
    glow.fill({ color: glowColor, alpha: options.selected ? 0.46 : 0.28 });
    wrap.addChild(glow);
  }

  const body = new Graphics();
  body.roundRect(-w / 2, -h / 2, w, h, radius);
  body.fill({ color: options.isTrump ? 0xfffbeb : 0xfdfcf8 });
  body.stroke({
    width: options.selected ? 3 : options.playable || options.targetGlow ? 2.4 : 1.2,
    color: options.selected
      ? 0xf59e0b
      : options.targetGlow
        ? 0x10b981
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
  const suitSym = SUIT_SYMBOL[card.suit];

  const rankFont = Math.max(12, Math.round(w * 0.24));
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
      fontSize: Math.max(11, Math.round(w * 0.21)),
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
      fontSize: Math.max(22, Math.round(w * 0.44)),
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
        fontSize: Math.max(10, Math.round(w * 0.16)),
        fontWeight: "900",
        fill: 0xd97706,
      }),
    });
    badge.anchor.set(1, 0);
    badge.position.set(w / 2 - 5, -h / 2 + 4);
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
  bottomRank.position.set(w / 2 - 11, h / 2 - 12);
  wrap.addChild(bottomRank);

  if (options.dimmed) {
    wrap.alpha = 0.6;
  }

  return wrap;
}

function drawCardBack(w: number, h: number): Container {
  const wrap = new Container();
  const radius = Math.max(6, w * 0.11);

  const shadow = new Graphics();
  shadow.roundRect(-w / 2 + 2, -h / 2 + 4, w, h, radius);
  shadow.fill({ color: 0x000000, alpha: 0.4 });
  wrap.addChild(shadow);

  const body = new Graphics();
  body.roundRect(-w / 2, -h / 2, w, h, radius);
  body.fill({ color: 0x0f1f3d });
  body.stroke({ width: 1.8, color: 0xd4af37, alpha: 0.85 });
  wrap.addChild(body);

  const inner = new Graphics();
  inner.roundRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, Math.max(3, radius - 3));
  inner.fill({ color: 0x162d57 });
  inner.stroke({ width: 1, color: 0x38bdf8, alpha: 0.38 });
  wrap.addChild(inner);

  const d = Math.min(w, h) * 0.2;
  const crest = new Graphics();
  crest.poly([0, -d, d * 0.75, 0, 0, d, -d * 0.75, 0]);
  crest.fill({ color: 0xd4af37, alpha: 0.85 });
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

interface BattleSlotPos {
  readonly attackIndex: number;
  readonly x: number;
  readonly y: number;
  readonly undefended: boolean;
}

interface DragState {
  readonly card: DurakCard;
  readonly node: Container;
  readonly homeX: number;
  readonly homeY: number;
  readonly homeRot: number;
  readonly homeZIndex: number;
  readonly startPointerX: number;
  readonly startPointerY: number;
  readonly dropThresholdY: number;
  readonly canAttack: boolean;
  readonly defendTargets: number[];
  readonly canTransfer: boolean;
  dragging: boolean;
}

export async function mountDurakRenderer(
  options: DurakRendererOptions,
): Promise<DurakRendererHandle> {
  const sound = new SoundEngine();
  let view: DurakPlayerView | null = null;
  let playback: DurakPlaybackOverlay | null = null;
  let canAct = false;
  let locale: "en" | "ka" = "en";
  let selectedCardId: string | null = null;
  let prevTurnNumber = -1;
  let prevPhase: string | null = null;
  let prevHandCardIds = new Set<string>();
  let heldMyHand: DurakCard[] = [];
  let heldOppCount = 0;
  let prevOppCount = 0;
  let prevTableCardIds = new Set<string>();
  let lastRenderSig = "";
  let lastTableW = 0;
  let lastTableH = 0;
  let lastTableLocale: "en" | "ka" | null = null;
  let activeTweens: CardTween[] = [];
  let dragState: DragState | null = null;
  let battleSlotPositions: BattleSlotPos[] = [];
  const lastPlayedOrigin = new Map<string, { x: number; y: number }>();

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
    backgroundColor: 0x071318,
    signal: options.signal,
    onResize: () => render(),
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

  function dispatchPlayForCard(
    card: DurakCard,
    ds: DragState,
    dropX: number,
    dropY: number,
    wasDragged: boolean,
  ): boolean {
    lastPlayedOrigin.set(card.id, {
      x: wasDragged ? dropX : ds.homeX,
      y: wasDragged ? dropY : ds.homeY,
    });

    if (ds.canAttack) {
      selectedCardId = null;
      sound.click();
      options.onAction?.({ type: "attack", cardId: card.id });
      return true;
    }

    if (ds.defendTargets.length === 1 && (!ds.canTransfer || wasDragged)) {
      selectedCardId = null;
      sound.click();
      options.onAction?.({
        type: "defend",
        cardId: card.id,
        attackIndex: ds.defendTargets[0]!,
      });
      return true;
    }

    if (ds.defendTargets.length > 1 && wasDragged) {
      // Pick the closest valid undefended attack card under the player's finger/cursor!
      let bestIdx = ds.defendTargets[0]!;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const idx of ds.defendTargets) {
        const slot = battleSlotPositions.find((s) => s.attackIndex === idx);
        if (!slot) continue;
        const d = Math.hypot(dropX - slot.x, dropY - slot.y);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      }
      selectedCardId = null;
      sound.click();
      options.onAction?.({ type: "defend", cardId: card.id, attackIndex: bestIdx });
      return true;
    }

    if (ds.defendTargets.length === 0 && ds.canTransfer) {
      selectedCardId = null;
      sound.click();
      options.onAction?.({ type: "transfer", cardId: card.id });
      return true;
    }

    // Ambiguous tap (multiple defend targets or defend+transfer choice): select card so user taps target or Transfer!
    selectedCardId = selectedCardId === card.id ? null : card.id;
    sound.click();
    render();
    return false;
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
      dragState.node.scale.set(inZone ? 1.15 : 1.07);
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

    if (isTap || isDroppedInCenter) {
      dispatchPlayForCard(ds.card, ds, ds.node.x, ds.node.y, ds.dragging);
      return;
    }

    // Cancelled drag -> spring smoothly back to hand slot!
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
      duration: 0.22,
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
    battleSlotPositions = [];
    deckLayer.removeChildren();
    oppLayer.removeChildren();
    battleLayer.removeChildren();
    handLayer.removeChildren();
    hudLayer.removeChildren();

    const compact = W < 640;
    const pad = compact ? 6 : 12;
    const centerY = H * (compact ? 0.46 : 0.44);

    // 1. Luxury Emerald & Gold Table Felt (cached — only rebuilt on resize or locale change!)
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
        fill: 0x0b2a25,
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
        compact ? 11 : 16,
      );
      innerBorder.stroke({ width: 1, color: 0xfbbf24, alpha: 0.22 });
      tableLayer.addChild(innerBorder);

      const ovalRx = Math.min(W * 0.36, 230);
      const ovalRy = Math.min(H * 0.2, 115);

      // Drag-and-Drop Zone Highlight Ring
      const dzWrap = new Container();
      dzWrap.visible = false;
      const dzGlow = new Graphics();
      dzGlow.ellipse(W / 2, centerY, ovalRx, ovalRy);
      dzGlow.fill({ color: 0x10b981, alpha: 0.14 });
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
        text: "DURAK PvP • 36-CARD TABLE",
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
    const handCardW = compact
      ? Math.max(54, Math.min(68, Math.floor(W * 0.15)))
      : Math.min(80, Math.max(64, W * 0.074));
    const handCardH = Math.round(handCardW * 1.42);
    const battleCardW = compact
      ? Math.max(48, Math.min(60, Math.floor(W * 0.135)))
      : Math.min(72, Math.max(58, W * 0.066));
    const battleCardH = Math.round(battleCardW * 1.42);
    const oppCardW = compact ? 30 : 46;
    const oppCardH = Math.round(oppCardW * 1.4);

    // Talon origin coordinate for dealing & refill flight animations!
    const deckOriginX = compact ? pad + 44 : pad + 82;
    const deckOriginY = compact ? pad + 44 : H * 0.44;

    // 2. Top Zone: Opponent Fanned Card Backs (with smooth draw-from-talon animation!)
    const holdHands = Boolean(playback?.holdHands);
    const oppCount = holdHands ? heldOppCount : v.opponentHandCount;
    if (!holdHands) {
      heldOppCount = v.opponentHandCount;
    }
    const oppY = pad + (compact ? 42 : 46);
    const oppNewlyDrawn = holdHands ? 0 : Math.max(0, oppCount - prevOppCount);
    if (oppCount > 0) {
      const visible = Math.min(oppCount, compact ? 8 : 12);
      const spacing = Math.min(compact ? 18 : 26, (W * 0.38) / Math.max(1, visible));
      const startX = W / 2 - ((visible - 1) * spacing) / 2;
      for (let i = 0; i < visible; i++) {
        const back = drawCardBack(oppCardW, oppCardH);
        const norm = visible > 1 ? i / (visible - 1) - 0.5 : 0;
        const tx = startX + i * spacing;
        const ty = oppY + Math.abs(norm) * 6;
        const rot = norm * 0.16;
        if (oppNewlyDrawn > 0 && i >= visible - oppNewlyDrawn) {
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
            delay: (i - (visible - oppNewlyDrawn)) * 0.05,
            elapsed: 0,
            duration: 0.3,
          });
        } else {
          back.position.set(tx, ty);
          back.rotation = rot;
        }
        oppLayer.addChild(back);
      }
    }
    if (!holdHands) {
      prevOppCount = oppCount;
    }

    const effectiveAttacker = playback?.attackerSeat ?? v.attacker;
    const oppIsAttacker = effectiveAttacker !== v.mySeat;
    const oppRoleText =
      locale === "ka"
        ? oppIsAttacker
          ? "თავდამსხმელი"
          : "დამცველი"
        : oppIsAttacker
          ? "ATTACKER"
          : "DEFENDER";
    const oppPillText = new Text({
      text: compact
        ? `${locale === "ka" ? "მეტოქე" : "OPP"} • ${oppCount} • ${oppRoleText}`
        : `${locale === "ka" ? "მეტოქე" : "OPPONENT"} • ${oppCount} ${locale === "ka" ? "კარტი" : oppCount === 1 ? "CARD" : "CARDS"} • ${oppRoleText}`,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: compact ? 9 : 10,
        fontWeight: "800",
        letterSpacing: 0.6,
        fill: oppIsAttacker ? 0xfbbf24 : 0x94a3b8,
      }),
    });
    oppPillText.anchor.set(0.5);
    const oppPillBg = drawRoundedPanel({
      width: oppPillText.width + 18,
      height: 19,
      radius: 9,
      fill: 0x07131a,
      stroke: oppIsAttacker ? 0xf59e0b : 0x334155,
      strokeWidth: 1,
    });
    oppPillBg.position.set(W / 2 - (oppPillText.width + 18) / 2, pad + 6);
    oppPillText.position.set(W / 2, pad + 15.5);
    oppLayer.addChild(oppPillBg, oppPillText);

    // 3 & 4. Talon + Trump Card & Bita Pile
    if (compact) {
      const trumpLabel =
        v.deckCount > 0
          ? `★ ${v.trumpCard.rank}${SUIT_SYMBOL[v.trumpSuit]} • ${v.deckCount}`
          : `★ ${SUIT_SYMBOL[v.trumpSuit]} • 0`;
      const leftHudText = new Text({
        text: trumpLabel,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 10,
          fontWeight: "900",
          fill: isRedSuit(v.trumpSuit) ? 0xfca5a5 : 0xfde68a,
        }),
      });
      const leftW = leftHudText.width + 14;
      const leftBg = drawRoundedPanel({
        width: leftW,
        height: 24,
        radius: 8,
        fill: 0x0b1120,
        stroke: 0xf59e0b,
        strokeWidth: 1.2,
      });
      leftBg.position.set(pad + 10, pad + 32);
      leftHudText.position.set(pad + 17, pad + 38);
      deckLayer.addChild(leftBg, leftHudText);

      const rightHudText = new Text({
        text: `${locale === "ka" ? "ბიტა" : "BITA"} • ${v.discardCount}`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 10,
          fontWeight: "800",
          fill: 0x94a3b8,
        }),
      });
      const rightW = rightHudText.width + 14;
      const rightBg = drawRoundedPanel({
        width: rightW,
        height: 24,
        radius: 8,
        fill: 0x0b1120,
        stroke: 0x334155,
        strokeWidth: 1,
      });
      rightBg.position.set(W - pad - 10 - rightW, pad + 32);
      rightHudText.position.set(W - pad - 10 - rightW + 7, pad + 38);
      deckLayer.addChild(rightBg, rightHudText);
    } else {
      const deckX = pad + 82;
      const deckY = H * 0.44;
      if (v.deckCount > 0) {
        const trumpSprite = drawCardFace(v.trumpCard, battleCardW * 0.9, battleCardH * 0.9, {
          isTrump: true,
        });
        trumpSprite.rotation = Math.PI / 2;
        trumpSprite.position.set(deckX + battleCardW * 0.34, deckY + 6);
        deckLayer.addChild(trumpSprite);

        if (v.deckCount > 1) {
          const layers = Math.min(4, v.deckCount - 1);
          for (let i = 0; i < layers; i++) {
            const stackCard = drawCardBack(battleCardW * 0.88, battleCardH * 0.88);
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
        const badgeBg = drawRoundedPanel({
          width: deckBadge.width + 16,
          height: 20,
          radius: 8,
          fill: 0x0b1120,
          stroke: 0xf59e0b,
          strokeWidth: 1.2,
        });
        badgeBg.position.set(deckX - (deckBadge.width + 16) / 2, deckY + battleCardH * 0.54);
        deckBadge.position.set(deckX, deckY + battleCardH * 0.54 + 10);
        deckLayer.addChild(badgeBg, deckBadge);
      } else {
        const medallion = new Graphics();
        medallion.circle(deckX, deckY, 34);
        medallion.fill({ color: 0x071a1c, alpha: 0.85 });
        medallion.stroke({ width: 2, color: 0xf59e0b, alpha: 0.65 });
        deckLayer.addChild(medallion);

        const suitMark = new Text({
          text: SUIT_SYMBOL[v.trumpSuit],
          style: new TextStyle({
            fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
            fontSize: 30,
            fontWeight: "900",
            fill: isRedSuit(v.trumpSuit) ? 0xf87171 : 0xe2e8f0,
          }),
        });
        suitMark.anchor.set(0.5);
        suitMark.position.set(deckX, deckY - 2);
        deckLayer.addChild(suitMark);
      }

      const discardX = W - pad - 74;
      const discardY = H * 0.44;
      if (v.discardCount > 0) {
        const stacks = Math.min(4, Math.ceil(v.discardCount / 4));
        for (let i = 0; i < stacks; i++) {
          const cardBack = drawCardBack(battleCardW * 0.78, battleCardH * 0.78);
          cardBack.position.set(discardX + i * 2, discardY - i * 2);
          cardBack.rotation = (i - 1.5) * 0.08;
          cardBack.alpha = 0.82;
          deckLayer.addChild(cardBack);
        }
        const bitaLabel = new Text({
          text: `${locale === "ka" ? "ბიტა" : "BITA"} • ${v.discardCount}`,
          style: new TextStyle({
            fontFamily: "JetBrains Mono, ui-monospace, monospace",
            fontSize: 10,
            fontWeight: "800",
            fill: 0x94a3b8,
          }),
        });
        bitaLabel.anchor.set(0.5);
        bitaLabel.position.set(discardX, discardY + battleCardH * 0.52);
        deckLayer.addChild(bitaLabel);
      }
    }

    // 5. Center Battle Arena (with smooth card-flight & round-end sweep animations!)
    const legal = v.legalActions;
    const effectiveCanAct = canAct && !playback;
    const selectedCanBeatIndices = new Set<number>();
    if (selectedCardId && effectiveCanAct) {
      for (const pair of legal.canDefendPairs) {
        if (pair.cardId === selectedCardId) {
          selectedCanBeatIndices.add(pair.attackIndex);
        }
      }
    }

    const handY = H - pad - handCardH * 0.56;
    const activeTable = playback ? playback.table : v.table;
    const sweepTarget = playback?.sweepTo ?? null;
    const sweepDestX = sweepTarget === "bita" ? (compact ? W - pad - 44 : W - pad - 74) : W / 2;
    const sweepDestY =
      sweepTarget === "bita"
        ? compact
          ? pad + 44
          : H * 0.44
        : sweepTarget === "me"
          ? handY
          : oppY;
    const nextTableCardIds = new Set<string>();

    if (activeTable.length === 0) {
      const promptStr = playback
        ? ""
        : v.phase === "finished"
          ? v.isDraw
            ? locale === "ka"
              ? "ფრე — ორივე ხელი დაიცალა!"
              : "DRAW — BOTH HANDS EMPTIED!"
            : v.winnerSeat === v.mySeat
              ? locale === "ka"
                ? "გამარჯვება!"
                : "VICTORY — YOU EMPTIED YOUR HAND!"
              : locale === "ka"
                ? "დურაკა! სცადე რევანში"
                : "DURAK! BETTER LUCK NEXT GAME"
          : effectiveAttacker === v.mySeat
            ? locale === "ka"
              ? "შენი შეტევაა — დააჭირე ან გადაათრიე კარტი"
              : "YOUR ATTACK — Tap or drag any card onto the table"
            : locale === "ka"
              ? "ველოდებით მეტოქის შეტევას..."
              : "Waiting for opponent to open the attack...";

      if (promptStr) {
        const emptyPrompt = new Text({
          text: promptStr,
          style: new TextStyle({
            fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
            fontSize: compact ? 11.5 : 14,
            fontWeight: "700",
            fill: effectiveAttacker === v.mySeat ? 0x6ee7b7 : 0x94a3b8,
          }),
        });
        emptyPrompt.anchor.set(0.5);
        emptyPrompt.position.set(W / 2, H * 0.45);
        battleLayer.addChild(emptyPrompt);
      }
    } else {
      const count = activeTable.length;
      const twoRows = count > 3;
      const topRowCount = twoRows ? Math.ceil(count / 2) : count;
      const botRowCount = twoRows ? count - topRowCount : 0;
      const maxRowSlots = Math.max(1, topRowCount, botRowCount);
      const colGap = compact
        ? Math.min(
            battleCardW + 26,
            (W - pad * 2 - battleCardW - 24) / Math.max(1, maxRowSlots - 1 || 1),
          )
        : battleCardW + 44;
      const rowGap = battleCardH * (compact ? 0.78 : 0.85);

      for (let i = 0; i < count; i++) {
        const pair = activeTable[i]!;
        const inTopRow = i < topRowCount;
        const rowLen = inTopRow ? topRowCount : botRowCount;
        const rowIdx = inTopRow ? i : i - topRowCount;
        const px = W / 2 + (rowIdx - (rowLen - 1) / 2) * colGap;
        const py = twoRows ? centerY + (inTopRow ? -rowGap * 0.48 : rowGap * 0.52) : centerY;

        battleSlotPositions.push({
          attackIndex: i,
          x: px,
          y: py,
          undefended: pair.defense === null,
        });

        nextTableCardIds.add(pair.attack.id);
        const isTarget = selectedCanBeatIndices.has(i) && pair.defense === null;
        const atkSprite = drawCardFace(pair.attack, battleCardW, battleCardH, {
          isTrump: pair.attack.suit === v.trumpSuit,
          targetGlow: isTarget,
        });

        const isNewAttack = !sweepTarget && !prevTableCardIds.has(pair.attack.id);
        if (sweepTarget) {
          atkSprite.position.set(px, py);
          activeTweens.push({
            node: atkSprite,
            fromX: px,
            fromY: py,
            toX: sweepDestX,
            toY: sweepDestY,
            fromRot: 0,
            toRot: sweepTarget === "bita" ? 0.42 : -0.18,
            fromScale: 1,
            toScale: 0.46,
            fadeIn: false,
            fadeOut: true,
            delay: i * 0.03,
            elapsed: 0,
            duration: 0.4,
            onStartSound: i === 0 ? () => sound.cardFlip() : undefined,
          });
        } else if (isNewAttack) {
          const fromMe = effectiveAttacker === v.mySeat;
          const origin =
            fromMe && lastPlayedOrigin.has(pair.attack.id)
              ? lastPlayedOrigin.get(pair.attack.id)!
              : { x: W / 2, y: fromMe ? handY : oppY };
          atkSprite.position.set(origin.x, origin.y);
          atkSprite.scale.set(fromMe ? 1.14 : 0.72);
          activeTweens.push({
            node: atkSprite,
            fromX: origin.x,
            fromY: origin.y,
            toX: px,
            toY: py,
            fromRot: fromMe ? 0.1 : -0.25,
            toRot: 0,
            fromScale: fromMe ? 1.14 : 0.72,
            toScale: 1,
            fadeIn: false,
            delay: 0,
            elapsed: 0,
            duration: 0.28,
            onStartSound: () => sound.cardFlip(),
          });
        } else {
          atkSprite.position.set(px, py);
        }

        if (isTarget && selectedCardId) {
          atkSprite.eventMode = "static";
          atkSprite.cursor = "pointer";
          const capturedCardId = selectedCardId;
          const capturedIdx = i;
          atkSprite.on("pointertap", () => {
            selectedCardId = null;
            options.onAction?.({
              type: "defend",
              cardId: capturedCardId,
              attackIndex: capturedIdx,
            });
          });

          const beatTag = new Text({
            text: locale === "ka" ? "გაჭერი" : "BEAT",
            style: new TextStyle({
              fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
              fontSize: 9,
              fontWeight: "900",
              fill: 0x052e16,
            }),
          });
          beatTag.anchor.set(0.5);
          const bw = Math.max(40, beatTag.width + 12);
          const beatBg = drawRoundedPanel({
            width: bw,
            height: 16,
            radius: 6,
            fill: 0x34d399,
            stroke: 0x059669,
            strokeWidth: 1,
          });
          beatBg.position.set(px - bw / 2, py - battleCardH / 2 - 20);
          beatTag.position.set(px, py - battleCardH / 2 - 12);
          battleLayer.addChild(atkSprite, beatBg, beatTag);
        } else {
          battleLayer.addChild(atkSprite);
        }

        if (pair.defense) {
          nextTableCardIds.add(pair.defense.id);
          const defSprite = drawCardFace(pair.defense, battleCardW, battleCardH, {
            isTrump: pair.defense.suit === v.trumpSuit,
          });
          const targetDefX = px + 13;
          const targetDefY = py + 15;
          const isNewDef = !sweepTarget && !prevTableCardIds.has(pair.defense.id);
          if (sweepTarget) {
            defSprite.position.set(targetDefX, targetDefY);
            defSprite.rotation = 0.11;
            activeTweens.push({
              node: defSprite,
              fromX: targetDefX,
              fromY: targetDefY,
              toX: sweepDestX,
              toY: sweepDestY,
              fromRot: 0.11,
              toRot: sweepTarget === "bita" ? 0.5 : -0.1,
              fromScale: 1,
              toScale: 0.46,
              fadeIn: false,
              fadeOut: true,
              delay: i * 0.03 + 0.02,
              elapsed: 0,
              duration: 0.4,
            });
          } else if (isNewDef) {
            const fromMe = effectiveAttacker !== v.mySeat;
            const origin =
              fromMe && lastPlayedOrigin.has(pair.defense.id)
                ? lastPlayedOrigin.get(pair.defense.id)!
                : { x: W / 2, y: fromMe ? handY : oppY };
            defSprite.position.set(origin.x, origin.y);
            defSprite.scale.set(fromMe ? 1.15 : 0.72);
            activeTweens.push({
              node: defSprite,
              fromX: origin.x,
              fromY: origin.y,
              toX: targetDefX,
              toY: targetDefY,
              fromRot: fromMe ? -0.15 : 0.3,
              toRot: 0.11,
              fromScale: fromMe ? 1.15 : 0.72,
              toScale: 1,
              fadeIn: false,
              delay: 0,
              elapsed: 0,
              duration: 0.28,
              onStartSound: () => sound.cardFlip(),
            });
          } else {
            defSprite.position.set(targetDefX, targetDefY);
            defSprite.rotation = 0.11;
          }
          battleLayer.addChild(defSprite);
        }
      }
    }
    if (!sweepTarget) {
      prevTableCardIds = nextTableCardIds;
    } else {
      prevTableCardIds = new Set();
    }

    // Floating On-Felt Playback Status Pill (e.g. "✓ BITA — CUT!", "📥 PICKED UP!")
    if (playback?.bannerText) {
      const tone = playback.bannerTone ?? "info";
      const fillCol = tone === "bita" ? 0x064e3b : tone === "take" ? 0x78350f : 0x0f172a;
      const strokeCol = tone === "bita" ? 0x34d399 : tone === "take" ? 0xfbbf24 : 0x64748b;
      const textCol = tone === "bita" ? 0xa7f3d0 : tone === "take" ? 0xfef08a : 0xf1f5f9;
      const bTxt = new Text({
        text: playback.bannerText,
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 11 : 13,
          fontWeight: "900",
          letterSpacing: 0.6,
          fill: textCol,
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

    // 6. On-board Action Buttons (Perevodnoy Transfer OR Optional Throw-In / Bita)
    if (selectedCardId && effectiveCanAct && legal.canTransferCardIds.includes(selectedCardId)) {
      const label = new Text({
        text: locale === "ka" ? "⇄ შეტევის გადატანა" : "⇄ TRANSFER ATTACK",
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: 11,
          fontWeight: "900",
          fill: 0x0f172a,
        }),
      });
      label.anchor.set(0.5);
      const btnW = Math.max(178, label.width + 26);
      const btnH = 32;
      const btn = new Container();
      const bg = drawRoundedPanel({
        width: btnW,
        height: btnH,
        radius: 10,
        fill: 0xf59e0b,
        stroke: 0xfef08a,
        strokeWidth: 2,
      });
      label.position.set(btnW / 2, btnH / 2);
      btn.addChild(bg, label);
      btn.position.set(W / 2 - btnW / 2, H - handCardH - 64);
      btn.eventMode = "static";
      btn.cursor = "pointer";
      const transferId = selectedCardId;
      btn.on("pointertap", () => {
        selectedCardId = null;
        options.onAction?.({ type: "transfer", cardId: transferId });
      });
      hudLayer.addChild(btn);
    } else if (effectiveCanAct && legal.canPass) {
      const isTaking = v.phase === "taking";
      const btnLabel = isTaking
        ? locale === "ka"
          ? "✓ აიღოს (არ ვუგდებ)"
          : compact
            ? "✓ LET TAKE (KEEP CARDS)"
            : "✓ LET OPPONENT TAKE (KEEP MY CARDS)"
        : locale === "ka"
          ? "✓ ბიტა (დასრულება)"
          : "✓ END BOUT (BITA)";
      const label = new Text({
        text: btnLabel,
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 10.5 : 11.5,
          fontWeight: "900",
          fill: 0x052e16,
        }),
      });
      label.anchor.set(0.5);
      const btnW = Math.max(compact ? 186 : 244, label.width + 28);
      const btnH = 34;
      const btn = new Container();
      const bg = drawRoundedPanel({
        width: btnW,
        height: btnH,
        radius: 11,
        fill: 0x10b981,
        stroke: 0x6ee7b7,
        strokeWidth: 2,
      });
      label.position.set(btnW / 2, btnH / 2);
      btn.addChild(bg, label);
      btn.position.set(W / 2 - btnW / 2, H - handCardH - 66);
      btn.eventMode = "static";
      btn.cursor = "pointer";
      btn.on("pointertap", () => {
        selectedCardId = null;
        sound.click();
        options.onAction?.({ type: "pass" });
      });
      hudLayer.addChild(btn);
    } else if (v.phase === "taking" && v.defender === v.mySeat) {
      const waitTxt = new Text({
        text:
          locale === "ka"
            ? "იღებ ბანქოს — ველოდებით მეტოქეს..."
            : compact
              ? "TAKING — WAITING FOR OPPONENT..."
              : "PICKING UP — WAITING FOR OPPONENT TO PASS OR THROW IN...",
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 9.5 : 10.5,
          fontWeight: "800",
          fill: 0xfde68a,
        }),
      });
      waitTxt.anchor.set(0.5);
      const pillW = waitTxt.width + 24;
      const pillH = 26;
      const pill = new Container();
      const bg = drawRoundedPanel({
        width: pillW,
        height: pillH,
        radius: 9,
        fill: 0x1e293b,
        stroke: 0xf59e0b,
        strokeWidth: 1.4,
      });
      waitTxt.position.set(pillW / 2, pillH / 2);
      pill.addChild(bg, waitTxt);
      pill.position.set(W / 2 - pillW / 2, H - handCardH - 60);
      hudLayer.addChild(pill);
    }

    // 7. Bottom Zone: Player's Interactive Fanned Hand (Deal/Draw Animation + Drag-and-Drop + Zero-Flicker Hover!)
    const myHand = holdHands ? heldMyHand : v.myHand;
    if (!holdHands) {
      heldMyHand = v.myHand;
    }
    const attackSet = new Set(legal.canAttackCardIds);
    const defendCardSet = new Set(legal.canDefendPairs.map((p) => p.cardId));
    const transferSet = new Set(legal.canTransferCardIds);

    const newlyDrawnIds = new Set<string>();
    if (!holdHands) {
      for (const c of myHand) {
        if (!prevHandCardIds.has(c.id)) {
          newlyDrawnIds.add(c.id);
        }
      }
      prevHandCardIds = new Set(myHand.map((c) => c.id));
    }

    if (myHand.length > 0) {
      const maxSpread = W - pad * 2 - handCardW - (compact ? 14 : 28);
      const idealSpacing = handCardW * 0.78;
      const spacing =
        myHand.length > 1 ? Math.min(idealSpacing, maxSpread / (myHand.length - 1)) : 0;
      const startX = W / 2 - ((myHand.length - 1) * spacing) / 2;
      const dropThresholdY = handY - handCardH * 0.56;

      let dealIdx = 0;
      for (let i = 0; i < myHand.length; i++) {
        const card = myHand[i]!;
        const isPlayable =
          effectiveCanAct &&
          (attackSet.has(card.id) || defendCardSet.has(card.id) || transferSet.has(card.id));
        const isSelected = selectedCardId === card.id;
        const norm = myHand.length > 1 ? i / (myHand.length - 1) - 0.5 : 0;

        const cardSprite = drawCardFace(card, handCardW, handCardH, {
          isTrump: card.suit === v.trumpSuit,
          playable: isPlayable,
          selected: isSelected,
          dimmed: effectiveCanAct && !isPlayable,
        });

        const baseLift = isSelected ? -24 : isPlayable ? -8 : 0;
        const homeX = startX + i * spacing;
        const homeY = handY + Math.abs(norm) * 10 + baseLift;
        const homeRot = norm * 0.14;
        cardSprite.zIndex = i;

        if (newlyDrawnIds.has(card.id)) {
          // Staggered deal / talon refill flight into hand!
          cardSprite.position.set(deckOriginX, deckOriginY);
          cardSprite.scale.set(0.48);
          cardSprite.alpha = 0;
          const myDelay = dealIdx * 0.05;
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
            duration: 0.28,
            onStartSound: () => sound.cardFlip(),
          });
        } else {
          cardSprite.position.set(homeX, homeY);
          cardSprite.rotation = homeRot;
        }

        if (isPlayable) {
          cardSprite.eventMode = "static";
          cardSprite.cursor = "grab";

          // Zero-flicker hover lift
          cardSprite.on("pointerover", () => {
            if (dragState) return;
            cardSprite.y = homeY - 12;
            cardSprite.scale.set(1.04);
            cardSprite.zIndex = 100 + i;
          });
          cardSprite.on("pointerout", () => {
            if (dragState?.node === cardSprite) return;
            cardSprite.y = homeY;
            cardSprite.scale.set(1);
            cardSprite.zIndex = i;
          });

          const defendTargets = legal.canDefendPairs
            .filter((p) => p.cardId === card.id)
            .map((p) => p.attackIndex);
          const canAttackThis = attackSet.has(card.id);
          const canTransferThis = transferSet.has(card.id);

          cardSprite.on("pointerdown", (e: FederatedPointerEvent) => {
            e.stopPropagation();
            const pos = e.getLocalPosition(root);
            dragState = {
              card,
              node: cardSprite,
              homeX,
              homeY,
              homeRot,
              homeZIndex: i,
              startPointerX: pos.x,
              startPointerY: pos.y,
              dropThresholdY,
              canAttack: canAttackThis,
              defendTargets,
              canTransfer: canTransferThis,
              dragging: false,
            };
          });
        }

        handLayer.addChild(cardSprite);
      }
    }

    // 8. Top-right Bout / Trump Status Pill (desktop)
    if (!compact) {
      const statusLabel = new Text({
        text: `${locale === "ka" ? "ხელი" : "BOUT"} #${v.boutNumber} • ${locale === "ka" ? "კოზირი" : "TRUMP"} ${SUIT_SYMBOL[v.trumpSuit]} • ${v.variant === "perevodnoy" ? "PEREVODNOY" : "PODKIDNOY"}`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 10,
          fontWeight: "800",
          fill: 0xfde68a,
        }),
      });
      statusLabel.anchor.set(1, 0);
      statusLabel.position.set(W - pad - 14, pad + 10);
      hudLayer.addChild(statusLabel);
    }
  }

  render();

  return {
    updateState(nextView, nextCanAct, nextLocale, nextPlayback = null) {
      const resolvedLocale = nextLocale ?? locale;
      const pbTableKey = nextPlayback
        ? nextPlayback.table.map((p) => `${p.attack.id}:${p.defense?.id ?? ""}`).join(",")
        : "";
      const pbKey = nextPlayback
        ? `${pbTableKey}|${nextPlayback.sweepTo ?? ""}|${nextPlayback.bannerText ?? ""}|${nextPlayback.bannerTone ?? ""}|${nextPlayback.holdHands ? 1 : 0}|${nextPlayback.attackerSeat ?? ""}`
        : "";
      const viewKey = nextView
        ? [
            nextView.turnNumber,
            nextView.boutNumber,
            nextView.phase,
            nextView.attacker,
            nextView.deckCount,
            nextView.discardCount,
            nextView.opponentHandCount,
            nextView.myHand.map((c) => c.id).join(","),
            nextView.table.map((p) => `${p.attack.id}:${p.defense?.id ?? ""}`).join(","),
            nextView.legalActions.canPass ? 1 : 0,
            nextView.legalActions.canTake ? 1 : 0,
            nextView.legalActions.canAttackCardIds.length,
            nextView.legalActions.canDefendPairs.length,
          ].join("|")
        : "null";
      const sig = `${viewKey}#${nextCanAct ? 1 : 0}#${resolvedLocale}#${pbKey}`;
      if (sig === lastRenderSig) {
        return;
      }
      lastRenderSig = sig;

      const isNewGameReset =
        nextView !== null && prevTurnNumber > 0 && nextView.turnNumber < prevTurnNumber;
      if (isNewGameReset) {
        prevHandCardIds = new Set();
        prevTableCardIds = new Set();
        prevOppCount = 0;
        heldMyHand = [];
        heldOppCount = 0;
        lastPlayedOrigin.clear();
      }

      const turnChanged = nextView !== null && nextView.turnNumber !== prevTurnNumber;
      const justFinished =
        nextView !== null && nextView.phase === "finished" && prevPhase !== "finished";

      locale = resolvedLocale;
      view = nextView;
      playback = nextPlayback;
      canAct = nextCanAct;
      prevTurnNumber = nextView?.turnNumber ?? -1;
      prevPhase = nextView?.phase ?? null;

      if (
        !canAct ||
        playback ||
        !nextView ||
        !nextView.myHand.some((c) => c.id === selectedCardId)
      ) {
        selectedCardId = null;
      }

      render();

      if (justFinished && stageRef && nextView && !playback) {
        if (nextView.isDraw) {
          sound.tick(1.0);
        } else if (nextView.winnerSeat === nextView.mySeat) {
          sound.bigWin();
          stageRef.particles.burst({
            x: stageRef.width / 2,
            y: stageRef.height / 2,
            count: 48,
            colors: [0xfde047, 0x34d399, 0xf87171, 0xffffff],
            speedMin: 120,
            speedMax: 320,
          });
        } else {
          sound.lose();
        }
      } else if (turnChanged && nextView && !playback && nextView.table.length === 0) {
        sound.tick(1.05);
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

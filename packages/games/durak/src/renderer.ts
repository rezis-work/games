import { PixiStage, SoundEngine, drawRoundedPanel } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  type DurakAction,
  type DurakCard,
  type DurakPlayerView,
  type DurakSuit,
  SUIT_SYMBOL,
} from "./logic.js";

export interface DurakRendererOptions {
  readonly container: HTMLElement;
  readonly onAction?: (action: DurakAction) => void;
  readonly signal?: AbortSignal;
}

export interface DurakRendererHandle {
  updateState(view: DurakPlayerView | null, canAct: boolean): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

function isRedSuit(suit: DurakSuit): boolean {
  return suit === "hearts" || suit === "diamonds";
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
  shadow.fill({ color: 0x000000, alpha: 0.42 });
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
    glow.fill({ color: glowColor, alpha: options.selected ? 0.44 : 0.26 });
    wrap.addChild(glow);
  }

  const body = new Graphics();
  body.roundRect(-w / 2, -h / 2, w, h, radius);
  body.fill({ color: options.isTrump ? 0xfffbeb : 0xfdfcf8 });
  body.stroke({
    width: options.selected ? 3 : options.playable || options.targetGlow ? 2.2 : 1.2,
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

  const rankFont = Math.max(12, Math.round(w * 0.23));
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
      fontSize: Math.max(11, Math.round(w * 0.2)),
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
  centerSuit.position.set(0, 3);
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
      fontSize: Math.max(10, Math.round(w * 0.18)),
      fontWeight: "900",
      fill: inkColor,
    }),
  });
  bottomRank.anchor.set(0.5);
  bottomRank.rotation = Math.PI;
  bottomRank.position.set(w / 2 - 11, h / 2 - 12);
  wrap.addChild(bottomRank);

  if (options.dimmed) {
    wrap.alpha = 0.72;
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

export async function mountDurakRenderer(
  options: DurakRendererOptions,
): Promise<DurakRendererHandle> {
  const sound = new SoundEngine();
  let view: DurakPlayerView | null = null;
  let canAct = false;
  let selectedCardId: string | null = null;
  let hoveredCardId: string | null = null;
  let prevTurnNumber = -1;
  let prevPhase: string | null = null;

  const root = new Container();
  const tableLayer = new Container();
  const deckLayer = new Container();
  const oppLayer = new Container();
  const battleLayer = new Container();
  const handLayer = new Container();
  const hudLayer = new Container();

  root.addChild(tableLayer, deckLayer, oppLayer, battleLayer, handLayer, hudLayer);

  let stageRef: PixiStage | null = null;

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x071318,
    signal: options.signal,
    onResize: () => render(),
  });
  stageRef = stage;
  stage.root.addChild(root);

  function render() {
    if (!stageRef) return;
    const W = stageRef.width;
    const H = stageRef.height;

    tableLayer.removeChildren();
    deckLayer.removeChildren();
    oppLayer.removeChildren();
    battleLayer.removeChildren();
    handLayer.removeChildren();
    hudLayer.removeChildren();

    // 1. Luxury Emerald & Gold Table Felt
    const compact = W < 640;
    const pad = compact ? 6 : 12;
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
      pad + 6,
      pad + 6,
      W - (pad + 6) * 2,
      H - (pad + 6) * 2,
      compact ? 12 : 16,
    );
    innerBorder.stroke({ width: 1, color: 0x34d399, alpha: 0.18 });
    tableLayer.addChild(innerBorder);

    const centerOval = new Graphics();
    centerOval.ellipse(
      W / 2,
      H * 0.46,
      Math.min(W * (compact ? 0.42 : 0.34), 320),
      Math.min(H * 0.22, 130),
    );
    centerOval.fill({ color: 0x103b33, alpha: 0.55 });
    centerOval.stroke({ width: 1.2, color: 0xd4af37, alpha: 0.2 });
    tableLayer.addChild(centerOval);

    if (!view) {
      const waitText = new Text({
        text: "Setting the 36-Card Durak Table...",
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: 15,
          fontWeight: "700",
          fill: 0x94a3b8,
        }),
      });
      waitText.anchor.set(0.5);
      waitText.position.set(W / 2, H / 2);
      hudLayer.addChild(waitText);
      return;
    }

    const v = view;
    const handCardW = compact
      ? Math.max(52, Math.min(68, Math.floor(W * 0.145)))
      : Math.min(78, Math.max(62, W * 0.072));
    const handCardH = Math.round(handCardW * 1.42);
    const battleCardW = compact
      ? Math.max(48, Math.min(60, Math.floor(W * 0.135)))
      : Math.min(70, Math.max(56, W * 0.065));
    const battleCardH = Math.round(battleCardW * 1.42);
    const oppCardW = compact ? 30 : 46;
    const oppCardH = Math.round(oppCardW * 1.4);

    // 2. Top Zone: Opponent Fanned Card Backs
    const oppCount = v.opponentHandCount;
    const oppY = pad + (compact ? 42 : 46);
    if (oppCount > 0) {
      const visible = Math.min(oppCount, compact ? 8 : 12);
      const spacing = Math.min(compact ? 18 : 26, (W * 0.38) / Math.max(1, visible));
      const startX = W / 2 - ((visible - 1) * spacing) / 2;
      for (let i = 0; i < visible; i++) {
        const back = drawCardBack(oppCardW, oppCardH);
        const norm = visible > 1 ? i / (visible - 1) - 0.5 : 0;
        back.position.set(startX + i * spacing, oppY + Math.abs(norm) * 6);
        back.rotation = norm * 0.16;
        oppLayer.addChild(back);
      }
    }

    const oppRole = v.attacker === v.mySeat ? "DEFENDER" : "ATTACKER";
    const oppPillText = new Text({
      text: compact
        ? `OPP • ${oppCount} • ${oppRole}`
        : `OPPONENT • ${oppCount} CARD${oppCount === 1 ? "" : "S"} • ${oppRole}`,
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: compact ? 9 : 10,
        fontWeight: "800",
        letterSpacing: 0.7,
        fill: oppRole === "ATTACKER" ? 0xfbbf24 : 0x94a3b8,
      }),
    });
    oppPillText.anchor.set(0.5);
    const oppPillBg = drawRoundedPanel({
      width: oppPillText.width + 18,
      height: 19,
      radius: 9,
      fill: 0x07131a,
      stroke: oppRole === "ATTACKER" ? 0xf59e0b : 0x334155,
      strokeWidth: 1,
    });
    oppPillBg.position.set(W / 2 - (oppPillText.width + 18) / 2, pad + 6);
    oppPillText.position.set(W / 2, pad + 15.5);
    oppLayer.addChild(oppPillBg, oppPillText);

    // 3 & 4. Talon + Trump Card & Bita (Discard) Pile
    // On mobile (< 640px), tuck compact Talon/Trump & Bita into upper corners so the entire screen width stays clear for Battle Cards & Hand!
    if (compact) {
      const trumpLabel =
        v.deckCount > 0
          ? `★ ${v.trumpCard.rank}${SUIT_SYMBOL[v.trumpSuit]} • ${v.deckCount} LEFT`
          : `★ ${SUIT_SYMBOL[v.trumpSuit]} • EMPTY`;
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
        text: `BITA • ${v.discardCount}`,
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
          text: `${v.deckCount} LEFT`,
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

        const emptyLabel = new Text({
          text: "TALON EMPTY",
          style: new TextStyle({
            fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
            fontSize: 9,
            fontWeight: "800",
            letterSpacing: 0.8,
            fill: 0x94a3b8,
          }),
        });
        emptyLabel.anchor.set(0.5);
        emptyLabel.position.set(deckX, deckY + 46);
        deckLayer.addChild(emptyLabel);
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
          text: `BITA • ${v.discardCount}`,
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

    // 5. Center Battle Arena
    const legal = v.legalActions;
    const selectedCanBeatIndices = new Set<number>();
    if (selectedCardId && canAct) {
      for (const pair of legal.canDefendPairs) {
        if (pair.cardId === selectedCardId) {
          selectedCanBeatIndices.add(pair.attackIndex);
        }
      }
    }

    if (v.table.length === 0) {
      const emptyPrompt = new Text({
        text:
          v.phase === "finished"
            ? v.isDraw
              ? "DRAW — BOTH HANDS EMPTIED!"
              : v.winnerSeat === v.mySeat
                ? "VICTORY — YOU EMPTIED YOUR HAND!"
                : "DURAK! BETTER LUCK NEXT GAME"
            : v.attacker === v.mySeat
              ? "YOUR ATTACK — Click any card below to open the bout"
              : "Waiting for opponent to open the attack...",
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 12 : 14,
          fontWeight: "700",
          fill: v.attacker === v.mySeat ? 0x6ee7b7 : 0x94a3b8,
        }),
      });
      emptyPrompt.anchor.set(0.5);
      emptyPrompt.position.set(W / 2, H * 0.45);
      battleLayer.addChild(emptyPrompt);
    } else {
      const count = v.table.length;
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
      const centerY = H * (compact ? 0.47 : 0.44);

      for (let i = 0; i < count; i++) {
        const pair = v.table[i]!;
        const inTopRow = i < topRowCount;
        const rowLen = inTopRow ? topRowCount : botRowCount;
        const rowIdx = inTopRow ? i : i - topRowCount;
        const px = W / 2 + (rowIdx - (rowLen - 1) / 2) * colGap;
        const py = twoRows ? centerY + (inTopRow ? -rowGap * 0.48 : rowGap * 0.52) : centerY;

        const isTarget = selectedCanBeatIndices.has(i) && pair.defense === null;
        const atkSprite = drawCardFace(pair.attack, battleCardW, battleCardH, {
          isTrump: pair.attack.suit === v.trumpSuit,
          targetGlow: isTarget,
        });
        atkSprite.position.set(px, py);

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
            text: "BEAT",
            style: new TextStyle({
              fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
              fontSize: 9,
              fontWeight: "900",
              fill: 0x052e16,
            }),
          });
          beatTag.anchor.set(0.5);
          const beatBg = drawRoundedPanel({
            width: 38,
            height: 16,
            radius: 6,
            fill: 0x34d399,
            stroke: 0x059669,
            strokeWidth: 1,
          });
          beatBg.position.set(px - 19, py - battleCardH / 2 - 20);
          beatTag.position.set(px, py - battleCardH / 2 - 12);
          battleLayer.addChild(atkSprite, beatBg, beatTag);
        } else {
          battleLayer.addChild(atkSprite);
        }

        if (pair.defense) {
          const defSprite = drawCardFace(pair.defense, battleCardW, battleCardH, {
            isTrump: pair.defense.suit === v.trumpSuit,
          });
          defSprite.position.set(px + 13, py + 15);
          defSprite.rotation = 0.11;
          battleLayer.addChild(defSprite);
        }
      }
    }

    // 6. On-board Action Buttons (Perevodnoy Transfer OR Optional Throw-In / Bita)
    if (selectedCardId && canAct && legal.canTransferCardIds.includes(selectedCardId)) {
      const btnW = 178;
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
      const label = new Text({
        text: "⇄ TRANSFER ATTACK",
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: 11,
          fontWeight: "900",
          fill: 0x0f172a,
        }),
      });
      label.anchor.set(0.5);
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
    } else if (canAct && legal.canPass) {
      const isTaking = v.phase === "taking";
      const btnLabel = isTaking
        ? compact
          ? "✓ LET TAKE (KEEP CARDS)"
          : "✓ LET OPPONENT TAKE (KEEP MY CARDS)"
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
        text: compact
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

    // 7. Bottom Zone: Player's Interactive Fanned Hand
    const myHand = v.myHand;
    const attackSet = new Set(legal.canAttackCardIds);
    const defendCardSet = new Set(legal.canDefendPairs.map((p) => p.cardId));
    const transferSet = new Set(legal.canTransferCardIds);

    const handY = H - pad - handCardH * 0.56;
    if (myHand.length > 0) {
      const maxSpread = W - pad * 2 - handCardW - 24;
      const idealSpacing = handCardW * 0.78;
      const spacing =
        myHand.length > 1 ? Math.min(idealSpacing, maxSpread / (myHand.length - 1)) : 0;
      const startX = W / 2 - ((myHand.length - 1) * spacing) / 2;

      for (let i = 0; i < myHand.length; i++) {
        const card = myHand[i]!;
        const isPlayable =
          canAct &&
          (attackSet.has(card.id) || defendCardSet.has(card.id) || transferSet.has(card.id));
        const isSelected = selectedCardId === card.id;
        const isHovered = hoveredCardId === card.id && isPlayable;
        const norm = myHand.length > 1 ? i / (myHand.length - 1) - 0.5 : 0;

        const cardSprite = drawCardFace(card, handCardW, handCardH, {
          isTrump: card.suit === v.trumpSuit,
          playable: isPlayable,
          selected: isSelected,
          dimmed: canAct && !isPlayable,
        });

        const lift = isSelected ? -24 : isHovered ? -16 : isPlayable ? -7 : 0;
        cardSprite.position.set(startX + i * spacing, handY + Math.abs(norm) * 10 + lift);
        cardSprite.rotation = norm * 0.14;

        if (isPlayable) {
          cardSprite.eventMode = "static";
          cardSprite.cursor = "pointer";
          cardSprite.on("pointerover", () => {
            if (hoveredCardId !== card.id) {
              hoveredCardId = card.id;
              render();
            }
          });
          cardSprite.on("pointerout", () => {
            if (hoveredCardId === card.id) {
              hoveredCardId = null;
              render();
            }
          });
          cardSprite.on("pointertap", () => {
            if (attackSet.has(card.id)) {
              selectedCardId = null;
              options.onAction?.({ type: "attack", cardId: card.id });
              return;
            }

            const defendTargets = legal.canDefendPairs.filter((p) => p.cardId === card.id);
            const canTransfer = transferSet.has(card.id);

            if (defendTargets.length === 1 && !canTransfer) {
              selectedCardId = null;
              options.onAction?.({
                type: "defend",
                cardId: card.id,
                attackIndex: defendTargets[0]!.attackIndex,
              });
              return;
            }

            if (defendTargets.length === 0 && canTransfer) {
              selectedCardId = null;
              options.onAction?.({ type: "transfer", cardId: card.id });
              return;
            }

            selectedCardId = selectedCardId === card.id ? null : card.id;
            sound.click();
            render();
          });
        }

        handLayer.addChild(cardSprite);
      }
    }

    // 8. Top-right Bout / Trump Status Pill (desktop; mobile already shows compact corner HUD)
    if (!compact) {
      const statusLabel = new Text({
        text: `BOUT #${v.boutNumber} • TRUMP ${SUIT_SYMBOL[v.trumpSuit]} • ${v.variant === "perevodnoy" ? "PEREVODNOY" : "PODKIDNOY"}`,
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
    updateState(nextView, nextCanAct) {
      const turnChanged = nextView !== null && nextView.turnNumber !== prevTurnNumber;
      const justFinished =
        nextView !== null && nextView.phase === "finished" && prevPhase !== "finished";

      view = nextView;
      canAct = nextCanAct;
      prevTurnNumber = nextView?.turnNumber ?? -1;
      prevPhase = nextView?.phase ?? null;

      if (!canAct || !nextView || !nextView.myHand.some((c) => c.id === selectedCardId)) {
        selectedCardId = null;
      }

      render();

      if (justFinished && stageRef && nextView) {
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
      } else if (turnChanged) {
        sound.tick(1.1);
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

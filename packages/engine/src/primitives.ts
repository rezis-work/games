import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { CASINO_THEME } from "./theme.js";

export interface RoundedPanelOptions {
  width: number;
  height: number;
  radius?: number;
  fill?: number;
  fillAlpha?: number;
  stroke?: number;
  strokeWidth?: number;
}

export function drawRoundedPanel(options: RoundedPanelOptions): Graphics {
  const g = new Graphics();
  const radius = options.radius ?? 14;
  g.roundRect(0, 0, options.width, options.height, radius).fill({
    color: options.fill ?? CASINO_THEME.bgPanel,
    alpha: options.fillAlpha ?? 1,
  });
  if (options.stroke !== undefined) {
    g.roundRect(0, 0, options.width, options.height, radius).stroke({
      color: options.stroke,
      width: options.strokeWidth ?? 1.5,
    });
  }
  return g;
}

export function drawRadialGlow(radius: number, color: number, maxAlpha = 0.25): Graphics {
  const g = new Graphics();
  const steps = 6;
  for (let i = steps; i >= 1; i--) {
    const ratio = i / steps;
    g.circle(0, 0, radius * ratio).fill({
      color,
      alpha: (maxAlpha / steps) * (1.2 - ratio * 0.7),
    });
  }
  return g;
}

export function createCasinoChip(options: {
  label: string;
  color: number;
  radius?: number;
}): Container {
  const radius = options.radius ?? 26;
  const container = new Container();

  const body = new Graphics();
  // Outer shadow
  body.circle(0, 3, radius).fill({ color: 0x000000, alpha: 0.35 });
  // Base disk
  body.circle(0, 0, radius).fill(options.color);
  // 8 rim stripes
  for (let i = 0; i < 8; i++) {
    const a1 = (i * Math.PI) / 4 - 0.14;
    const a2 = a1 + 0.28;
    body
      .moveTo(Math.cos(a1) * (radius * 0.78), Math.sin(a1) * (radius * 0.78))
      .lineTo(Math.cos(a1) * radius, Math.sin(a1) * radius)
      .arc(0, 0, radius, a1, a2)
      .lineTo(Math.cos(a2) * (radius * 0.78), Math.sin(a2) * (radius * 0.78))
      .closePath()
      .fill(0xf8fafc);
  }
  // Inner ring
  body.circle(0, 0, radius * 0.72).fill(0x0f172a);
  body.circle(0, 0, radius * 0.68).stroke({ color: 0xffffff, width: 1.5, alpha: 0.45 });
  container.addChild(body);

  const text = new Text({
    text: options.label,
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: Math.max(10, Math.round(radius * 0.46)),
      fontWeight: "700",
      fill: CASINO_THEME.textPrimary,
    }),
  });
  text.anchor.set(0.5);
  container.addChild(text);

  return container;
}

export type CardSuit = "spades" | "hearts" | "diamonds" | "clubs";

const SUIT_SYMBOLS: Record<CardSuit, string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
};

export function createPlayingCard(options: {
  rank: string;
  suit: CardSuit;
  faceUp?: boolean;
  width?: number;
  height?: number;
}): Container {
  const width = options.width ?? 84;
  const height = options.height ?? 118;
  const faceUp = options.faceUp ?? true;
  const container = new Container();

  const card = new Graphics();
  card.roundRect(-width / 2, -height / 2 + 4, width, height, 10).fill({
    color: 0x000000,
    alpha: 0.32,
  });

  if (faceUp) {
    card.roundRect(-width / 2, -height / 2, width, height, 10).fill(0xf8fafc);
    card.roundRect(-width / 2, -height / 2, width, height, 10).stroke({
      color: 0xcbd5e1,
      width: 1.5,
    });
    container.addChild(card);

    const isRed = options.suit === "hearts" || options.suit === "diamonds";
    const fill = isRed ? 0xdc2626 : 0x0f172a;
    const symbol = SUIT_SYMBOLS[options.suit];

    const cornerStyle = new TextStyle({
      fontFamily: CASINO_THEME.fontSans,
      fontSize: Math.round(width * 0.22),
      fontWeight: "800",
      fill,
    });

    const topRank = new Text({ text: `${options.rank}\n${symbol}`, style: cornerStyle });
    topRank.position.set(-width / 2 + 8, -height / 2 + 6);
    container.addChild(topRank);

    const centerSuit = new Text({
      text: symbol,
      style: new TextStyle({
        fontFamily: CASINO_THEME.fontSans,
        fontSize: Math.round(width * 0.44),
        fill,
      }),
    });
    centerSuit.anchor.set(0.5);
    centerSuit.position.set(0, 4);
    container.addChild(centerSuit);
  } else {
    card.roundRect(-width / 2, -height / 2, width, height, 10).fill(0x1e293b);
    card.roundRect(-width / 2, -height / 2, width, height, 10).stroke({
      color: CASINO_THEME.gold,
      width: 2,
    });
    card.roundRect(-width / 2 + 6, -height / 2 + 6, width - 12, height - 12, 6).fill(0x1d4ed8);
    card.roundRect(-width / 2 + 10, -height / 2 + 10, width - 20, height - 20, 4).stroke({
      color: 0x93c5fd,
      width: 1,
      alpha: 0.65,
    });
    container.addChild(card);
  }

  return container;
}

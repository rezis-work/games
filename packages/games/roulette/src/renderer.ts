import { CASINO_THEME, Easing, PixiStage, drawRadialGlow } from "@casino/engine";
import { type MinorUnits, formatMoney } from "@casino/game-sdk";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  EUROPEAN_WHEEL_ORDER,
  type RouletteBet,
  type RouletteBetType,
  type RouletteOutcome,
  getRouletteColor,
} from "./logic.js";

export interface RouletteSpot {
  readonly key: string;
  readonly type: RouletteBetType;
  readonly numbers?: readonly number[];
  readonly label: string;
}

export interface RouletteRendererHandle {
  setPlacedBets(bets: readonly RouletteBet[]): void;
  spin(outcome: RouletteOutcome): Promise<void>;
  setMuted(muted: boolean): void;
  destroy(): void;
}

const TWO_PI = Math.PI * 2;
const POCKET_COUNT = EUROPEAN_WHEEL_ORDER.length; // 37
const SLICE_ANGLE = TWO_PI / POCKET_COUNT;

function pocketHexColor(pocket: number): number {
  const c = getRouletteColor(pocket);
  if (c === "green") return CASINO_THEME.emerald;
  if (c === "red") return 0xb91c1c;
  return 0x111827;
}

export function betKey(bet: { type: RouletteBetType; numbers?: readonly number[] }): string {
  return bet.numbers && bet.numbers.length > 0 ? `${bet.type}:${bet.numbers.join(",")}` : bet.type;
}

export async function mountRouletteRenderer(options: {
  container: HTMLElement;
  onSpotClick: (spot: RouletteSpot) => void;
  signal?: AbortSignal;
}): Promise<RouletteRendererHandle> {
  let width = 820;
  let height = 460;
  let wheelRotation = 0;
  let ballAngle = -Math.PI / 2;
  let ballRadiusRatio = 0.88;
  let wheelRadius = 128;
  let spinning = false;
  let winningPocket: number | null = null;
  let placedBets: readonly RouletteBet[] = [];
  const history: number[] = [];

  const root = new Container();
  const glow = drawRadialGlow(240, CASINO_THEME.feltGreen, 0.2);
  const wheelRoot = new Container();
  const wheelRotor = new Container();
  const wheelGfx = new Graphics();
  const wheelLabels = new Container();
  const wheelRim = new Graphics();
  const ballGfx = new Graphics();
  const hubText = new Text({
    text: "0–36",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 22,
      fontWeight: "900",
      fill: CASINO_THEME.goldBright,
    }),
  });
  hubText.anchor.set(0.5);

  wheelRotor.addChild(wheelGfx, wheelLabels);
  wheelRoot.addChild(wheelRotor, wheelRim, ballGfx, hubText);

  const tableRoot = new Container();
  const historyLayer = new Container();
  const statusText = new Text({
    text: "CLICK FELT TO PLACE CHIPS, THEN SPIN",
    style: new TextStyle({
      fontFamily: CASINO_THEME.fontMono,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 1.5,
      fill: CASINO_THEME.textSecondary,
    }),
  });
  statusText.anchor.set(0.5);

  root.addChild(glow, historyLayer, statusText, wheelRoot, tableRoot);

  const renderWheel = () => {
    const outerR = wheelRadius;
    const pocketInnerR = outerR * 0.62;
    const hubR = outerR * 0.42;

    wheelGfx.clear();
    for (const c of wheelLabels.removeChildren()) c.destroy();

    for (let i = 0; i < POCKET_COUNT; i++) {
      const pocket = EUROPEAN_WHEEL_ORDER[i]!;
      const startA = i * SLICE_ANGLE - Math.PI / 2;
      const endA = startA + SLICE_ANGLE;
      const fill = pocketHexColor(pocket);

      wheelGfx
        .moveTo(Math.cos(startA) * pocketInnerR, Math.sin(startA) * pocketInnerR)
        .lineTo(Math.cos(startA) * outerR, Math.sin(startA) * outerR)
        .arc(0, 0, outerR, startA, endA)
        .lineTo(Math.cos(endA) * pocketInnerR, Math.sin(endA) * pocketInnerR)
        .arc(0, 0, pocketInnerR, endA, startA, true)
        .closePath()
        .fill(fill)
        .stroke({ color: CASINO_THEME.gold, width: 1, alpha: 0.7 });

      const midA = startA + SLICE_ANGLE / 2;
      const textR = outerR * 0.83;
      const t = new Text({
        text: `${pocket}`,
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: Math.max(8, Math.round(outerR * 0.085)),
          fontWeight: "800",
          fill: 0xf8fafc,
        }),
      });
      t.anchor.set(0.5);
      t.position.set(Math.cos(midA) * textR, Math.sin(midA) * textR);
      t.rotation = midA + Math.PI / 2;
      wheelLabels.addChild(t);
    }

    wheelRim.clear();
    wheelRim.circle(0, 0, outerR + 6).stroke({ color: 0x78350f, width: 10 });
    wheelRim.circle(0, 0, outerR + 11).stroke({ color: CASINO_THEME.gold, width: 2, alpha: 0.8 });
    wheelRim
      .circle(0, 0, pocketInnerR)
      .fill(0x0b1220)
      .stroke({ color: CASINO_THEME.gold, width: 2, alpha: 0.65 });
    wheelRim
      .circle(0, 0, hubR)
      .fill(CASINO_THEME.bgDeep)
      .stroke({ color: CASINO_THEME.goldBright, width: 2 });

    updateBallGraphic();
  };

  const updateBallGraphic = () => {
    const r = wheelRadius * ballRadiusRatio;
    ballGfx.clear();
    ballGfx
      .circle(Math.cos(ballAngle) * r, Math.sin(ballAngle) * r, Math.max(4.5, wheelRadius * 0.045))
      .fill(0xf8fafc)
      .stroke({ color: CASINO_THEME.goldBright, width: 1.2 });
  };

  const renderHistory = () => {
    for (const c of historyLayer.removeChildren()) c.destroy({ children: true });
    const stacked = width < 600;
    const items = history.slice(0, stacked ? 4 : 10);
    const size = stacked ? 20 : 26;
    const gap = stacked ? 4 : 6;
    const startX = stacked ? 12 : 18;
    const startY = stacked ? 36 : 14;
    items.forEach((pocket, idx) => {
      const pill = new Container();
      const bg = new Graphics();
      bg.roundRect(0, 0, size, size, 6)
        .fill(pocketHexColor(pocket))
        .stroke({ color: 0xffffff, width: 1, alpha: 0.25 });
      const txt = new Text({
        text: `${pocket}`,
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: stacked ? 9 : 11,
          fontWeight: "800",
          fill: 0xffffff,
        }),
      });
      txt.anchor.set(0.5);
      txt.position.set(size / 2, size / 2);
      pill.addChild(bg, txt);
      pill.position.set(startX, startY + (stacked ? idx * (size + gap) : 0));
      if (!stacked) {
        pill.position.set(startX + idx * (size + gap), startY);
      }
      historyLayer.addChild(pill);
    });
  };

  const clampStatusText = () => {
    const maxW = Math.max(180, width - 24);
    statusText.scale.set(1);
    if (statusText.width > maxW) {
      statusText.scale.set(maxW / statusText.width);
    }
  };

  const renderTable = () => {
    for (const c of tableRoot.removeChildren()) c.destroy({ children: true });

    const betTotals = new Map<string, MinorUnits>();
    for (const b of placedBets) {
      const k = betKey(b);
      betTotals.set(k, (betTotals.get(k) ?? 0) + b.amount);
    }

    const stacked = width < 600;
    let cellW: number;
    let cellH: number;
    let originX: number;
    let originY: number;

    if (stacked) {
      const availW = Math.max(252, width - 28);
      cellW = Math.max(18, Math.floor(availW / 14));
      const wheelBottom = wheelRoot.y + wheelRadius + 16;
      const availH = Math.max(130, height - wheelBottom - 18);
      cellH = Math.max(24, Math.min(36, Math.floor(availH / 5)));
      const totalGridW = cellW * 14;
      const totalGridH = cellH * 5;
      originX = Math.floor((width - totalGridW) / 2);
      originY = Math.floor(wheelBottom + Math.max(6, (availH - totalGridH) / 2));
    } else {
      // Classic desktop table geometry on right side
      const tableW = Math.max(320, width - wheelRadius * 2 - 76);
      cellW = Math.min(34, Math.floor(tableW / 14));
      cellH = Math.min(46, Math.floor((height - 130) / 5));
      const totalGridW = cellW * 14;
      const totalGridH = cellH * 5;
      originX = wheelRoot.x + wheelRadius + 28 + Math.max(0, (tableW - totalGridW) / 2);
      originY = Math.floor((height - totalGridH) / 2) + 14;
    }

    const totalGridW = cellW * 14;
    const totalGridH = cellH * 5;
    const padFelt = stacked ? 7 : 10;

    const feltBg = new Graphics();
    feltBg
      .roundRect(
        originX - padFelt,
        originY - padFelt,
        totalGridW + padFelt * 2,
        totalGridH + padFelt * 2,
        stacked ? 10 : 14,
      )
      .fill(CASINO_THEME.feltDark)
      .stroke({ color: CASINO_THEME.gold, width: 1.8, alpha: 0.65 });
    tableRoot.addChild(feltBg);

    const addCell = (
      x: number,
      y: number,
      w: number,
      h: number,
      spot: RouletteSpot,
      fill: number,
      isWinning: boolean,
    ) => {
      const cell = new Container();
      const bg = new Graphics();
      bg.roundRect(x + 1, y + 1, w - 2, h - 2, stacked ? 4 : 5)
        .fill(fill)
        .stroke({
          color: isWinning ? CASINO_THEME.goldBright : 0xffffff,
          width: isWinning ? 2.5 : 1,
          alpha: isWinning ? 1 : 0.25,
        });

      const txt = new Text({
        text: spot.label,
        style: new TextStyle({
          fontFamily: CASINO_THEME.fontMono,
          fontSize: stacked ? (spot.label.length > 3 ? 8 : 9.5) : spot.label.length > 3 ? 10 : 12,
          fontWeight: "800",
          fill: 0xf8fafc,
        }),
      });
      txt.anchor.set(0.5);
      if (txt.width > w - 4) {
        txt.scale.set((w - 4) / txt.width);
      }
      txt.position.set(x + w / 2, y + h / 2);
      cell.addChild(bg, txt);

      const staked = betTotals.get(spot.key) ?? 0;
      if (staked > 0) {
        const chipR = Math.min(w, h) * 0.34;
        const chip = new Graphics();
        chip
          .circle(x + w / 2, y + h / 2, chipR)
          .fill(CASINO_THEME.gold)
          .stroke({ color: 0xffffff, width: 1.5 });
        const chipTxt = new Text({
          text:
            staked >= 10000
              ? `${Math.round(staked / 100)}`
              : formatMoney(staked, "").replace(".00", ""),
          style: new TextStyle({
            fontFamily: CASINO_THEME.fontMono,
            fontSize: 8,
            fontWeight: "900",
            fill: 0x0b0f19,
          }),
        });
        chipTxt.anchor.set(0.5);
        chipTxt.position.set(x + w / 2, y + h / 2);
        cell.addChild(chip, chipTxt);
      }

      cell.eventMode = "static";
      cell.cursor = spinning ? "default" : "pointer";
      cell.on("pointerdown", () => {
        if (!spinning) {
          stage.sound.click();
          options.onSpotClick(spot);
        }
      });
      tableRoot.addChild(cell);
    };

    // Zero (left column spanning 3 rows)
    addCell(
      originX,
      originY,
      cellW,
      cellH * 3,
      { key: "straight:0", type: "straight", numbers: [0], label: "0" },
      CASINO_THEME.emerald,
      winningPocket === 0,
    );

    // 1..36 grid (top row = 3,6,9..36; mid = 2,5,8..35; bot = 1,4,7..34)
    for (let col = 0; col < 12; col++) {
      for (let row = 0; row < 3; row++) {
        const num = col * 3 + (3 - row);
        addCell(
          originX + (col + 1) * cellW,
          originY + row * cellH,
          cellW,
          cellH,
          { key: `straight:${num}`, type: "straight", numbers: [num], label: `${num}` },
          pocketHexColor(num),
          winningPocket === num,
        );
      }
    }

    // 2:1 Columns (right edge)
    const colTypes: RouletteBetType[] = ["col3", "col2", "col1"];
    for (let row = 0; row < 3; row++) {
      const t = colTypes[row]!;
      addCell(
        originX + 13 * cellW,
        originY + row * cellH,
        cellW,
        cellH,
        { key: t, type: t, label: "2:1" },
        CASINO_THEME.feltGreen,
        false,
      );
    }

    // Dozens row (row 3)
    const dozens: Array<{ type: RouletteBetType; label: string }> = [
      { type: "dozen1", label: "1st 12" },
      { type: "dozen2", label: "2nd 12" },
      { type: "dozen3", label: "3rd 12" },
    ];
    dozens.forEach((d, idx) => {
      addCell(
        originX + (1 + idx * 4) * cellW,
        originY + 3 * cellH,
        cellW * 4,
        cellH,
        { key: d.type, type: d.type, label: d.label },
        CASINO_THEME.feltGreen,
        false,
      );
    });

    // Outside even-money row (row 4)
    const outside: Array<{ type: RouletteBetType; label: string; fill: number }> = [
      { type: "low", label: "1-18", fill: CASINO_THEME.feltGreen },
      { type: "even", label: "EVEN", fill: CASINO_THEME.feltGreen },
      { type: "red", label: "RED", fill: 0xb91c1c },
      { type: "black", label: "BLK", fill: 0x111827 },
      { type: "odd", label: "ODD", fill: CASINO_THEME.feltGreen },
      { type: "high", label: "19-36", fill: CASINO_THEME.feltGreen },
    ];
    outside.forEach((o, idx) => {
      addCell(
        originX + (1 + idx * 2) * cellW,
        originY + 4 * cellH,
        cellW * 2,
        cellH,
        { key: o.type, type: o.type, label: o.label },
        o.fill,
        false,
      );
    });
  };

  const layout = (w: number, h: number) => {
    width = w;
    height = h;
    const stacked = w < 600;
    if (stacked) {
      wheelRadius = Math.max(54, Math.min(76, Math.floor(h * 0.175), Math.floor(w * 0.24)));
      wheelRoot.position.set(Math.floor(w / 2), 38 + wheelRadius + 10);
      glow.position.set(w / 2, h * 0.45);
      statusText.position.set(w / 2, 18);
      hubText.style.fontSize = Math.max(14, Math.round(wheelRadius * 0.24));
    } else {
      wheelRadius = Math.max(84, Math.min(126, Math.floor(w * 0.16), Math.floor((h - 90) * 0.38)));
      wheelRoot.position.set(wheelRadius + 30, Math.floor(h / 2) + 14);
      glow.position.set(w * 0.55, h * 0.52);
      statusText.position.set(w * 0.62, 26);
      hubText.style.fontSize = 22;
    }
    clampStatusText();

    renderWheel();
    renderTable();
    renderHistory();
  };

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: CASINO_THEME.bgCanvas,
    signal: options.signal,
    onResize: layout,
  });

  stage.root.addChild(root);
  layout(stage.width, stage.height);

  return {
    setPlacedBets(bets: readonly RouletteBet[]): void {
      placedBets = bets;
      renderTable();
    },

    async spin(outcome: RouletteOutcome): Promise<void> {
      spinning = true;
      winningPocket = null;
      renderTable();
      stage.sound.bet();

      hubText.text = "...";
      hubText.style.fill = CASINO_THEME.goldBright;
      statusText.text = "NO MORE BETS  •  WHEEL SPINNING";
      statusText.style.fill = CASINO_THEME.goldBright;
      clampStatusText();

      const startWheelRot = wheelRotation;
      const endWheelRot = startWheelRot + 3 * TWO_PI + Math.random() * TWO_PI;

      // Exact final world angle of winning pocket center
      const pocketLocalMid = (outcome.wheelIndex + 0.5) * SLICE_ANGLE - Math.PI / 2;
      const finalPocketWorldAngle = pocketLocalMid + endWheelRot;

      // Ball spins counter-clockwise (decreasing angle) 6 full turns before landing in pocket
      const startBallAngle = ballAngle;
      const normDelta =
        ((((finalPocketWorldAngle - startBallAngle) % TWO_PI) + TWO_PI) % TWO_PI) - TWO_PI;
      const endBallAngle = startBallAngle - 6 * TWO_PI + normDelta;

      let lastTickStep = 0;

      await stage.tweens.animate({
        durationMs: 3400,
        easing: Easing.easeOutQuint,
        onUpdate: (p) => {
          wheelRotation = startWheelRot + (endWheelRot - startWheelRot) * p;
          wheelRotor.rotation = wheelRotation;

          ballAngle = startBallAngle + (endBallAngle - startBallAngle) * p;
          // Drop ball inward from rim track (0.94) to pocket groove (0.71) after 62% of spin
          ballRadiusRatio = p < 0.62 ? 0.94 : 0.94 - ((p - 0.62) / 0.38) * 0.23;
          updateBallGraphic();

          const relative = Math.floor(Math.abs(ballAngle - wheelRotation) / SLICE_ANGLE);
          if (relative !== lastTickStep && p < 0.96) {
            lastTickStep = relative;
            stage.sound.tick(0.85 + (1 - p) * 0.45);
          }
        },
      });

      spinning = false;
      winningPocket = outcome.pocket;
      hubText.text = `${outcome.pocket}`;
      hubText.style.fill =
        outcome.color === "green"
          ? CASINO_THEME.emeraldBright
          : outcome.color === "red"
            ? CASINO_THEME.rubyBright
            : 0xf8fafc;

      history.unshift(outcome.pocket);
      if (history.length > 10) history.pop();
      renderHistory();
      renderTable();

      if (outcome.won) {
        statusText.text = `${outcome.pocket} ${outcome.color.toUpperCase()}  •  WON ${formatMoney(outcome.totalPayout)}!`;
        statusText.style.fill = CASINO_THEME.emeraldBright;
        clampStatusText();
        if (outcome.totalPayout >= outcome.totalWager * 5) {
          stage.sound.bigWin();
          stage.particles.coinShower(width, height, 38);
        } else {
          stage.sound.win();
          stage.particles.burst({
            x: wheelRoot.x,
            y: wheelRoot.y,
            count: 26,
            shape: "diamond",
            colors: [CASINO_THEME.goldBright, CASINO_THEME.emeraldBright, 0xffffff],
          });
        }
      } else {
        statusText.text = `${outcome.pocket} ${outcome.color.toUpperCase()}  •  HOUSE WINS`;
        statusText.style.fill = CASINO_THEME.rubyBright;
        clampStatusText();
        stage.sound.lose();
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

import { type Container, Graphics, Text, TextStyle } from "pixi.js";
import type { PublicImpostorState } from "./logic.js";
import {
  EMERGENCY_BUTTON_POS,
  MAP_HEIGHT,
  MAP_WIDTH,
  SECURITY_CAMERAS,
  SHIP_CORRIDORS,
  SHIP_ROOMS,
  SHIP_VENTS,
  TASK_STATIONS,
  UTILITY_CONSOLES,
} from "./map.js";

/** Draws a 2.5D shaded 3D box (ground shadow + vertical front face + lit top face + bevel rim) */
function draw3DBox(
  g: Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  depth: number,
  topColor: number,
  frontColor: number,
  rimColor: number,
  radius = 6,
): void {
  // Soft drop shadow on floor
  g.roundRect(x + 4, y + depth + 5, w, h, radius).fill({ color: 0x000000, alpha: 0.38 });
  // Vertical front 3D face
  g.roundRect(x, y + depth, w, h, radius)
    .fill(frontColor)
    .stroke({ color: 0x090d16, width: 2 });
  // Lit top face
  g.roundRect(x, y, w, h, radius).fill(topColor).stroke({ color: rimColor, width: 1.8 });
  // Specular top bevel highlight
  g.roundRect(x + 3, y + 2, w - 6, Math.min(6, h * 0.28), 3).fill({ color: 0xffffff, alpha: 0.14 });
}

/** Draws a 3D multi-tier metal shelf stocked with colorful crates, jars, or gear */
function draw3DShelf(
  g: Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  itemColors: readonly number[],
): void {
  // Ground shadow
  g.roundRect(x + 4, y + h + 4, w, 12, 4).fill({ color: 0x000000, alpha: 0.4 });
  // Back frame
  g.roundRect(x, y, w, h + 10, 5)
    .fill(0x1e293b)
    .stroke({ color: 0x475569, width: 2 });
  // Top metallic roof of shelf
  g.roundRect(x - 2, y - 6, w + 4, 10, 3)
    .fill(0x64748b)
    .stroke({ color: 0x0f172a, width: 1.8 });

  // 2 Shelf tiers with 3D items sitting on them!
  const tiers = 2;
  const tierH = h / tiers;
  for (let t = 0; t < tiers; t++) {
    const ty = y + 6 + t * tierH;
    // Shelf plank front edge
    g.rect(x + 2, ty + tierH - 6, w - 4, 5).fill(0x475569);
    g.rect(x + 2, ty + tierH - 7, w - 4, 2).fill(0x94a3b8);

    // Stocked 3D boxes/bottles/binders on this tier
    const itemCount = Math.max(3, Math.floor((w - 14) / 18));
    const slotW = (w - 12) / itemCount;
    for (let i = 0; i < itemCount; i++) {
      const col = itemColors[(t * itemCount + i) % itemColors.length]!;
      const iw = Math.max(9, slotW - 5);
      const ih = Math.max(8, tierH - 12 - ((i + t) % 3) * 2);
      const ix = x + 6 + i * slotW;
      const iy = ty + tierH - 7 - ih;
      g.roundRect(ix, iy, iw, ih, 2).fill(col).stroke({ color: 0x090d16, width: 1.2 });
      g.rect(ix + 1.5, iy + 1.5, iw - 3, 2.5).fill({ color: 0xffffff, alpha: 0.25 });
    }
  }

  // Front vertical steel uprights
  g.rect(x, y, 4, h + 10).fill(0x94a3b8);
  g.rect(x + w - 4, y, 4, h + 10).fill(0x94a3b8);
}

/** Draws a cute 3D-shaded travel suitcase / crew luggage bag */
function draw3DLuggage(
  g: Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  bodyColor: number,
  strapColor: number,
): void {
  g.roundRect(x + 3, y + 10, w, h, 5).fill({ color: 0x000000, alpha: 0.35 });
  // Handle on top
  g.roundRect(x + w * 0.34, y - 5, w * 0.32, 7, 2).stroke({ color: 0xcbd5e1, width: 2.2 });
  // Front 3D thickness
  g.roundRect(x, y + 7, w, h, 5)
    .fill(0x0f172a)
    .stroke({ color: 0x090d16, width: 1.8 });
  // Main luggage shell
  g.roundRect(x, y, w, h, 5).fill(bodyColor).stroke({ color: 0x090d16, width: 1.8 });
  // Straps & brass clasps
  g.rect(x + w * 0.22, y + 1, 4, h - 2).fill(strapColor);
  g.rect(x + w * 0.72, y + 1, 4, h - 2).fill(strapColor);
  g.rect(x + 3, y + 2, w - 6, 3).fill({ color: 0xffffff, alpha: 0.2 });
}

/** Draws industrial yellow-black hazard floor stripes */
function drawHazardBorder(
  g: Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  alpha = 0.45,
): void {
  g.roundRect(x, y, w, h, 8)
    .fill({ color: 0x0f172a, alpha: alpha * 0.55 })
    .stroke({ color: 0xfacc15, width: 2.5, alpha });
  for (let sx = x + 10; sx < x + w - 10; sx += 18) {
    g.moveTo(sx, y + 2)
      .lineTo(sx + 8, y + 9)
      .stroke({ color: 0xfacc15, width: 3.5, alpha: alpha * 0.85 });
    g.moveTo(sx, y + h - 9)
      .lineTo(sx + 8, y + h - 2)
      .stroke({ color: 0xfacc15, width: 3.5, alpha: alpha * 0.85 });
  }
}

/** Draws a towering 3D glass Reactor Containment Cylinder */
function draw3DReactorChamber(g: Graphics, cx: number, cy: number): void {
  // Floor glow shadow
  g.ellipse(cx, cy + 44, 54, 24).fill({ color: 0x7c3aed, alpha: 0.25 });
  g.ellipse(cx, cy + 40, 44, 18).fill({ color: 0x000000, alpha: 0.45 });
  // Heavy octagonal steel base pedestal
  g.ellipse(cx, cy + 34, 42, 17)
    .fill(0x1e293b)
    .stroke({ color: 0x64748b, width: 2.5 });
  g.ellipse(cx, cy + 26, 38, 15)
    .fill(0x334155)
    .stroke({ color: 0x94a3b8, width: 2 });
  // Tall curved containment glass body
  g.roundRect(cx - 32, cy - 38, 64, 64, 12)
    .fill({ color: 0x1e1b4b, alpha: 0.82 })
    .stroke({ color: 0x818cf8, width: 2.5 });
  // Inner glass cyan specular streaks
  g.roundRect(cx - 24, cy - 32, 9, 50, 4).fill({ color: 0xffffff, alpha: 0.16 });
  g.roundRect(cx + 16, cy - 28, 5, 42, 3).fill({ color: 0x38bdf8, alpha: 0.18 });
  // Metallic middle clamping collar
  g.rect(cx - 35, cy - 6, 70, 8)
    .fill(0x475569)
    .stroke({ color: 0x0f172a, width: 1.5 });
  // Heavy steel top cap with glowing purple dome
  g.ellipse(cx, cy - 38, 36, 14)
    .fill(0x334155)
    .stroke({ color: 0x94a3b8, width: 2.5 });
  g.ellipse(cx, cy - 41, 20, 8)
    .fill(0xa855f7)
    .stroke({ color: 0xe9d5ff, width: 1.6 });
}

/** Builds the entire 2.5D static Starship Vault world with 3D shelves, luggage, walls & props */
export function buildStarshipStaticMap(staticMapLayer: Container): void {
  // 1. Deep space starfield + cosmic nebulae + ringed Saturn planet outside Navigation window
  const space = new Graphics();
  space.circle(3160, 760, 320).fill({ color: 0x312e81, alpha: 0.26 });
  space.circle(320, 1780, 290).fill({ color: 0x164e63, alpha: 0.18 });
  space.circle(1650, -60, 270).fill({ color: 0x581c87, alpha: 0.16 });
  space.circle(2860, 260, 210).fill({ color: 0xbe123c, alpha: 0.1 });

  // Glowing ringed planet visible through Navigation's giant panoramic window
  space.circle(3250, 780, 132).fill({ color: 0x38bdf8, alpha: 0.25 });
  space.circle(3250, 780, 102).fill({ color: 0x0369a1, alpha: 0.65 });
  space.circle(3225, 755, 76).fill({ color: 0x38bdf8, alpha: 0.22 });
  space.ellipse(3250, 780, 205, 40).stroke({ color: 0x7dd3fc, width: 8, alpha: 0.5 });
  space.ellipse(3250, 780, 170, 31).stroke({ color: 0xfef08a, width: 3, alpha: 0.35 });

  // Drifting outer asteroids in space
  for (const [ax, ay, ar] of [
    [2950, 340, 18],
    [3140, 490, 13],
    [3190, 1060, 22],
    [2910, 1210, 14],
    [110, 420, 16],
    [680, 1780, 20],
  ] as const) {
    space.circle(ax, ay, ar).fill(0x475569).stroke({ color: 0x1e293b, width: 2 });
    space.circle(ax - ar * 0.28, ay - ar * 0.2, ar * 0.25).fill(0x334155);
  }

  let seed = 42069;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 420; i++) {
    const sx = -450 + rand() * (MAP_WIDTH + 900);
    const sy = -350 + rand() * (MAP_HEIGHT + 700);
    const sr = 0.8 + rand() * 2.3;
    space.circle(sx, sy, sr).fill({
      color: i % 11 === 0 ? 0xfef08a : i % 6 === 0 ? 0xbae6fd : 0xffffff,
      alpha: 0.28 + rand() * 0.65,
    });
  }
  staticMapLayer.addChild(space);

  // 2. Outer metallic Starship hull (beveled 2.5D thickness!)
  const hull = new Graphics();
  for (const c of SHIP_CORRIDORS) {
    hull
      .roundRect(c.x - 18, c.y - 18, c.w + 36, c.h + 40, 16)
      .fill(0x060b16)
      .stroke({ color: 0x334155, width: 3.5 });
    hull
      .roundRect(c.x - 14, c.y - 14, c.w + 28, c.h + 28, 13)
      .fill(0x111a2e)
      .stroke({ color: 0x64748b, width: 2.5 });
  }
  for (const r of SHIP_ROOMS) {
    hull
      .roundRect(r.rect.x - 18, r.rect.y - 22, r.rect.w + 36, r.rect.h + 46, 24)
      .fill(0x060b16)
      .stroke({ color: 0x334155, width: 4 });
    hull
      .roundRect(r.rect.x - 14, r.rect.y - 18, r.rect.w + 28, r.rect.h + 32, 20)
      .fill(0x131d33)
      .stroke({ color: 0x64748b, width: 3 });
  }
  staticMapLayer.addChild(hull);

  // 3. Corridor floors with brushed-steel seams & subtle glowing guide strips
  const floors = new Graphics();
  for (const c of SHIP_CORRIDORS) {
    floors.rect(c.x, c.y, c.w, c.h).fill(0x1a2436);
    if (c.w > c.h) {
      floors
        .moveTo(c.x + 10, c.y + c.h / 2)
        .lineTo(c.x + c.w - 10, c.y + c.h / 2)
        .stroke({ color: 0x38bdf8, width: 2, alpha: 0.16 });
      for (let gx = c.x + 48; gx < c.x + c.w - 20; gx += 64) {
        floors
          .moveTo(gx, c.y + 8)
          .lineTo(gx, c.y + c.h - 8)
          .stroke({ color: 0xffffff, width: 1, alpha: 0.05 });
      }
    } else {
      floors
        .moveTo(c.x + c.w / 2, c.y + 10)
        .lineTo(c.x + c.w / 2, c.y + c.h - 10)
        .stroke({ color: 0x38bdf8, width: 2, alpha: 0.16 });
      for (let gy = c.y + 48; gy < c.y + c.h - 20; gy += 64) {
        floors
          .moveTo(c.x + 8, gy)
          .lineTo(c.x + c.w - 8, gy)
          .stroke({ color: 0xffffff, width: 1, alpha: 0.05 });
      }
    }
  }

  // 4. Room floors + 2.5D raised north bulkhead walls with LED light bars & ambient shadows!
  for (const r of SHIP_ROOMS) {
    const { x, y, w, h } = r.rect;
    floors.roundRect(x, y, w, h, 14).fill(r.floorColor);

    // Subtle tile grid
    for (let gx = x + 64; gx < x + w - 10; gx += 64) {
      floors
        .moveTo(gx, y + 26)
        .lineTo(gx, y + h - 8)
        .stroke({ color: 0xffffff, width: 1, alpha: 0.045 });
    }
    for (let gy = y + 64; gy < y + h - 10; gy += 64) {
      floors
        .moveTo(x + 8, gy)
        .lineTo(x + w - 8, gy)
        .stroke({ color: 0xffffff, width: 1, alpha: 0.045 });
    }

    // 2.5D Raised North Wall Facade inside top of room (gives rich architectural depth!)
    floors.roundRect(x + 4, y + 2, w - 8, 22, 6).fill({ color: 0x0f172a, alpha: 0.72 });
    floors
      .moveTo(x + 12, y + 22)
      .lineTo(x + w - 12, y + 22)
      .stroke({ color: r.accentColor, width: 2.2, alpha: 0.5 });
    // Ambient floor occlusion shadow right beneath the north bulkhead wall
    floors.rect(x + 6, y + 24, w - 12, 12).fill({ color: 0x000000, alpha: 0.22 });

    // Glowing room trim border
    floors
      .roundRect(x + 6, y + 6, w - 12, h - 12, 10)
      .stroke({ color: r.accentColor, width: 1.6, alpha: 0.28 });
  }
  staticMapLayer.addChild(floors);

  // 5. Room floor watermarks
  for (const r of SHIP_ROOMS) {
    const lbl = new Text({
      text: r.name.toUpperCase(),
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 16,
        fontWeight: "900",
        letterSpacing: 3.5,
        fill: r.accentColor,
      }),
    });
    lbl.anchor.set(0.5);
    lbl.alpha = 0.22;
    lbl.position.set(r.rect.x + r.rect.w / 2, r.rect.y + r.rect.h - 28);
    staticMapLayer.addChild(lbl);
  }

  // 6. RICH 2.5D ROOM FURNITURE, 3D SHELVES, LUGGAGE & SHOWPIECE REACTORS!
  const props = new Graphics();

  // === CAFETERIA: 3D Emergency Table + 4 3D Dining Tables + 3D Vending Machines & Luggage ===
  props
    .ellipse(EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y + 12, 78, 66)
    .fill({ color: 0x000000, alpha: 0.42 });
  props
    .circle(EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y + 8, 74)
    .fill(0x1e293b)
    .stroke({ color: 0x0f172a, width: 3 });
  props
    .circle(EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y, 74)
    .fill(0x334155)
    .stroke({ color: 0x94a3b8, width: 4 });
  props
    .circle(EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y, 50)
    .fill(0x1e293b)
    .stroke({ color: 0x38bdf8, width: 2.2, alpha: 0.65 });
  draw3DBox(
    props,
    EMERGENCY_BUTTON_POS.x - 22,
    EMERGENCY_BUTTON_POS.y - 20,
    44,
    36,
    6,
    0x475569,
    0x1e293b,
    0x94a3b8,
    7,
  );
  props
    .circle(EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y - 2, 13)
    .fill(0xef4444)
    .stroke({ color: 0xfca5a5, width: 2.4 });

  // 4 3D Dining Tables with mugs & trays
  for (const dt of [
    { x: 1320, y: 235 },
    { x: 1720, y: 235 },
    { x: 1320, y: 455 },
    { x: 1690, y: 445 },
  ]) {
    props.ellipse(dt.x, dt.y + 9, 34, 29).fill({ color: 0x000000, alpha: 0.35 });
    props.circle(dt.x, dt.y + 6, 30).fill(0x1e293b);
    props.circle(dt.x, dt.y, 30).fill(0x3b4a62).stroke({ color: 0x94a3b8, width: 2.4 });
    props.roundRect(dt.x - 14, dt.y - 8, 16, 11, 2).fill(0x64748b); // food tray
    props.circle(dt.x + 11, dt.y + 4, 4.5).fill(0xfacc15); // drink cup
    for (const [ox, oy] of [
      [-40, 0],
      [40, 0],
      [0, -40],
      [0, 40],
    ] as const) {
      props.circle(dt.x + ox, dt.y + oy + 3, 8).fill({ color: 0x000000, alpha: 0.3 });
      props
        .circle(dt.x + ox, dt.y + oy, 8)
        .fill(0x475569)
        .stroke({ color: 0x94a3b8, width: 1.5 });
    }
  }
  // Cafeteria North Wall 3D Vending Shelves + Crew Luggage Bench!
  draw3DShelf(props, 1385, 118, 110, 34, [0xef4444, 0x38bdf8, 0xfacc15, 0x4ade80, 0xf472b6]);
  draw3DShelf(props, 1545, 118, 110, 34, [0x38bdf8, 0xf97316, 0xa855f7, 0x34d399]);
  draw3DLuggage(props, 1226, 485, 36, 22, 0x0284c7, 0xfacc15);
  draw3DLuggage(props, 1268, 492, 28, 18, 0xe11d48, 0xf8fafc);

  // === REACTOR (SHOWPIECE TWIN-CORE 3D CONTAINMENT CHAMBERS + PIPES + HAZARD STRIPES!) ===
  drawHazardBorder(props, 116, 775, 250, 415, 0.55);
  // Wall Coolant Pipes feeding the Twin Reactors
  props.roundRect(118, 760, 240, 12, 4).fill(0x475569).stroke({ color: 0x94a3b8, width: 1.6 });
  props.roundRect(118, 1182, 240, 12, 4).fill(0x475569).stroke({ color: 0x94a3b8, width: 1.6 });
  // Twin Towering 3D Containment Cylinders (North & South!)
  draw3DReactorChamber(props, 255, 868);
  draw3DReactorChamber(props, 255, 1085);
  // Central Quantum Energy Bridge Conduit connecting the twin reactors
  draw3DBox(props, 232, 945, 46, 70, 8, 0x312e81, 0x1e1b4b, 0xa855f7, 8);
  // Reactor Tool & Fuel Rod 3D Shelf
  draw3DShelf(props, 112, 946, 76, 44, [0xa855f7, 0x38bdf8, 0xfacc15, 0x4ade80]);

  // === UPPER ENGINE & LOWER ENGINE (MASSIVE 3D THRUSTER TURBINES + 3D TOOL SHELVES!) ===
  for (const ey of [320, 1540] as const) {
    const isUpper = ey === 320;
    const roomTop = isUpper ? 160 : 1380;
    drawHazardBorder(props, 370, ey - 72, 160, 144, 0.45);
    // 3D Turbine Housing Base
    props.ellipse(450, ey + 14, 66, 56).fill({ color: 0x000000, alpha: 0.45 });
    props
      .circle(450, ey + 8, 60)
      .fill(0x1e293b)
      .stroke({ color: 0x0f172a, width: 3 });
    props.circle(450, ey, 60).fill(0x334155).stroke({ color: 0xf59e0b, width: 3.5 });
    props.circle(450, ey, 40).fill(0x0f172a).stroke({ color: 0x38bdf8, width: 2.5 });
    // Horizontal exhaust cooling fins
    for (const fy of [-30, -10, 10, 30]) {
      props.roundRect(384, ey + fy - 3, 18, 6, 2).fill(0x94a3b8);
      props.roundRect(498, ey + fy - 3, 18, 6, 2).fill(0x94a3b8);
    }
    // 3D Spare-Parts Shelf & Fuel Luggage along north wall
    draw3DShelf(props, 395, roomTop + 26, 115, 32, [0xf59e0b, 0xef4444, 0x38bdf8, 0x94a3b8]);
    draw3DLuggage(props, 540, roomTop + 34, 34, 22, 0xd97706, 0xfef08a);
  }

  // === STORAGE (WAREHOUSE WITH 3D SHELVES, STACKED CRATES & CREW LUGGAGE!) ===
  drawHazardBorder(props, 1285, 1255, 410, 390, 0.32);
  // Towering 3D Warehouse Shelves!
  draw3DShelf(props, 1295, 1264, 130, 44, [0xf97316, 0x38bdf8, 0xfacc15, 0x4ade80, 0xef4444]);
  draw3DShelf(props, 1295, 1355, 118, 44, [0xa855f7, 0xfb923c, 0x22d3ee, 0xe11d48]);
  // Stacked 3D Titanium & Wooden Cargo Crates!
  draw3DBox(props, 1555, 1520, 86, 54, 14, 0x9a3412, 0x5c1d0c, 0xfb923c, 6);
  draw3DBox(props, 1572, 1492, 54, 36, 10, 0xb45309, 0x78350f, 0xfde047, 5);
  draw3DBox(props, 1410, 1545, 70, 48, 12, 0x334155, 0x1e293b, 0x38bdf8, 6);
  // Colorful 3D Crew Luggage & Flight Cases!
  draw3DLuggage(props, 1615, 1365, 40, 25, 0x0ea5e9, 0xfef08a);
  draw3DLuggage(props, 1625, 1405, 36, 22, 0xec4899, 0xffffff);
  draw3DLuggage(props, 1575, 1390, 34, 22, 0x10b981, 0x064e3b);

  // === MEDBAY (3D BIOMETRIC SCANNER, 3D BEDS & 3D MEDICINE VIAL SHELF!) ===
  // Raised 3D Scanner Platform
  props.ellipse(910, 686, 46, 36).fill({ color: 0x000000, alpha: 0.4 });
  props.circle(910, 680, 42).fill(0x164e63).stroke({ color: 0x0e7490, width: 2.5 });
  props
    .circle(910, 675, 42)
    .fill({ color: 0x06b6d4, alpha: 0.28 })
    .stroke({ color: 0x22d3ee, width: 3 });
  // 2 3D Medical Examination Beds with white pillows
  for (const by of [536, 594] as const) {
    draw3DBox(props, 800, by, 68, 34, 9, 0x0e7490, 0x1e293b, 0x67e8f9, 6);
    props.roundRect(805, by + 4, 16, 26, 4).fill(0xf8fafc); // pillow
  }
  // 3D Glass Medicine Shelf stocked with glowing potions/samples
  draw3DShelf(props, 890, 526, 84, 34, [0x22d3ee, 0x4ade80, 0xf472b6, 0xfacc15, 0x38bdf8]);
  // 3D Vitals Console Desk
  draw3DBox(props, 995, 536, 68, 46, 10, 0x0f172a, 0x020617, 0x34d399, 7);

  // === ELECTRICAL (3D TRANSFORMERS, BATTERY SHELF & COLORED POWER CABLES!) ===
  drawHazardBorder(props, 880, 1165, 135, 104, 0.5);
  // Floor power cables snaking out from breaker bank
  props.moveTo(915, 1255).lineTo(915, 1350).stroke({ color: 0xef4444, width: 5, alpha: 0.7 });
  props.moveTo(940, 1255).lineTo(940, 1350).stroke({ color: 0x38bdf8, width: 5, alpha: 0.7 });
  props.moveTo(965, 1255).lineTo(965, 1350).stroke({ color: 0xfacc15, width: 5, alpha: 0.7 });
  // 3D High-Voltage Transformer Bank
  draw3DBox(props, 895, 1178, 106, 68, 14, 0x334155, 0x1e293b, 0xfacc15, 8);
  // 3D Multi-Tier Battery & Fuse Shelf along north wall
  draw3DShelf(props, 890, 1086, 118, 34, [0xfacc15, 0xef4444, 0x22c55e, 0x38bdf8]);

  // === SECURITY (3D 4-SCREEN CCTV DESK + SERVER RACK + LOCKER SHELF!) ===
  draw3DBox(props, 628, 822, 102, 50, 11, 0x1e293b, 0x0f172a, 0x38bdf8, 8);
  for (let i = 0; i < 4; i++) {
    props.rect(637 + i * 22, 830, 18, 16).fill({ color: 0x22d3ee, alpha: 0.65 });
  }
  draw3DShelf(props, 540, 816, 72, 34, [0x38bdf8, 0x94a3b8, 0xfacc15, 0xef4444]);
  draw3DLuggage(props, 680, 1025, 36, 22, 0x334155, 0x38bdf8);

  // === ADMIN (3D HOLOGRAPHIC RADAR TABLE + BOOKSHELF & CREW LUGGAGE!) ===
  draw3DBox(props, 1775, 950, 144, 78, 13, 0x064e3b, 0x022c22, 0x34d399, 12);
  props
    .roundRect(1790, 962, 114, 52, 8)
    .fill({ color: 0x10b981, alpha: 0.3 })
    .stroke({ color: 0x6ee7b7, width: 1.8 });
  // 3D Admin Bookshelf & Archive Cabinets
  draw3DShelf(props, 1710, 868, 110, 36, [0x34d399, 0xfacc15, 0x38bdf8, 0xf472b6, 0x94a3b8]);
  draw3DLuggage(props, 1860, 1072, 38, 22, 0x059669, 0xfde047);

  // === WEAPONS (3D LASER TURRET + 3D MISSILE & AMMO SHELF!) ===
  props.ellipse(2265, 300, 48, 40).fill({ color: 0x000000, alpha: 0.38 });
  props
    .circle(2265, 290, 46)
    .fill({ color: 0xf43f5e, alpha: 0.16 })
    .stroke({ color: 0xf43f5e, width: 2.8, alpha: 0.65 });
  draw3DBox(props, 2238, 265, 54, 48, 10, 0x334155, 0x1e293b, 0xfb7185, 10);
  props.roundRect(2292, 275, 42, 9, 3).fill(0x94a3b8).stroke({ color: 0x0f172a, width: 1.5 });
  props.roundRect(2292, 296, 42, 9, 3).fill(0x94a3b8).stroke({ color: 0x0f172a, width: 1.5 });
  draw3DShelf(props, 2065, 250, 92, 42, [0xef4444, 0xf59e0b, 0xef4444, 0x64748b]);

  // === O2 (3D BOTANICAL GLASS TERRARIUM + 3D OXYGEN TANK SHELF!) ===
  draw3DBox(props, 2135, 622, 118, 76, 12, 0x14532d, 0x052e16, 0x4ade80, 14);
  props.circle(2170, 662, 20).fill(0x22c55e);
  props.circle(2218, 656, 24).fill(0x16a34a);
  props.circle(2196, 672, 17).fill(0x4ade80);
  draw3DShelf(props, 2060, 745, 84, 38, [0x4ade80, 0x22d3ee, 0x4ade80, 0x38bdf8]);

  // === NAVIGATION (GIANT PANORAMIC WINDOW + 3D CAPTAIN HELM + FLIGHT LUGGAGE!) ===
  props
    .roundRect(3022, 595, 22, 410, 8)
    .fill({ color: 0x38bdf8, alpha: 0.45 })
    .stroke({ color: 0xbae6fd, width: 2.5 });
  draw3DBox(props, 2835, 746, 66, 98, 12, 0x1e293b, 0x0f172a, 0x818cf8, 10);
  props.roundRect(2848, 760, 40, 22, 4).fill({ color: 0x38bdf8, alpha: 0.55 });
  props.roundRect(2848, 792, 40, 22, 4).fill({ color: 0x818cf8, alpha: 0.55 });
  draw3DShelf(props, 2765, 588, 110, 34, [0x818cf8, 0x38bdf8, 0xfacc15, 0x4ade80]);
  draw3DLuggage(props, 2705, 955, 42, 25, 0x4f46e5, 0xfde047);
  draw3DLuggage(props, 2755, 962, 32, 20, 0x0ea5e9, 0xffffff);

  // === SHIELDS (3D HEXAGONAL SHIELD CORE + 3D CAPACITOR SHELF!) ===
  draw3DBox(props, 2308, 1360, 134, 146, 12, 0x292524, 0x1c1917, 0xfbbf24, 16);
  for (const [hx, hy] of [
    [2350, 1396],
    [2400, 1396],
    [2375, 1438],
    [2425, 1438],
    [2325, 1438],
    [2350, 1480],
    [2400, 1480],
  ] as const) {
    props
      .circle(hx, hy, 16)
      .fill({ color: 0xf59e0b, alpha: 0.35 })
      .stroke({ color: 0xfde047, width: 2.2 });
  }
  draw3DShelf(props, 2225, 1308, 86, 36, [0xfbbf24, 0xf59e0b, 0x38bdf8, 0xfde047]);

  // === COMMS (3D TELEMETRY DECK + SERVER SHELVES + LUGGAGE!) ===
  draw3DBox(props, 1780, 1625, 198, 60, 12, 0x1e293b, 0x0f172a, 0x60a5fa, 10);
  props.roundRect(1796, 1638, 66, 30, 4).fill(0x020617);
  props.roundRect(1874, 1638, 66, 30, 4).fill(0x020617);
  draw3DShelf(props, 1718, 1590, 52, 42, [0x38bdf8, 0x34d399, 0x818cf8, 0xfacc15]);
  draw3DLuggage(props, 1995, 1595, 36, 22, 0x2563eb, 0xfacc15);

  staticMapLayer.addChild(props);

  // 7. Vents (11 vents across 3 networks)
  const ventsG = new Graphics();
  for (const v of SHIP_VENTS) {
    ventsG
      .roundRect(v.x - 24, v.y - 16, 48, 32, 6)
      .fill(0x334155)
      .stroke({ color: 0x94a3b8, width: 2.2 });
    for (let s = -14; s <= 14; s += 7) {
      ventsG.rect(v.x + s - 1.8, v.y - 10, 3.6, 20).fill(0x0f172a);
    }
  }
  staticMapLayer.addChild(ventsG);

  // 8. 3D-Shaded Task Consoles (21 consoles)
  const consolesG = new Graphics();
  for (const t of TASK_STATIONS) {
    draw3DBox(consolesG, t.x - 18, t.y - 15, 36, 26, 6, 0x334155, 0x0f172a, 0x64748b, 6);
    consolesG.roundRect(t.x - 12, t.y - 10, 24, 12, 2.5).fill({ color: 0x38bdf8, alpha: 0.85 });
  }
  staticMapLayer.addChild(consolesG);

  // 9. Utility Station Labels (CAMS / ADMIN RADAR / VITALS)
  for (const u of UTILITY_CONSOLES) {
    const tag = new Text({
      text: u.id === "cams" ? "📹 CAMS" : u.id === "admin_map" ? "🗺️ RADAR" : "💓 VITALS",
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 9.5,
        fontWeight: "900",
        fill: u.id === "cams" ? 0x38bdf8 : u.id === "admin_map" ? 0x34d399 : 0x4ade80,
        stroke: { color: 0x020617, width: 2.8 },
      }),
    });
    tag.anchor.set(0.5);
    tag.position.set(u.x, u.y - 34);
    staticMapLayer.addChild(tag);
  }
}

/** Renders live 60fps animated Starship effects (Twin-Core Reactor lightning, Engines, ECG, Comms Waves, O2 bubbles, Cams!) */
export function renderAnimatedStarshipProps(
  g: Graphics,
  state: PublicImpostorState,
  t: number,
): void {
  g.clear();

  // 1. SHOWPIECE TWIN-CORE REACTOR: Pulsing plasma cores + orbiting electrons + crackling energy bridge!
  const isMeltdown = state.sabotage?.kind === "reactor";
  const coreCol = isMeltdown ? 0xef4444 : 0xa855f7;
  const arcCol = isMeltdown ? 0xfca5a5 : 0x67e8f9;

  for (const ry of [868, 1085] as const) {
    const pulse = 15 + Math.sin(t * (isMeltdown ? 12 : 4.5) + ry) * 4;
    // Glowing core inside the glass cylinder
    g.circle(255, ry - 6, pulse + 6).fill({ color: coreCol, alpha: 0.28 });
    g.circle(255, ry - 6, pulse).fill({ color: coreCol, alpha: 0.85 });
    g.circle(255, ry - 6, pulse * 0.45).fill({ color: 0xffffff, alpha: 0.7 });

    // Orbiting containment plasma particles
    for (let i = 0; i < 3; i++) {
      const a = t * (isMeltdown ? 4.5 : 2.1) * (ry === 868 ? 1 : -1) + (i * Math.PI * 2) / 3;
      g.circle(255 + Math.cos(a) * 24, ry - 6 + Math.sin(a) * 10, 3.8).fill({
        color: arcCol,
        alpha: 0.92,
      });
    }
  }

  // Crackling plasma lightning beam arcing between the Twin Reactors!
  const jag1 = Math.sin(t * 28) * 11;
  const jag2 = Math.cos(t * 33) * 11;
  g.poly([255, 902, 255 + jag1, 955, 255 + jag2, 1005, 255, 1048]).stroke({
    color: arcCol,
    width: isMeltdown ? 4.5 : 3,
    alpha: 0.88,
  });
  g.poly([255, 902, 255 + jag1, 955, 255 + jag2, 1005, 255, 1048]).stroke({
    color: 0xffffff,
    width: 1.4,
    alpha: 0.85,
  });

  // 2. Upper & Lower Engine spinning fusion turbines
  for (const ey of [320, 1540] as const) {
    const ePulse = 15 + Math.sin(t * 5.2 + ey) * 3.5;
    g.circle(450, ey, ePulse + 6).fill({ color: 0x38bdf8, alpha: 0.22 });
    g.circle(450, ey, ePulse).fill({ color: 0x38bdf8, alpha: 0.82 });
    for (let b = 0; b < 3; b++) {
      const ang = t * 2.8 * (ey === 320 ? 1 : -1) + (b * Math.PI * 2) / 3;
      g.moveTo(450 + Math.cos(ang) * 32, ey + Math.sin(ang) * 32)
        .lineTo(450 - Math.cos(ang) * 32, ey - Math.sin(ang) * 32)
        .stroke({ color: 0xfbbf24, width: 3.2, alpha: 0.72 });
    }
  }

  // 3. MedBay holographic scanner rising rings + Live green Vitals ECG line
  const medR = 14 + ((t * 24) % 28);
  g.circle(910, 675, medR).stroke({
    color: 0x67e8f9,
    width: 2.2,
    alpha: Math.max(0.08, 1 - (medR - 14) / 28),
  });
  // Animated ECG pulse on MedBay Vitals console
  const beat = Math.sin(t * 6) > 0.7 ? -8 : 0;
  g.poly([
    1004,
    558,
    1020,
    558,
    1026,
    558 + beat,
    1032,
    558 - beat * 0.6,
    1040,
    558,
    1054,
    558,
  ]).stroke({ color: 0x4ade80, width: 2, alpha: 0.9 });

  // 4. O2 Botanical Rising Oxygen Bubbles
  for (let i = 0; i < 4; i++) {
    const phase = (t * 0.7 + i * 0.25) % 1;
    const bx = 2162 + i * 22 + Math.sin(t * 2 + i) * 5;
    const by = 682 - phase * 48;
    g.circle(bx, by, 3.2).stroke({ color: 0x86efac, width: 1.5, alpha: (1 - phase) * 0.85 });
  }

  // 5. Comms Live Dancing Audio Waveform Bars!
  for (let i = 0; i < 6; i++) {
    const bh = 5 + Math.abs(Math.sin(t * 6.5 + i * 1.1)) * 16;
    g.rect(1804 + i * 9, 1662 - bh, 5, bh).fill(0x38bdf8);
    const bh2 = 5 + Math.abs(Math.cos(t * 5.2 + i * 0.9)) * 16;
    g.rect(1882 + i * 9, 1662 - bh2, 5, bh2).fill(0x34d399);
  }

  // 6. Shields pulsing golden core halo
  const shPulse = 0.22 + 0.18 * Math.sin(t * 4);
  g.circle(2375, 1438, 30).fill({ color: 0xfbbf24, alpha: shPulse });

  // 7. Electrical flickering arc sparks
  if (Math.sin(t * 17) > 0.58) {
    g.poly([922, 1205, 938, 1196, 948, 1214, 964, 1201, 976, 1211]).stroke({
      color: 0xfef08a,
      width: 2.5,
      alpha: 0.95,
    });
  }

  // 8. Admin holographic table scanning sweep line
  const sweepX = 1794 + ((t * 48) % 106);
  g.moveTo(sweepX, 965).lineTo(sweepX, 1012).stroke({ color: 0x6ee7b7, width: 2, alpha: 0.7 });

  // 9. Wall-Mounted Hallway Security CCTV Cameras — blink bright RED when anyone is watching Cams!
  for (const cam of SECURITY_CAMERAS) {
    const cx = cam.x;
    const cy = cam.y - 54;
    g.roundRect(cx - 10, cy - 6, 20, 12, 3)
      .fill(0x1e293b)
      .stroke({ color: 0x94a3b8, width: 1.5 });
    const blinkingRed = state.camsActive && Math.sin(t * 9) > -0.15;
    g.circle(cx + 5, cy, 3.2).fill(blinkingRed ? 0xef4444 : 0x22c55e);
    if (blinkingRed) {
      g.circle(cx + 5, cy, 10).fill({ color: 0xef4444, alpha: 0.28 });
    }
  }
}

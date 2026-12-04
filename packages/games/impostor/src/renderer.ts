import { PixiStage, SoundEngine } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  BEAN_COLOR_MAP,
  type BeanColorId,
  EMERGENCY_RANGE,
  KILL_RANGE,
  type PublicImpostorPlayer,
  type PublicImpostorState,
  REPORT_RANGE,
  TASK_RANGE,
  VENT_RANGE,
} from "./logic.js";
import {
  EMERGENCY_BUTTON_POS,
  MAP_HEIGHT,
  MAP_WIDTH,
  SABOTAGE_CONSOLES,
  SHIP_CORRIDORS,
  SHIP_ROOMS,
  SHIP_VENTS,
  TASK_STATIONS,
} from "./map.js";

export interface ImpostorRendererOptions {
  readonly container: HTMLElement;
  readonly onVentJump?: (targetVentId: string) => void;
  readonly onTaskClick?: (taskId: string) => void;
  readonly onSabotageFixClick?: () => void;
  readonly onEmergencyClick?: () => void;
  readonly signal?: AbortSignal;
}

export interface ImpostorRendererHandle {
  updateState(state: PublicImpostorState | null): void;
  setLocalVelocityHint(vx: number, vy: number): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

interface SmoothedEntity {
  x: number;
  y: number;
  facing: 1 | -1;
  walkPhase: number;
  container: Container;
  bodyGroup: Container;
  leftLeg: Graphics;
  rightLeg: Graphics;
  nameText: Text;
  roleGlow: Graphics;
  color: BeanColorId;
  alive: boolean;
  nameLabel: string;
  isRedName: boolean;
}

function createBeanSprite(
  colorId: BeanColorId,
  alive: boolean,
  username: string,
  isRedName: boolean,
): {
  container: Container;
  bodyGroup: Container;
  leftLeg: Graphics;
  rightLeg: Graphics;
  nameText: Text;
  roleGlow: Graphics;
} {
  const def = BEAN_COLOR_MAP.get(colorId) ?? BEAN_COLOR_MAP.get("red")!;
  const container = new Container();
  const bodyGroup = new Container();

  const roleGlow = new Graphics();
  container.addChild(roleGlow);

  // Soft ground shadow
  if (alive) {
    const shadow = new Graphics();
    shadow.ellipse(0, 22, 18, 7).fill({ color: 0x000000, alpha: 0.42 });
    container.addChild(shadow);
  }

  // Legs (animated while walking)
  const leftLeg = new Graphics();
  const rightLeg = new Graphics();
  if (alive) {
    leftLeg
      .roundRect(-12, 10, 10, 13, 4)
      .fill(def.shadeHex)
      .stroke({ color: 0x090d16, width: 2.5 });
    rightLeg.roundRect(2, 10, 10, 13, 4).fill(def.bodyHex).stroke({ color: 0x090d16, width: 2.5 });
    bodyGroup.addChild(leftLeg, rightLeg);
  }

  // Backpack
  const pack = new Graphics();
  pack.roundRect(-22, -10, 9, 20, 4).fill(def.shadeHex).stroke({ color: 0x090d16, width: 2.5 });
  bodyGroup.addChild(pack);

  // Bean torso
  const torso = new Graphics();
  if (alive) {
    torso.roundRect(-15, -22, 30, 36, 14).fill(def.bodyHex).stroke({ color: 0x090d16, width: 2.8 });
    // Bottom shading contour
    torso.roundRect(-13, 2, 26, 10, 6).fill({ color: def.shadeHex, alpha: 0.45 });
  } else {
    // Translucent floating Ghost bean with wavy tail
    torso
      .roundRect(-15, -22, 30, 32, 14)
      .fill({ color: def.bodyHex, alpha: 0.65 })
      .stroke({ color: 0xe2e8f0, width: 2, alpha: 0.7 });
    torso
      .poly([-14, 6, -8, 18, -2, 10, 4, 19, 10, 10, 14, 16, 14, 6])
      .fill({ color: def.bodyHex, alpha: 0.55 });
  }
  bodyGroup.addChild(torso);

  // Glossy cyan visor
  const visor = new Graphics();
  visor.roundRect(-2, -15, 19, 12, 6).fill(0x7dd3fc).stroke({ color: 0x090d16, width: 2.4 });
  visor.roundRect(1, -13, 12, 4, 3).fill({ color: 0xffffff, alpha: 0.72 });
  bodyGroup.addChild(visor);

  if (!alive) {
    bodyGroup.alpha = 0.56;
  }

  container.addChild(bodyGroup);

  const nameText = new Text({
    text: username.length > 13 ? `${username.slice(0, 12)}…` : username,
    style: new TextStyle({
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 11,
      fontWeight: "900",
      fill: isRedName ? 0xf87171 : 0xf8fafc,
      stroke: { color: 0x020617, width: 3.2 },
    }),
  });
  nameText.anchor.set(0.5);
  nameText.position.set(0, -34);
  container.addChild(nameText);

  return { container, bodyGroup, leftLeg, rightLeg, nameText, roleGlow };
}

function createDeadBodySprite(colorId: BeanColorId, victimName: string): Container {
  const def = BEAN_COLOR_MAP.get(colorId) ?? BEAN_COLOR_MAP.get("red")!;
  const c = new Container();
  const g = new Graphics();

  // Crimson splatter pool
  g.ellipse(0, 10, 26, 12).fill({ color: 0x991b1b, alpha: 0.72 });
  g.ellipse(8, 14, 14, 6).fill({ color: 0xdc2626, alpha: 0.6 });

  // Lower half bean body lying down
  g.roundRect(-16, -2, 32, 18, 9).fill(def.bodyHex).stroke({ color: 0x090d16, width: 2.5 });
  // Protruding cartoon bone
  g.rect(-3, -15, 6, 14).fill(0xf8fafc).stroke({ color: 0x090d16, width: 1.8 });
  g.circle(-4, -15, 4.5).fill(0xf8fafc).stroke({ color: 0x090d16, width: 1.6 });
  g.circle(4, -15, 4.5).fill(0xf8fafc).stroke({ color: 0x090d16, width: 1.6 });
  c.addChild(g);

  const lbl = new Text({
    text: `☠ ${victimName}`,
    style: new TextStyle({
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 10,
      fontWeight: "900",
      fill: 0xfca5a5,
      stroke: { color: 0x020617, width: 3 },
    }),
  });
  lbl.anchor.set(0.5);
  lbl.position.set(0, 28);
  c.addChild(lbl);

  return c;
}

export async function mountImpostorRenderer(
  options: ImpostorRendererOptions,
): Promise<ImpostorRendererHandle> {
  const sound = new SoundEngine();
  let stageRef: PixiStage | null = null;
  let latestState: PublicImpostorState | null = null;
  let localHintVx = 0;
  let localHintVy = 0;
  let camX: number = EMERGENCY_BUTTON_POS.x;
  let camY: number = EMERGENCY_BUTTON_POS.y;
  let elapsedSec = 0;

  let prevPhase = "";
  let prevCompletedCount = 0;
  let prevBodiesCount = 0;
  let prevSabotageKind: string | null = null;
  let prevInVentId: string | null = null;
  let prevWinner: string | null = null;

  const entities = new Map<string, SmoothedEntity>();
  const worldContainer = new Container();
  const staticMapLayer = new Container();
  const dynamicPropsLayer = new Container();
  const bodiesLayer = new Container();
  const playersLayer = new Container();
  const worldOverlayLayer = new Container();

  const hudLayer = new Container();
  const lightingGraphics = new Graphics();
  const alarmGraphics = new Graphics();
  const minimapContainer = new Container();
  const roomBannerText = new Text({
    text: "CAFETERIA",
    style: new TextStyle({
      fontFamily: "JetBrains Mono, ui-monospace, monospace",
      fontSize: 12,
      fontWeight: "900",
      letterSpacing: 1.6,
      fill: 0xe2e8f0,
      stroke: { color: 0x020617, width: 3.5 },
    }),
  });
  roomBannerText.anchor.set(0.5, 0);

  worldContainer.addChild(
    staticMapLayer,
    dynamicPropsLayer,
    bodiesLayer,
    playersLayer,
    worldOverlayLayer,
  );
  hudLayer.addChild(lightingGraphics, alarmGraphics, minimapContainer, roomBannerText);

  function buildStaticMap(): void {
    // 1. Deep space starfield
    const stars = new Graphics();
    let seed = 42069;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 220; i++) {
      const sx = -400 + rand() * (MAP_WIDTH + 800);
      const sy = -300 + rand() * (MAP_HEIGHT + 600);
      const sr = 0.8 + rand() * 2.1;
      stars
        .circle(sx, sy, sr)
        .fill({ color: i % 7 === 0 ? 0xbae6fd : 0xffffff, alpha: 0.3 + rand() * 0.6 });
    }
    staticMapLayer.addChild(stars);

    // 2. Outer metallic hull walls (expanded border behind every corridor & room)
    const hull = new Graphics();
    for (const c of SHIP_CORRIDORS) {
      hull
        .roundRect(c.x - 14, c.y - 14, c.w + 28, c.h + 28, 12)
        .fill(0x0f172a)
        .stroke({ color: 0x475569, width: 3 });
    }
    for (const r of SHIP_ROOMS) {
      hull
        .roundRect(r.rect.x - 14, r.rect.y - 14, r.rect.w + 28, r.rect.h + 28, 18)
        .fill(0x0f172a)
        .stroke({ color: 0x64748b, width: 3.5 });
    }
    staticMapLayer.addChild(hull);

    // 3. Corridor floors
    const floors = new Graphics();
    for (const c of SHIP_CORRIDORS) {
      floors.rect(c.x, c.y, c.w, c.h).fill(0x1e293b);
    }
    // 4. Room floors with unique colors + subtle floor grid
    for (const r of SHIP_ROOMS) {
      floors.roundRect(r.rect.x, r.rect.y, r.rect.w, r.rect.h, 12).fill(r.floorColor);
      floors
        .roundRect(r.rect.x + 6, r.rect.y + 6, r.rect.w - 12, r.rect.h - 12, 8)
        .stroke({ color: r.accentColor, width: 1.5, alpha: 0.25 });

      // Subtle tile grid inside each room
      for (let gx = r.rect.x + 60; gx < r.rect.x + r.rect.w - 10; gx += 60) {
        floors
          .moveTo(gx, r.rect.y + 8)
          .lineTo(gx, r.rect.y + r.rect.h - 8)
          .stroke({ color: 0xffffff, width: 1, alpha: 0.04 });
      }
      for (let gy = r.rect.y + 60; gy < r.rect.y + r.rect.h - 10; gy += 60) {
        floors
          .moveTo(r.rect.x + 8, gy)
          .lineTo(r.rect.x + r.rect.w - 8, gy)
          .stroke({ color: 0xffffff, width: 1, alpha: 0.04 });
      }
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
          letterSpacing: 3,
          fill: r.accentColor,
        }),
      });
      lbl.anchor.set(0.5);
      lbl.alpha = 0.24;
      lbl.position.set(
        r.rect.x + r.rect.w / 2,
        r.rect.y + r.rect.h / 2 + (r.id === "cafeteria" ? 130 : 0),
      );
      staticMapLayer.addChild(lbl);
    }

    // 6. Iconic Cafeteria Emergency Table + Red Button
    const cafeTable = new Graphics();
    cafeTable
      .circle(EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y, 68)
      .fill(0x334155)
      .stroke({ color: 0x94a3b8, width: 4 });
    cafeTable
      .circle(EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y, 46)
      .fill(0x1e293b)
      .stroke({ color: 0x38bdf8, width: 2, alpha: 0.5 });
    cafeTable
      .roundRect(EMERGENCY_BUTTON_POS.x - 18, EMERGENCY_BUTTON_POS.y - 16, 36, 32, 6)
      .fill(0x475569)
      .stroke({ color: 0xf8fafc, width: 1.5, alpha: 0.5 });
    cafeTable
      .circle(EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y, 12)
      .fill(0xef4444)
      .stroke({ color: 0xfca5a5, width: 2 });
    staticMapLayer.addChild(cafeTable);

    // MedBay Scanner Pad
    const medPad = new Graphics();
    medPad
      .circle(765, 565, 34)
      .fill({ color: 0x06b6d4, alpha: 0.2 })
      .stroke({ color: 0x22d3ee, width: 2.5 });
    medPad.circle(765, 565, 20).stroke({ color: 0x67e8f9, width: 1.5, alpha: 0.7 });
    staticMapLayer.addChild(medPad);

    // Reactor Core
    const reactor = new Graphics();
    reactor
      .circle(215, 720, 44)
      .fill({ color: 0x7c3aed, alpha: 0.25 })
      .stroke({ color: 0xc084fc, width: 3 });
    reactor.circle(215, 720, 22).fill({ color: 0xa855f7, alpha: 0.65 });
    staticMapLayer.addChild(reactor);

    // Admin Map Table
    const adminTbl = new Graphics();
    adminTbl
      .roundRect(1585, 720, 120, 64, 12)
      .fill(0x064e3b)
      .stroke({ color: 0x34d399, width: 2.5 });
    staticMapLayer.addChild(adminTbl);

    // 7. Vents
    const ventsG = new Graphics();
    for (const v of SHIP_VENTS) {
      ventsG
        .roundRect(v.x - 22, v.y - 15, 44, 30, 5)
        .fill(0x334155)
        .stroke({ color: 0x94a3b8, width: 2 });
      for (let s = -12; s <= 12; s += 8) {
        ventsG.rect(v.x + s - 2, v.y - 10, 4, 20).fill(0x0f172a);
      }
    }
    staticMapLayer.addChild(ventsG);

    // 8. Static Task Consoles
    const consolesG = new Graphics();
    for (const t of TASK_STATIONS) {
      consolesG
        .roundRect(t.x - 16, t.y - 13, 32, 26, 6)
        .fill(0x1e293b)
        .stroke({ color: 0x64748b, width: 2 });
      consolesG.roundRect(t.x - 10, t.y - 7, 20, 10, 2).fill({ color: 0x38bdf8, alpha: 0.7 });
    }
    staticMapLayer.addChild(consolesG);
  }

  function rebuildBodies(state: PublicImpostorState): void {
    for (const c of bodiesLayer.removeChildren()) c.destroy({ children: true });
    for (const b of state.bodies) {
      const sp = createDeadBodySprite(b.victimColor, b.victimName);
      sp.position.set(b.x, b.y);
      bodiesLayer.addChild(sp);
    }
  }

  function syncPlayers(state: PublicImpostorState): void {
    const presentIds = new Set<string>();
    for (const p of state.players) {
      presentIds.add(p.id);
      const isRedName = p.role === "impostor";
      const existing = entities.get(p.id);

      if (
        !existing ||
        existing.color !== p.color ||
        existing.alive !== p.alive ||
        existing.nameLabel !== p.username ||
        existing.isRedName !== isRedName
      ) {
        if (existing) {
          playersLayer.removeChild(existing.container);
          existing.container.destroy({ children: true });
        }
        const sprite = createBeanSprite(p.color, p.alive, p.username, isRedName);
        sprite.container.position.set(p.x, p.y);
        playersLayer.addChild(sprite.container);
        entities.set(p.id, {
          x: p.x,
          y: p.y,
          facing: p.facing,
          walkPhase: 0,
          ...sprite,
          color: p.color,
          alive: p.alive,
          nameLabel: p.username,
          isRedName,
        });
      }
    }

    for (const [id, ent] of entities.entries()) {
      if (!presentIds.has(id)) {
        playersLayer.removeChild(ent.container);
        ent.container.destroy({ children: true });
        entities.delete(id);
      }
    }
  }

  function renderDynamicOverlays(state: PublicImpostorState, me: PublicImpostorPlayer): void {
    for (const c of dynamicPropsLayer.removeChildren()) c.destroy({ children: true });
    for (const c of worldOverlayLayer.removeChildren()) c.destroy({ children: true });

    const pulse = 0.65 + 0.35 * Math.sin(elapsedSec * 5.5);

    // Highlight player's remaining assigned tasks with golden pulsing beacons!
    const remainingTasks = state.myAssignedTaskIds.filter(
      (id) => !state.myCompletedTaskIds.includes(id),
    );
    const beaconG = new Graphics();

    for (const tid of remainingTasks) {
      const st = TASK_STATIONS.find((t) => t.id === tid);
      if (!st) continue;
      const dist = Math.hypot(st.x - me.x, st.y - me.y);
      beaconG.circle(st.x, st.y, 24 + pulse * 5).stroke({
        color: 0xfacc15,
        width: dist <= TASK_RANGE ? 3.5 : 2,
        alpha: dist <= TASK_RANGE ? 0.95 : 0.65,
      });
      if (dist <= TASK_RANGE) {
        const hit = new Graphics();
        hit.circle(st.x, st.y, 32).fill({ color: 0xfacc15, alpha: 0.14 });
        hit.eventMode = "static";
        hit.cursor = "pointer";
        hit.on("pointertap", () => options.onTaskClick?.(st.id));
        worldOverlayLayer.addChild(hit);
      }
    }

    // Highlight Active Sabotage Fix Console in pulsing red!
    if (state.sabotage) {
      const consoleDef = SABOTAGE_CONSOLES.find((c) => c.id === state.sabotage!.kind);
      if (consoleDef) {
        beaconG
          .circle(consoleDef.x, consoleDef.y, 30 + pulse * 8)
          .stroke({ color: 0xef4444, width: 4, alpha: 0.95 });
        if (
          state.myAlive &&
          Math.hypot(consoleDef.x - me.x, consoleDef.y - me.y) <= TASK_RANGE + 20
        ) {
          const hit = new Graphics();
          hit.circle(consoleDef.x, consoleDef.y, 38).fill({ color: 0xef4444, alpha: 0.18 });
          hit.eventMode = "static";
          hit.cursor = "pointer";
          hit.on("pointertap", () => options.onSabotageFixClick?.());
          worldOverlayLayer.addChild(hit);
        }
      }
    }

    // Highlight Emergency Button when near in Cafeteria
    if (
      state.phase === "playing" &&
      state.myAlive &&
      !state.sabotage &&
      state.emergencyCooldownSec <= 0 &&
      state.myEmergenciesLeft > 0 &&
      Math.hypot(EMERGENCY_BUTTON_POS.x - me.x, EMERGENCY_BUTTON_POS.y - me.y) <= EMERGENCY_RANGE
    ) {
      beaconG
        .circle(EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y, 32 + pulse * 4)
        .stroke({ color: 0xf87171, width: 3, alpha: 0.9 });
      const hit = new Graphics();
      hit
        .circle(EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y, 36)
        .fill({ color: 0xffffff, alpha: 0.001 });
      hit.eventMode = "static";
      hit.cursor = "pointer";
      hit.on("pointertap", () => options.onEmergencyClick?.());
      worldOverlayLayer.addChild(hit);
    }

    // Directional Pointer Arrows around player pointing to nearest task or sabotage!
    if (state.phase === "playing") {
      if (state.sabotage) {
        const sc = SABOTAGE_CONSOLES.find((c) => c.id === state.sabotage!.kind);
        if (sc && Math.hypot(sc.x - me.x, sc.y - me.y) > 130) {
          const ang = Math.atan2(sc.y - me.y, sc.x - me.x);
          const ax = me.x + Math.cos(ang) * 58;
          const ay = me.y + Math.sin(ang) * 58;
          beaconG
            .poly([
              ax + Math.cos(ang) * 14,
              ay + Math.sin(ang) * 14,
              ax + Math.cos(ang + 2.4) * 10,
              ay + Math.sin(ang + 2.4) * 10,
              ax + Math.cos(ang - 2.4) * 10,
              ay + Math.sin(ang - 2.4) * 10,
            ])
            .fill({ color: 0xef4444, alpha: 0.92 });
        }
      } else if (remainingTasks.length > 0) {
        let nearest = TASK_STATIONS.find((t) => t.id === remainingTasks[0]);
        let bestD = Number.POSITIVE_INFINITY;
        for (const tid of remainingTasks) {
          const st = TASK_STATIONS.find((t) => t.id === tid);
          if (!st) continue;
          const d = Math.hypot(st.x - me.x, st.y - me.y);
          if (d < bestD) {
            bestD = d;
            nearest = st;
          }
        }
        if (nearest && bestD > 130) {
          const ang = Math.atan2(nearest.y - me.y, nearest.x - me.x);
          const ax = me.x + Math.cos(ang) * 54;
          const ay = me.y + Math.sin(ang) * 54;
          beaconG
            .poly([
              ax + Math.cos(ang) * 12,
              ay + Math.sin(ang) * 12,
              ax + Math.cos(ang + 2.4) * 9,
              ay + Math.sin(ang + 2.4) * 9,
              ax + Math.cos(ang - 2.4) * 9,
              ay + Math.sin(ang - 2.4) * 9,
            ])
            .fill({ color: 0xfacc15, alpha: 0.85 });
        }
      }
    }

    // Vent network jump arrows when player is inside a vent!
    if (state.myInVentId) {
      const curVent = SHIP_VENTS.find((v) => v.id === state.myInVentId);
      if (curVent) {
        for (const linkId of curVent.links) {
          const targetVent = SHIP_VENTS.find((v) => v.id === linkId);
          if (!targetVent) continue;
          const ang = Math.atan2(targetVent.y - curVent.y, targetVent.x - curVent.x);
          const bx = curVent.x + Math.cos(ang) * 74;
          const by = curVent.y + Math.sin(ang) * 74;

          const pill = new Container();
          pill.position.set(bx, by);
          const bg = new Graphics();
          bg.roundRect(-48, -14, 96, 28, 9).fill(0x0e7490).stroke({ color: 0x67e8f9, width: 2 });
          const roomLabel = SHIP_ROOMS.find((r) => r.id === targetVent.roomId)?.name ?? "Vent";
          const txt = new Text({
            text: `→ ${roomLabel}`,
            style: new TextStyle({
              fontFamily: "Inter, system-ui, sans-serif",
              fontSize: 10,
              fontWeight: "900",
              fill: 0xffffff,
            }),
          });
          txt.anchor.set(0.5);
          pill.addChild(bg, txt);
          pill.eventMode = "static";
          pill.cursor = "pointer";
          pill.on("pointertap", () => options.onVentJump?.(targetVent.id));
          worldOverlayLayer.addChild(pill);
        }
      }
    }

    // Highlight Kill target ring for Impostor / Sheriff
    if (
      state.phase === "playing" &&
      state.myAlive &&
      !state.myInVentId &&
      (state.myRole === "impostor" || state.myRole === "sheriff") &&
      state.myKillCooldownSec <= 0
    ) {
      let nearestTarget: PublicImpostorPlayer | null = null;
      let bestDist = KILL_RANGE;
      for (const p of state.players) {
        if (!p.alive || p.id === me.id || p.inVentId) continue;
        if (state.myRole === "impostor" && p.role === "impostor") continue;
        const d = Math.hypot(p.x - me.x, p.y - me.y);
        if (d <= bestDist) {
          bestDist = d;
          nearestTarget = p;
        }
      }
      if (nearestTarget) {
        const ent = entities.get(nearestTarget.id);
        if (ent) {
          beaconG
            .circle(ent.x, ent.y, 28 + pulse * 3)
            .stroke({ color: 0xef4444, width: 3, alpha: 0.9 });
        }
      }
    }

    // Highlight nearby Dead Body ring
    if (state.phase === "playing" && state.myAlive) {
      for (const b of state.bodies) {
        if (Math.hypot(b.x - me.x, b.y - me.y) <= REPORT_RANGE) {
          beaconG
            .circle(b.x, b.y, 32 + pulse * 5)
            .stroke({ color: 0xf97316, width: 3.5, alpha: 0.95 });
        }
      }
    }

    // Highlight nearby Vent for Impostor / Engineer
    if (
      state.phase === "playing" &&
      state.myAlive &&
      !state.myInVentId &&
      (state.myRole === "impostor" || state.myRole === "engineer")
    ) {
      const nv = SHIP_VENTS.find((v) => Math.hypot(v.x - me.x, v.y - me.y) <= VENT_RANGE);
      if (nv) {
        beaconG
          .roundRect(nv.x - 26, nv.y - 19, 52, 38, 7)
          .stroke({ color: 0x22d3ee, width: 3, alpha: 0.9 });
      }
    }

    dynamicPropsLayer.addChild(beaconG);
  }

  function renderLightingAndMinimap(
    state: PublicImpostorState,
    me: PublicImpostorPlayer,
    w: number,
    h: number,
  ): void {
    // 1. Dynamic Fog-of-War Darkness (dramatically tighter during Lights Sabotage!)
    lightingGraphics.clear();
    const isLightsOut =
      state.phase === "playing" &&
      state.sabotage?.kind === "lights" &&
      state.myAlive &&
      state.myRole !== "impostor";

    if (state.phase === "playing" && state.myAlive) {
      const visionR = isLightsOut
        ? Math.min(w, h) * 0.24
        : state.myRole === "impostor"
          ? Math.min(w, h) * 0.62
          : Math.min(w, h) * 0.46;
      const darkAlpha = isLightsOut ? 0.92 : 0.42;

      // Draw darkness frame with circular sight hole around screen center
      lightingGraphics
        .rect(0, 0, w, h)
        .fill({ color: 0x020617, alpha: darkAlpha })
        .circle(w / 2, h / 2, visionR)
        .cut();
      // Soft mid-ring gradient illusion
      lightingGraphics
        .circle(w / 2, h / 2, visionR)
        .stroke({ color: 0x020617, width: isLightsOut ? 34 : 26, alpha: isLightsOut ? 0.6 : 0.28 });
    }

    // 2. Reactor Meltdown pulsing red alarm screen border
    alarmGraphics.clear();
    if (state.phase === "playing" && state.sabotage?.kind === "reactor") {
      const pulse = 0.2 + 0.25 * (0.5 + 0.5 * Math.sin(elapsedSec * 7));
      alarmGraphics.rect(0, 0, w, h).stroke({ color: 0xef4444, width: 18, alpha: pulse });
    }

    // 3. Room Name Banner top-center
    const curRoom = SHIP_ROOMS.find(
      (r) =>
        me.x >= r.rect.x &&
        me.x <= r.rect.x + r.rect.w &&
        me.y >= r.rect.y &&
        me.y <= r.rect.y + r.rect.h,
    );
    roomBannerText.text = (curRoom?.name ?? "HALLWAY").toUpperCase();
    roomBannerText.position.set(w / 2, 10);

    // 4. Compact Corner Minimap (top-right)
    for (const c of minimapContainer.removeChildren()) c.destroy({ children: true });
    const compact = w < 640;
    const mmW = compact ? 116 : 168;
    const mmH = Math.round((mmW / MAP_WIDTH) * MAP_HEIGHT);
    const mmX = w - mmW - (compact ? 8 : 14);
    const mmY = compact ? 8 : 12;
    const sx = mmW / MAP_WIDTH;
    const sy = mmH / MAP_HEIGHT;

    const mm = new Graphics();
    mm.roundRect(mmX - 4, mmY - 4, mmW + 8, mmH + 8, 10)
      .fill({ color: 0x050914, alpha: 0.8 })
      .stroke({ color: 0x334155, width: 1.5 });

    for (const c of SHIP_CORRIDORS) {
      mm.rect(mmX + c.x * sx, mmY + c.y * sy, c.w * sx, c.h * sy).fill({
        color: 0x334155,
        alpha: 0.7,
      });
    }
    for (const r of SHIP_ROOMS) {
      mm.roundRect(mmX + r.rect.x * sx, mmY + r.rect.y * sy, r.rect.w * sx, r.rect.h * sy, 2).fill({
        color: r.accentColor,
        alpha: 0.4,
      });
    }

    // Remaining task yellow dots on minimap
    for (const tid of state.myAssignedTaskIds) {
      if (state.myCompletedTaskIds.includes(tid)) continue;
      const st = TASK_STATIONS.find((t) => t.id === tid);
      if (st) {
        mm.circle(mmX + st.x * sx, mmY + st.y * sy, compact ? 2.4 : 3.2).fill(0xfacc15);
      }
    }

    // Sabotage flashing red dot on minimap
    if (state.sabotage) {
      const sc = SABOTAGE_CONSOLES.find((c) => c.id === state.sabotage!.kind);
      if (sc && Math.sin(elapsedSec * 9) > -0.2) {
        mm.circle(mmX + sc.x * sx, mmY + sc.y * sy, compact ? 3.5 : 4.5).fill(0xef4444);
      }
    }

    // Local player bright emerald dot
    mm.circle(mmX + me.x * sx, mmY + me.y * sy, compact ? 3.2 : 4)
      .fill(0x34d399)
      .stroke({ color: 0xffffff, width: 1.2 });
    minimapContainer.addChild(mm);
  }

  function stepFrame(deltaMs: number): void {
    if (!stageRef || !latestState) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    elapsedSec += dt;

    const w = stageRef.width;
    const h = stageRef.height;
    const state = latestState;
    const me = state.players.find((p) => p.id === state.myPlayerId) ?? state.players[0];
    if (!me) return;

    // Smooth 60fps interpolation of all players + subtle client prediction for local player
    const lerpFactor = Math.min(1, dt * 16);
    for (const p of state.players) {
      const ent = entities.get(p.id);
      if (!ent) continue;

      let targetX = p.x;
      let targetY = p.y;
      if (p.id === me.id && (state.phase === "playing" || state.phase === "lobby") && !p.inVentId) {
        targetX += localHintVx * 10;
        targetY += localHintVy * 10;
      }

      if (Math.hypot(targetX - ent.x, targetY - ent.y) > 220) {
        // Snap immediately on teleport (vent jump / meeting spawn)
        ent.x = p.x;
        ent.y = p.y;
      } else {
        ent.x += (targetX - ent.x) * lerpFactor;
        ent.y += (targetY - ent.y) * lerpFactor;
      }

      ent.facing = p.facing;
      ent.container.position.set(ent.x, ent.y);
      ent.bodyGroup.scale.x = p.facing;
      ent.container.visible = !p.inVentId || p.id === me.id;
      ent.container.alpha = p.inVentId ? 0.35 : 1;

      if (!p.alive) {
        // Ghost gentle hover bob
        ent.bodyGroup.y = Math.sin(elapsedSec * 3.5 + ent.x * 0.02) * 5;
      } else if (p.walking) {
        ent.walkPhase += dt * 15;
        ent.bodyGroup.y = -Math.abs(Math.sin(ent.walkPhase)) * 4;
        ent.leftLeg.y = Math.sin(ent.walkPhase) * 3.5;
        ent.rightLeg.y = -Math.sin(ent.walkPhase) * 3.5;
      } else {
        ent.bodyGroup.y = 0;
        ent.leftLeg.y = 0;
        ent.rightLeg.y = 0;
      }
    }

    // Z-sort beans by Y so depth looks crisp!
    playersLayer.children.sort((a, b) => a.y - b.y);

    // Smooth camera centered on local player
    const meEnt = entities.get(me.id);
    const focusX = meEnt ? meEnt.x : me.x;
    const focusY = meEnt ? meEnt.y : me.y;
    const camLerp = Math.min(1, dt * 12);
    if (Math.hypot(focusX - camX, focusY - camY) > 300) {
      camX = focusX;
      camY = focusY;
    } else {
      camX += (focusX - camX) * camLerp;
      camY += (focusY - camY) * camLerp;
    }

    const zoom = w < 640 ? 0.78 : 1.0;
    worldContainer.scale.set(zoom);
    worldContainer.position.set(Math.round(w / 2 - camX * zoom), Math.round(h / 2 - camY * zoom));

    renderDynamicOverlays(state, meEnt ? { ...me, x: meEnt.x, y: meEnt.y } : me);
    renderLightingAndMinimap(state, meEnt ? { ...me, x: meEnt.x, y: meEnt.y } : me, w, h);
  }

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x030712,
    signal: options.signal,
    onTick: (deltaMs) => stepFrame(deltaMs),
  });
  stageRef = stage;

  buildStaticMap();
  stage.root.addChild(worldContainer, hudLayer);

  return {
    updateState(nextState) {
      latestState = nextState;
      if (!nextState) return;

      syncPlayers(nextState);
      rebuildBodies(nextState);

      // Audio cues on exciting events
      if (nextState.phase === "meeting" && prevPhase === "playing") {
        sound.boom();
      } else if (nextState.myCompletedTaskIds.length > prevCompletedCount) {
        sound.gem(nextState.myCompletedTaskIds.length);
      } else if (nextState.bodies.length > prevBodiesCount) {
        sound.checkerHit();
      } else if (nextState.myInVentId !== prevInVentId) {
        sound.woodClack(0.8);
      } else if (nextState.sabotage && nextState.sabotage.kind !== prevSabotageKind) {
        sound.lose();
      } else if (nextState.winner && !prevWinner) {
        const iWon =
          (nextState.winner === "impostors" && nextState.myRole === "impostor") ||
          (nextState.winner === "jester" && nextState.myRole === "jester") ||
          (nextState.winner === "crewmates" &&
            nextState.myRole !== "impostor" &&
            nextState.myRole !== "jester");
        if (iWon) {
          sound.bigWin();
          stage.particles.burst({
            x: stage.width / 2,
            y: stage.height / 2,
            count: 55,
            colors: [0x34d399, 0xfacc15, 0x38bdf8, 0xf472b6],
            speedMin: 120,
            speedMax: 340,
          });
        } else {
          sound.lose();
        }
      }

      prevPhase = nextState.phase;
      prevCompletedCount = nextState.myCompletedTaskIds.length;
      prevBodiesCount = nextState.bodies.length;
      prevSabotageKind = nextState.sabotage?.kind ?? null;
      prevInVentId = nextState.myInVentId;
      prevWinner = nextState.winner;
    },

    setLocalVelocityHint(vx, vy) {
      localHintVx = vx;
      localHintVy = vy;
    },

    setMuted(muted) {
      sound.setMuted(muted);
    },

    destroy() {
      sound.destroy();
      stage.destroy();
    },
  };
}

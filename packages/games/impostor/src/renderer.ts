import { PixiStage, SoundEngine } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  BASE_MOVE_SPEED,
  BEAN_COLOR_MAP,
  type BeanColorId,
  type BeanHatId,
  EMERGENCY_RANGE,
  KILL_RANGE,
  type PublicImpostorPlayer,
  type PublicImpostorState,
  REPORT_RANGE,
  TASK_RANGE,
  UTILITY_RANGE,
  VENT_RANGE,
} from "./logic.js";
import {
  EMERGENCY_BUTTON_POS,
  MAP_HEIGHT,
  MAP_WIDTH,
  SABOTAGE_CONSOLES,
  SECURITY_CAMERAS,
  SHIP_CORRIDORS,
  SHIP_ROOMS,
  SHIP_VENTS,
  TASK_STATIONS,
  UTILITY_CONSOLES,
  moveWithCollision,
} from "./map.js";
import { buildStarshipStaticMap, renderAnimatedStarshipProps } from "./mapArt.js";

export interface LocalPositionSyncPayload {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly facing: 1 | -1;
  readonly walking: boolean;
}

export interface ImpostorRendererOptions {
  readonly container: HTMLElement;
  readonly onVentJump?: (targetVentId: string) => void;
  readonly onTaskClick?: (taskId: string) => void;
  readonly onSabotageFixClick?: () => void;
  readonly onEmergencyClick?: () => void;
  readonly onUtilityClick?: (utilityId: "cams" | "admin_map" | "vitals") => void;
  readonly onKillClick?: (targetId: string) => void;
  readonly onLocalPositionSync?: (payload: LocalPositionSyncPayload) => void;
  readonly signal?: AbortSignal;
}

export interface ImpostorRendererHandle {
  updateState(state: PublicImpostorState | null): void;
  setLocalVelocityHint(vx: number, vy: number): void;
  setCctvCamera(camId: string | null): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

interface SmoothedEntity {
  x: number;
  y: number;
  serverX: number;
  serverY: number;
  serverVx: number;
  serverVy: number;
  teleportSeq: number;
  facing: 1 | -1;
  walkPhase: number;
  dustTimer: number;
  container: Container;
  bodyGroup: Container;
  leftLeg: Graphics;
  rightLeg: Graphics;
  nameText: Text;
  color: BeanColorId;
  hat: BeanHatId;
  alive: boolean;
  nameLabel: string;
  isRedName: boolean;
}

interface DustPuff {
  x: number;
  y: number;
  r: number;
  life: number;
  maxLife: number;
}

function drawHatGraphics(hat: BeanHatId): Graphics | null {
  if (hat === "none") return null;
  const g = new Graphics();

  switch (hat) {
    case "crown":
      g.poly([-12, -22, -14, -34, -5, -28, 0, -37, 5, -28, 14, -34, 12, -22])
        .fill(0xfacc15)
        .stroke({ color: 0x090d16, width: 2 });
      g.circle(0, -27, 2.2).fill(0xef4444);
      g.circle(-7, -26, 1.8).fill(0x38bdf8);
      g.circle(7, -26, 1.8).fill(0x34d399);
      break;
    case "cap":
      g.roundRect(-14, -30, 28, 11, 6).fill(0x0284c7).stroke({ color: 0x090d16, width: 2 });
      g.roundRect(2, -24, 19, 5, 3).fill(0x38bdf8).stroke({ color: 0x090d16, width: 1.8 });
      break;
    case "cowboy":
      g.ellipse(0, -22, 22, 5).fill(0x92400e).stroke({ color: 0x090d16, width: 2 });
      g.roundRect(-11, -34, 22, 13, 5).fill(0xb45309).stroke({ color: 0x090d16, width: 2 });
      g.rect(-11, -25, 22, 3).fill(0xfacc15);
      break;
    case "horns":
      g.poly([-13, -21, -20, -34, -6, -24]).fill(0xdc2626).stroke({ color: 0x090d16, width: 2 });
      g.poly([13, -21, 20, -34, 6, -24]).fill(0xdc2626).stroke({ color: 0x090d16, width: 2 });
      break;
    case "halo":
      g.ellipse(0, -33, 14, 4.5).stroke({ color: 0xfef08a, width: 3.5 });
      g.ellipse(0, -33, 14, 4.5).stroke({ color: 0xfacc15, width: 1.5 });
      break;
    case "tophat":
      g.roundRect(-17, -24, 34, 5, 2).fill(0x1e293b).stroke({ color: 0x090d16, width: 2 });
      g.roundRect(-11, -41, 22, 18, 3).fill(0x0f172a).stroke({ color: 0x090d16, width: 2 });
      g.rect(-11, -28, 22, 4).fill(0xe11d48);
      break;
    case "banana":
      g.poly([-14, -22, -4, -36, 4, -36, 15, -21, 5, -24, 0, -29, -5, -24])
        .fill(0xfde047)
        .stroke({ color: 0x090d16, width: 2 });
      break;
    case "sprout":
      g.moveTo(0, -22).lineTo(0, -33).stroke({ color: 0x16a34a, width: 3 });
      g.ellipse(-7, -34, 7, 4).fill(0x4ade80).stroke({ color: 0x090d16, width: 1.6 });
      g.ellipse(7, -34, 7, 4).fill(0x22c55e).stroke({ color: 0x090d16, width: 1.6 });
      break;
    case "shades":
      g.roundRect(-1, -15, 20, 9, 3).fill(0x090d16).stroke({ color: 0xfacc15, width: 1.5 });
      g.rect(2, -13, 6, 3).fill({ color: 0xffffff, alpha: 0.4 });
      g.rect(11, -13, 5, 3).fill({ color: 0xffffff, alpha: 0.4 });
      break;
    case "chef":
      g.roundRect(-12, -31, 24, 11, 3).fill(0xf8fafc).stroke({ color: 0x090d16, width: 2 });
      g.circle(-8, -33, 7).fill(0xffffff).stroke({ color: 0x090d16, width: 1.8 });
      g.circle(0, -36, 8).fill(0xffffff).stroke({ color: 0x090d16, width: 1.8 });
      g.circle(8, -33, 7).fill(0xffffff).stroke({ color: 0x090d16, width: 1.8 });
      break;
    case "headphones":
      g.arc(0, -16, 16, Math.PI, 0).stroke({ color: 0x38bdf8, width: 3.5 });
      g.roundRect(-19, -18, 6, 13, 3).fill(0x0284c7).stroke({ color: 0x090d16, width: 1.8 });
      g.roundRect(13, -18, 6, 13, 3).fill(0x0284c7).stroke({ color: 0x090d16, width: 1.8 });
      break;
  }
  return g;
}

function createBeanSprite(
  colorId: BeanColorId,
  hat: BeanHatId,
  alive: boolean,
  username: string,
  isRedName: boolean,
): {
  container: Container;
  bodyGroup: Container;
  leftLeg: Graphics;
  rightLeg: Graphics;
  nameText: Text;
} {
  const def = BEAN_COLOR_MAP.get(colorId) ?? BEAN_COLOR_MAP.get("red")!;
  const container = new Container();
  const bodyGroup = new Container();

  if (alive) {
    const shadow = new Graphics();
    shadow.ellipse(0, 22, 19, 7.5).fill({ color: 0x000000, alpha: 0.46 });
    container.addChild(shadow);
  }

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

  const pack = new Graphics();
  pack.roundRect(-22, -10, 9, 20, 4).fill(def.shadeHex).stroke({ color: 0x090d16, width: 2.5 });
  bodyGroup.addChild(pack);

  const torso = new Graphics();
  if (alive) {
    torso.roundRect(-15, -22, 30, 36, 14).fill(def.bodyHex).stroke({ color: 0x090d16, width: 2.8 });
    torso.roundRect(-13, 2, 26, 10, 6).fill({ color: def.shadeHex, alpha: 0.45 });
    torso.roundRect(-11, -19, 10, 6, 4).fill({ color: 0xffffff, alpha: 0.16 });
  } else {
    torso
      .roundRect(-15, -22, 30, 32, 14)
      .fill({ color: def.bodyHex, alpha: 0.62 })
      .stroke({ color: 0xe2e8f0, width: 2, alpha: 0.72 });
    torso
      .poly([-14, 6, -8, 18, -2, 10, 4, 19, 10, 10, 14, 16, 14, 6])
      .fill({ color: def.bodyHex, alpha: 0.5 });
  }
  bodyGroup.addChild(torso);

  const visor = new Graphics();
  visor.roundRect(-2, -15, 19, 12, 6).fill(0x7dd3fc).stroke({ color: 0x090d16, width: 2.4 });
  visor.roundRect(1, -13, 12, 4, 3).fill({ color: 0xffffff, alpha: 0.78 });
  bodyGroup.addChild(visor);

  const hatG = drawHatGraphics(hat);
  if (hatG) {
    bodyGroup.addChild(hatG);
  }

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
      stroke: { color: 0x020617, width: 3.4 },
    }),
  });
  nameText.anchor.set(0.5);
  nameText.position.set(0, hat === "none" ? -34 : -43);
  container.addChild(nameText);

  return { container, bodyGroup, leftLeg, rightLeg, nameText };
}

function createDeadBodySprite(colorId: BeanColorId, victimName: string): Container {
  const def = BEAN_COLOR_MAP.get(colorId) ?? BEAN_COLOR_MAP.get("red")!;
  const c = new Container();
  const g = new Graphics();

  g.ellipse(0, 10, 28, 13).fill({ color: 0x991b1b, alpha: 0.72 });
  g.ellipse(9, 14, 15, 6).fill({ color: 0xdc2626, alpha: 0.6 });

  g.roundRect(-16, -2, 32, 18, 9).fill(def.bodyHex).stroke({ color: 0x090d16, width: 2.5 });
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

  // Silky local velocity spring + optional hold-mouse-to-steer!
  let localHintVx = 0;
  let localHintVy = 0;
  let smoothVx = 0;
  let smoothVy = 0;
  let mouseSteerActive = false;
  let mouseSteerClientX = 0;
  let mouseSteerClientY = 0;
  let lastSyncAtMs = 0;
  let lastSyncedWalking = false;

  let activeCctvCamId: string | null = null;
  let camX: number = EMERGENCY_BUTTON_POS.x;
  let camY: number = EMERGENCY_BUTTON_POS.y;
  let elapsedSec = 0;

  let prevPhase = "";
  let prevCompletedCount = 0;
  let prevBodiesCount = 0;
  let prevBodiesKey = "";
  let prevSabotageKind: string | null = null;
  let prevInVentId: string | null = null;
  let prevWinner: string | null = null;
  let prevOverlayKey = "";
  let prevKillEventId = "";
  let screenShakeSec = 0;
  let killFlashAlpha = 0;
  let killSlashFx: { x: number; y: number; life: number; maxLife: number } | null = null;

  const entities = new Map<string, SmoothedEntity>();
  const dustPuffs: DustPuff[] = [];

  const worldContainer = new Container();
  const staticMapLayer = new Container();
  const ambientPropsG = new Graphics();
  const dustG = new Graphics();
  const beaconG = new Graphics();
  const bodiesLayer = new Container();
  const playersLayer = new Container();
  const slashFxG = new Graphics();
  const worldOverlayLayer = new Container();

  const hudLayer = new Container();
  const lightingG = new Graphics();
  const alarmG = new Graphics();
  const minimapG = new Graphics();
  const roomBannerText = new Text({
    text: "CAFETERIA",
    style: new TextStyle({
      fontFamily: "JetBrains Mono, ui-monospace, monospace",
      fontSize: 12,
      fontWeight: "900",
      letterSpacing: 1.8,
      fill: 0xe2e8f0,
      stroke: { color: 0x020617, width: 3.6 },
    }),
  });
  roomBannerText.anchor.set(0.5, 0);

  worldContainer.addChild(
    staticMapLayer,
    ambientPropsG,
    dustG,
    beaconG,
    bodiesLayer,
    playersLayer,
    slashFxG,
    worldOverlayLayer,
  );
  hudLayer.addChild(lightingG, alarmG, minimapG, roomBannerText);

  // Optional hold-left-click mouse steering on desktop (smoothly glides toward cursor!)
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    mouseSteerActive = true;
    mouseSteerClientX = e.clientX;
    mouseSteerClientY = e.clientY;
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!mouseSteerActive) return;
    mouseSteerClientX = e.clientX;
    mouseSteerClientY = e.clientY;
  };
  const onPointerUp = () => {
    mouseSteerActive = false;
  };
  options.container.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("blur", onPointerUp);

  function rebuildBodies(state: PublicImpostorState): void {
    const key = state.bodies.map((b) => b.id).join("|");
    if (key === prevBodiesKey) return;
    prevBodiesKey = key;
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
        existing.hat !== p.hat ||
        existing.alive !== p.alive ||
        existing.nameLabel !== p.username ||
        existing.isRedName !== isRedName
      ) {
        const startX = existing ? existing.x : p.x;
        const startY = existing ? existing.y : p.y;
        if (existing) {
          playersLayer.removeChild(existing.container);
          existing.container.destroy({ children: true });
        }
        const sprite = createBeanSprite(p.color, p.hat, p.alive, p.username, isRedName);
        sprite.container.position.set(startX, startY);
        playersLayer.addChild(sprite.container);
        entities.set(p.id, {
          x: startX,
          y: startY,
          serverX: p.x,
          serverY: p.y,
          serverVx: p.vx,
          serverVy: p.vy,
          teleportSeq: p.teleportSeq,
          facing: p.facing,
          walkPhase: existing?.walkPhase ?? 0,
          dustTimer: 0,
          ...sprite,
          color: p.color,
          hat: p.hat,
          alive: p.alive,
          nameLabel: p.username,
          isRedName,
        });
      } else {
        existing.serverX = p.x;
        existing.serverY = p.y;
        existing.serverVx = p.vx;
        existing.serverVy = p.vy;
        // Snap immediately ONLY on real server teleports (spawn, meeting, vent jump, kill lunge)!
        if (p.teleportSeq !== existing.teleportSeq) {
          existing.teleportSeq = p.teleportSeq;
          existing.x = p.x;
          existing.y = p.y;
          if (p.id === state.myPlayerId) {
            smoothVx = 0;
            smoothVy = 0;
          }
        }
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

  function renderDynamicBeaconsAndClickables(
    state: PublicImpostorState,
    meX: number,
    meY: number,
  ): void {
    beaconG.clear();
    const pulse = 0.65 + 0.35 * Math.sin(elapsedSec * 5.5);

    const remainingTasks = state.myAssignedTaskIds.filter(
      (id) => !state.myCompletedTaskIds.includes(id),
    );
    const nearbyTaskIds: string[] = [];

    for (const tid of remainingTasks) {
      const st = TASK_STATIONS.find((t) => t.id === tid);
      if (!st) continue;
      const dist = Math.hypot(st.x - meX, st.y - meY);
      beaconG.circle(st.x, st.y, 24 + pulse * 5).stroke({
        color: 0xfacc15,
        width: dist <= TASK_RANGE ? 3.8 : 2,
        alpha: dist <= TASK_RANGE ? 0.95 : 0.65,
      });
      if (dist <= TASK_RANGE) {
        nearbyTaskIds.push(st.id);
      }
    }

    const nearbyUtilityIds: Array<"cams" | "admin_map" | "vitals"> = [];
    if (state.phase === "playing" && state.myAlive) {
      for (const u of UTILITY_CONSOLES) {
        const dist = Math.hypot(u.x - meX, u.y - meY);
        if (dist <= UTILITY_RANGE) {
          beaconG.circle(u.x, u.y, 28 + pulse * 4).stroke({
            color: u.id === "cams" ? 0x38bdf8 : 0x34d399,
            width: 3,
            alpha: 0.9,
          });
          nearbyUtilityIds.push(u.id);
        }
      }
    }

    let nearSabotage = false;
    if (state.sabotage) {
      const consoleDef = SABOTAGE_CONSOLES.find((c) => c.id === state.sabotage!.kind);
      if (consoleDef) {
        beaconG
          .circle(consoleDef.x, consoleDef.y, 32 + pulse * 8)
          .stroke({ color: 0xef4444, width: 4.5, alpha: 0.95 });
        if (
          state.myAlive &&
          Math.hypot(consoleDef.x - meX, consoleDef.y - meY) <= TASK_RANGE + 25
        ) {
          nearSabotage = true;
        }
      }
    }

    const nearEmergency =
      state.phase === "playing" &&
      state.myAlive &&
      !state.sabotage &&
      state.emergencyCooldownSec <= 0 &&
      state.myEmergenciesLeft > 0 &&
      Math.hypot(EMERGENCY_BUTTON_POS.x - meX, EMERGENCY_BUTTON_POS.y - meY) <= EMERGENCY_RANGE;
    if (nearEmergency) {
      beaconG
        .circle(EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y, 34 + pulse * 4)
        .stroke({ color: 0xf87171, width: 3.5, alpha: 0.92 });
    }

    // Directional Pointer Arrow around player
    if (state.phase === "playing" && !activeCctvCamId) {
      if (state.sabotage) {
        const sc = SABOTAGE_CONSOLES.find((c) => c.id === state.sabotage!.kind);
        if (sc && Math.hypot(sc.x - meX, sc.y - meY) > 130) {
          const ang = Math.atan2(sc.y - meY, sc.x - meX);
          const ax = meX + Math.cos(ang) * 58;
          const ay = meY + Math.sin(ang) * 58;
          beaconG
            .poly([
              ax + Math.cos(ang) * 15,
              ay + Math.sin(ang) * 15,
              ax + Math.cos(ang + 2.4) * 10,
              ay + Math.sin(ang + 2.4) * 10,
              ax + Math.cos(ang - 2.4) * 10,
              ay + Math.sin(ang - 2.4) * 10,
            ])
            .fill({ color: 0xef4444, alpha: 0.94 });
        }
      } else if (remainingTasks.length > 0) {
        let nearest = TASK_STATIONS.find((t) => t.id === remainingTasks[0]);
        let bestD = Number.POSITIVE_INFINITY;
        for (const tid of remainingTasks) {
          const st = TASK_STATIONS.find((t) => t.id === tid);
          if (!st) continue;
          const d = Math.hypot(st.x - meX, st.y - meY);
          if (d < bestD) {
            bestD = d;
            nearest = st;
          }
        }
        if (nearest && bestD > 130) {
          const ang = Math.atan2(nearest.y - meY, nearest.x - meX);
          const ax = meX + Math.cos(ang) * 56;
          const ay = meY + Math.sin(ang) * 56;
          beaconG
            .poly([
              ax + Math.cos(ang) * 13,
              ay + Math.sin(ang) * 13,
              ax + Math.cos(ang + 2.4) * 9,
              ay + Math.sin(ang + 2.4) * 9,
              ax + Math.cos(ang - 2.4) * 9,
              ay + Math.sin(ang - 2.4) * 9,
            ])
            .fill({ color: 0xfacc15, alpha: 0.88 });
        }
      }
    }

    // Impostor / Jester fake-task beacons
    if (state.myFakeTaskIds.length > 0 && state.phase === "playing") {
      for (const tid of state.myFakeTaskIds) {
        const st = TASK_STATIONS.find((t) => t.id === tid);
        if (!st) continue;
        beaconG.circle(st.x, st.y, 20 + pulse * 3).stroke({
          color: 0xfb923c,
          width: 1.6,
          alpha: 0.42,
        });
      }
    }

    // Kill target tactical crosshair lock-on reticle
    let lockedKillTargetId: string | null = null;
    let lockedKillPos: { x: number; y: number } | null = null;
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
        if (!p.alive || p.id === state.myPlayerId || p.inVentId) continue;
        if (state.myRole === "impostor" && p.role === "impostor") continue;
        const ent = entities.get(p.id);
        const px = ent ? ent.x : p.x;
        const py = ent ? ent.y : p.y;
        const d = Math.hypot(px - meX, py - meY);
        if (d <= bestDist) {
          bestDist = d;
          nearestTarget = p;
        }
      }
      if (nearestTarget) {
        const ent = entities.get(nearestTarget.id);
        if (ent) {
          lockedKillTargetId = nearestTarget.id;
          lockedKillPos = { x: ent.x, y: ent.y };
          const ringColor = state.myRole === "sheriff" ? 0xfbbf24 : 0xef4444;
          const r = 30 + pulse * 4;
          beaconG
            .moveTo(meX, meY)
            .lineTo(ent.x, ent.y)
            .stroke({ color: ringColor, width: 1.6, alpha: 0.3 });
          beaconG
            .circle(ent.x, ent.y, r)
            .fill({ color: ringColor, alpha: 0.1 })
            .stroke({ color: ringColor, width: 3.4, alpha: 0.95 });
          for (let i = 0; i < 4; i++) {
            const ang = elapsedSec * 2.4 + (i * Math.PI) / 2;
            beaconG
              .moveTo(ent.x + Math.cos(ang) * (r - 6), ent.y + Math.sin(ang) * (r - 6))
              .lineTo(ent.x + Math.cos(ang) * (r + 9), ent.y + Math.sin(ang) * (r + 9))
              .stroke({ color: 0xffffff, width: 2.4, alpha: 0.9 });
          }
        }
      }
    }

    // Nearby dead body ring
    if (state.phase === "playing" && state.myAlive) {
      for (const b of state.bodies) {
        if (Math.hypot(b.x - meX, b.y - meY) <= REPORT_RANGE) {
          beaconG
            .circle(b.x, b.y, 34 + pulse * 5)
            .stroke({ color: 0xf97316, width: 3.6, alpha: 0.95 });
        }
      }
    }

    // Nearby vent ring
    if (
      state.phase === "playing" &&
      state.myAlive &&
      !state.myInVentId &&
      (state.myRole === "impostor" || state.myRole === "engineer")
    ) {
      const nv = SHIP_VENTS.find((v) => Math.hypot(v.x - meX, v.y - meY) <= VENT_RANGE);
      if (nv) {
        beaconG
          .roundRect(nv.x - 28, nv.y - 20, 56, 40, 8)
          .stroke({ color: 0x22d3ee, width: 3, alpha: 0.92 });
      }
    }

    const killKey = lockedKillTargetId
      ? `${lockedKillTargetId}:${Math.round((lockedKillPos?.x ?? 0) / 14)},${Math.round((lockedKillPos?.y ?? 0) / 14)}`
      : "";
    const overlayKey = `${state.myInVentId ?? ""}|${nearbyTaskIds.join(",")}|${nearbyUtilityIds.join(",")}|${nearSabotage ? state.sabotage?.kind : ""}|${nearEmergency ? "1" : "0"}|${killKey}`;
    if (overlayKey === prevOverlayKey) return;
    prevOverlayKey = overlayKey;

    for (const c of worldOverlayLayer.removeChildren()) c.destroy({ children: true });

    if (lockedKillTargetId && lockedKillPos) {
      const targetId = lockedKillTargetId;
      const hit = new Graphics();
      hit.circle(lockedKillPos.x, lockedKillPos.y, 34).fill({ color: 0xef4444, alpha: 0.001 });
      hit.eventMode = "static";
      hit.cursor = "crosshair";
      hit.on("pointertap", () => options.onKillClick?.(targetId));
      worldOverlayLayer.addChild(hit);
    }

    for (const tid of nearbyTaskIds) {
      const st = TASK_STATIONS.find((t) => t.id === tid);
      if (!st) continue;
      const hit = new Graphics();
      hit.circle(st.x, st.y, 34).fill({ color: 0xfacc15, alpha: 0.14 });
      hit.eventMode = "static";
      hit.cursor = "pointer";
      hit.on("pointertap", () => options.onTaskClick?.(st.id));
      worldOverlayLayer.addChild(hit);
    }

    for (const uid of nearbyUtilityIds) {
      const u = UTILITY_CONSOLES.find((x) => x.id === uid);
      if (!u) continue;
      const hit = new Graphics();
      hit.circle(u.x, u.y, 38).fill({ color: 0x38bdf8, alpha: 0.12 });
      hit.eventMode = "static";
      hit.cursor = "pointer";
      hit.on("pointertap", () => options.onUtilityClick?.(uid));
      worldOverlayLayer.addChild(hit);
    }

    if (nearSabotage && state.sabotage) {
      const sc = SABOTAGE_CONSOLES.find((c) => c.id === state.sabotage!.kind);
      if (sc) {
        const hit = new Graphics();
        hit.circle(sc.x, sc.y, 40).fill({ color: 0xef4444, alpha: 0.18 });
        hit.eventMode = "static";
        hit.cursor = "pointer";
        hit.on("pointertap", () => options.onSabotageFixClick?.());
        worldOverlayLayer.addChild(hit);
      }
    }

    if (nearEmergency) {
      const hit = new Graphics();
      hit
        .circle(EMERGENCY_BUTTON_POS.x, EMERGENCY_BUTTON_POS.y, 40)
        .fill({ color: 0xffffff, alpha: 0.001 });
      hit.eventMode = "static";
      hit.cursor = "pointer";
      hit.on("pointertap", () => options.onEmergencyClick?.());
      worldOverlayLayer.addChild(hit);
    }

    if (state.myInVentId) {
      const curVent = SHIP_VENTS.find((v) => v.id === state.myInVentId);
      if (curVent) {
        for (const linkId of curVent.links) {
          const targetVent = SHIP_VENTS.find((v) => v.id === linkId);
          if (!targetVent) continue;
          const ang = Math.atan2(targetVent.y - curVent.y, targetVent.x - curVent.x);
          const bx = curVent.x + Math.cos(ang) * 78;
          const by = curVent.y + Math.sin(ang) * 78;

          const pill = new Container();
          pill.position.set(bx, by);
          const bg = new Graphics();
          bg.roundRect(-52, -15, 104, 30, 10).fill(0x0e7490).stroke({ color: 0x67e8f9, width: 2 });
          const roomLabel = SHIP_ROOMS.find((r) => r.id === targetVent.roomId)?.name ?? "Vent";
          const txt = new Text({
            text: `→ ${roomLabel}`,
            style: new TextStyle({
              fontFamily: "Inter, system-ui, sans-serif",
              fontSize: 10.5,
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
  }

  function renderHudOverlays(
    state: PublicImpostorState,
    meX: number,
    meY: number,
    w: number,
    h: number,
  ): void {
    lightingG.clear();
    const isLightsOut =
      state.phase === "playing" &&
      state.sabotage?.kind === "lights" &&
      state.myAlive &&
      state.myRole !== "impostor";

    if (activeCctvCamId) {
      lightingG.rect(0, 0, w, h).stroke({ color: 0x22d3ee, width: 10, alpha: 0.45 });
      for (let sy = 4; sy < h; sy += 6) {
        lightingG.moveTo(0, sy).lineTo(w, sy).stroke({ color: 0x000000, width: 1, alpha: 0.14 });
      }
    } else if (state.phase === "playing" && state.myAlive) {
      const visionR = isLightsOut
        ? Math.min(w, h) * 0.25
        : state.myRole === "impostor"
          ? Math.min(w, h) * 0.66
          : Math.min(w, h) * 0.52;
      const darkAlpha = isLightsOut ? 0.92 : 0.34;

      lightingG
        .rect(0, 0, w, h)
        .fill({ color: 0x020617, alpha: darkAlpha })
        .circle(w / 2, h / 2, visionR)
        .cut();
      lightingG
        .circle(w / 2, h / 2, visionR)
        .stroke({ color: 0x020617, width: isLightsOut ? 36 : 28, alpha: isLightsOut ? 0.6 : 0.22 });
    }

    alarmG.clear();
    if (
      state.phase === "playing" &&
      (state.sabotage?.kind === "reactor" || state.sabotage?.kind === "o2")
    ) {
      const pulse = 0.2 + 0.25 * (0.5 + 0.5 * Math.sin(elapsedSec * 7.5));
      alarmG.rect(0, 0, w, h).stroke({
        color: state.sabotage.kind === "o2" ? 0xf59e0b : 0xef4444,
        width: 16,
        alpha: pulse,
      });
    }
    if (killFlashAlpha > 0.01) {
      alarmG
        .rect(0, 0, w, h)
        .fill({ color: 0x991b1b, alpha: killFlashAlpha * 0.28 })
        .stroke({ color: 0xef4444, width: 26, alpha: killFlashAlpha * 0.85 });
    }

    if (activeCctvCamId) {
      const camDef = SECURITY_CAMERAS.find((c) => c.id === activeCctvCamId);
      roomBannerText.text = `● REC  ${camDef?.label ?? "SECURITY CAM"}`;
      roomBannerText.style.fill = 0x38bdf8;
    } else {
      const curRoom = SHIP_ROOMS.find(
        (r) =>
          meX >= r.rect.x &&
          meX <= r.rect.x + r.rect.w &&
          meY >= r.rect.y &&
          meY <= r.rect.y + r.rect.h,
      );
      roomBannerText.text = (curRoom?.name ?? "CORRIDOR").toUpperCase();
      roomBannerText.style.fill = curRoom?.accentColor ?? 0xe2e8f0;
    }
    roomBannerText.position.set(w / 2, 12);

    minimapG.clear();
    const compact = w < 640;
    const mmW = compact ? 124 : 184;
    const mmH = Math.round((mmW / MAP_WIDTH) * MAP_HEIGHT);
    const mmX = w - mmW - (compact ? 8 : 14);
    const mmY = compact ? 8 : 12;
    const sx = mmW / MAP_WIDTH;
    const sy = mmH / MAP_HEIGHT;

    minimapG
      .roundRect(mmX - 5, mmY - 5, mmW + 10, mmH + 10, 11)
      .fill({ color: 0x050914, alpha: 0.84 })
      .stroke({ color: 0x334155, width: 1.5 });

    for (const c of SHIP_CORRIDORS) {
      minimapG.rect(mmX + c.x * sx, mmY + c.y * sy, c.w * sx, c.h * sy).fill({
        color: 0x334155,
        alpha: 0.72,
      });
    }
    for (const r of SHIP_ROOMS) {
      minimapG
        .roundRect(mmX + r.rect.x * sx, mmY + r.rect.y * sy, r.rect.w * sx, r.rect.h * sy, 2)
        .fill({ color: r.accentColor, alpha: 0.42 });
    }

    for (const tid of state.myAssignedTaskIds) {
      if (state.myCompletedTaskIds.includes(tid)) continue;
      const st = TASK_STATIONS.find((t) => t.id === tid);
      if (st) {
        minimapG.circle(mmX + st.x * sx, mmY + st.y * sy, compact ? 2.4 : 3.2).fill(0xfacc15);
      }
    }

    if (state.sabotage) {
      const sc = SABOTAGE_CONSOLES.find((c) => c.id === state.sabotage!.kind);
      if (sc && Math.sin(elapsedSec * 9) > -0.2) {
        minimapG.circle(mmX + sc.x * sx, mmY + sc.y * sy, compact ? 3.8 : 4.8).fill(0xef4444);
      }
    }

    if (activeCctvCamId) {
      const camDef = SECURITY_CAMERAS.find((c) => c.id === activeCctvCamId);
      if (camDef) {
        minimapG
          .circle(mmX + camDef.x * sx, mmY + camDef.y * sy, 4.5)
          .stroke({ color: 0x38bdf8, width: 1.8 });
      }
    }

    minimapG
      .circle(mmX + meX * sx, mmY + meY * sy, compact ? 3.2 : 4.2)
      .fill(0x34d399)
      .stroke({ color: 0xffffff, width: 1.3 });
  }

  function stepFrame(deltaMs: number): void {
    if (!stageRef || !latestState) return;
    const dt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    elapsedSec += dt;

    const w = stageRef.width;
    const h = stageRef.height;
    const state = latestState;
    const me = state.players.find((p) => p.id === state.myPlayerId) ?? state.players[0];
    if (!me) return;

    const moveSpeed = BASE_MOVE_SPEED * state.settings.speedMultiplier;
    const canLocalMove =
      (state.phase === "playing" || state.phase === "lobby") && !me.inVentId && !activeCctvCamId;
    const remoteBlend = 1 - Math.exp(-16 * dt);

    // Combine keyboard/joystick velocity with optional hold-left-click mouse steering
    let desiredVx = localHintVx;
    let desiredVy = localHintVy;
    if (canLocalMove && mouseSteerActive && Math.hypot(desiredVx, desiredVy) < 0.05) {
      const rect = options.container.getBoundingClientRect();
      const relX = mouseSteerClientX - (rect.left + rect.width / 2);
      const relY = mouseSteerClientY - (rect.top + rect.height / 2);
      const md = Math.hypot(relX, relY);
      if (md > 26) {
        const strength = Math.min(1, (md - 26) / 70);
        desiredVx = (relX / md) * strength;
        desiredVy = (relY / md) * strength;
      }
    }

    for (const p of state.players) {
      const ent = entities.get(p.id);
      if (!ent) continue;

      const isLocal = p.id === me.id;
      let isWalking = p.walking;

      if (isLocal) {
        if (canLocalMove) {
          // Smooth spring acceleration & crisp inertia stop (ZERO rubber-banding!)
          const hasInput = Math.hypot(desiredVx, desiredVy) > 0.03;
          const ramp = 1 - Math.exp(-(hasInput ? 24 : 22) * dt);
          smoothVx += (desiredVx - smoothVx) * ramp;
          smoothVy += (desiredVy - smoothVy) * ramp;
          if (!hasInput && Math.hypot(smoothVx, smoothVy) < 0.02) {
            smoothVx = 0;
            smoothVy = 0;
          }

          const mag = Math.hypot(smoothVx, smoothVy);
          if (mag > 0.02) {
            const scale = mag > 1 ? 1 / mag : 1;
            const vx = smoothVx * scale;
            const vy = smoothVy * scale;
            const next = moveWithCollision(
              ent.x,
              ent.y,
              ent.x + vx * moveSpeed * dt,
              ent.y + vy * moveSpeed * dt,
              !p.alive,
            );
            ent.x = next.x;
            ent.y = next.y;
            if (Math.abs(vx) > 0.04) ent.facing = vx >= 0 ? 1 : -1;
            isWalking = true;
          } else {
            isWalking = false;
          }

          // Stream validated smooth coordinates to server at ~22 Hz (and immediately on stop!)
          const nowMs = performance.now();
          if (
            options.onLocalPositionSync &&
            ((isWalking && nowMs - lastSyncAtMs >= 45) || (!isWalking && lastSyncedWalking))
          ) {
            lastSyncAtMs = nowMs;
            lastSyncedWalking = isWalking;
            options.onLocalPositionSync({
              x: Math.round(ent.x * 10) / 10,
              y: Math.round(ent.y * 10) / 10,
              vx: Math.round(smoothVx * 100) / 100,
              vy: Math.round(smoothVy * 100) / 100,
              facing: ent.facing,
              walking: isWalking,
            });
          }
        } else {
          smoothVx = 0;
          smoothVy = 0;
          isWalking = false;
          if (lastSyncedWalking && options.onLocalPositionSync) {
            lastSyncedWalking = false;
            options.onLocalPositionSync({
              x: Math.round(ent.x * 10) / 10,
              y: Math.round(ent.y * 10) / 10,
              vx: 0,
              vy: 0,
              facing: ent.facing,
              walking: false,
            });
          }
        }

        // Only correct catastrophic desync (> 340px); normal walking NEVER rubber-bands!
        if (Math.hypot(ent.serverX - ent.x, ent.serverY - ent.y) > 340) {
          ent.x = ent.serverX;
          ent.y = ent.serverY;
        }
      } else {
        // Silky velocity dead-reckoning + spring interpolation for remote friends & NPC bots!
        const dist = Math.hypot(ent.serverX - ent.x, ent.serverY - ent.y);
        if (dist > 260) {
          ent.x = ent.serverX;
          ent.y = ent.serverY;
        } else {
          ent.serverX += ent.serverVx * moveSpeed * dt * 0.9;
          ent.serverY += ent.serverVy * moveSpeed * dt * 0.9;
          ent.x += (ent.serverX - ent.x) * remoteBlend;
          ent.y += (ent.serverY - ent.y) * remoteBlend;
        }
        ent.facing = p.facing;
      }

      ent.container.position.set(ent.x, ent.y);
      ent.bodyGroup.scale.x = ent.facing;
      ent.container.visible = !p.inVentId || isLocal;
      ent.container.alpha = p.inVentId ? 0.35 : 1;

      if (!p.alive) {
        ent.bodyGroup.y = Math.sin(elapsedSec * 3.5 + ent.x * 0.02) * 5;
        ent.bodyGroup.rotation = 0;
      } else if (isWalking) {
        ent.walkPhase += dt * 16.5;
        const stride = Math.sin(ent.walkPhase);
        ent.bodyGroup.y = -Math.abs(stride) * 4.4;
        ent.bodyGroup.rotation = stride * 0.055;
        ent.leftLeg.y = stride * 4;
        ent.rightLeg.y = -stride * 4;

        ent.dustTimer += dt;
        if (ent.dustTimer >= 0.13 && !p.inVentId) {
          ent.dustTimer = 0;
          dustPuffs.push({
            x: ent.x - ent.facing * 6 + (Math.random() - 0.5) * 8,
            y: ent.y + 19 + (Math.random() - 0.5) * 4,
            r: 4 + Math.random() * 2.5,
            life: 0.32,
            maxLife: 0.32,
          });
        }
      } else {
        const settle = Math.max(0, 1 - dt * 20);
        ent.bodyGroup.y *= settle;
        ent.bodyGroup.rotation *= settle;
        ent.leftLeg.y *= settle;
        ent.rightLeg.y *= settle;
      }
    }

    dustG.clear();
    for (let i = dustPuffs.length - 1; i >= 0; i--) {
      const d = dustPuffs[i]!;
      d.life -= dt;
      if (d.life <= 0) {
        dustPuffs.splice(i, 1);
        continue;
      }
      const ratio = d.life / d.maxLife;
      dustG.circle(d.x, d.y, d.r * (1.35 - ratio * 0.35)).fill({
        color: 0xcbd5e1,
        alpha: ratio * 0.28,
      });
    }

    playersLayer.children.sort((a, b) => a.y - b.y);

    const meEnt = entities.get(me.id);
    const meX = meEnt ? meEnt.x : me.x;
    const meY = meEnt ? meEnt.y : me.y;

    let targetCamX = meX + (canLocalMove ? smoothVx * 38 : 0);
    let targetCamY = meY + (canLocalMove ? smoothVy * 26 : 0);

    if (activeCctvCamId) {
      const camDef = SECURITY_CAMERAS.find((c) => c.id === activeCctvCamId);
      if (camDef) {
        targetCamX = camDef.x;
        targetCamY = camDef.y;
      }
    }

    const camDist = Math.hypot(targetCamX - camX, targetCamY - camY);
    if (camDist > 420 && !activeCctvCamId) {
      camX = targetCamX;
      camY = targetCamY;
    } else {
      const camBlend = 1 - Math.exp(-(activeCctvCamId ? 14 : 11.5) * dt);
      camX += (targetCamX - camX) * camBlend;
      camY += (targetCamY - camY) * camBlend;
    }

    slashFxG.clear();
    if (killSlashFx) {
      killSlashFx.life -= dt;
      if (killSlashFx.life <= 0) {
        killSlashFx = null;
      } else {
        const p = 1 - killSlashFx.life / killSlashFx.maxLife;
        const alpha = Math.max(0, 1 - p);
        const span = 22 + p * 54;
        slashFxG
          .moveTo(killSlashFx.x - span, killSlashFx.y - span * 0.8)
          .lineTo(killSlashFx.x + span, killSlashFx.y + span * 0.8)
          .stroke({ color: 0xef4444, width: 14 * alpha + 2, alpha: alpha * 0.9 });
        slashFxG
          .moveTo(killSlashFx.x - span * 0.9, killSlashFx.y - span * 0.7)
          .lineTo(killSlashFx.x + span * 0.9, killSlashFx.y + span * 0.7)
          .stroke({ color: 0xffffff, width: 5 * alpha + 1, alpha });
        slashFxG
          .circle(killSlashFx.x, killSlashFx.y, 18 + p * 46)
          .stroke({ color: 0xf87171, width: 3 * alpha, alpha: alpha * 0.7 });
      }
    }

    if (screenShakeSec > 0) screenShakeSec = Math.max(0, screenShakeSec - dt);
    if (killFlashAlpha > 0) killFlashAlpha = Math.max(0, killFlashAlpha - dt * 2.2);

    const shakeX = screenShakeSec > 0 ? (Math.random() - 0.5) * 18 * (screenShakeSec / 0.24) : 0;
    const shakeY = screenShakeSec > 0 ? (Math.random() - 0.5) * 18 * (screenShakeSec / 0.24) : 0;

    const zoom = w < 640 ? 0.78 : activeCctvCamId ? 0.92 : 1.0;
    worldContainer.scale.set(zoom);
    worldContainer.position.set(w / 2 - camX * zoom + shakeX, h / 2 - camY * zoom + shakeY);

    renderAnimatedStarshipProps(ambientPropsG, state, elapsedSec);
    renderDynamicBeaconsAndClickables(state, meX, meY);
    renderHudOverlays(state, meX, meY, w, h);
  }

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x030712,
    signal: options.signal,
    onTick: (deltaMs) => stepFrame(deltaMs),
  });
  stageRef = stage;

  buildStarshipStaticMap(staticMapLayer);
  stage.root.addChild(worldContainer, hudLayer);

  return {
    updateState(nextState) {
      latestState = nextState;
      if (!nextState) return;

      syncPlayers(nextState);
      rebuildBodies(nextState);

      if (nextState.phase === "meeting" && prevPhase === "playing") {
        sound.boom();
      } else if (nextState.myCompletedTaskIds.length > prevCompletedCount) {
        sound.gem(nextState.myCompletedTaskIds.length);
        stage.particles.burst({
          x: stage.width / 2,
          y: stage.height / 2,
          count: 34,
          colors: [0xfacc15, 0x34d399, 0x38bdf8, 0xffffff],
          speedMin: 80,
          speedMax: 240,
        });
      } else if (nextState.myLastKillEvent && nextState.myLastKillEvent.id !== prevKillEventId) {
        prevKillEventId = nextState.myLastKillEvent.id;
        sound.boom();
        screenShakeSec = 0.24;
        killFlashAlpha = 1;
        killSlashFx = {
          x: nextState.myLastKillEvent.x,
          y: nextState.myLastKillEvent.y,
          life: 0.45,
          maxLife: 0.45,
        };
        stage.particles.burst({
          x: stage.width / 2,
          y: stage.height / 2,
          count: 38,
          colors: [0xef4444, 0xdc2626, 0xfca5a5, 0xffffff],
          speedMin: 110,
          speedMax: 320,
        });
      } else if (nextState.myDeathEvent && nextState.myDeathEvent.id !== prevKillEventId) {
        prevKillEventId = nextState.myDeathEvent.id;
        sound.boom();
        screenShakeSec = 0.3;
        killFlashAlpha = 1;
        killSlashFx = {
          x: nextState.myDeathEvent.x,
          y: nextState.myDeathEvent.y,
          life: 0.5,
          maxLife: 0.5,
        };
      } else if (nextState.bodies.length > prevBodiesCount) {
        const newestBody = nextState.bodies[nextState.bodies.length - 1];
        if (newestBody) {
          killSlashFx = { x: newestBody.x, y: newestBody.y, life: 0.4, maxLife: 0.4 };
        }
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
            count: 65,
            colors: [0x34d399, 0xfacc15, 0x38bdf8, 0xf472b6],
            speedMin: 120,
            speedMax: 360,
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

    setCctvCamera(camId) {
      activeCctvCamId = camId;
    },

    setMuted(muted) {
      sound.setMuted(muted);
    },

    destroy() {
      options.container.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("blur", onPointerUp);
      sound.destroy();
      stage.destroy();
    },
  };
}

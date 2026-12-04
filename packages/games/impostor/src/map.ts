export interface MapRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export type RoomId =
  | "cafeteria"
  | "weapons"
  | "o2"
  | "navigation"
  | "shields"
  | "comms"
  | "storage"
  | "admin"
  | "electrical"
  | "lower_engine"
  | "reactor"
  | "security"
  | "upper_engine"
  | "medbay";

export interface ShipRoomDef {
  readonly id: RoomId;
  readonly name: string;
  readonly rect: MapRect;
  readonly floorColor: number;
  readonly accentColor: number;
  readonly spawnable?: boolean;
}

export type TaskMiniGameType =
  | "wiring"
  | "card_swipe"
  | "manifolds"
  | "medbay_scan"
  | "download"
  | "calibrate"
  | "asteroids"
  | "prime_shields"
  | "o2_filter";

export interface TaskStationDef {
  readonly id: string;
  readonly roomId: RoomId;
  readonly title: string;
  readonly miniGame: TaskMiniGameType;
  readonly x: number;
  readonly y: number;
}

export interface VentDef {
  readonly id: string;
  readonly roomId: RoomId;
  readonly x: number;
  readonly y: number;
  readonly links: readonly string[];
}

export type SabotageKind = "lights" | "reactor" | "o2";

export interface SabotageConsoleDef {
  readonly id: SabotageKind;
  readonly roomId: RoomId;
  readonly title: string;
  readonly x: number;
  readonly y: number;
}

export interface SecurityCameraDef {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
}

export interface UtilityConsoleDef {
  readonly id: "cams" | "admin_map" | "vitals";
  readonly roomId: RoomId;
  readonly title: string;
  readonly x: number;
  readonly y: number;
}

export interface WaypointNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly roomId?: RoomId;
  readonly neighbors: readonly string[];
}

export const MAP_WIDTH = 3200;
export const MAP_HEIGHT = 2050;
export const PLAYER_RADIUS = 20;

export const EMERGENCY_BUTTON_POS = { x: 1520, y: 340 } as const;

/**
 * Expanded 14-room Skeld-inspired Starship Vault (3200×2050) built for 4–12 players.
 * Every corridor overlaps its neighboring rooms by >= 60px so walkability is 100% snag-free.
 */
export const SHIP_ROOMS: readonly ShipRoomDef[] = [
  {
    id: "cafeteria",
    name: "Cafeteria",
    rect: { x: 1200, y: 100, w: 640, h: 480 },
    floorColor: 0x243148,
    accentColor: 0x38bdf8,
    spawnable: true,
  },
  {
    id: "weapons",
    name: "Weapons",
    rect: { x: 2040, y: 120, w: 360, h: 310 },
    floorColor: 0x2c2038,
    accentColor: 0xf43f5e,
  },
  {
    id: "o2",
    name: "O2",
    rect: { x: 2040, y: 580, w: 310, h: 270 },
    floorColor: 0x163632,
    accentColor: 0x4ade80,
  },
  {
    id: "navigation",
    name: "Navigation",
    rect: { x: 2640, y: 560, w: 400, h: 480 },
    floorColor: 0x172544,
    accentColor: 0x818cf8,
  },
  {
    id: "shields",
    name: "Shields",
    rect: { x: 2200, y: 1280, w: 360, h: 330 },
    floorColor: 0x2d281a,
    accentColor: 0xfbbf24,
  },
  {
    id: "comms",
    name: "Comms",
    rect: { x: 1700, y: 1560, w: 360, h: 290 },
    floorColor: 0x1c283d,
    accentColor: 0x60a5fa,
  },
  {
    id: "storage",
    name: "Storage",
    rect: { x: 1260, y: 1220, w: 460, h: 460 },
    floorColor: 0x2b231e,
    accentColor: 0xfb923c,
  },
  {
    id: "admin",
    name: "Admin",
    rect: { x: 1680, y: 840, w: 340, h: 300 },
    floorColor: 0x15352c,
    accentColor: 0x34d399,
  },
  {
    id: "electrical",
    name: "Electrical",
    rect: { x: 780, y: 1060, w: 330, h: 320 },
    floorColor: 0x2e2916,
    accentColor: 0xfacc15,
  },
  {
    id: "lower_engine",
    name: "Lower Engine",
    rect: { x: 280, y: 1380, w: 340, h: 320 },
    floorColor: 0x2d2238,
    accentColor: 0xf59e0b,
  },
  {
    id: "reactor",
    name: "Reactor",
    rect: { x: 90, y: 740, w: 300, h: 480 },
    floorColor: 0x25193d,
    accentColor: 0xa855f7,
  },
  {
    id: "security",
    name: "Security",
    rect: { x: 520, y: 790, w: 230, h: 300 },
    floorColor: 0x1a263b,
    accentColor: 0x38bdf8,
  },
  {
    id: "upper_engine",
    name: "Upper Engine",
    rect: { x: 280, y: 160, w: 340, h: 320 },
    floorColor: 0x2d2238,
    accentColor: 0xf59e0b,
  },
  {
    id: "medbay",
    name: "MedBay",
    rect: { x: 780, y: 500, w: 310, h: 310 },
    floorColor: 0x13353f,
    accentColor: 0x22d3ee,
  },
];

/** Wide 130px corridors with >= 60px room overlaps so every doorway is 100% snag-free */
export const SHIP_CORRIDORS: readonly MapRect[] = [
  // C1: Upper Engine <-> Cafeteria top hall
  { x: 560, y: 240, w: 700, h: 130 },
  // C2: MedBay vertical connector up to C1
  { x: 870, y: 310, w: 130, h: 250 },
  // C3: Left vertical spine: Upper Engine <-> Reactor/Security <-> Lower Engine
  { x: 385, y: 420, w: 130, h: 1020 },
  // C4: Reactor <-> left spine <-> Security continuous bridge
  { x: 330, y: 890, w: 250, h: 130 },
  // C5: Center vertical spine: Cafeteria <-> Storage
  { x: 1455, y: 520, w: 130, h: 760 },
  // C6: Lower horizontal hall: Lower Engine <-> Storage
  { x: 560, y: 1475, w: 760, h: 130 },
  // C7: Electrical vertical connector down to C6
  { x: 880, y: 1320, w: 130, h: 220 },
  // C8: Center spine <-> Admin hall
  { x: 1525, y: 925, w: 215, h: 130 },
  // C9: Cafeteria right <-> Weapons hall
  { x: 1780, y: 240, w: 320, h: 130 },
  // C10: East vertical spine: Weapons <-> O2/Nav/Admin <-> Shields
  { x: 2340, y: 240, w: 130, h: 1120 },
  // C11: O2 <-> East spine <-> Navigation bridge
  { x: 2290, y: 690, w: 410, h: 130 },
  // C12: Admin <-> East spine shortcut
  { x: 1960, y: 925, w: 450, h: 130 },
  // C13: Storage <-> Shields lower-right hall
  { x: 1660, y: 1380, w: 600, h: 130 },
  // C14: Comms vertical connector up to C13
  { x: 1815, y: 1450, w: 130, h: 180 },
];

export const WALKABLE_RECTS: readonly MapRect[] = [
  ...SHIP_ROOMS.map((r) => r.rect),
  ...SHIP_CORRIDORS,
];

/** 20 diverse tasks distributed across all 14 Starship rooms! */
export const TASK_STATIONS: readonly TaskStationDef[] = [
  {
    id: "task_cafe_wires",
    roomId: "cafeteria",
    title: "Fix Cafeteria Wiring",
    miniGame: "wiring",
    x: 1275,
    y: 165,
  },
  {
    id: "task_cafe_download",
    roomId: "cafeteria",
    title: "Upload Cafe Logs",
    miniGame: "download",
    x: 1765,
    y: 165,
  },
  {
    id: "task_weapons_asteroids",
    roomId: "weapons",
    title: "Clear Asteroids",
    miniGame: "asteroids",
    x: 2225,
    y: 185,
  },
  {
    id: "task_weapons_download",
    roomId: "weapons",
    title: "Download Weapon Telemetry",
    miniGame: "download",
    x: 2105,
    y: 365,
  },
  {
    id: "task_o2_filter",
    roomId: "o2",
    title: "Clean O2 Filter",
    miniGame: "o2_filter",
    x: 2115,
    y: 650,
  },
  {
    id: "task_nav_chart",
    roomId: "navigation",
    title: "Chart Starship Course",
    miniGame: "download",
    x: 2945,
    y: 680,
  },
  {
    id: "task_nav_manifolds",
    roomId: "navigation",
    title: "Stabilize Steering",
    miniGame: "manifolds",
    x: 2945,
    y: 915,
  },
  {
    id: "task_shields_prime",
    roomId: "shields",
    title: "Prime Shields",
    miniGame: "prime_shields",
    x: 2475,
    y: 1465,
  },
  {
    id: "task_comms_download",
    roomId: "comms",
    title: "Download Comms Signal",
    miniGame: "download",
    x: 1985,
    y: 1755,
  },
  {
    id: "task_comms_calibrate",
    roomId: "comms",
    title: "Tune Satellite Array",
    miniGame: "calibrate",
    x: 1775,
    y: 1755,
  },
  {
    id: "task_storage_download",
    roomId: "storage",
    title: "Sync Cargo Manifest",
    miniGame: "download",
    x: 1345,
    y: 1605,
  },
  {
    id: "task_storage_wires",
    roomId: "storage",
    title: "Fix Cargo Wiring",
    miniGame: "wiring",
    x: 1630,
    y: 1290,
  },
  {
    id: "task_admin_swipe",
    roomId: "admin",
    title: "Swipe Admin Keycard",
    miniGame: "card_swipe",
    x: 1945,
    y: 910,
  },
  {
    id: "task_elec_wires",
    roomId: "electrical",
    title: "Fix Electrical Wiring",
    miniGame: "wiring",
    x: 845,
    y: 1125,
  },
  {
    id: "task_elec_calibrate",
    roomId: "electrical",
    title: "Calibrate Distributor",
    miniGame: "calibrate",
    x: 1035,
    y: 1125,
  },
  {
    id: "task_lower_fuel",
    roomId: "lower_engine",
    title: "Align Lower Engine",
    miniGame: "calibrate",
    x: 355,
    y: 1625,
  },
  {
    id: "task_reactor_manifolds",
    roomId: "reactor",
    title: "Unlock Manifolds",
    miniGame: "manifolds",
    x: 165,
    y: 830,
  },
  {
    id: "task_reactor_start",
    roomId: "reactor",
    title: "Start Reactor Core",
    miniGame: "manifolds",
    x: 165,
    y: 1120,
  },
  {
    id: "task_security_wires",
    roomId: "security",
    title: "Fix Security Feeds",
    miniGame: "wiring",
    x: 580,
    y: 1030,
  },
  {
    id: "task_upper_align",
    roomId: "upper_engine",
    title: "Align Upper Engine",
    miniGame: "calibrate",
    x: 355,
    y: 230,
  },
  {
    id: "task_medbay_scan",
    roomId: "medbay",
    title: "Submit MedBay Scan",
    miniGame: "medbay_scan",
    x: 910,
    y: 675,
  },
];

/** 10 Vents across 3 connected tactical networks! */
export const SHIP_VENTS: readonly VentDef[] = [
  // Network 1 — Classic Skeld Triangle: Electrical <-> MedBay <-> Security
  {
    id: "vent_elec",
    roomId: "electrical",
    x: 845,
    y: 1275,
    links: ["vent_medbay", "vent_security"],
  },
  {
    id: "vent_medbay",
    roomId: "medbay",
    x: 835,
    y: 745,
    links: ["vent_elec", "vent_security"],
  },
  {
    id: "vent_security",
    roomId: "security",
    x: 580,
    y: 855,
    links: ["vent_elec", "vent_medbay"],
  },
  // Network 2 — West & Central Wing: Upper Engine <-> Reactor <-> Lower Engine <-> Cafeteria
  {
    id: "vent_upper",
    roomId: "upper_engine",
    x: 550,
    y: 215,
    links: ["vent_reactor", "vent_cafe"],
  },
  {
    id: "vent_reactor",
    roomId: "reactor",
    x: 265,
    y: 805,
    links: ["vent_upper", "vent_lower"],
  },
  {
    id: "vent_lower",
    roomId: "lower_engine",
    x: 550,
    y: 1635,
    links: ["vent_reactor", "vent_cafe"],
  },
  {
    id: "vent_cafe",
    roomId: "cafeteria",
    x: 1765,
    y: 515,
    links: ["vent_upper", "vent_weapons", "vent_admin"],
  },
  // Network 3 — East Wing: Weapons <-> Navigation <-> Shields <-> Admin
  {
    id: "vent_weapons",
    roomId: "weapons",
    x: 2105,
    y: 185,
    links: ["vent_nav", "vent_cafe"],
  },
  {
    id: "vent_nav",
    roomId: "navigation",
    x: 2725,
    y: 625,
    links: ["vent_weapons", "vent_shields"],
  },
  {
    id: "vent_shields",
    roomId: "shields",
    x: 2265,
    y: 1540,
    links: ["vent_nav", "vent_admin"],
  },
  {
    id: "vent_admin",
    roomId: "admin",
    x: 1745,
    y: 1085,
    links: ["vent_shields", "vent_cafe"],
  },
];

export const SABOTAGE_CONSOLES: readonly SabotageConsoleDef[] = [
  { id: "lights", roomId: "electrical", title: "Fix Lights Panel", x: 945, y: 1215 },
  { id: "reactor", roomId: "reactor", title: "Stabilize Reactor Core", x: 245, y: 980 },
  { id: "o2", roomId: "o2", title: "Restore O2 Scrubber", x: 2195, y: 745 },
];

/** 4 Live CCTV Hallway Security Cameras! */
export const SECURITY_CAMERAS: readonly SecurityCameraDef[] = [
  { id: "cam_upper", label: "CAM 1 • MedBay / Upper Hall", x: 935, y: 305 },
  { id: "cam_west", label: "CAM 2 • Reactor / Security Hall", x: 450, y: 955 },
  { id: "cam_center", label: "CAM 3 • Admin / Central Hall", x: 1520, y: 990 },
  { id: "cam_east", label: "CAM 4 • Nav / O2 Junction", x: 2405, y: 755 },
];

/** 3 Live Interactive Ship Utility Consoles (Cams, Admin Radar, MedBay Vitals) */
export const UTILITY_CONSOLES: readonly UtilityConsoleDef[] = [
  { id: "cams", roomId: "security", title: "Security CCTV Cams", x: 690, y: 865 },
  { id: "admin_map", roomId: "admin", title: "Admin Crew Radar", x: 1845, y: 990 },
  { id: "vitals", roomId: "medbay", title: "MedBay Vitals ECG", x: 1025, y: 565 },
];

/** Connected orthogonal waypoint graph so NPC Bots glide cleanly through the dead-center of every doorway */
export const MAP_WAYPOINTS: readonly WaypointNode[] = [
  {
    id: "wp_cafe",
    x: 1520,
    y: 440,
    roomId: "cafeteria",
    neighbors: ["wp_cafe_w", "wp_cafe_e", "wp_mid_spine"],
  },
  { id: "wp_cafe_w", x: 1260, y: 305, roomId: "cafeteria", neighbors: ["wp_cafe", "wp_top_hall"] },
  { id: "wp_cafe_e", x: 1780, y: 305, roomId: "cafeteria", neighbors: ["wp_cafe", "wp_weapons"] },
  { id: "wp_top_hall", x: 935, y: 305, neighbors: ["wp_cafe_w", "wp_medbay", "wp_upper"] },
  { id: "wp_medbay", x: 935, y: 655, roomId: "medbay", neighbors: ["wp_top_hall"] },
  {
    id: "wp_upper",
    x: 450,
    y: 305,
    roomId: "upper_engine",
    neighbors: ["wp_top_hall", "wp_left_mid"],
  },
  {
    id: "wp_left_mid",
    x: 450,
    y: 955,
    neighbors: ["wp_upper", "wp_reactor", "wp_security", "wp_lower"],
  },
  { id: "wp_reactor", x: 245, y: 955, roomId: "reactor", neighbors: ["wp_left_mid"] },
  { id: "wp_security", x: 635, y: 955, roomId: "security", neighbors: ["wp_left_mid"] },
  {
    id: "wp_lower",
    x: 450,
    y: 1540,
    roomId: "lower_engine",
    neighbors: ["wp_left_mid", "wp_bot_hall"],
  },
  { id: "wp_bot_hall", x: 945, y: 1540, neighbors: ["wp_lower", "wp_electrical", "wp_storage_w"] },
  { id: "wp_electrical", x: 945, y: 1220, roomId: "electrical", neighbors: ["wp_bot_hall"] },
  { id: "wp_mid_spine", x: 1520, y: 990, neighbors: ["wp_cafe", "wp_storage", "wp_admin"] },
  {
    id: "wp_storage_w",
    x: 1350,
    y: 1540,
    roomId: "storage",
    neighbors: ["wp_bot_hall", "wp_storage"],
  },
  {
    id: "wp_storage",
    x: 1520,
    y: 1445,
    roomId: "storage",
    neighbors: ["wp_mid_spine", "wp_storage_w", "wp_comms_hall"],
  },
  {
    id: "wp_comms_hall",
    x: 1880,
    y: 1445,
    neighbors: ["wp_storage", "wp_comms", "wp_shields"],
  },
  { id: "wp_comms", x: 1880, y: 1705, roomId: "comms", neighbors: ["wp_comms_hall"] },
  {
    id: "wp_shields",
    x: 2405,
    y: 1445,
    roomId: "shields",
    neighbors: ["wp_comms_hall", "wp_east_admin"],
  },
  {
    id: "wp_admin",
    x: 1850,
    y: 990,
    roomId: "admin",
    neighbors: ["wp_mid_spine", "wp_east_admin"],
  },
  {
    id: "wp_east_admin",
    x: 2405,
    y: 990,
    neighbors: ["wp_admin", "wp_east_o2", "wp_shields"],
  },
  {
    id: "wp_east_o2",
    x: 2405,
    y: 755,
    neighbors: ["wp_weapons_e", "wp_o2", "wp_nav", "wp_east_admin"],
  },
  { id: "wp_o2", x: 2195, y: 755, roomId: "o2", neighbors: ["wp_east_o2"] },
  { id: "wp_nav", x: 2820, y: 755, roomId: "navigation", neighbors: ["wp_east_o2"] },
  {
    id: "wp_weapons",
    x: 2220,
    y: 305,
    roomId: "weapons",
    neighbors: ["wp_cafe_e", "wp_weapons_e"],
  },
  {
    id: "wp_weapons_e",
    x: 2405,
    y: 305,
    neighbors: ["wp_weapons", "wp_east_o2"],
  },
];

const WAYPOINT_BY_ID = new Map(MAP_WAYPOINTS.map((w) => [w.id, w]));

export function isPointInRect(x: number, y: number, r: MapRect, margin = 0): boolean {
  return (
    x >= r.x + margin && x <= r.x + r.w - margin && y >= r.y + margin && y <= r.y + r.h - margin
  );
}

export function isWalkable(x: number, y: number): boolean {
  // Check against walkable rects with small inner wall margin so bean radius doesn't clip visually
  for (const r of WALKABLE_RECTS) {
    if (isPointInRect(x, y, r, 14)) {
      return true;
    }
  }
  return false;
}

/** Smooth wall-sliding + doorway corner-nudge assist for alive players; ghosts fly freely */
export function moveWithCollision(
  prevX: number,
  prevY: number,
  nextX: number,
  nextY: number,
  isGhost: boolean,
): { x: number; y: number } {
  const cx = Math.max(70, Math.min(MAP_WIDTH - 70, nextX));
  const cy = Math.max(70, Math.min(MAP_HEIGHT - 70, nextY));
  if (isGhost) {
    return { x: cx, y: cy };
  }
  if (isWalkable(cx, cy)) {
    return { x: cx, y: cy };
  }
  // Try sliding along X only
  if (isWalkable(cx, prevY)) {
    return { x: cx, y: prevY };
  }
  // Try sliding along Y only
  if (isWalkable(prevX, cy)) {
    return { x: prevX, y: cy };
  }

  // Doorway corner-nudge assist: if pushing nearly straight into a corner near an opening,
  // gently glide sideways toward the doorway so players never snag on doorframes!
  const dx = cx - prevX;
  const dy = cy - prevY;
  const step = Math.hypot(dx, dy);
  if (step > 0.2) {
    const nudge = Math.min(step * 0.9, 6);
    if (Math.abs(dx) >= Math.abs(dy)) {
      for (const probe of [12, 24, 34]) {
        if (isWalkable(cx, prevY + probe) && isWalkable(prevX, prevY + nudge)) {
          return { x: prevX, y: prevY + nudge };
        }
        if (isWalkable(cx, prevY - probe) && isWalkable(prevX, prevY - nudge)) {
          return { x: prevX, y: prevY - nudge };
        }
      }
    } else {
      for (const probe of [12, 24, 34]) {
        if (isWalkable(prevX + probe, cy) && isWalkable(prevX + nudge, prevY)) {
          return { x: prevX + nudge, y: prevY };
        }
        if (isWalkable(prevX - probe, cy) && isWalkable(prevX - nudge, prevY)) {
          return { x: prevX - nudge, y: prevY };
        }
      }
    }
  }
  return { x: prevX, y: prevY };
}

export function getRoomAt(x: number, y: number): ShipRoomDef | null {
  for (const room of SHIP_ROOMS) {
    if (isPointInRect(x, y, room.rect, 0)) {
      return room;
    }
  }
  return null;
}

export function getRoomNameAt(x: number, y: number): string {
  return getRoomAt(x, y)?.name ?? "Hallway";
}

export function getCafeteriaSpawn(
  slotIndex: number,
  totalPlayers: number,
): { x: number; y: number } {
  const angle = (slotIndex / Math.max(1, totalPlayers)) * Math.PI * 2 - Math.PI / 2;
  const rx = 165;
  const ry = 122;
  return {
    x: Math.round(EMERGENCY_BUTTON_POS.x + Math.cos(angle) * rx),
    y: Math.round(EMERGENCY_BUTTON_POS.y + Math.sin(angle) * ry),
  };
}

export function findNearestWaypoint(x: number, y: number): WaypointNode {
  let best = MAP_WAYPOINTS[0]!;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const wp of MAP_WAYPOINTS) {
    const d = Math.hypot(wp.x - x, wp.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = wp;
    }
  }
  return best;
}

/** BFS shortest path along ship corridors so NPC Bots smoothly walk between any two rooms */
export function findPathWaypoints(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): Array<{ x: number; y: number }> {
  const startWp = findNearestWaypoint(fromX, fromY);
  const endWp = findNearestWaypoint(toX, toY);

  if (startWp.id === endWp.id) {
    return [{ x: toX, y: toY }];
  }

  const queue: string[] = [startWp.id];
  const parent = new Map<string, string | null>([[startWp.id, null]]);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === endWp.id) break;
    const node = WAYPOINT_BY_ID.get(cur);
    if (!node) continue;
    for (const nxt of node.neighbors) {
      if (!parent.has(nxt)) {
        parent.set(nxt, cur);
        queue.push(nxt);
      }
    }
  }

  if (!parent.has(endWp.id)) {
    return [{ x: toX, y: toY }];
  }

  const chain: WaypointNode[] = [];
  let cursor: string | null = endWp.id;
  while (cursor) {
    const node = WAYPOINT_BY_ID.get(cursor);
    if (node) chain.push(node);
    cursor = parent.get(cursor) ?? null;
  }
  chain.reverse();

  // Drop first waypoint if we're already super close to it
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < chain.length; i++) {
    const wp = chain[i]!;
    if (i === 0 && Math.hypot(wp.x - fromX, wp.y - fromY) < 90) continue;
    pts.push({ x: wp.x, y: wp.y });
  }
  pts.push({ x: toX, y: toY });
  return pts;
}

export interface MapRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export type RoomId =
  | "cafeteria"
  | "medbay"
  | "upper_engine"
  | "reactor"
  | "security"
  | "lower_engine"
  | "electrical"
  | "storage"
  | "admin"
  | "navigation";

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
  | "calibrate";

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

export interface SabotageConsoleDef {
  readonly id: "lights" | "reactor";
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

export const MAP_WIDTH = 2400;
export const MAP_HEIGHT = 1500;
export const PLAYER_RADIUS = 20;

export const EMERGENCY_BUTTON_POS = { x: 1200, y: 310 } as const;

/**
 * Handcrafted Skeld-inspired Starship Vault layout (10 interconnected rooms + wide corridors).
 * Every corridor overlaps its neighboring rooms cleanly so walkability union is 100% seamless.
 */
export const SHIP_ROOMS: readonly ShipRoomDef[] = [
  {
    id: "cafeteria",
    name: "Cafeteria",
    rect: { x: 930, y: 90, w: 540, h: 430 },
    floorColor: 0x263248,
    accentColor: 0x38bdf8,
    spawnable: true,
  },
  {
    id: "medbay",
    name: "MedBay",
    rect: { x: 640, y: 420, w: 250, h: 260 },
    floorColor: 0x16343d,
    accentColor: 0x22d3ee,
  },
  {
    id: "upper_engine",
    name: "Upper Engine",
    rect: { x: 260, y: 120, w: 300, h: 270 },
    floorColor: 0x2d2438,
    accentColor: 0xf59e0b,
  },
  {
    id: "reactor",
    name: "Reactor",
    rect: { x: 80, y: 510, w: 260, h: 420 },
    floorColor: 0x261a3b,
    accentColor: 0xa855f7,
  },
  {
    id: "security",
    name: "Security",
    rect: { x: 430, y: 560, w: 180, h: 260 },
    floorColor: 0x1e293b,
    accentColor: 0x60a5fa,
  },
  {
    id: "lower_engine",
    name: "Lower Engine",
    rect: { x: 260, y: 1040, w: 300, h: 270 },
    floorColor: 0x2d2438,
    accentColor: 0xf59e0b,
  },
  {
    id: "electrical",
    name: "Electrical",
    rect: { x: 660, y: 840, w: 270, h: 280 },
    floorColor: 0x2e2a17,
    accentColor: 0xfacc15,
  },
  {
    id: "storage",
    name: "Storage",
    rect: { x: 1010, y: 940, w: 390, h: 420 },
    floorColor: 0x2a2420,
    accentColor: 0xfb923c,
  },
  {
    id: "admin",
    name: "Admin",
    rect: { x: 1490, y: 650, w: 310, h: 290 },
    floorColor: 0x18342b,
    accentColor: 0x34d399,
  },
  {
    id: "navigation",
    name: "Navigation",
    rect: { x: 1930, y: 460, w: 340, h: 440 },
    floorColor: 0x192742,
    accentColor: 0x818cf8,
  },
];

/** Wide 120–130px corridors with generous 60px room overlaps so every doorway is 100% snag-free */
export const SHIP_CORRIDORS: readonly MapRect[] = [
  // Upper Engine <-> Cafeteria top hall
  { x: 500, y: 190, w: 490, h: 120 },
  // MedBay vertical connector up to top hall
  { x: 700, y: 250, w: 120, h: 230 },
  // Left vertical spine: Upper Engine <-> Reactor/Security <-> Lower Engine
  { x: 340, y: 330, w: 120, h: 770 },
  // Reactor <-> left spine <-> Security continuous bridge
  { x: 280, y: 640, w: 220, h: 120 },
  // Center vertical spine: Cafeteria <-> Storage
  { x: 1135, y: 460, w: 130, h: 540 },
  // Lower horizontal hall: Lower Engine <-> Storage
  { x: 500, y: 1130, w: 570, h: 120 },
  // Electrical entrance down to lower hall
  { x: 740, y: 1060, w: 120, h: 130 },
  // Center hall <-> Admin bridge
  { x: 1205, y: 720, w: 350, h: 120 },
  // Cafeteria right <-> Navigation upper-right corridor
  { x: 1410, y: 240, w: 610, h: 120 },
  { x: 1890, y: 240, w: 130, h: 280 },
  // Storage right <-> Navigation lower-right corridor
  { x: 1340, y: 1080, w: 680, h: 120 },
  { x: 1890, y: 840, w: 130, h: 360 },
  // Admin <-> Navigation direct east connector
  { x: 1740, y: 720, w: 250, h: 120 },
];

export const WALKABLE_RECTS: readonly MapRect[] = [
  ...SHIP_ROOMS.map((r) => r.rect),
  ...SHIP_CORRIDORS,
];

export const TASK_STATIONS: readonly TaskStationDef[] = [
  {
    id: "task_cafe_wires",
    roomId: "cafeteria",
    title: "Fix Cafeteria Wiring",
    miniGame: "wiring",
    x: 1000,
    y: 145,
  },
  {
    id: "task_cafe_download",
    roomId: "cafeteria",
    title: "Upload Cafe Logs",
    miniGame: "download",
    x: 1405,
    y: 155,
  },
  {
    id: "task_medbay_scan",
    roomId: "medbay",
    title: "Submit MedBay Scan",
    miniGame: "medbay_scan",
    x: 765,
    y: 565,
  },
  {
    id: "task_upper_align",
    roomId: "upper_engine",
    title: "Align Upper Engine",
    miniGame: "calibrate",
    x: 330,
    y: 185,
  },
  {
    id: "task_reactor_manifolds",
    roomId: "reactor",
    title: "Unlock Manifolds",
    miniGame: "manifolds",
    x: 155,
    y: 635,
  },
  {
    id: "task_reactor_start",
    roomId: "reactor",
    title: "Start Reactor Core",
    miniGame: "manifolds",
    x: 155,
    y: 810,
  },
  {
    id: "task_security_wires",
    roomId: "security",
    title: "Fix Security Feeds",
    miniGame: "wiring",
    x: 525,
    y: 615,
  },
  {
    id: "task_lower_fuel",
    roomId: "lower_engine",
    title: "Calibrate Lower Engine",
    miniGame: "calibrate",
    x: 335,
    y: 1230,
  },
  {
    id: "task_elec_wires",
    roomId: "electrical",
    title: "Fix Electrical Wiring",
    miniGame: "wiring",
    x: 735,
    y: 895,
  },
  {
    id: "task_elec_calibrate",
    roomId: "electrical",
    title: "Calibrate Distributor",
    miniGame: "calibrate",
    x: 870,
    y: 900,
  },
  {
    id: "task_storage_download",
    roomId: "storage",
    title: "Sync Cargo Manifest",
    miniGame: "download",
    x: 1280,
    y: 1285,
  },
  {
    id: "task_admin_swipe",
    roomId: "admin",
    title: "Swipe Admin Keycard",
    miniGame: "card_swipe",
    x: 1645,
    y: 745,
  },
  {
    id: "task_nav_chart",
    roomId: "navigation",
    title: "Chart Starship Course",
    miniGame: "download",
    x: 2175,
    y: 600,
  },
  {
    id: "task_nav_manifolds",
    roomId: "navigation",
    title: "Stabilize Steering",
    miniGame: "manifolds",
    x: 2175,
    y: 770,
  },
];

export const SHIP_VENTS: readonly VentDef[] = [
  // Classic Skeld Triangle: Electrical <-> MedBay <-> Security
  {
    id: "vent_elec",
    roomId: "electrical",
    x: 705,
    y: 950,
    links: ["vent_medbay", "vent_security"],
  },
  { id: "vent_medbay", roomId: "medbay", x: 690, y: 625, links: ["vent_elec", "vent_security"] },
  { id: "vent_security", roomId: "security", x: 480, y: 775, links: ["vent_elec", "vent_medbay"] },
  // Outer Wing Network: Upper Engine <-> Reactor <-> Lower Engine <-> Navigation <-> Cafeteria
  {
    id: "vent_upper",
    roomId: "upper_engine",
    x: 490,
    y: 165,
    links: ["vent_reactor", "vent_cafe"],
  },
  { id: "vent_reactor", roomId: "reactor", x: 225, y: 560, links: ["vent_upper", "vent_lower"] },
  {
    id: "vent_lower",
    roomId: "lower_engine",
    x: 490,
    y: 1255,
    links: ["vent_reactor", "vent_nav"],
  },
  { id: "vent_nav", roomId: "navigation", x: 2010, y: 520, links: ["vent_cafe", "vent_lower"] },
  { id: "vent_cafe", roomId: "cafeteria", x: 1410, y: 465, links: ["vent_upper", "vent_nav"] },
];

export const SABOTAGE_CONSOLES: readonly SabotageConsoleDef[] = [
  { id: "lights", roomId: "electrical", title: "Fix Lights Panel", x: 805, y: 970 },
  { id: "reactor", roomId: "reactor", title: "Stabilize Reactor", x: 215, y: 720 },
];

/** Connected orthogonal waypoint graph so NPC Bots pathfind cleanly through the dead-center of every doorway */
export const MAP_WAYPOINTS: readonly WaypointNode[] = [
  {
    id: "wp_cafe",
    x: 1200,
    y: 410,
    roomId: "cafeteria",
    neighbors: ["wp_cafe_w", "wp_mid_spine", "wp_cafe_e"],
  },
  { id: "wp_cafe_w", x: 980, y: 250, roomId: "cafeteria", neighbors: ["wp_cafe", "wp_top_hall"] },
  { id: "wp_cafe_e", x: 1420, y: 300, roomId: "cafeteria", neighbors: ["wp_cafe", "wp_ne_corner"] },
  { id: "wp_top_hall", x: 760, y: 250, neighbors: ["wp_cafe_w", "wp_medbay", "wp_upper"] },
  { id: "wp_medbay", x: 760, y: 530, roomId: "medbay", neighbors: ["wp_top_hall"] },
  {
    id: "wp_upper",
    x: 400,
    y: 250,
    roomId: "upper_engine",
    neighbors: ["wp_top_hall", "wp_left_mid"],
  },
  {
    id: "wp_left_mid",
    x: 400,
    y: 700,
    neighbors: ["wp_upper", "wp_reactor", "wp_security", "wp_lower"],
  },
  { id: "wp_reactor", x: 215, y: 700, roomId: "reactor", neighbors: ["wp_left_mid"] },
  { id: "wp_security", x: 520, y: 700, roomId: "security", neighbors: ["wp_left_mid"] },
  {
    id: "wp_lower",
    x: 400,
    y: 1185,
    roomId: "lower_engine",
    neighbors: ["wp_left_mid", "wp_bot_hall"],
  },
  { id: "wp_bot_hall", x: 800, y: 1185, neighbors: ["wp_lower", "wp_electrical", "wp_storage"] },
  { id: "wp_electrical", x: 800, y: 980, roomId: "electrical", neighbors: ["wp_bot_hall"] },
  { id: "wp_mid_spine", x: 1200, y: 780, neighbors: ["wp_cafe", "wp_storage", "wp_admin"] },
  {
    id: "wp_storage",
    x: 1200,
    y: 1185,
    roomId: "storage",
    neighbors: ["wp_mid_spine", "wp_bot_hall", "wp_storage_e"],
  },
  {
    id: "wp_storage_e",
    x: 1350,
    y: 1140,
    roomId: "storage",
    neighbors: ["wp_storage", "wp_se_corner"],
  },
  {
    id: "wp_admin",
    x: 1645,
    y: 780,
    roomId: "admin",
    neighbors: ["wp_mid_spine", "wp_east_spine"],
  },
  { id: "wp_ne_corner", x: 1955, y: 300, neighbors: ["wp_cafe_e", "wp_nav_top"] },
  {
    id: "wp_nav_top",
    x: 1955,
    y: 540,
    roomId: "navigation",
    neighbors: ["wp_ne_corner", "wp_nav"],
  },
  {
    id: "wp_nav",
    x: 2080,
    y: 680,
    roomId: "navigation",
    neighbors: ["wp_nav_top", "wp_east_spine", "wp_nav_bot"],
  },
  {
    id: "wp_nav_bot",
    x: 1955,
    y: 820,
    roomId: "navigation",
    neighbors: ["wp_nav", "wp_east_spine", "wp_se_corner"],
  },
  { id: "wp_east_spine", x: 1955, y: 780, neighbors: ["wp_admin", "wp_nav", "wp_nav_bot"] },
  { id: "wp_se_corner", x: 1955, y: 1140, neighbors: ["wp_storage_e", "wp_nav_bot"] },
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

/** Smooth wall-sliding movement clamp for alive players; ghosts fly freely within ship bounds */
export function moveWithCollision(
  prevX: number,
  prevY: number,
  nextX: number,
  nextY: number,
  isGhost: boolean,
): { x: number; y: number } {
  const cx = Math.max(60, Math.min(MAP_WIDTH - 60, nextX));
  const cy = Math.max(60, Math.min(MAP_HEIGHT - 60, nextY));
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
  const rx = 148;
  const ry = 108;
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

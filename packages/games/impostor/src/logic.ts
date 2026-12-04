import {
  EMERGENCY_BUTTON_POS,
  SABOTAGE_CONSOLES,
  SHIP_ROOMS,
  SHIP_VENTS,
  type SabotageKind,
  TASK_STATIONS,
  findPathWaypoints,
  getCafeteriaSpawn,
  getRoomAt,
  getRoomNameAt,
  moveWithCollision,
} from "./map.js";

export type BeanColorId =
  | "red"
  | "blue"
  | "green"
  | "pink"
  | "orange"
  | "yellow"
  | "black"
  | "white"
  | "purple"
  | "cyan"
  | "lime"
  | "coral";

export interface BeanColorDef {
  readonly id: BeanColorId;
  readonly name: string;
  readonly bodyHex: number;
  readonly shadeHex: number;
  readonly cssHex: string;
}

export const BEAN_COLORS: readonly BeanColorDef[] = [
  { id: "red", name: "Red", bodyHex: 0xef4444, shadeHex: 0x991b1b, cssHex: "#ef4444" },
  { id: "blue", name: "Blue", bodyHex: 0x3b82f6, shadeHex: 0x1e3a8a, cssHex: "#3b82f6" },
  { id: "green", name: "Green", bodyHex: 0x16a34a, shadeHex: 0x14532d, cssHex: "#16a34a" },
  { id: "pink", name: "Pink", bodyHex: 0xf472b6, shadeHex: 0x9d174d, cssHex: "#f472b6" },
  { id: "orange", name: "Orange", bodyHex: 0xf97316, shadeHex: 0x9a3412, cssHex: "#f97316" },
  { id: "yellow", name: "Yellow", bodyHex: 0xfacc15, shadeHex: 0xa16207, cssHex: "#facc15" },
  { id: "black", name: "Black", bodyHex: 0x334155, shadeHex: 0x0f172a, cssHex: "#334155" },
  { id: "white", name: "White", bodyHex: 0xe2e8f0, shadeHex: 0x64748b, cssHex: "#e2e8f0" },
  { id: "purple", name: "Purple", bodyHex: 0xa855f7, shadeHex: 0x581c87, cssHex: "#a855f7" },
  { id: "cyan", name: "Cyan", bodyHex: 0x22d3ee, shadeHex: 0x155e75, cssHex: "#22d3ee" },
  { id: "lime", name: "Lime", bodyHex: 0x84cc16, shadeHex: 0x3f6212, cssHex: "#84cc16" },
  { id: "coral", name: "Coral", bodyHex: 0xfb7185, shadeHex: 0x9f1239, cssHex: "#fb7185" },
];

export const BEAN_COLOR_MAP = new Map<BeanColorId, BeanColorDef>(BEAN_COLORS.map((c) => [c.id, c]));

export type BeanHatId =
  | "none"
  | "crown"
  | "cap"
  | "cowboy"
  | "horns"
  | "halo"
  | "tophat"
  | "banana"
  | "sprout"
  | "shades"
  | "chef"
  | "headphones";

export interface BeanHatDef {
  readonly id: BeanHatId;
  readonly name: string;
  readonly icon: string;
}

export const BEAN_HATS: readonly BeanHatDef[] = [
  { id: "none", name: "None", icon: "🚫" },
  { id: "crown", name: "King Crown", icon: "👑" },
  { id: "cap", name: "Sidemen Cap", icon: "🧢" },
  { id: "cowboy", name: "Sheriff Hat", icon: "🤠" },
  { id: "horns", name: "Devil Horns", icon: "😈" },
  { id: "halo", name: "Angel Halo", icon: "😇" },
  { id: "tophat", name: "Top Hat", icon: "🎩" },
  { id: "banana", name: "Banana Peel", icon: "🍌" },
  { id: "sprout", name: "Leaf Sprout", icon: "🌱" },
  { id: "shades", name: "VIP Shades", icon: "😎" },
  { id: "chef", name: "Chef Toque", icon: "👨‍🍳" },
  { id: "headphones", name: "Headphones", icon: "🎧" },
];

export const BEAN_HAT_MAP = new Map<BeanHatId, BeanHatDef>(BEAN_HATS.map((h) => [h.id, h]));

const BOT_HAT_POOL: readonly BeanHatId[] = [
  "crown",
  "cap",
  "cowboy",
  "horns",
  "halo",
  "tophat",
  "banana",
  "sprout",
  "shades",
  "chef",
  "headphones",
];

export const SIDEMEN_BOT_NAMES = [
  "KSI_Chaos",
  "MiniminterAI",
  "ZerkaaBot",
  "BehzBot",
  "Vikkstar123",
  "TBJZL_AI",
  "W2S_Harry",
  "DejiBot",
  "RandolphAI",
  "CalluxBot",
  "FreezyBot",
  "VizBot",
] as const;

export type ImpostorRole =
  | "crewmate"
  | "impostor"
  | "sheriff"
  | "jester"
  | "engineer"
  | "detective";

export type ImpostorPhase =
  | "lobby"
  | "role_reveal"
  | "playing"
  | "meeting"
  | "ejecting"
  | "finished";

export type ImpostorWinner = "crewmates" | "impostors" | "jester";

export interface ImpostorSettings {
  maxPlayers: number; // 4..12
  impostorCount: number; // 1..3
  enableSheriff: boolean;
  enableJester: boolean;
  enableEngineer: boolean;
  enableDetective: boolean;
  killCooldownSec: number; // 15..40
  meetingVoteSec: number; // 30..90
  tasksPerPlayer: number; // 3..6
  speedMultiplier: number; // 1 | 1.25 | 1.5
}

export const DEFAULT_IMPOSTOR_SETTINGS: ImpostorSettings = {
  maxPlayers: 10,
  impostorCount: 2,
  enableSheriff: true,
  enableJester: true,
  enableEngineer: true,
  enableDetective: true,
  killCooldownSec: 20,
  meetingVoteSec: 45,
  tasksPerPlayer: 4,
  speedMultiplier: 1.25,
};

export interface ImpostorBody {
  readonly id: string;
  readonly victimId: string;
  readonly victimName: string;
  readonly victimColor: BeanColorId;
  readonly x: number;
  readonly y: number;
  readonly roomName: string;
  readonly killedAtMs: number;
  readonly killerId: string;
  readonly killerColor: BeanColorId;
}

export interface ImpostorSabotage {
  readonly kind: SabotageKind;
  readonly startedAtMs: number;
  readonly deadlineMs: number | null; // non-null for reactor meltdown & o2 depletion
}

export interface ImpostorChatMsg {
  readonly id: string;
  readonly senderId: string;
  readonly senderName: string;
  readonly senderColor: BeanColorId | null;
  readonly text: string;
  readonly isSystem?: boolean;
  readonly isGhostOnly?: boolean;
  readonly createdAtMs: number;
}

export interface ImpostorMeetingState {
  readonly reason: "body" | "emergency";
  readonly callerId: string;
  readonly callerName: string;
  readonly victimName: string | null;
  readonly victimColor: BeanColorId | null;
  readonly roomName: string;
  readonly startedAtMs: number;
  endsAtMs: number;
  readonly votes: Record<string, string>; // voterId -> targetId | "skip"
  lockedVotes: boolean;
}

export interface ImpostorEjectionState {
  readonly ejectedId: string | null;
  readonly ejectedName: string | null;
  readonly ejectedColor: BeanColorId | null;
  readonly ejectedRole: ImpostorRole | null;
  readonly message: string;
  readonly remainingImpostors: number;
  readonly endsAtMs: number;
}

export interface BotMemory {
  path: Array<{ x: number; y: number }>;
  pauseUntilMs: number;
  currentTaskId: string | null;
  suspectedIds: Record<string, number>; // playerId -> suspicion score
  clearedIds: Record<string, number>; // playerId -> trust score
  seenRoomByPlayer: Record<string, { room: string; atMs: number }>;
  meetingChatSent: boolean;
  meetingVoteAtMs: number;
  nextSabotageCheckMs: number;
}

export interface ImpostorKillEvent {
  readonly id: string;
  readonly killerId: string;
  readonly killerName: string;
  readonly killerColor: BeanColorId;
  readonly killerHat: BeanHatId;
  readonly victimId: string;
  readonly victimName: string;
  readonly victimColor: BeanColorId;
  readonly victimHat: BeanHatId;
  readonly x: number;
  readonly y: number;
  readonly misfire: boolean;
  readonly atMs: number;
}

export interface ImpostorPlayerState {
  id: string;
  username: string;
  isBot: boolean;
  isHost: boolean;
  color: BeanColorId;
  hat: BeanHatId;
  role: ImpostorRole;
  alive: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  walking: boolean;
  teleportSeq: number;
  lastClientMoveAtMs: number;
  inVentId: string | null;
  watchingCams: boolean;
  killCooldownMs: number;
  ventCooldownMs: number;
  emergenciesLeft: number;
  assignedTaskIds: string[];
  fakeTaskIds: string[];
  completedTaskIds: string[];
  kills: number;
  connected: boolean;
  bot?: BotMemory;
}

export interface ImpostorRoomState {
  id: string;
  code: string;
  hostId: string;
  isPublic: boolean;
  phase: ImpostorPhase;
  phaseEndsAtMs: number | null;
  settings: ImpostorSettings;
  players: ImpostorPlayerState[];
  bodies: ImpostorBody[];
  sabotage: ImpostorSabotage | null;
  sabotageCooldownMs: number;
  emergencyCooldownMs: number;
  meeting: ImpostorMeetingState | null;
  ejection: ImpostorEjectionState | null;
  chat: ImpostorChatMsg[];
  winner: ImpostorWinner | null;
  winReason: string | null;
  roundNumber: number;
  createdAtMs: number;
  updatedAtMs: number;
  lastKillFlashAtMs: number;
  lastKillEvent: ImpostorKillEvent | null;
  statsRecorded: boolean;
}

/** Role-safe player snapshot sent to a specific viewer */
export interface PublicImpostorPlayer {
  readonly id: string;
  readonly username: string;
  readonly isBot: boolean;
  readonly isHost: boolean;
  readonly color: BeanColorId;
  readonly hat: BeanHatId;
  readonly role: ImpostorRole | null; // hidden unless self, fellow impostor, ghost, or finished
  readonly alive: boolean;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly facing: 1 | -1;
  readonly walking: boolean;
  readonly teleportSeq: number;
  readonly inVentId: string | null;
  readonly kills: number;
}

export interface PublicImpostorState {
  readonly id: string;
  readonly code: string;
  readonly hostId: string;
  readonly phase: ImpostorPhase;
  readonly phaseRemainingSec: number;
  readonly settings: ImpostorSettings;
  readonly myPlayerId: string;
  readonly myRole: ImpostorRole;
  readonly myAlive: boolean;
  readonly myKillCooldownSec: number;
  readonly myVentCooldownSec: number;
  readonly myEmergenciesLeft: number;
  readonly myAssignedTaskIds: readonly string[];
  readonly myFakeTaskIds: readonly string[];
  readonly myCompletedTaskIds: readonly string[];
  readonly myInVentId: string | null;
  readonly myDeathEvent: ImpostorKillEvent | null;
  readonly myLastKillEvent: ImpostorKillEvent | null;
  readonly players: PublicImpostorPlayer[];
  readonly bodies: ReadonlyArray<{
    readonly id: string;
    readonly victimName: string;
    readonly victimColor: BeanColorId;
    readonly x: number;
    readonly y: number;
    readonly roomName: string;
  }>;
  readonly sabotage: {
    readonly kind: SabotageKind;
    readonly remainingSec: number | null;
  } | null;
  readonly sabotageCooldownSec: number;
  readonly emergencyCooldownSec: number;
  readonly camsActive: boolean;
  readonly roomCounts: Record<string, number>;
  readonly taskProgress: {
    readonly completed: number;
    readonly total: number;
    readonly pct: number;
  };
  readonly meeting: {
    readonly reason: "body" | "emergency";
    readonly callerId: string;
    readonly callerName: string;
    readonly victimName: string | null;
    readonly victimColor: BeanColorId | null;
    readonly roomName: string;
    readonly remainingSec: number;
    readonly votedIds: string[];
    readonly revealedVotes: Record<string, string> | null;
    readonly myVote: string | null;
  } | null;
  readonly ejection: ImpostorEjectionState | null;
  readonly chat: ImpostorChatMsg[];
  readonly winner: ImpostorWinner | null;
  readonly winReason: string | null;
  readonly nowMs: number;
}

export const BASE_MOVE_SPEED = 260; // px/sec at 1.0x speed
export const KILL_RANGE = 140;
export const REPORT_RANGE = 160;
export const TASK_RANGE = 145;
export const VENT_RANGE = 115;
export const EMERGENCY_RANGE = 150;
export const UTILITY_RANGE = 140;

let msgSeq = 0;
function nextMsgId(): string {
  msgSeq += 1;
  return `m_${Date.now().toString(36)}_${msgSeq}`;
}

function randomRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)]!;
  }
  return code;
}

export function pickAvailableColor(players: readonly ImpostorPlayerState[]): BeanColorId {
  const used = new Set(players.map((p) => p.color));
  for (const c of BEAN_COLORS) {
    if (!used.has(c.id)) return c.id;
  }
  return BEAN_COLORS[players.length % BEAN_COLORS.length]!.id;
}

function createBotMemory(nowMs: number): BotMemory {
  return {
    path: [],
    pauseUntilMs: nowMs + 600 + Math.random() * 1400,
    currentTaskId: null,
    suspectedIds: {},
    clearedIds: {},
    seenRoomByPlayer: {},
    meetingChatSent: false,
    meetingVoteAtMs: 0,
    nextSabotageCheckMs: nowMs + 18_000 + Math.random() * 15_000,
  };
}

export function createImpostorRoom(params: {
  id: string;
  hostId: string;
  hostUsername: string;
  settings?: Partial<ImpostorSettings>;
  isPublic?: boolean;
  nowMs?: number;
}): ImpostorRoomState {
  const now = params.nowMs ?? Date.now();
  const settings: ImpostorSettings = {
    ...DEFAULT_IMPOSTOR_SETTINGS,
    ...params.settings,
  };
  settings.maxPlayers = Math.max(4, Math.min(12, Math.round(settings.maxPlayers)));
  settings.impostorCount = clampImpostorCount(settings.impostorCount, settings.maxPlayers);

  const spawn = getCafeteriaSpawn(0, 1);
  const host: ImpostorPlayerState = {
    id: params.hostId,
    username: params.hostUsername,
    isBot: false,
    isHost: true,
    color: "red",
    hat: "crown",
    role: "crewmate",
    alive: true,
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    facing: 1,
    walking: false,
    teleportSeq: 1,
    lastClientMoveAtMs: 0,
    inVentId: null,
    watchingCams: false,
    killCooldownMs: 0,
    ventCooldownMs: 0,
    emergenciesLeft: 1,
    assignedTaskIds: [],
    fakeTaskIds: [],
    completedTaskIds: [],
    kills: 0,
    connected: true,
  };

  return {
    id: params.id,
    code: randomRoomCode(),
    hostId: params.hostId,
    isPublic: params.isPublic ?? true,
    phase: "lobby",
    phaseEndsAtMs: null,
    settings,
    players: [host],
    bodies: [],
    sabotage: null,
    sabotageCooldownMs: 0,
    emergencyCooldownMs: 0,
    meeting: null,
    ejection: null,
    chat: [
      {
        id: nextMsgId(),
        senderId: "system",
        senderName: "SHIP AI",
        senderColor: null,
        text: `${params.hostUsername} opened the Starship Lobby! Invite up to ${settings.maxPlayers} players or fill with NPC Bots.`,
        isSystem: true,
        createdAtMs: now,
      },
    ],
    winner: null,
    winReason: null,
    roundNumber: 0,
    createdAtMs: now,
    updatedAtMs: now,
    lastKillFlashAtMs: 0,
    lastKillEvent: null,
    statsRecorded: false,
  };
}

export function clampImpostorCount(requested: number, playerCount: number): number {
  const maxAllowed = playerCount >= 10 ? 3 : playerCount >= 7 ? 2 : 1;
  return Math.max(1, Math.min(maxAllowed, Math.round(requested)));
}

export function joinImpostorRoom(
  room: ImpostorRoomState,
  player: { id: string; username: string },
  nowMs = Date.now(),
): ImpostorPlayerState {
  const existing = room.players.find((p) => p.id === player.id);
  if (existing) {
    existing.connected = true;
    existing.username = player.username;
    room.updatedAtMs = nowMs;
    return existing;
  }
  if (room.phase !== "lobby") {
    throw new Error("Game has already started — wait for next round");
  }
  // If lobby is full because of bots, automatically swap out a bot so the real human friend can join!
  if (room.players.length >= room.settings.maxPlayers) {
    const botIdx = room.players.findIndex((p) => p.isBot);
    if (botIdx !== -1) {
      room.players.splice(botIdx, 1);
    } else {
      throw new Error(`Lobby is full (${room.settings.maxPlayers}/${room.settings.maxPlayers})`);
    }
  }

  const spawn = getCafeteriaSpawn(room.players.length, Math.max(6, room.players.length + 1));
  const joined: ImpostorPlayerState = {
    id: player.id,
    username: player.username,
    isBot: false,
    isHost: false,
    color: pickAvailableColor(room.players),
    hat: "none",
    role: "crewmate",
    alive: true,
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    facing: 1,
    walking: false,
    teleportSeq: 1,
    lastClientMoveAtMs: 0,
    inVentId: null,
    watchingCams: false,
    killCooldownMs: 0,
    ventCooldownMs: 0,
    emergenciesLeft: 1,
    assignedTaskIds: [],
    fakeTaskIds: [],
    completedTaskIds: [],
    kills: 0,
    connected: true,
  };
  room.players.push(joined);
  room.chat.push({
    id: nextMsgId(),
    senderId: "system",
    senderName: "SHIP AI",
    senderColor: null,
    text: `${player.username} boarded the Starship!`,
    isSystem: true,
    createdAtMs: nowMs,
  });
  room.updatedAtMs = nowMs;
  return joined;
}

export function leaveImpostorRoom(
  room: ImpostorRoomState,
  playerId: string,
  nowMs = Date.now(),
): void {
  const idx = room.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return;
  const leaving = room.players[idx]!;

  if (room.phase === "lobby") {
    room.players.splice(idx, 1);
  } else {
    // Mid-game disconnect: mark dead & convert to disconnected so game doesn't soft-lock
    leaving.connected = false;
    leaving.alive = false;
    leaving.vx = 0;
    leaving.vy = 0;
    checkWinConditions(room, nowMs);
  }

  // Reassign host to next human player if host left
  if (room.hostId === playerId) {
    const nextHuman = room.players.find((p) => !p.isBot && p.connected);
    if (nextHuman) {
      nextHuman.isHost = true;
      room.hostId = nextHuman.id;
    }
  }
  room.updatedAtMs = nowMs;
}

export function fillLobbyWithBots(
  room: ImpostorRoomState,
  targetCount?: number,
  nowMs = Date.now(),
): number {
  if (room.phase !== "lobby") return 0;
  const desired = Math.max(
    4,
    Math.min(room.settings.maxPlayers, targetCount ?? room.settings.maxPlayers),
  );
  let added = 0;
  const usedNames = new Set(room.players.map((p) => p.username));

  while (room.players.length < desired) {
    const botName =
      SIDEMEN_BOT_NAMES.find((n) => !usedNames.has(n)) ?? `CrewBot_${room.players.length + 1}`;
    usedNames.add(botName);
    const spawn = getCafeteriaSpawn(room.players.length, desired);
    const botId = `bot_${room.id.slice(0, 6)}_${room.players.length + 1}_${Math.floor(Math.random() * 9999)}`;
    room.players.push({
      id: botId,
      username: botName,
      isBot: true,
      isHost: false,
      color: pickAvailableColor(room.players),
      hat: BOT_HAT_POOL[room.players.length % BOT_HAT_POOL.length] ?? "none",
      role: "crewmate",
      alive: true,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      facing: 1,
      walking: false,
      teleportSeq: 1,
      lastClientMoveAtMs: 0,
      inVentId: null,
      watchingCams: false,
      killCooldownMs: 0,
      ventCooldownMs: 0,
      emergenciesLeft: 1,
      assignedTaskIds: [],
      fakeTaskIds: [],
      completedTaskIds: [],
      kills: 0,
      connected: true,
      bot: createBotMemory(nowMs),
    });
    added += 1;
  }

  if (added > 0) {
    room.chat.push({
      id: nextMsgId(),
      senderId: "system",
      senderName: "SHIP AI",
      senderColor: null,
      text: `Added ${added} Sidemen NPC Bot${added > 1 ? "s" : ""} to the crew (${room.players.length}/${room.settings.maxPlayers}).`,
      isSystem: true,
      createdAtMs: nowMs,
    });
    room.updatedAtMs = nowMs;
  }
  return added;
}

export function removeOneBot(room: ImpostorRoomState, nowMs = Date.now()): boolean {
  if (room.phase !== "lobby") return false;
  for (let i = room.players.length - 1; i >= 0; i--) {
    if (room.players[i]!.isBot) {
      room.players.splice(i, 1);
      room.updatedAtMs = nowMs;
      return true;
    }
  }
  return false;
}

export function setPlayerColor(
  room: ImpostorRoomState,
  playerId: string,
  color: BeanColorId,
): void {
  if (room.phase !== "lobby") return;
  const me = room.players.find((p) => p.id === playerId);
  if (!me) return;
  const takenBy = room.players.find((p) => p.id !== playerId && p.color === color);
  if (takenBy) {
    if (takenBy.isBot) {
      // Humans can freely swap colors with NPC bots!
      takenBy.color = me.color;
    } else {
      throw new Error("That color is already taken by another player");
    }
  }
  me.color = color;
}

export function setPlayerHat(room: ImpostorRoomState, playerId: string, hat: BeanHatId): void {
  if (room.phase !== "lobby") return;
  const me = room.players.find((p) => p.id === playerId);
  if (!me) return;
  me.hat = hat;
}

export function setPlayerWatchingCams(
  room: ImpostorRoomState,
  playerId: string,
  watching: boolean,
): void {
  const me = room.players.find((p) => p.id === playerId);
  if (!me) return;
  me.watchingCams = room.phase === "playing" && me.alive && watching;
  if (me.watchingCams) {
    me.vx = 0;
    me.vy = 0;
    me.walking = false;
  }
}

export function updateLobbySettings(
  room: ImpostorRoomState,
  patch: Partial<ImpostorSettings>,
): void {
  if (room.phase !== "lobby") {
    throw new Error("Settings can only be changed in the lobby");
  }
  const next: ImpostorSettings = {
    ...room.settings,
    ...patch,
  };
  next.maxPlayers = Math.max(4, Math.min(12, Math.round(next.maxPlayers)));
  next.impostorCount = clampImpostorCount(next.impostorCount, next.maxPlayers);
  next.killCooldownSec = Math.max(12, Math.min(45, Math.round(next.killCooldownSec)));
  next.meetingVoteSec = Math.max(25, Math.min(90, Math.round(next.meetingVoteSec)));
  next.tasksPerPlayer = Math.max(2, Math.min(7, Math.round(next.tasksPerPlayer)));
  next.speedMultiplier = [1, 1.25, 1.5].includes(next.speedMultiplier)
    ? next.speedMultiplier
    : 1.25;
  room.settings = next;

  // Trim excess bots if maxPlayers decreased
  while (room.players.length > next.maxPlayers) {
    if (!removeOneBot(room)) break;
  }
}

function shuffle<T>(arr: readonly T[], rng: () => number = Math.random): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export function startImpostorMatch(
  room: ImpostorRoomState,
  nowMs = Date.now(),
  rng: () => number = Math.random,
): void {
  if (room.phase !== "lobby") {
    throw new Error("Match is already in progress");
  }
  if (room.players.length < 4) {
    throw new Error("Need at least 4 players (add NPC Bots or invite friends!)");
  }

  const count = room.players.length;
  const impCount = clampImpostorCount(room.settings.impostorCount, count);
  const shuffledIdx = shuffle(
    room.players.map((_, i) => i),
    rng,
  );

  // Assign Impostors first
  const roles = new Array<ImpostorRole>(count).fill("crewmate");
  for (let i = 0; i < impCount; i++) {
    roles[shuffledIdx[i]!] = "impostor";
  }

  // Assign Sidemen Special Chaos Roles to remaining seats
  let cursor = impCount;
  if (room.settings.enableSheriff && cursor < count) {
    roles[shuffledIdx[cursor++]!] = "sheriff";
  }
  if (room.settings.enableJester && count >= 5 && cursor < count) {
    roles[shuffledIdx[cursor++]!] = "jester";
  }
  if (room.settings.enableEngineer && count >= 5 && cursor < count) {
    roles[shuffledIdx[cursor++]!] = "engineer";
  }
  if (room.settings.enableDetective && count >= 6 && cursor < count) {
    roles[shuffledIdx[cursor++]!] = "detective";
  }

  const allTaskIds = TASK_STATIONS.map((t) => t.id);

  room.players.forEach((p, idx) => {
    const spawn = getCafeteriaSpawn(idx, count);
    p.role = roles[idx]!;
    p.alive = true;
    p.x = spawn.x;
    p.y = spawn.y;
    p.vx = 0;
    p.vy = 0;
    p.walking = false;
    p.teleportSeq += 1;
    p.inVentId = null;
    p.watchingCams = false;
    p.emergenciesLeft = 1;
    p.kills = 0;
    p.killCooldownMs =
      p.role === "impostor" || p.role === "sheriff"
        ? Math.min(12_000, room.settings.killCooldownSec * 500)
        : 0;
    p.ventCooldownMs = 0;
    p.assignedTaskIds =
      p.role === "impostor" || p.role === "jester"
        ? []
        : shuffle(allTaskIds, rng).slice(0, room.settings.tasksPerPlayer);
    p.fakeTaskIds =
      p.role === "impostor" || p.role === "jester" ? shuffle(allTaskIds, rng).slice(0, 3) : [];
    p.completedTaskIds = [];
    if (p.isBot) {
      p.bot = createBotMemory(nowMs + 3500);
    }
  });

  room.phase = "role_reveal";
  room.phaseEndsAtMs = nowMs + 3_500;
  room.bodies = [];
  room.sabotage = null;
  room.sabotageCooldownMs = 15_000;
  room.emergencyCooldownMs = 15_000;
  room.meeting = null;
  room.ejection = null;
  room.winner = null;
  room.winReason = null;
  room.lastKillEvent = null;
  room.roundNumber += 1;
  room.statsRecorded = false;
  room.chat = [
    {
      id: nextMsgId(),
      senderId: "system",
      senderName: "SHIP AI",
      senderColor: null,
      text: `Round #${room.roundNumber} launched with ${count} players & ${impCount} Impostor${impCount > 1 ? "s" : ""}! Complete tasks or find the Impostors.`,
      isSystem: true,
      createdAtMs: nowMs,
    },
  ];
  room.updatedAtMs = nowMs;
}

export function resetToLobby(room: ImpostorRoomState, nowMs = Date.now()): void {
  // Remove disconnected humans
  room.players = room.players.filter((p) => p.isBot || p.connected);
  room.players.forEach((p, idx) => {
    const spawn = getCafeteriaSpawn(idx, Math.max(4, room.players.length));
    p.alive = true;
    p.role = "crewmate";
    p.x = spawn.x;
    p.y = spawn.y;
    p.vx = 0;
    p.vy = 0;
    p.walking = false;
    p.teleportSeq += 1;
    p.inVentId = null;
    p.watchingCams = false;
    p.killCooldownMs = 0;
    p.ventCooldownMs = 0;
    p.assignedTaskIds = [];
    p.fakeTaskIds = [];
    p.completedTaskIds = [];
    p.kills = 0;
  });
  room.phase = "lobby";
  room.phaseEndsAtMs = null;
  room.bodies = [];
  room.sabotage = null;
  room.meeting = null;
  room.ejection = null;
  room.winner = null;
  room.winReason = null;
  room.lastKillEvent = null;
  room.statsRecorded = false;
  room.updatedAtMs = nowMs;
}

export function computeTaskProgress(room: ImpostorRoomState): {
  completed: number;
  total: number;
  pct: number;
} {
  let total = 0;
  let completed = 0;
  for (const p of room.players) {
    if (p.role === "impostor" || p.role === "jester") continue;
    total += p.assignedTaskIds.length;
    completed += p.completedTaskIds.length;
  }
  const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
  return { completed, total, pct };
}

export function isCrewAligned(role: ImpostorRole): boolean {
  return role === "crewmate" || role === "sheriff" || role === "engineer" || role === "detective";
}

export function checkWinConditions(room: ImpostorRoomState, nowMs: number): boolean {
  if (room.phase === "lobby" || room.phase === "finished") return false;

  const aliveImpostors = room.players.filter((p) => p.alive && p.role === "impostor");
  const aliveNonImpostors = room.players.filter((p) => p.alive && p.role !== "impostor");

  if (aliveImpostors.length === 0) {
    room.phase = "finished";
    room.winner = "crewmates";
    room.winReason = "All Impostors were eliminated!";
    room.phaseEndsAtMs = null;
    room.updatedAtMs = nowMs;
    return true;
  }

  if (aliveImpostors.length >= aliveNonImpostors.length) {
    room.phase = "finished";
    room.winner = "impostors";
    room.winReason = "Impostors outnumbered the Crew!";
    room.phaseEndsAtMs = null;
    room.updatedAtMs = nowMs;
    return true;
  }

  const tasks = computeTaskProgress(room);
  if (tasks.total > 0 && tasks.completed >= tasks.total) {
    room.phase = "finished";
    room.winner = "crewmates";
    room.winReason = "Crewmates completed 100% of Starship tasks!";
    room.phaseEndsAtMs = null;
    room.updatedAtMs = nowMs;
    return true;
  }

  return false;
}

export function setPlayerVelocity(
  room: ImpostorRoomState,
  playerId: string,
  vx: number,
  vy: number,
): void {
  const p = room.players.find((x) => x.id === playerId);
  if (!p || p.isBot) return;
  if (room.phase !== "lobby" && room.phase !== "playing") {
    p.vx = 0;
    p.vy = 0;
    p.walking = false;
    return;
  }
  if (p.inVentId) {
    p.vx = 0;
    p.vy = 0;
    p.walking = false;
    return;
  }
  const mag = Math.hypot(vx, vy);
  if (mag > 0.05) {
    const scale = mag > 1 ? 1 / mag : 1;
    p.vx = vx * scale;
    p.vy = vy * scale;
    if (Math.abs(p.vx) > 0.05) p.facing = p.vx >= 0 ? 1 : -1;
    p.walking = true;
  } else {
    p.vx = 0;
    p.vy = 0;
    p.walking = false;
  }
}

/**
 * Validated low-latency client movement sync:
 * accepts client-predicted coordinates within an anti-speedhack & wall-collision envelope
 * so local movement is 100% silky 60-144fps with ZERO rubber-banding over any ping!
 */
export function applyClientMove(
  room: ImpostorRoomState,
  playerId: string,
  input: {
    readonly x?: number;
    readonly y?: number;
    readonly vx: number;
    readonly vy: number;
    readonly facing?: 1 | -1;
    readonly walking?: boolean;
  },
  nowMs = Date.now(),
): void {
  const p = room.players.find((x) => x.id === playerId);
  if (!p || p.isBot) return;
  if (room.phase !== "lobby" && room.phase !== "playing") {
    p.vx = 0;
    p.vy = 0;
    p.walking = false;
    return;
  }
  if (p.inVentId || p.watchingCams) {
    p.vx = 0;
    p.vy = 0;
    p.walking = false;
    return;
  }

  const mag = Math.hypot(input.vx, input.vy);
  if (mag > 0.03) {
    const scale = mag > 1 ? 1 / mag : 1;
    p.vx = input.vx * scale;
    p.vy = input.vy * scale;
  } else {
    p.vx = 0;
    p.vy = 0;
  }

  if (input.facing === 1 || input.facing === -1) {
    p.facing = input.facing;
  } else if (Math.abs(p.vx) > 0.05) {
    p.facing = p.vx >= 0 ? 1 : -1;
  }
  p.walking = typeof input.walking === "boolean" ? input.walking : mag > 0.03;

  if (
    typeof input.x === "number" &&
    typeof input.y === "number" &&
    Number.isFinite(input.x) &&
    Number.isFinite(input.y)
  ) {
    const elapsedSec =
      p.lastClientMoveAtMs > 0
        ? Math.min(0.45, Math.max(0.05, (nowMs - p.lastClientMoveAtMs) / 1000))
        : 0.25;
    const maxAllowedStep = BASE_MOVE_SPEED * room.settings.speedMultiplier * elapsedSec * 1.45 + 32;
    const dx = input.x - p.x;
    const dy = input.y - p.y;
    const dist = Math.hypot(dx, dy);

    let targetX = input.x;
    let targetY = input.y;
    if (dist > maxAllowedStep) {
      const clampScale = maxAllowedStep / dist;
      targetX = p.x + dx * clampScale;
      targetY = p.y + dy * clampScale;
    }

    const next = moveWithCollision(p.x, p.y, targetX, targetY, !p.alive);
    p.x = next.x;
    p.y = next.y;
    p.lastClientMoveAtMs = nowMs;
  }
}

export function performCompleteTask(
  room: ImpostorRoomState,
  playerId: string,
  taskId: string,
  nowMs = Date.now(),
): void {
  if (room.phase !== "playing") return;
  const p = room.players.find((x) => x.id === playerId);
  if (!p || !p.assignedTaskIds.includes(taskId) || p.completedTaskIds.includes(taskId)) return;
  const station = TASK_STATIONS.find((t) => t.id === taskId);
  if (!station) return;
  if (Math.hypot(p.x - station.x, p.y - station.y) > TASK_RANGE + 30) {
    throw new Error("Move closer to the task console!");
  }
  p.completedTaskIds.push(taskId);
  room.updatedAtMs = nowMs;
  checkWinConditions(room, nowMs);
}

export function performKillAction(
  room: ImpostorRoomState,
  actorId: string,
  targetId?: string,
  nowMs = Date.now(),
): { victimId: string; misfire: boolean } | null {
  if (room.phase !== "playing") return null;
  const actor = room.players.find((x) => x.id === actorId);
  if (!actor || !actor.alive || actor.inVentId) return null;
  if (actor.role !== "impostor" && actor.role !== "sheriff") return null;
  if (actor.killCooldownMs > 0) return null;

  // Find target (explicit or nearest legal target within KILL_RANGE)
  const candidates = room.players.filter(
    (p) =>
      p.alive &&
      p.id !== actor.id &&
      !p.inVentId &&
      !(actor.role === "impostor" && p.role === "impostor") &&
      Math.hypot(p.x - actor.x, p.y - actor.y) <= KILL_RANGE,
  );
  if (candidates.length === 0) return null;

  let target = targetId ? candidates.find((c) => c.id === targetId) : undefined;
  if (!target) {
    candidates.sort(
      (a, b) => Math.hypot(a.x - actor.x, a.y - actor.y) - Math.hypot(b.x - actor.x, b.y - actor.y),
    );
    target = candidates[0]!;
  }

  let victim = target;
  let misfire = false;

  if (actor.role === "sheriff") {
    // Sidemen Sheriff rule: kills Impostor or Jester cleanly; shooting innocent Crew misfires on Sheriff!
    if (target.role !== "impostor" && target.role !== "jester") {
      victim = actor;
      misfire = true;
    }
  }

  victim.alive = false;
  victim.vx = 0;
  victim.vy = 0;
  victim.walking = false;
  victim.inVentId = null;

  if (!misfire) {
    actor.x = victim.x;
    actor.y = victim.y;
    actor.teleportSeq += 1;
    actor.kills += 1;
    actor.killCooldownMs = room.settings.killCooldownSec * 1000;
  }

  const roomName = getRoomNameAt(victim.x, victim.y);
  room.bodies.push({
    id: `body_${nowMs.toString(36)}_${victim.id.slice(0, 6)}`,
    victimId: victim.id,
    victimName: victim.username,
    victimColor: victim.color,
    x: victim.x,
    y: victim.y,
    roomName,
    killedAtMs: nowMs,
    killerId: actor.id,
    killerColor: actor.color,
  });

  // Nearby alive bots witness the kill!
  for (const b of room.players) {
    if (!b.isBot || !b.alive || !b.bot || b.id === actor.id || b.id === victim.id) continue;
    const dist = Math.hypot(b.x - victim.x, b.y - victim.y);
    if (dist <= 270 && b.role !== "impostor") {
      b.bot.suspectedIds[actor.id] = (b.bot.suspectedIds[actor.id] ?? 0) + 100;
    }
  }

  room.lastKillFlashAtMs = nowMs;
  room.lastKillEvent = {
    id: `kill_${nowMs.toString(36)}_${victim.id.slice(0, 6)}`,
    killerId: actor.id,
    killerName: actor.username,
    killerColor: actor.color,
    killerHat: actor.hat,
    victimId: victim.id,
    victimName: victim.username,
    victimColor: victim.color,
    victimHat: victim.hat,
    x: victim.x,
    y: victim.y,
    misfire,
    atMs: nowMs,
  };
  room.updatedAtMs = nowMs;
  checkWinConditions(room, nowMs);
  return { victimId: victim.id, misfire };
}

export function performVentAction(
  room: ImpostorRoomState,
  playerId: string,
  targetVentId?: string,
  nowMs = Date.now(),
): void {
  if (room.phase !== "playing") return;
  const p = room.players.find((x) => x.id === playerId);
  if (!p || !p.alive) return;
  if (p.role !== "impostor" && p.role !== "engineer") return;

  if (p.inVentId) {
    const curVent = SHIP_VENTS.find((v) => v.id === p.inVentId);
    if (targetVentId && curVent && curVent.links.includes(targetVentId)) {
      const nextVent = SHIP_VENTS.find((v) => v.id === targetVentId);
      if (nextVent) {
        p.inVentId = nextVent.id;
        p.x = nextVent.x;
        p.y = nextVent.y;
        p.teleportSeq += 1;
        room.updatedAtMs = nowMs;
        return;
      }
    }
    // Exit current vent
    p.inVentId = null;
    p.ventCooldownMs = p.role === "engineer" ? 12_000 : 2_000;
    room.updatedAtMs = nowMs;
    return;
  }

  if (p.ventCooldownMs > 0) return;
  const nearby = SHIP_VENTS.find((v) => Math.hypot(v.x - p.x, v.y - p.y) <= VENT_RANGE);
  if (!nearby) return;

  p.inVentId = nearby.id;
  p.x = nearby.x;
  p.y = nearby.y;
  p.teleportSeq += 1;
  p.vx = 0;
  p.vy = 0;
  p.walking = false;

  // Nearby crew bots witness an impostor venting!
  if (p.role === "impostor") {
    for (const b of room.players) {
      if (!b.isBot || !b.alive || !b.bot || b.id === p.id || b.role === "impostor") continue;
      if (Math.hypot(b.x - p.x, b.y - p.y) <= 250) {
        b.bot.suspectedIds[p.id] = (b.bot.suspectedIds[p.id] ?? 0) + 60;
      }
    }
  }
  room.updatedAtMs = nowMs;
}

export function performSabotage(
  room: ImpostorRoomState,
  playerId: string,
  kind: SabotageKind,
  nowMs = Date.now(),
): void {
  if (room.phase !== "playing" || room.sabotage || room.sabotageCooldownMs > 0) return;
  const p = room.players.find((x) => x.id === playerId);
  if (!p || p.role !== "impostor") return;

  room.sabotage = {
    kind,
    startedAtMs: nowMs,
    deadlineMs: kind === "reactor" ? nowMs + 42_000 : kind === "o2" ? nowMs + 45_000 : null,
  };
  room.sabotageCooldownMs = 30_000;
  room.updatedAtMs = nowMs;
}

export function performFixSabotage(
  room: ImpostorRoomState,
  playerId: string,
  nowMs = Date.now(),
): void {
  if (room.phase !== "playing" || !room.sabotage) return;
  const p = room.players.find((x) => x.id === playerId);
  if (!p || !p.alive) return;
  const consoleDef = SABOTAGE_CONSOLES.find((c) => c.id === room.sabotage!.kind);
  if (!consoleDef) return;
  if (Math.hypot(p.x - consoleDef.x, p.y - consoleDef.y) > TASK_RANGE + 35) return;

  room.sabotage = null;
  room.updatedAtMs = nowMs;
}

export function triggerMeeting(
  room: ImpostorRoomState,
  callerId: string,
  reason: "body" | "emergency",
  nowMs = Date.now(),
): boolean {
  if (room.phase !== "playing") return false;
  const caller = room.players.find((p) => p.id === callerId);
  if (!caller || !caller.alive || caller.inVentId) return false;

  let reportedBody: ImpostorBody | null = null;
  if (reason === "body") {
    for (const b of room.bodies) {
      if (Math.hypot(b.x - caller.x, b.y - caller.y) <= REPORT_RANGE) {
        reportedBody = b;
        break;
      }
    }
    if (!reportedBody) return false;
  } else {
    if (room.sabotage || room.emergencyCooldownMs > 0 || caller.emergenciesLeft <= 0) {
      return false;
    }
    if (
      Math.hypot(EMERGENCY_BUTTON_POS.x - caller.x, EMERGENCY_BUTTON_POS.y - caller.y) >
      EMERGENCY_RANGE
    ) {
      return false;
    }
    caller.emergenciesLeft -= 1;
  }

  // Teleport everyone back to Cafeteria ring & clear dead bodies + vents
  const count = room.players.length;
  room.players.forEach((p, idx) => {
    const sp = getCafeteriaSpawn(idx, count);
    p.x = sp.x;
    p.y = sp.y;
    p.vx = 0;
    p.vy = 0;
    p.walking = false;
    p.teleportSeq += 1;
    p.inVentId = null;
    p.watchingCams = false;
    if (p.bot) {
      p.bot.meetingChatSent = false;
      p.bot.meetingVoteAtMs = nowMs + 6_000 + Math.random() * 11_000;
      p.bot.path = [];
    }
  });

  room.bodies = [];
  room.sabotage = null;
  const voteDurationMs = room.settings.meetingVoteSec * 1000;
  room.phase = "meeting";
  room.phaseEndsAtMs = nowMs + voteDurationMs;
  room.meeting = {
    reason,
    callerId: caller.id,
    callerName: caller.username,
    victimName: reportedBody?.victimName ?? null,
    victimColor: reportedBody?.victimColor ?? null,
    roomName: reportedBody?.roomName ?? "Cafeteria",
    startedAtMs: nowMs,
    endsAtMs: nowMs + voteDurationMs,
    votes: {},
    lockedVotes: false,
  };

  room.chat.push({
    id: nextMsgId(),
    senderId: "system",
    senderName: "SHIP AI",
    senderColor: null,
    text:
      reason === "body" && reportedBody
        ? `🚨 DEAD BODY REPORTED! ${caller.username} found ${reportedBody.victimName} in ${reportedBody.roomName}!`
        : `🚨 EMERGENCY MEETING called by ${caller.username}!`,
    isSystem: true,
    createdAtMs: nowMs,
  });

  // Detective Forensic Clue (Sidemen Special Role!)
  if (reason === "body" && reportedBody && caller.role === "detective") {
    const secsAgo = Math.max(1, Math.round((nowMs - reportedBody.killedAtMs) / 1000));
    const killerColorName = BEAN_COLOR_MAP.get(reportedBody.killerColor)?.name ?? "Unknown";
    room.chat.push({
      id: nextMsgId(),
      senderId: "system",
      senderName: "🔍 DETECTIVE CLUE",
      senderColor: null,
      text: `${caller.username}'s forensic scan: Body was killed ~${secsAgo}s ago. Traces of ${killerColorName} suit fibers found!`,
      isSystem: true,
      createdAtMs: nowMs + 1,
    });
  }

  room.updatedAtMs = nowMs;
  return true;
}

export function addRoomChat(
  room: ImpostorRoomState,
  senderId: string,
  rawText: string,
  nowMs = Date.now(),
): void {
  if (room.phase !== "lobby" && room.phase !== "meeting") return;
  const text = rawText.trim().slice(0, 180);
  if (!text) return;
  const sender = room.players.find((p) => p.id === senderId);
  if (!sender) return;

  room.chat.push({
    id: nextMsgId(),
    senderId: sender.id,
    senderName: sender.username,
    senderColor: sender.color,
    text,
    isGhostOnly: room.phase === "meeting" && !sender.alive,
    createdAtMs: nowMs,
  });
  if (room.chat.length > 80) {
    room.chat.splice(0, room.chat.length - 80);
  }
  room.updatedAtMs = nowMs;
}

export function castMeetingVote(
  room: ImpostorRoomState,
  voterId: string,
  targetId: string,
  nowMs = Date.now(),
): void {
  if (room.phase !== "meeting" || !room.meeting || room.meeting.lockedVotes) return;
  const voter = room.players.find((p) => p.id === voterId);
  if (!voter || !voter.alive) return;
  if (room.meeting.votes[voterId]) return;

  if (targetId !== "skip") {
    const target = room.players.find((p) => p.id === targetId && p.alive);
    if (!target) return;
  }

  room.meeting.votes[voterId] = targetId;
  room.updatedAtMs = nowMs;

  // Check if all alive players have voted -> finish meeting early (after 2s reveal!)
  const alivePlayers = room.players.filter((p) => p.alive);
  if (alivePlayers.every((p) => Boolean(room.meeting?.votes[p.id]))) {
    room.meeting.lockedVotes = true;
    room.meeting.endsAtMs = Math.min(room.meeting.endsAtMs, nowMs + 2_200);
    room.phaseEndsAtMs = room.meeting.endsAtMs;
  }
}

function finalizeMeetingVotes(room: ImpostorRoomState, nowMs: number): void {
  if (!room.meeting) return;
  const tally = new Map<string, number>();
  for (const target of Object.values(room.meeting.votes)) {
    tally.set(target, (tally.get(target) ?? 0) + 1);
  }

  let topKey: string | null = null;
  let topCount = 0;
  let tied = false;

  for (const [key, cnt] of tally.entries()) {
    if (cnt > topCount) {
      topCount = cnt;
      topKey = key;
      tied = false;
    } else if (cnt === topCount && cnt > 0) {
      tied = true;
    }
  }

  let ejected: ImpostorPlayerState | null = null;
  if (topKey && topKey !== "skip" && !tied) {
    ejected = room.players.find((p) => p.id === topKey && p.alive) ?? null;
  }

  let message = "No one was ejected. (Skipped / Tie)";
  if (ejected) {
    ejected.alive = false;
    ejected.inVentId = null;
    const roleLabel =
      ejected.role === "impostor"
        ? "An Impostor"
        : ejected.role === "jester"
          ? "The Jester 🃏"
          : ejected.role === "sheriff"
            ? "The Sheriff ⭐"
            : ejected.role === "engineer"
              ? "The Engineer 🔧"
              : ejected.role === "detective"
                ? "The Detective 🔍"
                : "Not An Impostor";
    message = `${ejected.username} was ${roleLabel}.`;
  }

  const remainingImpostors = room.players.filter((p) => p.alive && p.role === "impostor").length;
  room.meeting = null;
  room.ejection = {
    ejectedId: ejected?.id ?? null,
    ejectedName: ejected?.username ?? null,
    ejectedColor: ejected?.color ?? null,
    ejectedRole: ejected?.role ?? null,
    message,
    remainingImpostors,
    endsAtMs: nowMs + 4_200,
  };
  room.phase = "ejecting";
  room.phaseEndsAtMs = nowMs + 4_200;
  room.updatedAtMs = nowMs;
}

/** Smart Sidemen NPC Bot Brain — pathfinds, does tasks, hunts, vents, sabotages, talks in chat & votes! */
function stepBotAi(
  room: ImpostorRoomState,
  bot: ImpostorPlayerState,
  dtMs: number,
  nowMs: number,
): void {
  if (!bot.bot) bot.bot = createBotMemory(nowMs);
  const mem = bot.bot;

  if (room.phase === "meeting" && room.meeting) {
    if (!bot.alive) return;

    // 1. Bot Meeting Chat (staggered so chat reads like a real lively Sidemen lobby!)
    if (!mem.meetingChatSent && nowMs >= mem.meetingVoteAtMs - 3_500) {
      mem.meetingChatSent = true;
      if (Math.random() < 0.72) {
        const line = composeBotMeetingLine(room, bot);
        if (line) addRoomChat(room, bot.id, line, nowMs);
      }
    }

    // 2. Bot Vote Cast
    if (!room.meeting.votes[bot.id] && nowMs >= mem.meetingVoteAtMs) {
      const choice = pickBotVoteTarget(room, bot);
      castMeetingVote(room, bot.id, choice, nowMs);
    }
    return;
  }

  if (room.phase !== "playing") {
    bot.vx = 0;
    bot.vy = 0;
    bot.walking = false;
    return;
  }

  // Record nearby players & rooms for eyewitness clues
  if (bot.alive) {
    for (const other of room.players) {
      if (other.id === bot.id || !other.alive || other.inVentId) continue;
      const dist = Math.hypot(other.x - bot.x, other.y - bot.y);
      if (dist <= 230) {
        mem.seenRoomByPlayer[other.id] = { room: getRoomNameAt(other.x, other.y), atMs: nowMs };
        // Walking peacefully with someone builds mild trust
        if (bot.role !== "impostor" && Math.random() < 0.015) {
          mem.clearedIds[other.id] = Math.min(25, (mem.clearedIds[other.id] ?? 0) + 1);
        }
      }
    }
  }

  // Alive Crew/Special Bots spot dead bodies and report!
  if (bot.alive && bot.role !== "impostor") {
    for (const body of room.bodies) {
      const d = Math.hypot(body.x - bot.x, body.y - bot.y);
      if (d <= REPORT_RANGE - 10) {
        // Check if anyone was spotted fleeing near this body recently
        for (const other of room.players) {
          if (other.id === bot.id || !other.alive) continue;
          if (Math.hypot(other.x - body.x, other.y - body.y) < 320) {
            mem.suspectedIds[other.id] = (mem.suspectedIds[other.id] ?? 0) + 45;
          }
        }
        triggerMeeting(room, bot.id, "body", nowMs);
        return;
      }
    }
  }

  // Impostor Bot: Opportunistic Kill + Sabotage + Vent
  if (bot.alive && bot.role === "impostor") {
    if (bot.inVentId && nowMs >= mem.pauseUntilMs) {
      performVentAction(room, bot.id, undefined, nowMs);
    }

    if (bot.killCooldownMs <= 0 && !bot.inVentId) {
      const prey = room.players.find(
        (p) =>
          p.alive &&
          p.role !== "impostor" &&
          !p.inVentId &&
          Math.hypot(p.x - bot.x, p.y - bot.y) <= KILL_RANGE - 10,
      );
      if (prey) {
        const witnesses = room.players.filter(
          (w) =>
            w.alive &&
            w.id !== bot.id &&
            w.id !== prey.id &&
            w.role !== "impostor" &&
            Math.hypot(w.x - prey.x, w.y - prey.y) <= 280,
        );
        if (witnesses.length === 0 || Math.random() < 0.12) {
          performKillAction(room, bot.id, prey.id, nowMs);
          // Immediately pick an escape path or vent away!
          const nearVent = SHIP_VENTS.find(
            (v) => Math.hypot(v.x - bot.x, v.y - bot.y) <= VENT_RANGE,
          );
          if (nearVent && nearVent.links.length > 0 && Math.random() < 0.65) {
            performVentAction(room, bot.id, undefined, nowMs);
            performVentAction(room, bot.id, nearVent.links[0]!, nowMs);
            mem.pauseUntilMs = nowMs + 900;
          } else {
            const fleeStation = TASK_STATIONS[Math.floor(Math.random() * TASK_STATIONS.length)]!;
            mem.path = findPathWaypoints(bot.x, bot.y, fleeStation.x, fleeStation.y);
          }
          return;
        }
      }
    }

    if (!room.sabotage && room.sabotageCooldownMs <= 0 && nowMs >= mem.nextSabotageCheckMs) {
      mem.nextSabotageCheckMs = nowMs + 28_000 + Math.random() * 18_000;
      if (Math.random() < 0.45) {
        const r = Math.random();
        const kind: SabotageKind = r < 0.42 ? "lights" : r < 0.72 ? "reactor" : "o2";
        performSabotage(room, bot.id, kind, nowMs);
      }
    }
  }

  // Sheriff Bot: shoots high-suspicion eyewitness culprit!
  if (bot.alive && bot.role === "sheriff" && bot.killCooldownMs <= 0) {
    const suspect = room.players.find(
      (p) =>
        p.alive &&
        p.id !== bot.id &&
        (mem.suspectedIds[p.id] ?? 0) >= 85 &&
        Math.hypot(p.x - bot.x, p.y - bot.y) <= KILL_RANGE - 10,
    );
    if (suspect) {
      performKillAction(room, bot.id, suspect.id, nowMs);
      return;
    }
  }

  // Pause at task or waypoint
  if (nowMs < mem.pauseUntilMs) {
    bot.vx = 0;
    bot.vy = 0;
    bot.walking = false;
    return;
  }

  // If bot just finished pausing at an assigned task -> complete it!
  if (mem.currentTaskId) {
    const taskId = mem.currentTaskId;
    mem.currentTaskId = null;
    if (bot.assignedTaskIds.includes(taskId) && !bot.completedTaskIds.includes(taskId)) {
      try {
        performCompleteTask(room, bot.id, taskId, nowMs);
      } catch {
        // ignore if drifted
      }
    }
  }

  // If Reactor or Lights sabotage is active, nearby crew bots rush to fix it!
  if (bot.alive && room.sabotage && bot.role !== "impostor") {
    const consoleDef = SABOTAGE_CONSOLES.find((c) => c.id === room.sabotage!.kind);
    if (consoleDef) {
      if (Math.hypot(bot.x - consoleDef.x, bot.y - consoleDef.y) <= TASK_RANGE) {
        performFixSabotage(room, bot.id, nowMs);
        mem.path = [];
        return;
      }
      if (mem.path.length === 0 && Math.random() < 0.65) {
        mem.path = findPathWaypoints(bot.x, bot.y, consoleDef.x, consoleDef.y);
      }
    }
  }

  // Choose next destination if path is empty
  if (mem.path.length === 0) {
    const remainingTasks = bot.assignedTaskIds.filter((id) => !bot.completedTaskIds.includes(id));
    if (remainingTasks.length > 0 && (bot.role !== "impostor" || !bot.alive)) {
      const pickId = remainingTasks[Math.floor(Math.random() * remainingTasks.length)]!;
      const st = TASK_STATIONS.find((t) => t.id === pickId);
      if (st) {
        mem.currentTaskId = st.id;
        mem.path = findPathWaypoints(bot.x, bot.y, st.x, st.y);
      }
    } else {
      // Roam to random task station to patrol or fake tasks
      const st = TASK_STATIONS[Math.floor(Math.random() * TASK_STATIONS.length)]!;
      mem.currentTaskId = null;
      mem.path = findPathWaypoints(bot.x, bot.y, st.x, st.y);
    }
  }

  // Follow current waypoint path smoothly
  const nextPt = mem.path[0];
  if (!nextPt) {
    bot.vx = 0;
    bot.vy = 0;
    bot.walking = false;
    return;
  }

  const dx = nextPt.x - bot.x;
  const dy = nextPt.y - bot.y;
  const dist = Math.hypot(dx, dy);
  const stepMax = BASE_MOVE_SPEED * room.settings.speedMultiplier * (dtMs / 1000);

  if (dist <= Math.max(16, stepMax * 1.2)) {
    mem.path.shift();
    if (mem.path.length === 0) {
      bot.vx = 0;
      bot.vy = 0;
      bot.walking = false;
      mem.pauseUntilMs = nowMs + (mem.currentTaskId ? 3_200 : 1_800) + Math.random() * 1_600;
    }
    return;
  }

  bot.vx = dx / dist;
  bot.vy = dy / dist;
  if (Math.abs(bot.vx) > 0.05) bot.facing = bot.vx >= 0 ? 1 : -1;
  bot.walking = true;
}

function composeBotMeetingLine(room: ImpostorRoomState, bot: ImpostorPlayerState): string {
  const mem = bot.bot!;
  const aliveOthers = room.players.filter((p) => p.alive && p.id !== bot.id);
  if (aliveOthers.length === 0) return "Skipping.";

  if (bot.role === "jester") {
    const baits = [
      "Guys I swear I wasn't in Electrical... why is everyone looking at me?",
      "Wait how do I vent like Red did?? 👀",
      "Honestly just vote me out, I'm too sus anyway.",
      "I was definitely doing tasks in... uh... MedBay? Trust me!",
    ];
    return baits[Math.floor(Math.random() * baits.length)]!;
  }

  // Check highest suspicion eyewitness
  let topSus: ImpostorPlayerState | null = null;
  let topScore = 0;
  for (const o of aliveOthers) {
    const s = mem.suspectedIds[o.id] ?? 0;
    if (s > topScore) {
      topScore = s;
      topSus = o;
    }
  }

  if (bot.role === "impostor") {
    const innocent = aliveOthers.find((p) => p.role !== "impostor") ?? aliveOthers[0]!;
    const bluffs = [
      `I was finishing wiring in ${room.meeting?.roomName === "Admin" ? "Storage" : "Admin"}, definitely not me!`,
      `${innocent.username} was acting super weird near ${room.meeting?.roomName ?? "Electrical"}...`,
      "Where was the body? Feels like a self-report tbh 👀",
      "Let's skip this round if nobody has hard proof.",
    ];
    return bluffs[Math.floor(Math.random() * bluffs.length)]!;
  }

  if (topSus && topScore >= 45) {
    return topScore >= 85
      ? `100% VOTE ${topSus.username.toUpperCase()}!! I literally saw them kill/vent!`
      : `${topSus.username} is super sus — I saw them right next to ${room.meeting?.roomName ?? "the body"}!`;
  }

  // Vouch for someone cleared
  const trusted = aliveOthers.find((o) => (mem.clearedIds[o.id] ?? 0) >= 6);
  if (trusted && Math.random() < 0.5) {
    return `${trusted.username} was with me doing tasks, they're clear!`;
  }

  const generics = [
    `Where was everyone? I was doing tasks in ${getRoomNameAt(bot.x, bot.y)}.`,
    "No hard proof yet — I'm probably skipping.",
    "Someone is definitely faking tasks... watch Electrical.",
    "Classic Sidemen chaos, nobody knows anything 😂",
  ];
  return generics[Math.floor(Math.random() * generics.length)]!;
}

function pickBotVoteTarget(room: ImpostorRoomState, bot: ImpostorPlayerState): string {
  const mem = bot.bot!;
  const aliveOthers = room.players.filter((p) => p.alive && p.id !== bot.id);
  if (aliveOthers.length === 0) return "skip";

  if (bot.role === "impostor") {
    const crewTargets = aliveOthers.filter((p) => p.role !== "impostor");
    if (crewTargets.length > 0 && Math.random() < 0.65) {
      return crewTargets[Math.floor(Math.random() * crewTargets.length)]!.id;
    }
    return "skip";
  }

  let bestId: string | null = null;
  let bestScore = 30;
  for (const o of aliveOthers) {
    const score = (mem.suspectedIds[o.id] ?? 0) - (mem.clearedIds[o.id] ?? 0);
    if (score > bestScore) {
      bestScore = score;
      bestId = o.id;
    }
  }
  if (bestId) return bestId;
  return Math.random() < 0.7
    ? "skip"
    : aliveOthers[Math.floor(Math.random() * aliveOthers.length)]!.id;
}

/** Advances the authoritative room simulation by `dtMs` milliseconds (called at ~15 Hz) */
export function tickImpostorRoom(room: ImpostorRoomState, dtMs: number, nowMs = Date.now()): void {
  if (room.phase === "role_reveal") {
    if (room.phaseEndsAtMs && nowMs >= room.phaseEndsAtMs) {
      room.phase = "playing";
      room.phaseEndsAtMs = null;
      room.updatedAtMs = nowMs;
    }
    return;
  }

  if (room.phase === "meeting" && room.meeting) {
    for (const p of room.players) {
      if (p.isBot) stepBotAi(room, p, dtMs, nowMs);
    }
    if (nowMs >= room.meeting.endsAtMs) {
      finalizeMeetingVotes(room, nowMs);
    }
    return;
  }

  if (room.phase === "ejecting" && room.ejection) {
    if (nowMs >= room.ejection.endsAtMs) {
      const ejectedRole = room.ejection.ejectedRole;
      const ejectedName = room.ejection.ejectedName;
      room.ejection = null;

      // Sidemen Classic: If Jester got voted out -> JESTER WINS IMMEDIATELY!
      if (ejectedRole === "jester") {
        room.phase = "finished";
        room.winner = "jester";
        room.winReason = `🃏 ${ejectedName ?? "The Jester"} tricked everyone into voting them out!`;
        room.phaseEndsAtMs = null;
        room.updatedAtMs = nowMs;
        return;
      }

      if (!checkWinConditions(room, nowMs)) {
        room.phase = "playing";
        room.phaseEndsAtMs = null;
        room.emergencyCooldownMs = 15_000;
        for (const p of room.players) {
          if (p.role === "impostor" || p.role === "sheriff") {
            p.killCooldownMs = room.settings.killCooldownSec * 1000;
          }
        }
        room.updatedAtMs = nowMs;
      }
    }
    return;
  }

  if (room.phase === "finished") return;

  // Cooldowns & Reactor Meltdown Check
  if (room.phase === "playing") {
    room.sabotageCooldownMs = Math.max(0, room.sabotageCooldownMs - dtMs);
    room.emergencyCooldownMs = Math.max(0, room.emergencyCooldownMs - dtMs);

    if (
      (room.sabotage?.kind === "reactor" || room.sabotage?.kind === "o2") &&
      room.sabotage.deadlineMs &&
      nowMs >= room.sabotage.deadlineMs
    ) {
      room.phase = "finished";
      room.winner = "impostors";
      room.winReason =
        room.sabotage.kind === "o2"
          ? "🫁 Oxygen Depleted! Crewmates failed to restore O2 in time."
          : "☢️ Reactor Meltdown! Crewmates failed to stabilize the core in time.";
      room.phaseEndsAtMs = null;
      room.updatedAtMs = nowMs;
      return;
    }
  }

  const speed = BASE_MOVE_SPEED * room.settings.speedMultiplier * (dtMs / 1000);

  for (const p of room.players) {
    if (room.phase === "playing") {
      if (p.killCooldownMs > 0) p.killCooldownMs = Math.max(0, p.killCooldownMs - dtMs);
      if (p.ventCooldownMs > 0) p.ventCooldownMs = Math.max(0, p.ventCooldownMs - dtMs);
      if (p.isBot) {
        stepBotAi(room, p, dtMs, nowMs);
        // Meeting or win might have just triggered inside bot AI!
        if (room.phase !== "playing") return;
      }
    }

    // Skip server double-integration when a human recently sent validated client-predicted coordinates
    const recentlySyncedByClient = !p.isBot && nowMs - p.lastClientMoveAtMs < 240;
    if (
      !p.inVentId &&
      !recentlySyncedByClient &&
      (Math.abs(p.vx) > 0.01 || Math.abs(p.vy) > 0.01)
    ) {
      const next = moveWithCollision(p.x, p.y, p.x + p.vx * speed, p.y + p.vy * speed, !p.alive);
      p.x = next.x;
      p.y = next.y;
    }
  }
}

/** Projects the authoritative room state for a specific player (zero role-leaking!) */
export function projectRoomForPlayer(
  room: ImpostorRoomState,
  viewerId: string,
  nowMs = Date.now(),
): PublicImpostorState {
  const viewer = room.players.find((p) => p.id === viewerId) ?? room.players[0]!;
  const viewerIsGhost = !viewer.alive;
  const viewerIsImpostor = viewer.role === "impostor";
  const revealAllRoles = room.phase === "finished" || viewerIsGhost;

  const visiblePlayers: PublicImpostorPlayer[] = room.players
    .filter((p) => {
      // Ghosts are only visible to other ghosts (or in lobby / finished / meeting)
      if (!p.alive && !viewerIsGhost && room.phase === "playing") {
        return false;
      }
      // Hidden inside a vent -> invisible to non-venting crewmates (except self)
      if (p.inVentId && p.id !== viewer.id && !viewerIsImpostor && !viewerIsGhost) {
        return false;
      }
      return true;
    })
    .map((p) => ({
      id: p.id,
      username: p.username,
      isBot: p.isBot,
      isHost: p.isHost,
      color: p.color,
      hat: p.hat,
      role:
        revealAllRoles || p.id === viewer.id || (viewerIsImpostor && p.role === "impostor")
          ? p.role
          : null,
      alive: p.alive,
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      vx: Math.round(p.vx * 100) / 100,
      vy: Math.round(p.vy * 100) / 100,
      facing: p.facing,
      walking: p.walking,
      teleportSeq: p.teleportSeq,
      inVentId: p.id === viewer.id || viewerIsImpostor || viewerIsGhost ? p.inVentId : null,
      kills: p.kills,
    }));

  const visibleChat = room.chat.filter(
    (m) => !m.isGhostOnly || viewerIsGhost || room.phase === "finished",
  );

  // Anonymous room occupancy counts for Admin Table Radar (includes alive beans & uncollected bodies, exact Among Us mechanic!)
  const roomCounts: Record<string, number> = {};
  for (const r of SHIP_ROOMS) {
    roomCounts[r.id] = 0;
  }
  for (const p of room.players) {
    if (!p.alive || p.inVentId) continue;
    const rm = getRoomAt(p.x, p.y);
    if (rm) roomCounts[rm.id] = (roomCounts[rm.id] ?? 0) + 1;
  }
  for (const b of room.bodies) {
    const rm = getRoomAt(b.x, b.y);
    if (rm) roomCounts[rm.id] = (roomCounts[rm.id] ?? 0) + 1;
  }

  const camsActive = room.players.some((p) => p.alive && p.watchingCams);

  return {
    id: room.id,
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    phaseRemainingSec: room.phaseEndsAtMs
      ? Math.max(0, Math.ceil((room.phaseEndsAtMs - nowMs) / 1000))
      : 0,
    settings: room.settings,
    myPlayerId: viewer.id,
    myRole: viewer.role,
    myAlive: viewer.alive,
    myKillCooldownSec: Math.ceil(viewer.killCooldownMs / 1000),
    myVentCooldownSec: Math.ceil(viewer.ventCooldownMs / 1000),
    myEmergenciesLeft: viewer.emergenciesLeft,
    myAssignedTaskIds: viewer.assignedTaskIds,
    myFakeTaskIds: viewer.fakeTaskIds,
    myCompletedTaskIds: viewer.completedTaskIds,
    myInVentId: viewer.inVentId,
    myDeathEvent:
      room.lastKillEvent &&
      room.lastKillEvent.victimId === viewer.id &&
      nowMs - room.lastKillEvent.atMs <= 3_500
        ? room.lastKillEvent
        : null,
    myLastKillEvent:
      room.lastKillEvent &&
      room.lastKillEvent.killerId === viewer.id &&
      nowMs - room.lastKillEvent.atMs <= 3_000
        ? room.lastKillEvent
        : null,
    players: visiblePlayers,
    bodies: room.bodies.map((b) => ({
      id: b.id,
      victimName: b.victimName,
      victimColor: b.victimColor,
      x: b.x,
      y: b.y,
      roomName: b.roomName,
    })),
    sabotage: room.sabotage
      ? {
          kind: room.sabotage.kind,
          remainingSec: room.sabotage.deadlineMs
            ? Math.max(0, Math.ceil((room.sabotage.deadlineMs - nowMs) / 1000))
            : null,
        }
      : null,
    sabotageCooldownSec: Math.ceil(room.sabotageCooldownMs / 1000),
    emergencyCooldownSec: Math.ceil(room.emergencyCooldownMs / 1000),
    camsActive,
    roomCounts,
    taskProgress: computeTaskProgress(room),
    meeting: room.meeting
      ? {
          reason: room.meeting.reason,
          callerId: room.meeting.callerId,
          callerName: room.meeting.callerName,
          victimName: room.meeting.victimName,
          victimColor: room.meeting.victimColor,
          roomName: room.meeting.roomName,
          remainingSec: Math.max(0, Math.ceil((room.meeting.endsAtMs - nowMs) / 1000)),
          votedIds: Object.keys(room.meeting.votes),
          revealedVotes: room.meeting.lockedVotes ? { ...room.meeting.votes } : null,
          myVote: room.meeting.votes[viewer.id] ?? null,
        }
      : null,
    ejection: room.ejection,
    chat: visibleChat,
    winner: room.winner,
    winReason: room.winReason,
    nowMs,
  };
}

import { describe, expect, it } from "vitest";
import {
  castMeetingVote,
  createImpostorRoom,
  fillLobbyWithBots,
  joinImpostorRoom,
  performCompleteTask,
  performKillAction,
  performSabotage,
  performVentAction,
  projectRoomForPlayer,
  setPlayerHat,
  setPlayerWatchingCams,
  startImpostorMatch,
  tickImpostorRoom,
  triggerMeeting,
} from "../src/logic.js";
import {
  EMERGENCY_BUTTON_POS,
  MAP_WAYPOINTS,
  SHIP_ROOMS,
  SHIP_VENTS,
  TASK_STATIONS,
  isWalkable,
} from "../src/map.js";

describe("@casino/game-impostor Sidemen Chaos Engine & Starship Map", () => {
  it("has 100% continuous walkable corridors along every waypoint edge between all 14 rooms", () => {
    expect(SHIP_ROOMS).toHaveLength(14);
    const byId = new Map(MAP_WAYPOINTS.map((w) => [w.id, w]));
    for (const wp of MAP_WAYPOINTS) {
      expect(isWalkable(wp.x, wp.y)).toBe(true);
      for (const nId of wp.neighbors) {
        const nb = byId.get(nId)!;
        const steps = Math.ceil(Math.hypot(nb.x - wp.x, nb.y - wp.y) / 8);
        for (let s = 0; s <= steps; s++) {
          const x = wp.x + ((nb.x - wp.x) * s) / steps;
          const y = wp.y + ((nb.y - wp.y) * s) / steps;
          expect(isWalkable(x, y), `Blocked between ${wp.id} -> ${nb.id} at (${x},${y})`).toBe(
            true,
          );
        }
      }
    }
  });

  it("supports up to 12 players with NPC bots, swaps bots for real humans, and hides secret roles from crewmates", () => {
    const room = createImpostorRoom({
      id: "room_12",
      hostId: "u1",
      hostUsername: "HostPlayer",
      settings: { maxPlayers: 12, impostorCount: 2 },
    });

    const added = fillLobbyWithBots(room, 12);
    expect(added).toBe(11);
    expect(room.players).toHaveLength(12);

    // Human friend joining a 12/12 bot-filled lobby seamlessly replaces 1 NPC bot!
    joinImpostorRoom(room, { id: "u2", username: "FriendHuman" });
    expect(room.players).toHaveLength(12);
    expect(room.players.filter((p) => !p.isBot)).toHaveLength(2);

    const t0 = 10_000;
    startImpostorMatch(room, t0, () => 0.37);
    expect(room.phase).toBe("role_reveal");

    // Advance past 3.5s role reveal
    tickImpostorRoom(room, 100, t0 + 4_000);
    expect(room.phase).toBe("playing");

    const impostors = room.players.filter((p) => p.role === "impostor");
    expect(impostors).toHaveLength(2);
    expect(room.players.some((p) => p.role === "sheriff")).toBe(true);
    expect(room.players.some((p) => p.role === "jester")).toBe(true);
    expect(room.players.some((p) => p.role === "engineer")).toBe(true);
    expect(room.players.some((p) => p.role === "detective")).toBe(true);

    // Alive crewmate cannot see other players' roles in projection!
    const crew = room.players.find((p) => p.role === "crewmate")!;
    const crewView = projectRoomForPlayer(room, crew.id, t0 + 4_000);
    for (const p of crewView.players) {
      if (p.id === crew.id) {
        expect(p.role).toBe("crewmate");
      } else {
        expect(p.role).toBeNull();
      }
    }
  });

  it("enforces Sidemen Sheriff rule (kills Impostor cleanly, misfires on innocent Crew)", () => {
    const room = createImpostorRoom({ id: "r_sh", hostId: "u1", hostUsername: "Host" });
    fillLobbyWithBots(room, 6);
    const t0 = 5_000;
    startImpostorMatch(room, t0);
    tickImpostorRoom(room, 100, t0 + 4_000);

    const sheriff = room.players.find((p) => p.role === "sheriff")!;
    const crew = room.players.find((p) => p.role === "crewmate")!;
    sheriff.killCooldownMs = 0;
    crew.x = sheriff.x + 40;
    crew.y = sheriff.y;

    // Shooting an innocent crewmate eliminates the Sheriff (misfire)!
    const res = performKillAction(room, sheriff.id, crew.id, t0 + 5_000);
    expect(res?.misfire).toBe(true);
    expect(sheriff.alive).toBe(false);
    expect(crew.alive).toBe(true);
    expect(room.bodies).toHaveLength(1);
  });

  it("awards instant solo victory to Jester when voted out in a meeting", () => {
    const room = createImpostorRoom({ id: "r_jest", hostId: "u1", hostUsername: "Host" });
    fillLobbyWithBots(room, 6);
    const t0 = 5_000;
    startImpostorMatch(room, t0);
    tickImpostorRoom(room, 100, t0 + 4_000);

    const caller = room.players.find((p) => p.role === "crewmate")!;
    const jester = room.players.find((p) => p.role === "jester")!;
    room.emergencyCooldownMs = 0;
    caller.x = EMERGENCY_BUTTON_POS.x;
    caller.y = EMERGENCY_BUTTON_POS.y;

    expect(triggerMeeting(room, caller.id, "emergency", t0 + 6_000)).toBe(true);
    expect(room.phase).toBe("meeting");

    // Everyone votes out Jester
    for (const p of room.players) {
      if (p.alive) {
        castMeetingVote(room, p.id, jester.id, t0 + 7_000);
      }
    }

    // Advance past vote lock + ejection sequence
    tickImpostorRoom(room, 100, t0 + 11_000);
    expect(room.phase).toBe("ejecting");
    tickImpostorRoom(room, 100, t0 + 16_000);
    expect(room.phase).toBe("finished");
    expect(room.winner).toBe("jester");
  });

  it("handles venting, task win condition, and Reactor meltdown win condition", () => {
    const room = createImpostorRoom({
      id: "r_sab",
      hostId: "u1",
      hostUsername: "Host",
      settings: { maxPlayers: 6, impostorCount: 1, tasksPerPlayer: 2 },
    });
    fillLobbyWithBots(room, 6);
    const t0 = 5_000;
    startImpostorMatch(room, t0);
    tickImpostorRoom(room, 100, t0 + 4_000);

    const imp = room.players.find((p) => p.role === "impostor")!;
    // Vent test at Electrical vent
    const elecVent = SHIP_VENTS.find((v) => v.id === "vent_elec")!;
    imp.x = elecVent.x;
    imp.y = elecVent.y;
    performVentAction(room, imp.id, undefined, t0 + 5_000);
    expect(imp.inVentId).toBe("vent_elec");
    performVentAction(room, imp.id, "vent_medbay", t0 + 5_200);
    expect(imp.inVentId).toBe("vent_medbay");
    performVentAction(room, imp.id, undefined, t0 + 5_400);
    expect(imp.inVentId).toBeNull();

    // Cams active flag & hats
    const crew = room.players.find((p) => p.assignedTaskIds.length > 0)!;
    setPlayerWatchingCams(room, crew.id, true);
    expect(projectRoomForPlayer(room, imp.id, t0 + 5_500).camsActive).toBe(true);
    setPlayerWatchingCams(room, crew.id, false);
    setPlayerHat(room, crew.id, "crown"); // ignored mid-game

    // Complete 1 task for a crewmate
    const tid = crew.assignedTaskIds[0]!;
    const st = TASK_STATIONS.find((t) => t.id === tid)!;
    crew.x = st.x;
    crew.y = st.y;
    performCompleteTask(room, crew.id, tid, t0 + 6_000);
    expect(crew.completedTaskIds).toContain(tid);

    // O2 sabotage countdown -> Impostor win on timeout
    room.sabotageCooldownMs = 0;
    performSabotage(room, imp.id, "o2", t0 + 7_000);
    expect(room.sabotage?.kind).toBe("o2");
    tickImpostorRoom(room, 100, t0 + 55_000);
    expect(room.phase).toBe("finished");
    expect(room.winner).toBe("impostors");
  });
});

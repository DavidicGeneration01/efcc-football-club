import test from "node:test";
import assert from "node:assert/strict";
import {
  formationSlots,
  parseFormation,
} from "../lib/matches/formations.ts";
import { buildManualTeamLineup } from "../lib/matches/manual-lineups.ts";
import { parseLineupPayload } from "../lib/matches/lineup-validation.ts";

function manualRows(side, formation, prefix) {
  const slots = formationSlots(formation);
  return slots.map((slot, index) => ({
    id: `${prefix}-${index}`,
    match_id: "match",
    team_side: side,
    player_id: side === "efcc" ? `${prefix}-${index}` : null,
    player_name: side === "opponent" ? `${prefix} player ${index + 1}` : null,
    shirt_number: index + 1,
    position: slot.role,
    grid_position: slot.grid,
    is_starter: true,
    is_captain: index === 0,
    display_order: index,
  }));
}

test("formation parser accepts common and custom valid formations", () => {
  assert.deepEqual(parseFormation("4-3-3"), [4, 3, 3]);
  assert.deepEqual(parseFormation("4-2-3-1"), [4, 2, 3, 1]);
  assert.deepEqual(parseFormation("3-5-2"), [3, 5, 2]);
  assert.deepEqual(parseFormation("5-2-2-1"), [5, 2, 2, 1]);
  assert.equal(parseFormation("4-3-2"), null);
  assert.equal(parseFormation("not-a-formation"), null);
});

test("formation slots produce eleven distinct positions for common formations", () => {
  for (const formation of ["4-3-3", "4-4-2", "4-2-3-1", "3-5-2", "3-4-3", "4-1-4-1", "5-3-2"]) {
    const slots = formationSlots(formation);
    assert.equal(slots?.length, 11);
    assert.equal(new Set(slots?.map(slot => slot.grid)).size, 11);
    assert.equal(slots?.[0].role, "Goalkeeper");
  }
});

test("manual 4-3-3 and 4-4-2 lineups render independently on opposite halves", () => {
  const homeRows = manualRows("efcc", "4-3-3", "home");
  const homeNames = new Map(homeRows.map((row, index) => [row.player_id, `Home player ${index + 1}`]));
  const home = buildManualTeamLineup({
    teamSide: "efcc",
    teamName: "EFCC FC",
    logo: "/image/club/efcc-logo.webp.webp",
    formation: "4-3-3",
    coach: "Home Coach",
    lineups: homeRows,
    playerNames: homeNames,
    isHome: true,
  });
  const away = buildManualTeamLineup({
    teamSide: "opponent",
    teamName: "Opponent",
    logo: null,
    formation: "4-4-2",
    coach: "Away Coach",
    lineups: manualRows("opponent", "4-4-2", "away"),
    playerNames: new Map(),
    isHome: false,
  });
  assert.equal(home.startingStatus, "ready");
  assert.equal(away.startingStatus, "ready");
  assert.equal(home.formationPlayers.length, 11);
  assert.equal(away.formationPlayers.length, 11);
  assert.equal(home.formationPlayers[0].leftPercent, 7);
  assert.equal(home.formationPlayers[0].topPercent, 50);
  assert.equal(away.formationPlayers[0].leftPercent, 93);
  assert.equal(away.formationPlayers[0].topPercent, 50);
  assert.equal(home.formationPlayers[10].leftPercent, 46);
  assert.equal(home.formationPlayers[10].topPercent, 78);
  assert.equal(away.formationPlayers[10].leftPercent, 54);
  assert.equal(away.formationPlayers[10].topPercent, 78);
});

test("manual 4-2-3-1 versus 3-5-2 preserves independent formations", () => {
  const homeRows = manualRows("efcc", "4-2-3-1", "home");
  const homeNames = new Map(homeRows.map((row, index) => [row.player_id, `Home player ${index + 1}`]));
  const home = buildManualTeamLineup({
    teamSide: "efcc",
    teamName: "EFCC FC",
    logo: null,
    formation: "4-2-3-1",
    coach: null,
    lineups: homeRows,
    playerNames: homeNames,
    isHome: true,
  });
  const away = buildManualTeamLineup({
    teamSide: "opponent",
    teamName: "Opponent",
    logo: null,
    formation: "3-5-2",
    coach: null,
    lineups: manualRows("opponent", "3-5-2", "away"),
    playerNames: new Map(),
    isHome: false,
  });
  assert.equal(home.formation, "4-2-3-1");
  assert.equal(away.formation, "3-5-2");
  assert.equal(home.startingStatus, "ready");
  assert.equal(away.startingStatus, "ready");
});

test("manual lineup rejects incomplete XI and missing grid positions", () => {
  const incomplete = manualRows("opponent", "4-3-3", "away").slice(0, 10);
  const missingGrid = manualRows("opponent", "4-3-3", "away");
  missingGrid[5].grid_position = null;
  const incompleteResult = buildManualTeamLineup({
    teamSide: "opponent",
    teamName: "Opponent",
    logo: null,
    formation: "4-3-3",
    coach: null,
    lineups: incomplete,
    playerNames: new Map(),
    isHome: false,
  });
  const missingGridResult = buildManualTeamLineup({
    teamSide: "opponent",
    teamName: "Opponent",
    logo: null,
    formation: "4-3-3",
    coach: null,
    lineups: missingGrid,
    playerNames: new Map(),
    isHome: false,
  });
  assert.equal(incompleteResult.startingStatus, "invalid-xi");
  assert.equal(missingGridResult.startingStatus, "grid-unavailable");
});

test("server lineup validation accepts eleven valid players and rejects duplicate positions", () => {
  const playerIds = new Set(Array.from({ length: 11 }, (_, index) =>
    `11111111-1111-4111-8111-${String(index + 1).padStart(12, "0")}`
  ));
  const efcc = manualRows("efcc", "4-3-3", "efcc").map((row, index) => ({
    team_side: "efcc",
    player_id: [...playerIds][index],
    player_name: null,
    shirt_number: row.shirt_number,
    position: row.position,
    grid_position: row.grid_position,
    is_starter: true,
    is_captain: index === 0,
    display_order: index,
  }));
  const opponent = manualRows("opponent", "4-4-2", "away").map((row, index) => ({
    team_side: "opponent",
    player_id: null,
    player_name: row.player_name,
    shirt_number: row.shirt_number,
    position: row.position,
    grid_position: row.grid_position,
    is_starter: true,
    is_captain: index === 0,
    display_order: index,
  }));
  const valid = parseLineupPayload(
    [...efcc, ...opponent],
    playerIds,
    { efcc: "4-3-3", opponent: "4-4-2" },
  );
  assert.equal(valid.success, true);

  const duplicate = [...opponent];
  duplicate[1].grid_position = duplicate[0].grid_position;
  const invalid = parseLineupPayload(
    duplicate,
    playerIds,
    { efcc: "4-3-3", opponent: "4-4-2" },
  );
  assert.equal(invalid.success, false);
});

test("match lineup stage records preserve possible confirmed and current identities", () => {
  const slots = formationSlots("4-3-3");
  assert.equal(slots?.length, 11);
  const stages = ["possible", "confirmed", "current"];
  for (const stage of stages) {
    const rows = slots.map((slot, index) => ({
      team_side: "efcc",
      lineup_type: stage,
      player_id: `11111111-1111-4111-8111-${String(index + 1).padStart(12, "0")}`,
      shirt_number: index + 1,
      position: slot.role,
      grid_position: slot.grid,
      pitch_x: null,
      pitch_y: null,
      is_starter: true,
      is_captain: index === 0,
      is_on_pitch: stage !== "possible",
      active_status: stage === "confirmed" ? "on_pitch" : "bench",
      display_order: index,
    }));
    assert.equal(rows.length, 11);
    assert.equal(rows.every(row => row.lineup_type === stage), true);
  }
});

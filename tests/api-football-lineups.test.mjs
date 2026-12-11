import test from "node:test";
import assert from "node:assert/strict";
import { mapApiFootballLineups } from "../lib/matches/api-football-lineups.ts";
import { requestApiFootballLineups } from "../lib/matches/api-football-transport.ts";

const grid = [
  "1:1",
  "2:1", "2:2", "2:3", "2:4",
  "3:1", "3:2", "3:3",
  "4:1", "4:2", "4:3",
];

function teamLineup(teamId, options = {}) {
  const starters = (options.grid ?? grid).map((position, index) => ({
    player: {
      id: teamId * 100 + index + 1,
      name: `${options.prefix ?? `Team ${teamId}`} player ${index + 1}`,
      number: index + 1,
      pos: index === 0 ? "G" : "D",
      grid: position,
    },
  }));
  return {
    team: { id: teamId, name: `Team ${teamId}`, logo: "https://media.api-sports.io/team.png" },
    formation: "4-3-3",
    coach: options.coach === undefined ? { id: 1, name: "Coach" } : options.coach,
    startXI: options.startXI ?? starters,
    substitutes: options.substitutes,
  };
}

test("maps both formations by provider team ID and positions each team facing inward", () => {
  const result = mapApiFootballLineups({
    response: [teamLineup(20, { prefix: "Away" }), teamLineup(10, { prefix: "Home" })],
  }, { home: 10, away: 20 });

  assert.equal(result.home?.providerTeamId, 10);
  assert.equal(result.away?.providerTeamId, 20);
  assert.equal(result.home?.startingStatus, "ready");
  assert.equal(result.home?.formationPlayers.length, 11);
  assert.equal(result.home?.formationPlayers[0].leftPercent, 7);
  assert.equal(result.home?.formationPlayers[0].topPercent, 50);
  assert.equal(result.home?.formationPlayers[10].leftPercent, 46);
  assert.equal(result.home?.formationPlayers[10].topPercent, 78);
  assert.equal(result.away?.formationPlayers[0].leftPercent, 93);
  assert.equal(result.away?.formationPlayers[0].topPercent, 50);
  assert.equal(result.away?.formationPlayers[10].leftPercent, 54);
  assert.equal(result.away?.formationPlayers[10].topPercent, 78);
});

test("keeps the home lineup when the away lineup is missing", () => {
  const result = mapApiFootballLineups({ response: [teamLineup(10)] }, { home: 10, away: 20 });
  assert.equal(result.home?.startingStatus, "ready");
  assert.equal(result.away, null);
});

test("keeps the away lineup when the home lineup is missing", () => {
  const result = mapApiFootballLineups({ response: [teamLineup(20)] }, { home: 10, away: 20 });
  assert.equal(result.home, null);
  assert.equal(result.away?.startingStatus, "ready");
});

test("does not fabricate teams when neither provider lineup exists", () => {
  assert.deepEqual(
    mapApiFootballLineups({ response: [] }, { home: 10, away: 20 }),
    { home: null, away: null },
  );
});

test("refuses to position a starting XI with missing or duplicate grid coordinates", () => {
  const missingGrid = [...grid];
  missingGrid[5] = "";
  const missing = mapApiFootballLineups({
    response: [teamLineup(10, { grid: missingGrid })],
  }, { home: 10, away: 20 }).home;
  assert.equal(missing?.startingStatus, "grid-unavailable");
  assert.deepEqual(missing?.formationPlayers, []);

  const duplicateGrid = [...grid];
  duplicateGrid[1] = duplicateGrid[0];
  const duplicate = mapApiFootballLineups({
    response: [teamLineup(10, { grid: duplicateGrid })],
  }, { home: 10, away: 20 }).home;
  assert.equal(duplicate?.startingStatus, "grid-unavailable");
  assert.deepEqual(duplicate?.formationPlayers, []);
});

test("handles incomplete XI, missing coach, and absent substitutes safely", () => {
  const tenPlayers = teamLineup(10);
  tenPlayers.startXI = tenPlayers.startXI.slice(0, 10);
  const result = mapApiFootballLineups({
    response: [{
      ...teamLineup(20, { coach: null }),
      substitutes: undefined,
    }, tenPlayers],
  }, { home: 10, away: 20 });

  assert.equal(result.home?.startingStatus, "invalid-xi");
  assert.deepEqual(result.home?.formationPlayers, []);
  assert.equal(result.away?.coach, null);
  assert.deepEqual(result.away?.substitutes, []);
});

test("ignores lineups for unrelated team IDs and duplicate team entries", () => {
  const result = mapApiFootballLineups({
    response: [teamLineup(10), teamLineup(10), teamLineup(30)],
  }, { home: 10, away: 20 });
  assert.deepEqual(result, { home: null, away: null });
});

test("a failed provider request returns a non-throwing unavailable result", async () => {
  const result = await requestApiFootballLineups(12345, "unit-test-key", async () => {
    throw new Error("network unavailable");
  });
  assert.deepEqual(result, { status: "unavailable" });
});

test("provider rate limits are distinguished from other service failures", async () => {
  const limited = await requestApiFootballLineups(12345, "unit-test-key", async () => (
    new Response("", { status: 429 })
  ));
  const failed = await requestApiFootballLineups(12345, "unit-test-key", async () => (
    new Response("", { status: 503 })
  ));
  assert.deepEqual(limited, { status: "rate-limited" });
  assert.deepEqual(failed, { status: "unavailable" });
});

test("requests the documented fixture endpoint with the key in a server-side header", async () => {
  let requestUrl;
  let requestHeaders;
  const result = await requestApiFootballLineups(6789, "unit-test-key", async (input, init) => {
    requestUrl = new URL(String(input));
    requestHeaders = new Headers(init?.headers);
    return new Response(JSON.stringify({ response: [] }), { status: 200 });
  });
  assert.equal(requestUrl.pathname, "/fixtures/lineups");
  assert.equal(requestUrl.searchParams.get("fixture"), "6789");
  assert.equal(requestHeaders.get("x-apisports-key"), "unit-test-key");
  assert.deepEqual(result, { status: "ok", payload: { response: [] } });
});

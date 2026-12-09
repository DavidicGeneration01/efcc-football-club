import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateStandings,
  mapEfccOpponentScoresToHomeAway,
  parseMatchInput,
} from "../lib/matches/validation.ts";

function fixtureForm(entries = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    opponent: "Verified Opponent",
    competition: "",
    competition_id: "",
    venue: "",
    kickoff_at: "",
    home_away: "home",
    status: "upcoming",
    publication_status: "draft",
    scheduled_publish_at: "",
    match_summary: "",
    match_report: "",
    opponent_crest_media_id: "",
    highlight_video_item_id: "",
    efcc_formation: "",
    opponent_formation: "",
    ...entries,
  })) form.set(key, value);
  return form;
}

test("match input stores Abuja local kickoff as its correct UTC instant", () => {
  const result = parseMatchInput(fixtureForm({ kickoff_at: "2026-09-10T18:30" }));
  assert.equal(result.success, true);
  assert.equal(result.data.kickoffAt, "2026-09-10T17:30:00.000Z");
});

test("match input accepts a complete API-Football fixture and team mapping", () => {
  const result = parseMatchInput(fixtureForm({
    api_football_fixture_id: "123456",
    api_football_home_team_id: "10",
    api_football_away_team_id: "20",
  }));
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.apiFootballFixtureId, 123456);
    assert.equal(result.data.apiFootballHomeTeamId, 10);
    assert.equal(result.data.apiFootballAwayTeamId, 20);
  }
});

test("match input rejects incomplete, duplicated, and out-of-range provider mappings", () => {
  assert.equal(parseMatchInput(fixtureForm({
    api_football_fixture_id: "123456",
  })).success, false);
  assert.equal(parseMatchInput(fixtureForm({
    api_football_fixture_id: "123456",
    api_football_home_team_id: "10",
    api_football_away_team_id: "10",
  })).success, false);
  assert.equal(parseMatchInput(fixtureForm({
    api_football_fixture_id: "2147483648",
    api_football_home_team_id: "10",
    api_football_away_team_id: "20",
  })).success, false);
});

test("optional text fields may be absent from match FormData", () => {
  const form = fixtureForm();
  for (const field of [
    "competition", "venue", "match_summary", "match_report",
    "efcc_formation", "opponent_formation",
  ]) {
    form.delete(field);
  }
  const result = parseMatchInput(form);
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.competition, null);
    assert.equal(result.data.venue, null);
    assert.equal(result.data.matchSummary, "");
    assert.equal(result.data.matchReport, "");
    assert.equal(result.data.efccFormation, null);
    assert.equal(result.data.opponentFormation, null);
  }
});

test("match input rejects impossible local kickoff dates and times", () => {
  assert.equal(parseMatchInput(fixtureForm({ kickoff_at: "2026-02-31T12:00" })).success, false);
  assert.equal(parseMatchInput(fixtureForm({ kickoff_at: "2026-09-10T24:00" })).success, false);
});

test("standings include only matches with verified scores and home-away context", () => {
  const rows = calculateStandings([
    { opponent: "Alpha FC", home_away: "home", efcc_score: 2, opponent_score: 1 },
    { opponent: "Beta FC", home_away: "away", efcc_score: 0, opponent_score: 0 },
    { opponent: "Unverified FC", home_away: "home", efcc_score: null, opponent_score: null },
    { opponent: "No venue context FC", home_away: null, efcc_score: 3, opponent_score: 0 },
  ]);
  assert.deepEqual(rows.map(row => [row.team_name, row.played, row.points]), [
    ["EFCC FC", 2, 4],
    ["Beta FC", 1, 1],
    ["Alpha FC", 1, 0],
  ]);
});

test("team-linked scores follow EFCC home or away orientation and preserve nulls", () => {
  assert.deepEqual(mapEfccOpponentScoresToHomeAway(2, 1, "home"), {
    home_score: 2,
    away_score: 1,
  });
  assert.deepEqual(mapEfccOpponentScoresToHomeAway(2, 1, "away"), {
    home_score: 1,
    away_score: 2,
  });
  assert.deepEqual(mapEfccOpponentScoresToHomeAway(null, null, "away"), {
    home_score: null,
    away_score: null,
  });
});

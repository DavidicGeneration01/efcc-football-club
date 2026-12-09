import test from "node:test";
import assert from "node:assert/strict";
import { getPotentialDuplicateMatchGroups } from "../lib/matches/fixture-identity.ts";

function fixture(overrides = {}) {
  return {
    id: "match-1",
    opponent: "Verified Opponent",
    competition: "Verified Cup",
    competition_id: null,
    venue: "Area 3 Stadium",
    kickoff_at: "2026-12-10T14:00:00.000Z",
    home_away: "home",
    home_team_id: null,
    away_team_id: null,
    ...overrides,
  };
}

test("potential duplicate detection groups exact fixture identity without deleting records", () => {
  const first = fixture({ id: "match-1" });
  const retry = fixture({ id: "match-2", opponent: " verified opponent " });
  const separateLeg = fixture({ id: "match-3", kickoff_at: "2027-01-10T14:00:00.000Z" });

  const groups = getPotentialDuplicateMatchGroups([first, retry, separateLeg]);

  assert.deepEqual(groups.map(group => group.map(match => match.id)), [["match-1", "match-2"]]);
});

test("competition, venue, home-away orientation, and linked teams distinguish fixtures", () => {
  const base = fixture({ id: "base" });
  const separateCompetition = fixture({ id: "competition", competition: "Other Cup" });
  const separateVenue = fixture({ id: "venue", venue: "Other Stadium" });
  const reversedVenue = fixture({ id: "orientation", home_away: "away" });
  const separateTeams = fixture({
    id: "teams",
    home_team_id: "team-home",
    away_team_id: "team-away",
    opponent: "Different Display Name",
  });

  assert.deepEqual(
    getPotentialDuplicateMatchGroups([base, separateCompetition, separateVenue, reversedVenue, separateTeams]),
    [],
  );
});

test("missing or invalid kickoff values are not treated as duplicate identity", () => {
  const missing = fixture({ id: "missing", kickoff_at: null });
  const invalid = fixture({ id: "invalid", kickoff_at: "not-a-date" });

  assert.deepEqual(getPotentialDuplicateMatchGroups([missing, invalid]), []);
});

import test from "node:test";
import assert from "node:assert/strict";
import { formatMatchKickoff } from "../lib/matches/format.ts";

test("match kickoff formatting handles missing and invalid values", () => {
  assert.equal(formatMatchKickoff(null), "Date and kickoff to be confirmed");
  assert.equal(formatMatchKickoff("not-a-date"), "Date and kickoff to be confirmed");
});

test("match kickoff formatting uses Africa/Lagos", () => {
  const result = formatMatchKickoff("2026-09-10T17:30:00.000Z", "medium");
  assert.match(result, /10 Sept 2026/);
  assert.match(result, /18:30/);
});

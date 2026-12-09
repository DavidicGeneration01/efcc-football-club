import test from "node:test";
import assert from "node:assert/strict";
import {
  getMatchActionErrorMessage,
  getSafeMatchLogCode,
  matchErrorUrl,
  matchValidationErrorCode,
} from "../lib/matches/action-errors.ts";
import { parseMatchInput } from "../lib/matches/validation.ts";

const fallback = "We could not save the match. Please try again or contact the system administrator.";

function validMatchForm(entries = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    opponent: "Verified Opponent",
    home_away: "home",
    status: "upcoming",
    publication_status: "draft",
    ...entries,
  })) form.set(key, value);
  return form;
}

test("raw database errors are reduced to a safe code before building the error URL", () => {
  const rawError = 'duplicate key violates "matches_private_constraint"; token=private-value';
  const url = matchErrorUrl("/admin/matches", rawError);
  const query = new URL(url, "https://efcc.invalid").searchParams;

  assert.equal(query.get("error"), "save-match");
  assert.equal([...query.keys()].length, 1);
  assert.equal(url.includes(rawError), false);
});

test("RPC details cannot be rendered by the status error code", () => {
  const rawError = "SQLSTATE 42501: internal function detail";
  const url = matchErrorUrl("/admin/matches/123", "status");
  const code = new URL(url, "https://efcc.invalid").searchParams.get("error") ?? undefined;
  const message = getMatchActionErrorMessage(code);

  assert.equal(message, "The match status could not be updated. Check the requested transition and try again.");
  assert.equal(message.includes(rawError), false);
  assert.equal(url.includes("detail"), false);
});

test("known match validation errors remain specific and readable", () => {
  const result = parseMatchInput(validMatchForm({ opponent: "" }));
  assert.equal(result.success, false);
  if (result.success) return;

  const code = matchValidationErrorCode(result.message);
  assert.equal(getMatchActionErrorMessage(code), "Enter the opposing team name.");
});

test("unknown errors resolve to the safe fallback instead of being displayed", () => {
  assert.equal(getMatchActionErrorMessage("database-internal-detail"), fallback);
  assert.equal(matchErrorUrl("/admin/matches", "database-internal-detail"), "/admin/matches?error=save-match");
});

test("error codes are URL encoded and cannot inject additional parameters", () => {
  const url = matchErrorUrl("/admin/matches", "status&detail=private value");
  const query = new URL(url, "https://efcc.invalid").searchParams;

  assert.equal(query.get("error"), "save-match");
  assert.equal([...query.keys()].length, 1);
  assert.equal(matchErrorUrl("/admin/matches", "invalid-match-opponent"), "/admin/matches?error=invalid-match-opponent");
});

test("server diagnostics retain only safe backend error codes", () => {
  assert.equal(getSafeMatchLogCode({
    code: "23505",
    message: "private token and row details",
  }), "23505");
  assert.equal(getSafeMatchLogCode({
    code: "sensitive value with spaces",
    message: "private token and row details",
  }), "unknown");
});

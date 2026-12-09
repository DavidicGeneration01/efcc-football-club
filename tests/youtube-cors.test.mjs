import test from "node:test";
import assert from "node:assert/strict";
import { buildCorsHeaders, normalizeOrigin } from "../supabase/functions/_shared/cors.ts";

test("CORS permits only explicitly configured origins and returns the request origin", () => {
  const headers = buildCorsHeaders(
    "https://efcc.example.org",
    "https://efcc.example.org/",
    ["http://localhost:3000"],
  );
  assert.equal(headers["access-control-allow-origin"], "https://efcc.example.org");
  assert.equal(headers["vary"], "Origin");
  assert.doesNotMatch(headers["access-control-allow-origin"], /\*/);
});

test("CORS preflight headers allow Supabase authorization and client headers", () => {
  const headers = buildCorsHeaders(null, "https://efcc.example.org", []);
  assert.match(headers["access-control-allow-methods"], /OPTIONS/);
  for (const header of ["authorization", "apikey", "content-type", "x-client-info", "x-supabase-api-version"]) {
    assert.ok(headers["access-control-allow-headers"].includes(header));
  }
});

test("CORS rejects origins outside the explicit allowlist", () => {
  assert.throws(
    () => buildCorsHeaders("https://attacker.example", "https://efcc.example.org", ["http://localhost:3000"]),
    /Origin is not allowed/,
  );
});

test("origin configuration rejects paths, credentials, query strings, and wildcard origins", () => {
  for (const origin of [
    "https://efcc.example.org/admin",
    "https://user:pass@efcc.example.org",
    "https://efcc.example.org?next=/",
    "*",
  ]) {
    assert.throws(() => normalizeOrigin(origin));
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  hasRequiredScopes,
  parseGrantedScopes,
  youtubeScopes,
} from "../supabase/functions/_shared/oauth-scopes.ts";

test("accepts all required management scopes", () => {
  assert.equal(
    hasRequiredScopes(
      "https://www.googleapis.com/auth/youtube.force-ssl openid email",
      youtubeScopes.management,
    ),
    true,
  );
});

test("accepts required scopes in a different order", () => {
  assert.equal(
    hasRequiredScopes(
      "email openid https://www.googleapis.com/auth/youtube.force-ssl",
      youtubeScopes.management,
    ),
    true,
  );
});

test("accepts harmless additional scopes", () => {
  assert.equal(
    hasRequiredScopes(
      "https://www.googleapis.com/auth/youtube.force-ssl https://www.googleapis.com/auth/userinfo.email openid email",
      youtubeScopes.management,
    ),
    true,
  );
});

test("rejects a genuinely missing YouTube permission", () => {
  assert.equal(
    hasRequiredScopes("openid email", youtubeScopes.management),
    false,
  );
});

test("decodes URL-encoded scope responses", () => {
  const encoded = "https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fyoutube.force-ssl%20"
    + "https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fuserinfo.email%20openid%20email";
  assert.deepEqual(parseGrantedScopes(encoded), [
    "https://www.googleapis.com/auth/youtube.force-ssl",
    "https://www.googleapis.com/auth/userinfo.email",
    "openid",
    "email",
  ]);
  assert.equal(hasRequiredScopes(encoded, youtubeScopes.management), true);
});

test("decodes URLSearchParams-style plus-separated scope responses", () => {
  const encoded = "https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fyoutube.force-ssl+"
    + "openid+email";
  assert.equal(hasRequiredScopes(encoded, youtubeScopes.management), true);
});

test("accepts array-form scope responses", () => {
  assert.equal(hasRequiredScopes([
    "https://www.googleapis.com/auth/youtube.force-ssl",
    "https://www.googleapis.com/auth/userinfo.email",
    "openid",
    "email",
  ], youtubeScopes.management), true);
});

test("array-form parsing ignores non-string entries", () => {
  assert.deepEqual(parseGrantedScopes([
    "openid",
    null,
    42,
    "email",
  ]), ["openid", "email"]);
});

test("rejects a missing openid scope", () => {
  assert.equal(hasRequiredScopes(
    "https://www.googleapis.com/auth/youtube.force-ssl email",
    youtubeScopes.management,
  ), false);
});

test("rejects a missing email scope", () => {
  assert.equal(hasRequiredScopes(
    "https://www.googleapis.com/auth/youtube.force-ssl openid",
    youtubeScopes.management,
  ), false);
});

test("returns no scopes for invalid input", () => {
  assert.deepEqual(parseGrantedScopes(null), []);
  assert.deepEqual(parseGrantedScopes(undefined), []);
  assert.deepEqual(parseGrantedScopes(123), []);
  assert.deepEqual(parseGrantedScopes("%E0%A4%A"), []);
});

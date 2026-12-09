import test from "node:test";
import assert from "node:assert/strict";
import { normalizeNewsletterEmail } from "../lib/newsletter/validation.ts";

test("newsletter email is normalized before storage", () => {
  assert.equal(normalizeNewsletterEmail("  Fan@Example.org "), "fan@example.org");
});

test("newsletter email rejects malformed and oversized values", () => {
  assert.equal(normalizeNewsletterEmail("not-an-email"), null);
  assert.equal(normalizeNewsletterEmail("fan@example"), null);
  assert.equal(normalizeNewsletterEmail(`${"a".repeat(250)}@example.org`), null);
  assert.equal(normalizeNewsletterEmail(null), null);
});

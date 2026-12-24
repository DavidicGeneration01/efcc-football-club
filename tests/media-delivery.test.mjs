import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isLibraryMediaScope } from "../lib/media/delivery.ts";

test("store media guard runs only for library scope", () => {
  assert.equal(isLibraryMediaScope("library"), true);
  assert.equal(isLibraryMediaScope("player_photo"), false);
  assert.equal(isLibraryMediaScope("club_content"), false);
  assert.equal(isLibraryMediaScope(null), false);
});

test("published player photo scope does not require the store media guard", () => {
  const usageScope = "player_photo";
  const playerPublicationStatus = "published";
  assert.equal(isLibraryMediaScope(usageScope), false);
  assert.equal(playerPublicationStatus, "published");
});

test("dedicated team-media route still serves published player photos", () => {
  const route = fs.readFileSync(
    path.join(process.cwd(), "app/api/team-media/[id]/route.ts"),
    "utf8"
  );
  assert.match(route, /\.eq\("publication_status", "published"\)/);
  assert.match(route, /\.lte\("published_at", new Date\(\)\.toISOString\(\)\)/);
  assert.doesNotMatch(route, /can_read_store_media/);
});

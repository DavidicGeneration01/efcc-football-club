import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { optimizeTeamPhoto } from "../lib/media/team-photo-optimization.ts";

test("team photos are resized to display bounds and encoded as compressed WebP", async () => {
  const input = await sharp({
    create: {
      width: 1600,
      height: 2000,
      channels: 3,
      background: "#da291c"
    }
  }).png().toBuffer();

  const optimized = await optimizeTeamPhoto(input);
  const metadata = await sharp(optimized).metadata();

  assert.equal(metadata.format, "webp");
  assert.equal(metadata.width, 1200);
  assert.equal(metadata.height, 1500);
  assert.ok(optimized.length < input.length);
});

test("team photo optimization does not enlarge small images", async () => {
  const input = await sharp({
    create: {
      width: 320,
      height: 480,
      channels: 3,
      background: "#da291c"
    }
  }).png().toBuffer();

  const optimized = await optimizeTeamPhoto(input);
  const metadata = await sharp(optimized).metadata();

  assert.equal(metadata.format, "webp");
  assert.equal(metadata.width, 320);
  assert.equal(metadata.height, 480);
});
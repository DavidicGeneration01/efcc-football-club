import test from "node:test";
import assert from "node:assert/strict";
import {
  canCleanupOwnedDraftMedia,
  canUploadModule,
  getImageExtension,
  getModuleMediaScope,
  hasExpectedImageSignature,
  MAX_IMAGE_UPLOAD_BYTES
} from "../lib/media/upload-validation.ts";
import { getNewsImageIds, serializeNewsContent } from "../lib/news/content.ts";

test("validates supported image MIME types against file signatures", () => {
  assert.equal(getImageExtension("image/jpeg"), "jpg");
  assert.equal(getImageExtension("image/png"), "png");
  assert.equal(getImageExtension("image/webp"), "webp");
  assert.equal(getImageExtension("image/svg+xml"), null);
  assert.equal(MAX_IMAGE_UPLOAD_BYTES, 10 * 1024 * 1024);

  assert.equal(hasExpectedImageSignature("image/jpeg", Uint8Array.from([0xff, 0xd8, 0xff])), true);
  assert.equal(hasExpectedImageSignature("image/png", Uint8Array.from(Buffer.from("\x89PNG\r\n\x1a\n", "binary"))), true);
  const webp = new Uint8Array(12);
  webp.set(Buffer.from("RIFF"), 0);
  webp.set(Buffer.from("WEBP"), 8);
  assert.equal(hasExpectedImageSignature("image/webp", webp), true);
  assert.equal(hasExpectedImageSignature("image/png", Uint8Array.from([0xff, 0xd8, 0xff])), false);
});

test("maps module uploads to their typed media scopes", () => {
  assert.equal(getModuleMediaScope("news", { teamStaff: false, clubOfficial: false }), "news_content");
  assert.equal(getModuleMediaScope("team", { teamStaff: true, clubOfficial: false }), "team_staff_photo");
  assert.equal(getModuleMediaScope("team", { teamStaff: false, clubOfficial: false }), "player_photo");
  assert.equal(getModuleMediaScope("club", { teamStaff: false, clubOfficial: true }), "club_official_photo");
  assert.equal(getModuleMediaScope("club", { teamStaff: false, clubOfficial: false }), "club_history_photo");
  assert.equal(getModuleMediaScope("honours", { teamStaff: false, clubOfficial: false }), "honour_photo");
  assert.equal(getModuleMediaScope("matches", { teamStaff: false, clubOfficial: false }), "library");
});

test("denies module upload roles outside each module's server-side allowlist", () => {
  assert.equal(canUploadModule("club", "editor"), true);
  assert.equal(canUploadModule("honours", "shop_manager"), false);
  assert.equal(canUploadModule("news", "media_manager"), false);
  assert.equal(canUploadModule("store", "shop_manager"), true);
});

test("permits cleanup only for the exact owned unpublished media record", () => {
  const expected = { storagePath: "news/user-id/file-id.jpg", userId: "user-id", scope: "news_content" };
  const record = {
    storage_path: expected.storagePath,
    uploaded_by: expected.userId,
    usage_scope: expected.scope,
    published: false
  };
  assert.equal(canCleanupOwnedDraftMedia(record, expected), true);
  assert.equal(canCleanupOwnedDraftMedia({ ...record, published: true }, expected), false);
  assert.equal(canCleanupOwnedDraftMedia({ ...record, uploaded_by: "other-user" }, expected), false);
  assert.equal(canCleanupOwnedDraftMedia({ ...record, storage_path: "other/path.jpg" }, expected), false);
  assert.equal(canCleanupOwnedDraftMedia({ ...record, usage_scope: "library" }, expected), false);
});

test("News attachment IDs are deduplicated from editor content before persistence", () => {
  const mediaId = "e87f5dd7-96af-4a2d-b1ab-aef29b720f4d";
  const body = serializeNewsContent([
    { type: "text", text: "Article" },
    { type: "image", mediaId, assetUrl: `/api/news-media/${mediaId}`, caption: "", alt: "Photo" },
    { type: "image", mediaId, assetUrl: `/api/news-media/${mediaId}`, caption: "Repeated", alt: "Photo" }
  ]);
  assert.deepEqual(getNewsImageIds(body), [mediaId]);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  YOUTUBE_UPLOAD_CHUNK_BYTES,
  nextYoutubeChunk,
  parseAcknowledgedBytes
} from "../lib/youtube/upload.ts";

test("YouTube upload chunks use valid contiguous byte ranges", () => {
  const first = nextYoutubeChunk(0, YOUTUBE_UPLOAD_CHUNK_BYTES + 123);
  const last = nextYoutubeChunk(first.endExclusive, YOUTUBE_UPLOAD_CHUNK_BYTES + 123);

  assert.equal(first.contentRange, `bytes 0-${YOUTUBE_UPLOAD_CHUNK_BYTES - 1}/${YOUTUBE_UPLOAD_CHUNK_BYTES + 123}`);
  assert.equal(last.contentRange, `bytes ${YOUTUBE_UPLOAD_CHUNK_BYTES}-${YOUTUBE_UPLOAD_CHUNK_BYTES + 122}/${YOUTUBE_UPLOAD_CHUNK_BYTES + 123}`);
  assert.equal(last.endExclusive, YOUTUBE_UPLOAD_CHUNK_BYTES + 123);
});

test("YouTube upload recovery range is converted to the next byte offset", () => {
  assert.equal(parseAcknowledgedBytes("bytes=0-524287", 1_000_000), 524_288);
  assert.equal(parseAcknowledgedBytes(null, 1_000_000), null);
  assert.equal(parseAcknowledgedBytes("bytes=10-20", 1_000_000), null);
  assert.equal(parseAcknowledgedBytes("bytes=0-1000000", 1_000_000), null);
});

test("YouTube upload chunk builder rejects gaps and non-aligned chunk sizes", () => {
  assert.throws(() => nextYoutubeChunk(-1, 1000));
  assert.throws(() => nextYoutubeChunk(1000, 1000));
  assert.throws(() => nextYoutubeChunk(0, 1000, 300_000));
});

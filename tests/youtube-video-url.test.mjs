import test from "node:test";
import assert from "node:assert/strict";
import { parseYoutubeVideoUrl } from "../lib/youtube/video-url.ts";

const videoId = "aBcdEF_1234";

test("parses supported YouTube video URL formats", () => {
  for (const url of [
    `https://youtube.com/watch?v=${videoId}`,
    `https://www.youtube.com/watch?feature=share&v=${videoId}`,
    `https://youtu.be/${videoId}`,
    `https://youtube.com/embed/${videoId}`,
    `https://youtube.com/shorts/${videoId}`,
  ]) {
    assert.equal(parseYoutubeVideoUrl(url), videoId);
  }
});

test("rejects malformed video IDs, unsupported hosts, and insecure URLs", () => {
  assert.equal(parseYoutubeVideoUrl("https://youtube.com/watch?v=short"), null);
  assert.equal(parseYoutubeVideoUrl(`https://youtube.com.evil.example/watch?v=${videoId}`), null);
  assert.equal(parseYoutubeVideoUrl(`http://youtube.com/watch?v=${videoId}`), null);
  assert.equal(parseYoutubeVideoUrl(`https://username@youtube.com/watch?v=${videoId}`), null);
  assert.equal(parseYoutubeVideoUrl(`https://youtube.com:8080/watch?v=${videoId}`), null);
  assert.equal(parseYoutubeVideoUrl(`https://vimeo.com/${videoId}`), null);
});

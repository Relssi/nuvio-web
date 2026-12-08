import test from "node:test";
import assert from "node:assert/strict";
import { isFakeVideo } from "./fakeVideo.js";

test("a 15 second clip is not the movie", () => {
  assert.equal(isFakeVideo({ duration: 15, itemType: "movie", url: "https://x/a.mp4" }), true);
  assert.equal(isFakeVideo({ duration: 6000, itemType: "movie", url: "https://x/a.mp4" }), false);
});

test("short episodes are accepted, tiny clips are not", () => {
  assert.equal(isFakeVideo({ duration: 7 * 60, itemType: "series" }), false);
  assert.equal(isFakeVideo({ duration: 30, itemType: "series" }), true);
});

test("unknown lengths and converted streams are left alone", () => {
  assert.equal(isFakeVideo({ duration: NaN }), false);
  assert.equal(isFakeVideo({ duration: Infinity }), false);
  assert.equal(isFakeVideo({ duration: 15, url: "https://x/v.m3u8?t=1" }), false);
});

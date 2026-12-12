import assert from "node:assert/strict";
import test from "node:test";
import { isTorboxConvertedStream, setSoundAccess } from "./torboxStreamAccess.js";

const stream = "https://flux-003.wnam.tb-cdn.io/stream/abc/null/1/playlist.m3u8?token=x";

test("only TorBox's converted stream is loaded with permission to read it", () => {
  assert.equal(isTorboxConvertedStream(stream), true);
  assert.equal(isTorboxConvertedStream("https://flux-003.wnam.tb-cdn.io/dld/movie.mkv"), false);
  assert.equal(isTorboxConvertedStream("https://other.test/playlist.m3u8"), false);
  const attributes = new Map();
  const video = {
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: (name) => attributes.delete(name)
  };
  setSoundAccess(video, stream);
  assert.equal(attributes.get("crossorigin"), "anonymous");
  setSoundAccess(video, "https://other.test/movie.mp4");
  assert.equal(attributes.has("crossorigin"), false);
});

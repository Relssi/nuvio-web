import test from "node:test";
import assert from "node:assert/strict";
import { isAdClipStream, withoutAdClips } from "./adClipFilter.js";

const MB = 1024 * 1024;

test("B256: tiny movie files are ads, real files and unknown sizes stay", () => {
  assert.equal(isAdClipStream({ behaviorHints: { videoSize: 30 * MB } }, "movie"), true);
  assert.equal(isAdClipStream({ behaviorHints: { videoSize: 2000 * MB } }, "movie"), false);
  assert.equal(isAdClipStream({ title: "sem tamanho" }, "movie"), false);
  assert.equal(isAdClipStream({ title: "💾 45 MB" }, "movie"), true);
});

test("B256: episodes keep small files, only very tiny ones are dropped", () => {
  assert.equal(isAdClipStream({ behaviorHints: { videoSize: 80 * MB } }, "series"), false);
  assert.equal(isAdClipStream({ behaviorHints: { videoSize: 5 * MB } }, "series"), true);
});

test("B256: a group loses only its ad clips", () => {
  const group = {
    addonName: "x",
    streams: [{ behaviorHints: { videoSize: 10 * MB } }, { behaviorHints: { videoSize: 900 * MB } }]
  };
  assert.equal(withoutAdClips(group, "movie").streams.length, 1);
  assert.equal(withoutAdClips({ streams: [] }, "movie").streams.length, 0);
});

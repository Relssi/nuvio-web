import test from "node:test";
import assert from "node:assert/strict";

const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: (key) => memory.delete(key)
};

const { brokenStreamKey, forgetBrokenStream, hideBrokenStreams, markBrokenStream } =
  await import("./brokenStreamStore.js");

const torrent = { infoHash: "ABC", fileIdx: 1, url: "https://a/1" };
const direct = { addonName: "Frost", behaviorHints: { filename: "Film.mkv" }, url: "https://b/x" };
const other = { infoHash: "def" };

test("a source that failed leaves the list until it plays again", () => {
  memory.clear();
  markBrokenStream(torrent);
  assert.deepEqual(hideBrokenStreams([torrent, direct, other]), [direct, other]);
  forgetBrokenStream(torrent);
  assert.equal(hideBrokenStreams([torrent, direct, other]).length, 3);
});

test("a direct link is still recognised after its address changes", () => {
  memory.clear();
  markBrokenStream(direct);
  const renewed = { ...direct, url: "https://b/y?token=2" };
  assert.deepEqual(hideBrokenStreams([renewed, other]), [other]);
});

test("the list is never emptied", () => {
  memory.clear();
  markBrokenStream(other);
  assert.deepEqual(hideBrokenStreams([other]), [other]);
});

test("old failures expire and unnamed sources are not remembered", () => {
  memory.clear();
  memory.set("nuvioBrokenStreams", JSON.stringify({ [brokenStreamKey(other)]: 1 }));
  assert.equal(hideBrokenStreams([other, torrent]).length, 2);
  assert.equal(brokenStreamKey({ url: "https://c" }), "");
});

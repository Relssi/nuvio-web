import test from "node:test";
import assert from "node:assert/strict";

const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: (key) => memory.delete(key)
};

const {
  brokenStreamKey,
  clearBrokenStreamsForScope,
  forgetBrokenStream,
  hideBrokenStreams,
  markBrokenStream,
  setBrokenStreamScope
} = await import("./brokenStreamStore.js");

// The old behaviour: one failure hides the source everywhere (?teste=0).
const classic = () => {
  memory.clear();
  memory.set("nuvioSmartPlay", "0");
};

const torrent = { infoHash: "ABC", fileIdx: 1, url: "https://a/1" };
const direct = { addonName: "Frost", behaviorHints: { filename: "Film.mkv" }, url: "https://b/x" };
const other = { infoHash: "def" };

test("a source that failed leaves the list until it plays again", () => {
  classic();
  markBrokenStream(torrent);
  assert.deepEqual(hideBrokenStreams([torrent, direct, other]), [direct, other]);
  forgetBrokenStream(torrent);
  assert.equal(hideBrokenStreams([torrent, direct, other]).length, 3);
});

test("a failed connection-bound ElfHosted link does not hide a fresh version", () => {
  classic();
  const source = {
    addonName: "AIOStreams | ElfHosted",
    infoHash: "abc",
    fileIdx: 0,
    url: "https://aiostreams.elfhosted.com/api/v1/playback/old"
  };
  markBrokenStream(source, { sure: true });
  const fresh = { ...source, url: "https://aiostreams.elfhosted.com/api/v1/playback/new" };
  assert.deepEqual(hideBrokenStreams([fresh, other]), [fresh, other]);
});

test("a direct link is still recognised after its address changes", () => {
  classic();
  markBrokenStream(direct);
  const renewed = { ...direct, url: "https://b/y?token=2" };
  assert.deepEqual(hideBrokenStreams([renewed, other]), [other]);
});

test("the list is never emptied", () => {
  classic();
  markBrokenStream(other);
  assert.deepEqual(hideBrokenStreams([other]), [other]);
});

test("old failures expire and unnamed sources are not remembered", () => {
  classic();
  memory.set("nuvioBrokenStreams", JSON.stringify({ [brokenStreamKey(other)]: 1 }));
  assert.equal(hideBrokenStreams([other, torrent]).length, 2);
  assert.equal(brokenStreamKey({ url: "https://c" }), "");
});

test("by default a source hides on its second failure, in that title only", (t) => {
  memory.clear();
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  setBrokenStreamScope({ itemId: "tt1" });
  markBrokenStream(direct);
  assert.equal(hideBrokenStreams([direct, other]).length, 2);
  now += 60000;
  markBrokenStream(direct);
  const renewed = { ...direct, url: "https://b/y?token=2" };
  assert.deepEqual(hideBrokenStreams([renewed, other]), [other]);
  setBrokenStreamScope({ itemId: "tt2" });
  assert.equal(hideBrokenStreams([renewed, other]).length, 2);
});

test("the next episode's sources are filtered with that episode's failures", () => {
  memory.clear();
  const frost = { addonName: "Frost", raw: { name: "Frost 1080p Dublado" } };
  const e1 = { itemId: "tt5", videoId: "tt5:1:1", season: 1, episode: 1 };
  const e2 = { itemId: "tt5", videoId: "tt5:1:2", season: 1, episode: 2 };
  setBrokenStreamScope(e1);
  markBrokenStream(frost, { sure: true });
  assert.deepEqual(hideBrokenStreams([frost, other]), [other]);
  assert.deepEqual(hideBrokenStreams([frost, other], e2), [frost, other]);
  assert.deepEqual(hideBrokenStreams([frost, other], e1), [other]);
});

test("clearBrokenStreamsForScope restores hidden 4K streams for the target title only", () => {
  memory.clear();
  const s4k = { infoHash: "hash4k", name: "TorBox 4K", resolution: "2160p" };
  const s1080 = { infoHash: "hash1080", name: "TorBox 1080p", resolution: "1080p" };
  setBrokenStreamScope({ itemId: "tt-tormenta" });
  markBrokenStream(s4k, { sure: true });
  setBrokenStreamScope({ itemId: "tt-outro" });
  markBrokenStream(s4k, { sure: true });

  setBrokenStreamScope({ itemId: "tt-tormenta" });
  assert.deepEqual(hideBrokenStreams([s4k, s1080]), [s1080]);
  clearBrokenStreamsForScope({ itemId: "tt-tormenta" }, [s4k, s1080]);
  assert.deepEqual(hideBrokenStreams([s4k, s1080]), [s4k, s1080]);

  setBrokenStreamScope({ itemId: "tt-outro" });
  assert.deepEqual(hideBrokenStreams([s4k, s1080]), [s1080]);
});

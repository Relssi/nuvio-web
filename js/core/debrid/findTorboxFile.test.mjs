import assert from "node:assert/strict";
import test from "node:test";

globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
const { findTorboxFile } = await import("./directDebridResolver.js");

const torrents = [
  { id: 1, files: [{ id: 0, name: "Other/other.mkv", short_name: "other.mkv", size: 10 }] },
  { id: 7, files: [{ id: 3, name: "Fall/Fall.2022.1080p.mkv", size: 2000 }] }
];

test("a ready link is matched to the TorBox file by name, or by exact size", () => {
  const byName = findTorboxFile(torrents, { url: "https://x.test/dl/Fall.2022.1080p.mkv?t=1" });
  assert.deepEqual(byName, { torrentId: 7, fileId: 3 });
  const bySize = findTorboxFile(torrents, {
    url: "https://x.test/play/abc",
    behaviorHints: { videoSize: 2000 }
  });
  assert.deepEqual(bySize, { torrentId: 7, fileId: 3 });
  assert.equal(findTorboxFile(torrents, { url: "https://x.test/play/abc" }), null);
});

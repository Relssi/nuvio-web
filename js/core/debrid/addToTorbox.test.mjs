import test from "node:test";
import assert from "node:assert/strict";
import { addToTorbox, hashInLink } from "./directDebridResolver.js";

const files = [
  { id: 7, name: "Show/sample.mkv", short_name: "sample.mkv", size: 10 },
  { id: 8, name: "Show/Film.2024.1080p.mkv", short_name: "Film.2024.1080p.mkv", size: 5e9 }
];

test("a torrent missing from TorBox is added and its file found by name", async () => {
  const calls = [];
  const api = {
    async torboxCreateTorrent(key, magnet) {
      calls.push(magnet);
      return { ok: true, data: { data: { torrent_id: 42 } } };
    },
    async torboxGetTorrent() {
      return { ok: true, data: { data: { files } } };
    }
  };
  const found = await addToTorbox(
    "k",
    { infoHash: "abc", behaviorHints: { filename: "Film.2024.1080p.mkv" } },
    { api }
  );
  assert.deepEqual(found, { torrentId: 42, fileId: 8 });
  assert.match(calls[0], /^magnet:\?xt=urn:btih:abc/);
});

test("a file TorBox does not have ready is reported, not downloaded", async () => {
  const api = {
    async torboxCreateTorrent() {
      return { ok: false, status: 409 };
    }
  };
  const result = await addToTorbox("k", { infoHash: "abc" }, { api });
  assert.equal(result.status, "not_cached");
});

test("a source without a torrent cannot be added", async () => {
  const result = await addToTorbox("k", { url: "https://x/y.mkv" }, { api: {} });
  assert.equal(result.status, "no_torrent");
});

test("the hash in an add-on's ready link is found", () => {
  const hash = "a".repeat(40);
  assert.equal(hashInLink({ url: `https://addon/resolve/torbox/key/${hash}/1/Film.mkv` }), hash);
  assert.equal(hashInLink({ url: `https://addon/play?h=${hash.toUpperCase()}&x=1` }), hash);
  assert.equal(hashInLink({ url: "https://addon/play/12345/Film.mkv" }), "");
});

import test from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key)
};

const {
  checkDubDownload,
  dubDownloads,
  isDownloadableDub,
  readTorrent,
  rememberUncachedDubs,
  startDubDownload
} = await import("./torboxDubDownload.js");

const dubbed = {
  infoHash: "AAA",
  name: "Torrentio 1080p",
  title: "Filme 1080p WEB-DL Dublado PT-BR 👤 12",
  sources: ["tracker:udp://t.example:1", "dht:AAA"],
  debridCacheStatus: { state: "NOT_CACHED" }
};

test("only uncached torrents that clearly have Portuguese are offered", () => {
  assert.equal(isDownloadableDub(dubbed), true);
  assert.equal(isDownloadableDub({ ...dubbed, debridCacheStatus: { state: "CACHED" } }), false);
  assert.equal(isDownloadableDub({ ...dubbed, url: "https://x/y.mp4" }), false);
  assert.equal(isDownloadableDub({ ...dubbed, title: "Movie 1080p Dual Audio Hindi" }), false);
  assert.equal(isDownloadableDub({ ...dubbed, title: "Filme 1080p DUAL ⚙️ BluDV" }), true);
});

test("asking TorBox downloads, is remembered and becomes ready", async () => {
  rememberUncachedDubs("tt1", { addonName: "Torrentio", streams: [dubbed] });
  assert.equal(dubDownloads("tt1")[0].state, null);
  const calls = [];
  const api = {
    torboxCreateTorrent: async (key, magnet, options) => {
      calls.push([magnet, options.onlyIfCached]);
      return { ok: true, data: { data: { torrent_id: 7 } } };
    },
    torboxGetTorrent: async () => ({
      ok: true,
      data: { data: { progress: 1, download_present: true } }
    })
  };
  assert.deepEqual(await startDubDownload("tt1", dubbed, { api, apiKey: "k" }), { ok: true });
  assert.equal(calls[0][1], false);
  assert.match(calls[0][0], /^magnet:\?xt=urn:btih:aaa&tr=udp/);
  assert.equal(dubDownloads("tt1")[0].state.status, "downloading");
  assert.equal(dubDownloads("tt2").length, 0);
  const state = await checkDubDownload("aaa", { api, apiKey: "k" });
  assert.equal(state.status, "ready");
});

test("TorBox's torrent entry is read", () => {
  assert.deepEqual(readTorrent({ progress: 0.456, eta: 360, download_state: "downloading" }), {
    status: "downloading",
    percent: 45,
    minutes: 6
  });
  assert.equal(readTorrent({ download_state: "stalled (no seeds)" }).status, "stalled");
  assert.equal(readTorrent({ download_finished: true }).status, "ready");
  assert.equal(readTorrent({ download_state: "error" }).status, "failed");
});

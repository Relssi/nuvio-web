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
  isStuckDownload,
  rescueDubDownload,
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
  // TorBox is asked right after starting, so one it already has is ready at once.
  assert.equal(dubDownloads("tt1")[0].state.status, "ready");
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

// B199: "travado em 0%".
function film(id, seeds) {
  store.clear();
  const streams = seeds.map((count, index) => ({
    ...dubbed,
    infoHash: `${id}h${index}`,
    title: `Filme 1080p Dublado PT-BR 👤 ${count}`,
    sources: []
  }));
  rememberUncachedDubs(id, { streams });
  return streams;
}
function fakeApi(torrent = { progress: 0, download_state: "metaDL" }) {
  const calls = { create: [], get: 0 };
  return {
    calls,
    torboxCreateTorrent: async (key, magnet) => {
      calls.create.push(magnet);
      return { ok: true, data: { data: { torrent_id: calls.create.length } } };
    },
    torboxGetTorrent: async () => {
      calls.get += 1;
      return { ok: true, data: { data: torrent } };
    }
  };
}
function age(hash, ms) {
  const saved = JSON.parse(store.get("nuvioDubDownloads"));
  saved[hash].at -= ms;
  saved[hash].moveAt -= ms;
  saved[hash].askedAt -= ms;
  store.set("nuvioDubDownloads", JSON.stringify(saved));
}

test("a magnet without trackers gets public ones", async () => {
  const [stream] = film("tt10", [5]);
  const api = fakeApi();
  await startDubDownload("tt10", stream, { api, apiKey: "k" });
  assert.match(api.calls.create[0], /&tr=udp%3A%2F%2Ftracker.opentrackr.org/);
});

test("a download at 0% for over a minute is replaced by the next most shared", async () => {
  const [first] = film("tt11", [40, 9]);
  const api = fakeApi();
  const options = { api, apiKey: "k" };
  await startDubDownload("tt11", first, options);
  assert.equal(await rescueDubDownload("tt11", options), null);
  age("tt11h0", 61000);
  const rescue = await rescueDubDownload("tt11", options);
  assert.equal(rescue.started.hash, "tt11h1");
  assert.equal(await rescueDubDownload("tt11", options), null);
});

test("a download that will finish in a couple of minutes is left alone", async () => {
  const [first] = film("tt12", [40, 9]);
  const torrent = { progress: 0.02, eta: 120, download_state: "downloading" };
  const options = { api: fakeApi(torrent), apiKey: "k" };
  await startDubDownload("tt12", first, options);
  age("tt12h0", 200000);
  torrent.progress = 0.03;
  await checkDubDownload("tt12h0", options);
  assert.equal(await rescueDubDownload("tt12", options), null);
});

test("it stops after four versions, or when none is left", async () => {
  const streams = film("tt13", [50, 40, 30, 20, 10]);
  const options = { api: fakeApi(), apiKey: "k" };
  await startDubDownload("tt13", streams[0], options);
  for (let index = 0; index < 3; index += 1) {
    age(`tt13h${index}`, 61000);
    assert.equal((await rescueDubDownload("tt13", options)).started.hash, `tt13h${index + 1}`);
  }
  age("tt13h3", 61000);
  assert.deepEqual(await rescueDubDownload("tt13", options), { exhausted: true });
  const [only] = film("tt14", [3]);
  await startDubDownload("tt14", only, options);
  age("tt14h0", 61000);
  assert.deepEqual(await rescueDubDownload("tt14", options), { exhausted: true });
});

test("nothing is started for a film nobody asked to download", async () => {
  film("tt15", [30]);
  const api = fakeApi();
  assert.equal(await rescueDubDownload("tt15", { api, apiKey: "k" }), null);
  assert.equal(api.calls.create.length, 0);
});

test("a queued download does not hammer createtorrent", async () => {
  const [stream] = film("tt16", [8]);
  let creates = 0;
  const api = {
    torboxCreateTorrent: async () => {
      creates += 1;
      return { ok: true, data: { data: { queued_id: 3 } } };
    },
    torboxGetTorrent: async () => null
  };
  const options = { api, apiKey: "k" };
  await startDubDownload("tt16", stream, options);
  for (let poll = 0; poll < 200; poll += 1) await checkDubDownload("tt16h0", options);
  assert.equal(creates, 1);
  age("tt16h0", 61000);
  for (let poll = 0; poll < 200; poll += 1) await checkDubDownload("tt16h0", options);
  assert.equal(creates, 2);
});

test("an old entry saved before this fix, stuck at 0%, counts as stuck", () => {
  assert.equal(
    isStuckDownload({ status: "downloading", percent: 0, at: Date.now() - 120000 }),
    true
  );
  assert.equal(isStuckDownload({ status: "ready", percent: 100, at: 0 }), false);
});

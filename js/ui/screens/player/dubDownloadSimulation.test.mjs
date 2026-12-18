// End to end: the player's real download watcher against a pretend TorBox whose
// torrents download at different speeds, on a fake clock (B199, B200).
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Exercise the download watcher with dubbing explicitly enabled.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "./autoDubEnabled.js") {
      return {
        url: "data:text/javascript,export%20const%20AUTO_DUB_ENABLED%20%3D%20true%3Bexport%20const%20movieDubEnabledFor%3D()%3D%3Efalse%3B",
        shortCircuit: true
      };
    }
    return nextResolve(specifier, context);
  }
});

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key)
};

const { watchDubDownloads } = await import("./playerAudioMenu.js");
const { rememberUncachedDubs, startDubDownload, dubDownloads } =
  await import("../../../core/debrid/torboxDubDownload.js");
const { DebridApi } = await import("../../../data/remote/api/debridApi.js");
const { DebridSettingsStore } = await import("../../../data/local/debridSettingsStore.js");
const { DebridProviders } = await import("../../../core/debrid/debridProviders.js");
const { Router } = await import("../../navigation/routerState.js");

DebridSettingsStore.get = () => ({ enabled: true });
DebridProviders.apiKeyFor = () => "fake";
Router.getCurrent = () => "player";

let films = 0;

// versions: { seeds, gb, seconds (to finish; Infinity = never), stopsAt (%), queuedFor (s), cached }
function world(versions, { flaky = false } = {}) {
  store.clear();
  const id = `ttsim${(films += 1)}`;
  const byHash = new Map();
  const streams = versions.map((version, index) => {
    const hash = `${id}v${index}`;
    byHash.set(hash, { ...version, hash, id: index + 1, startedAt: null });
    return {
      infoHash: hash,
      name: "Torrentio",
      title: `Filme 1080p Dublado PT-BR\n👤 ${version.seeds} 💾 ${version.gb} GB`,
      debridCacheStatus: { state: "NOT_CACHED" }
    };
  });
  rememberUncachedDubs(id, { streams });
  const calls = { create: [], polls: 0 };
  DebridApi.torboxCheckCached = async (key, hashes) => ({
    ok: true,
    data: {
      data: Object.fromEntries(
        hashes.filter((hash) => byHash.get(hash)?.cached).map((hash) => [hash, {}])
      )
    }
  });
  DebridApi.torboxCreateTorrent = async (key, magnet) => {
    const torrent = byHash.get(magnet.match(/btih:([^&]+)/)[1]);
    calls.create.push(torrent.hash);
    torrent.startedAt ??= Date.now();
    if (Date.now() - torrent.startedAt < (torrent.queuedFor || 0) * 1000) {
      return { ok: true, data: { data: { queued_id: torrent.id } } };
    }
    return { ok: true, data: { data: { torrent_id: torrent.id } } };
  };
  DebridApi.torboxGetTorrent = async (key, torrentId) => {
    calls.polls += 1;
    if (flaky && calls.polls % 3 === 0) return { ok: false, status: 502 };
    const torrent = [...byHash.values()].find((entry) => entry.id === torrentId);
    const elapsed = (Date.now() - torrent.startedAt) / 1000;
    let progress = torrent.cached ? 1 : Math.min(1, elapsed / torrent.seconds);
    if (torrent.stopsAt != null) progress = Math.min(torrent.stopsAt / 100, elapsed / 5);
    const eta = Number.isFinite(torrent.seconds) ? Math.max(0, torrent.seconds - elapsed) : 0;
    return {
      ok: true,
      data: {
        data: { progress, eta, download_present: progress >= 1, download_state: "downloading" }
      }
    };
  };
  const toasts = [];
  const screen = {
    params: { videoId: id },
    playerMountToken: 1,
    streamCandidates: [],
    showAspectToast: (text) => toasts.push(text),
    getCurrentStreamCandidate: () => null
  };
  return { id, streams, calls, toasts, screen };
}

async function flush() {
  for (let index = 0; index < 400; index += 1) await Promise.resolve();
}

// The person taps "Baixar" on the first version and keeps the film open.
async function watch(sim, maxSeconds) {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_800_000_000_000 });
  try {
    await startDubDownload(sim.id, sim.streams[0]);
    watchDubDownloads(sim.screen);
    for (let second = 3; second <= maxSeconds; second += 3) {
      await flush();
      mock.timers.tick(3000);
      await flush();
      const ready = dubDownloads(sim.id, 50).find((entry) => entry.state?.status === "ready");
      if (ready) return { hash: ready.hash, seconds: second };
    }
    return null;
  } finally {
    sim.screen.playerMountToken = -1;
    mock.timers.tick(3000);
    await flush();
    mock.timers.reset();
  }
}

test("a fast download finishes alone, nothing else is started", async () => {
  const sim = world([
    { seeds: 200, gb: 2, seconds: 20 },
    { seeds: 90, gb: 2, seconds: 20 }
  ]);
  const ready = await watch(sim, 300);
  assert.equal(ready.hash, `${sim.id}v0`);
  assert.equal(sim.calls.create.length, 1);
});

test("stuck at 0%: another version is ready in about a minute", async () => {
  const sim = world([
    { seeds: 30, gb: 18, seconds: Infinity },
    { seeds: 120, gb: 2, seconds: 15 }
  ]);
  const ready = await watch(sim, 600);
  assert.equal(ready.hash, `${sim.id}v1`);
  assert.ok(ready.seconds <= 75, `took ${ready.seconds}s`);
});

test("stuck at 1%: does not wait five minutes", async () => {
  const sim = world([
    { seeds: 30, gb: 18, seconds: Infinity, stopsAt: 1 },
    { seeds: 120, gb: 2, seconds: 15 }
  ]);
  const ready = await watch(sim, 600);
  assert.equal(ready.hash, `${sim.id}v1`);
  assert.ok(ready.seconds <= 75, `took ${ready.seconds}s`);
});

test("moving but very slow (40 min): a faster one races it and wins", async () => {
  const sim = world([
    { seeds: 6, gb: 40, seconds: 2400 },
    { seeds: 120, gb: 2, seconds: 15 }
  ]);
  const ready = await watch(sim, 600);
  assert.equal(ready.hash, `${sim.id}v1`);
  assert.ok(ready.seconds <= 75, `took ${ready.seconds}s`);
  assert.ok(sim.toasts.some((text) => /lento/.test(text)));
});

test("the small well shared file is tried before the huge one", async () => {
  const sim = world([
    { seeds: 6, gb: 40, seconds: 2400 },
    { seeds: 100, gb: 60, seconds: 2400 },
    { seeds: 80, gb: 1.5, seconds: 15 }
  ]);
  const ready = await watch(sim, 600);
  assert.deepEqual(sim.calls.create, [`${sim.id}v0`, `${sim.id}v2`]);
  assert.equal(ready.hash, `${sim.id}v2`);
});

test("a version TorBox already has by now beats all the others", async () => {
  const sim = world([
    { seeds: 6, gb: 40, seconds: 2400 },
    { seeds: 300, gb: 2, seconds: 900 },
    { seeds: 4, gb: 9, seconds: 1, cached: true }
  ]);
  const ready = await watch(sim, 600);
  assert.equal(ready.hash, `${sim.id}v2`);
  assert.ok(ready.seconds <= 50, `took ${ready.seconds}s`);
});

test("two bad ones in a row, the third is good", async () => {
  const sim = world([
    { seeds: 6, gb: 40, seconds: Infinity, stopsAt: 1 },
    { seeds: 300, gb: 2, seconds: Infinity },
    { seeds: 50, gb: 3, seconds: 15 }
  ]);
  const ready = await watch(sim, 600);
  assert.equal(ready.hash, `${sim.id}v2`);
  assert.ok(ready.seconds <= 130, `took ${ready.seconds}s`);
});

test("every version dead: four at most, and the person is told", async () => {
  const dead = { seeds: 20, gb: 3, seconds: Infinity };
  const sim = world([dead, dead, dead, dead, dead, dead]);
  assert.equal(await watch(sim, 900), null);
  assert.equal(new Set(sim.calls.create).size, 4);
  assert.ok(sim.toasts.some((text) => /Ninguém está compartilhando/.test(text)));
});

test("only one version and it is slow: it is left to finish, no false alarm", async () => {
  const sim = world([{ seeds: 6, gb: 8, seconds: 200 }]);
  const ready = await watch(sim, 600);
  assert.equal(ready.hash, `${sim.id}v0`);
  assert.ok(!sim.toasts.some((text) => /Ninguém/.test(text)));
});

test("first one waits in TorBox's queue: another is tried, queue is not hammered", async () => {
  const sim = world([
    { seeds: 30, gb: 5, seconds: 3000, queuedFor: 3000 },
    { seeds: 120, gb: 2, seconds: 15 }
  ]);
  const ready = await watch(sim, 600);
  assert.equal(ready.hash, `${sim.id}v1`);
  assert.ok(sim.calls.create.filter((hash) => hash === `${sim.id}v0`).length <= 3);
});

test("TorBox failing one request in three changes nothing", async () => {
  const sim = world(
    [
      { seeds: 6, gb: 40, seconds: 2400 },
      { seeds: 120, gb: 2, seconds: 15 }
    ],
    { flaky: true }
  );
  const ready = await watch(sim, 600);
  assert.equal(ready.hash, `${sim.id}v1`);
  assert.ok(ready.seconds <= 90, `took ${ready.seconds}s`);
});

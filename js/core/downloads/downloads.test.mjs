import assert from "node:assert/strict";
import test from "node:test";
import {
  DownloadError,
  downloadInChunks,
  probeUrl,
  totalFromContentRange
} from "./downloadEngine.js";
import { createDownloadManager } from "./downloadManager.js";
import { itemKey, loadItems, saveItems } from "./downloadQueueStore.js";
import { ChunkTracker, alignDown } from "./rangePlan.js";
import { mimeFor, nameWithExtension, sniffContainer } from "./fileKind.js";
import { createSpeedMeter, formatBytes, formatDuration, secondsLeft } from "./transferStats.js";

const KB = 1024;
const makeData = (size) => Uint8Array.from({ length: size }, (_, i) => (i * 7 + 3) % 251);

// A server that understands Range, like TorBox's.
function fakeServer(
  data,
  { fail = () => null, ranges = true, slowChunk = null, exposeRange = true } = {}
) {
  const calls = [];
  const fetchImpl = async (url, { headers = {}, signal } = {}) => {
    calls.push({ url, range: headers.Range });
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    const injected = fail(url, headers.Range, calls.length);
    if (injected === "throw") throw new TypeError("Failed to fetch");
    if (typeof injected === "number") return new Response("", { status: injected });
    if (slowChunk) await slowChunk(headers.Range, signal);
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    const match = /bytes=(\d+)-(\d+)/.exec(headers.Range || "");
    if (!match || !ranges) {
      return new Response(data, {
        status: 200,
        headers: { "content-length": String(data.length) }
      });
    }
    const start = Number(match[1]);
    const end = Math.min(Number(match[2]), data.length - 1);
    return new Response(data.slice(start, end + 1), {
      status: 206,
      headers: exposeRange ? { "content-range": `bytes ${start}-${end}/${data.length}` } : {}
    });
  };
  return { fetchImpl, calls };
}

function memorySink() {
  const state = { bytes: new Uint8Array(0), closed: false, truncateTo: null };
  return {
    state,
    sink: {
      write: async (offset, bytes) => {
        if (state.bytes.length < offset + bytes.length) {
          const bigger = new Uint8Array(offset + bytes.length);
          bigger.set(state.bytes);
          state.bytes = bigger;
        }
        state.bytes.set(bytes, offset);
      },
      flush: async () => {},
      close: async () => {
        state.closed = true;
      }
    }
  };
}

test("chunk tracker: offset only counts the unbroken run from the start", () => {
  const tracker = new ChunkTracker({ total: 100, chunkSize: 30 });
  const a = tracker.next();
  const b = tracker.next();
  const c = tracker.next();
  assert.deepEqual([a.start, a.end, b.start, b.end, c.start, c.end], [0, 29, 30, 59, 60, 89]);
  assert.equal(tracker.complete(1), 0, "chunk 1 done but chunk 0 is not");
  assert.equal(tracker.complete(0), 60);
  const last = tracker.next();
  assert.deepEqual([last.start, last.end, last.length], [90, 99, 10]);
  tracker.complete(2);
  tracker.complete(3);
  assert.equal(tracker.offset, 100);
  assert.ok(tracker.done);
});

test("chunk tracker: a resume starts at the chunk before the saved offset", () => {
  const tracker = new ChunkTracker({ total: 100, chunkSize: 30, startOffset: 70 });
  assert.equal(tracker.next().start, 60);
  assert.equal(alignDown(70, 30), 60);
});

test("chunk tracker: a returned chunk is tried again before new ones", () => {
  const tracker = new ChunkTracker({ total: 90, chunkSize: 30 });
  const first = tracker.next();
  tracker.next();
  tracker.giveBack(first.index);
  assert.equal(tracker.next().index, first.index);
});

test("engine: downloads the whole file in parts and writes each in place", async () => {
  const data = makeData(100 * KB + 123);
  const { fetchImpl, calls } = fakeServer(data);
  const { sink, state } = memorySink();
  const progress = [];
  await downloadInChunks({
    url: "https://cdn/f.mkv",
    total: data.length,
    sink,
    fetchImpl,
    chunkSize: 16 * KB,
    concurrency: 3,
    onProgress: ({ offset }) => progress.push(offset)
  });
  assert.deepEqual(state.bytes, data);
  assert.equal(calls.length, Math.ceil(data.length / (16 * KB)));
  assert.equal(progress.at(-1), data.length);
  assert.ok(progress.every((value, index) => index === 0 || value >= progress[index - 1]));
});

test("engine: a dropped part is retried and the file still comes out right", async () => {
  const data = makeData(64 * KB);
  let failures = 0;
  const { fetchImpl } = fakeServer(data, {
    fail: (_url, range) => {
      if (range === "bytes=16384-32767" && failures < 2) {
        failures += 1;
        return failures === 1 ? "throw" : 503;
      }
      return null;
    }
  });
  const { sink, state } = memorySink();
  await downloadInChunks({
    url: "u",
    total: data.length,
    sink,
    fetchImpl,
    chunkSize: 16 * KB,
    retryDelayMs: 1
  });
  assert.equal(failures, 2);
  assert.deepEqual(state.bytes, data);
});

test("engine: an expired link stops the download with code 'expired'", async () => {
  const data = makeData(64 * KB);
  const { fetchImpl } = fakeServer(data, {
    fail: (_u, range) => (range.startsWith("bytes=16384") ? 403 : null)
  });
  await assert.rejects(
    downloadInChunks({
      url: "u",
      total: data.length,
      sink: memorySink().sink,
      fetchImpl,
      chunkSize: 16 * KB,
      retryDelayMs: 1
    }),
    (error) => error.code === "expired"
  );
});

test("engine: gives up after the retries with code 'network'", async () => {
  const data = makeData(32 * KB);
  const { fetchImpl, calls } = fakeServer(data, { fail: () => "throw" });
  await assert.rejects(
    downloadInChunks({
      url: "u",
      total: data.length,
      sink: memorySink().sink,
      fetchImpl,
      chunkSize: 16 * KB,
      concurrency: 1,
      retries: 2,
      retryDelayMs: 1
    }),
    (error) => error.code === "network"
  );
  assert.equal(calls.length, 3);
});

test("engine: abort stops it and a second run continues from the saved offset", async () => {
  const data = makeData(128 * KB);
  const controller = new AbortController();
  let finished = 0;
  const { fetchImpl } = fakeServer(data, {
    slowChunk: async (range) => {
      if (range.startsWith("bytes=65536")) await new Promise((resolve) => setTimeout(resolve, 20));
    }
  });
  const { sink, state } = memorySink();
  let saved = 0;
  const first = downloadInChunks({
    url: "u",
    total: data.length,
    sink,
    fetchImpl,
    chunkSize: 16 * KB,
    concurrency: 1,
    signal: controller.signal,
    onProgress: ({ offset }) => {
      saved = offset;
      finished += 1;
      if (finished === 3) controller.abort();
    }
  });
  await assert.rejects(first, (error) => error.code === "aborted");
  assert.ok(saved >= 3 * 16 * KB && saved < data.length);

  const second = fakeServer(data);
  await downloadInChunks({
    url: "u",
    total: data.length,
    offset: saved,
    sink,
    fetchImpl: second.fetchImpl,
    chunkSize: 16 * KB
  });
  assert.deepEqual(state.bytes, data);
  assert.equal(second.calls[0].range, `bytes=${saved}-${saved + 16 * KB - 1}`);
});

test("probe: reads the size, and tells blocked / no-range / expired apart", async () => {
  const data = makeData(5000);
  assert.deepEqual(await probeUrl("u", { fetchImpl: fakeServer(data).fetchImpl }), { total: 5000 });
  await assert.rejects(
    probeUrl("u", { fetchImpl: fakeServer(data, { fail: () => "throw" }).fetchImpl }),
    (e) => e.code === "blocked"
  );
  await assert.rejects(
    probeUrl("u", { fetchImpl: fakeServer(data, { ranges: false }).fetchImpl }),
    (e) => e.code === "no_range"
  );
  await assert.rejects(
    probeUrl("u", { fetchImpl: fakeServer(data, { fail: () => 403 }).fetchImpl }),
    (e) => e.code === "expired"
  );
  assert.equal(totalFromContentRange("bytes 0-0/12345"), 12345);
  // Content-Range hidden from the page: the size comes from Content-Length.
  assert.deepEqual(
    await probeUrl("u", { fetchImpl: fakeServer(data, { exposeRange: false }).fetchImpl }),
    { total: 5000 }
  );
});

test("speed meter and formats", () => {
  let clock = 0;
  const meter = createSpeedMeter({ now: () => clock });
  meter.add(1_000_000);
  clock = 1000;
  meter.add(1_000_000);
  clock = 2000;
  meter.add(1_000_000);
  assert.equal(meter.bytesPerSecond(), 1_500_000);
  clock = 60_000;
  assert.equal(meter.bytesPerSecond(), 0);
  assert.equal(secondsLeft(3_000_000, 1_000_000), 3);
  assert.equal(secondsLeft(10, 0), null);
  assert.equal(formatDuration(45), "45 s");
  assert.equal(formatDuration(3700), "1 h 2 min");
  assert.equal(formatBytes(1536 * 1024 * 1024), "1,50 GB");
  assert.equal(formatBytes(250 * 1024 * 1024), "250 MB");
});

test("store: interrupted downloads come back paused, transient fields are not saved", () => {
  const memory = new Map();
  const storage = {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value)
  };
  saveItems(
    [
      { id: "a", status: "downloading", offset: 10, loaded: 99, nativeUrl: "https://secret" },
      { id: "b", status: "done" }
    ],
    storage
  );
  assert.ok(![...memory.values()][0].includes("secret"));
  const [a, b] = loadItems(storage);
  assert.equal(a.status, "paused");
  assert.equal(a.interrupted, true);
  assert.equal(a.offset, 10);
  assert.equal(b.status, "done");
  assert.equal(itemKey({ infoHash: "abc", fileIdx: 2 }, { season: 1, episode: 3 }), "abc|2|1|3");
});

function managerWith(data, overrides = {}) {
  const memory = new Map();
  const storage = {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value)
  };
  const server = overrides.server || fakeServer(data);
  const sinks = new Map();
  const removed = [];
  const keepAwake = {
    held: 0,
    acquire() {
      this.held += 1;
    },
    release() {
      this.held -= 1;
    }
  };
  const links = { count: 0 };
  const manager = createDownloadManager({
    storage,
    keepAwake,
    isSupported: () => overrides.supported ?? true,
    fetchImpl: server.fetchImpl,
    resolveUrl:
      overrides.resolveUrl ||
      (async () => ({
        status: "success",
        url: `https://cdn/f${++links.count}.mkv`,
        filename: "Filme.2024.mkv"
      })),
    openSink: async (name, { truncateTo }) => {
      const made = sinks.get(name) || memorySink();
      sinks.set(name, made);
      made.state.truncateTo = truncateTo;
      made.state.closed = false;
      return made.sink;
    },
    removeFile: async (name) => {
      removed.push(name);
    },
    readFile: async (name) =>
      overrides.asBlob ? new Blob([sinks.get(name).state.bytes]) : sinks.get(name).state.bytes,
    storageRoom: overrides.storageRoom,
    chunkSize: 16 * KB,
    concurrency: 2,
    retryDelayMs: 1
  });
  return { manager, sinks, removed, keepAwake, server, memory, links };
}

const waitFor = async (check, label) => {
  for (let i = 0; i < 400; i += 1) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail(`timed out: ${label}`);
};

const request = (extra = {}) => ({
  title: "Filme",
  source: { infoHash: "h1" },
  context: {},
  ...extra
});

test("manager: runs a queued download to the end and keeps the screen on only while it runs", async () => {
  const data = makeData(80 * KB + 5);
  const { manager, sinks, keepAwake } = managerWith(data);
  const { item } = manager.enqueue(request());
  await waitFor(() => item.status === "done", "done");
  assert.deepEqual(sinks.get(item.fileId).state.bytes, data);
  assert.equal(item.total, data.length);
  assert.equal(item.filename, "Filme.2024.mkv");
  assert.equal(keepAwake.held, 0);
});

test("manager: the same release is not queued twice", () => {
  const { manager } = managerWith(makeData(10));
  const first = manager.enqueue(request());
  const second = manager.enqueue(request());
  assert.equal(second.existed, true);
  assert.equal(second.item.id, first.item.id);
  assert.equal(manager.list().length, 1);
});

test("manager: downloads run one after another", async () => {
  const data = makeData(48 * KB);
  const { manager } = managerWith(data);
  const a = manager.enqueue(request({ source: { infoHash: "a" } })).item;
  const b = manager.enqueue(request({ source: { infoHash: "b" } })).item;
  assert.equal(b.status, "queued");
  await waitFor(() => a.status === "done" && b.status === "done", "both done");
});

test("manager: pause keeps the part already saved and resume finishes the file", async () => {
  const data = makeData(256 * KB);
  const gate = { open: false };
  const server = fakeServer(data, {
    slowChunk: async (range, signal) => {
      if (!range.startsWith("bytes=0-") && !gate.open) {
        await new Promise((resolve) => {
          const timer = setInterval(() => {
            if (gate.open || signal?.aborted) {
              clearInterval(timer);
              resolve();
            }
          }, 2);
        });
      }
    }
  });
  const { manager, sinks } = managerWith(data, { server });
  const { item } = manager.enqueue(request());
  await waitFor(() => item.offset >= 16 * KB, "first part saved");
  manager.pause(item.id);
  await waitFor(() => item.status === "paused", "paused");
  assert.ok(item.offset >= 16 * KB && item.offset < data.length);
  const savedBefore = item.offset;
  gate.open = true;
  manager.resume(item.id);
  await waitFor(() => item.status === "done", "done after resume");
  assert.deepEqual(sinks.get(item.fileId).state.bytes, data);
  assert.equal(sinks.get(item.fileId).state.truncateTo, savedBefore);
});

test("manager: an expired link is renewed and the download continues", async () => {
  const data = makeData(96 * KB);
  // The first link works for the size check, then dies; the second one is good.
  const server = fakeServer(data, {
    fail: (url, range) => (url.endsWith("/f1.mkv") && range !== "bytes=0-0" ? 403 : null)
  });
  const { manager, links, sinks } = managerWith(data, { server });
  const { item } = manager.enqueue(request());
  await waitFor(() => ["done", "failed"].includes(item.status), "finished");
  assert.equal(item.status, "done", JSON.stringify(item.error));
  assert.equal(links.count, 2, "asked for a second link");
  assert.deepEqual(sinks.get(item.fileId).state.bytes, data);
});

test("manager: a server that does not allow reading goes to the browser's own download", async () => {
  const data = makeData(10 * KB);
  const server = fakeServer(data, { fail: () => "throw" });
  const { manager } = managerWith(data, { server });
  const { item } = manager.enqueue(request());
  await waitFor(() => item.status === "native", "native");
  assert.match(item.nativeUrl, /^https:\/\/cdn\//);
  assert.equal(item.error, null);
});

test("manager: without private storage it also uses the browser's own download", async () => {
  const { manager } = managerWith(makeData(10), { supported: false });
  const { item } = manager.enqueue(request());
  await waitFor(() => item.status === "native", "native");
});

test("manager: no room on the device stops before downloading", async () => {
  const data = makeData(64 * KB);
  const { manager } = managerWith(data, { storageRoom: async () => 1024 });
  const { item } = manager.enqueue(request());
  await waitFor(() => item.status === "failed", "failed");
  assert.equal(item.error.code, "no_space");
  assert.match(item.error.message, /Sem espaço/);
});

test("manager: a link that cannot be found fails with a clear message", async () => {
  const { manager } = managerWith(makeData(10), {
    resolveUrl: async () => ({ status: "not_cached" })
  });
  const { item } = manager.enqueue(request());
  await waitFor(() => item.status === "failed", "failed");
  assert.equal(item.error.code, "resolve");
});

test("manager: a dropped connection fails, and resumeInterrupted continues it", async () => {
  const data = makeData(64 * KB);
  let broken = true;
  const server = fakeServer(data, {
    fail: (_u, range) => (broken && !range.startsWith("bytes=0-0") ? "throw" : null)
  });
  const { manager } = managerWith(data, { server });
  const { item } = manager.enqueue(request());
  await waitFor(() => item.status === "failed", "failed");
  assert.equal(item.error.code, "network");
  broken = false;
  manager.resumeInterrupted();
  await waitFor(() => item.status === "done", "done");
});

test("manager: cancel removes the item and its file", async () => {
  const data = makeData(64 * KB);
  const { manager, removed } = managerWith(data);
  const { item } = manager.enqueue(request());
  await waitFor(() => item.status === "downloading" || item.status === "done", "started");
  manager.cancel(item.id);
  await waitFor(() => removed.includes(item.fileId), "file removed");
  assert.equal(manager.list().length, 0);
});

test("manager: a finished file can be read for saving to the device", async () => {
  const data = makeData(32 * KB);
  const { manager } = managerWith(data);
  const { item } = manager.enqueue(request());
  await waitFor(() => item.status === "done", "done");
  assert.equal(manager.fileFor(item.id), null);
  const file = await manager.loadFile(item.id);
  assert.deepEqual(file, data);
  assert.equal(manager.fileFor(item.id), file);
  manager.markSaved(item.id);
  assert.equal(item.status, "saved");
});

test("DownloadError carries a code", () => {
  assert.equal(new DownloadError("expired", "x").code, "expired");
});

test("file kind: reads the container and fixes the ending", () => {
  const mp4 = Uint8Array.from([
    0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0
  ]);
  const mkv = Uint8Array.from([
    0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81
  ]);
  assert.equal(sniffContainer(mp4), "mp4");
  assert.equal(sniffContainer(mkv), "mkv");
  assert.equal(sniffContainer(new Uint8Array(20)), null);
  assert.equal(mimeFor("mp4"), "video/mp4");
  assert.equal(nameWithExtension("Homem_Aranha_720p_H264", "mp4"), "Homem_Aranha_720p_H264.mp4");
  assert.equal(nameWithExtension("Filme.bin", "mkv"), "Filme.mkv");
  assert.equal(nameWithExtension("Filme.mkv", "mp4"), "Filme.mp4");
});

test("manager: the saved file is a File named by its real container", async () => {
  const mp4Head = Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  const data = makeData(32 * KB);
  data.set(mp4Head, 0);
  const { manager } = managerWith(data, { asBlob: true });
  const { item } = manager.enqueue(request({ filename: "Homem_Aranha_720p_H264.bin" }));
  await waitFor(() => item.status === "done", "done");
  const file = await manager.loadFile(item.id);
  assert.equal(file.name, "Homem_Aranha_720p_H264.mp4");
  assert.equal(file.type, "video/mp4");
  assert.equal(file.size, data.length);
});

import { createKeepAlive, isAppleMobile, silentWav } from "./backgroundKeepAlive.js";

function fakeAudioEnv({
  agent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
  onPlayer = false
} = {}) {
  const memory = new Map();
  const storage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
  const handlers = {};
  const media = {
    metadata: undefined,
    playbackState: "none",
    setActionHandler: (a, f) => (handlers[a] = f)
  };
  const audio = {
    paused: true,
    plays: 0,
    setAttribute() {},
    play() {
      this.plays += 1;
      this.paused = false;
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
    }
  };
  const env = { onPlayer };
  const alive = createKeepAlive({
    nav: { userAgent: agent, maxTouchPoints: 5, mediaSession: media },
    storage,
    createAudio: () => audio,
    makeUrl: () => "blob:silence",
    isOnPlayer: () => env.onPlayer
  });
  return { alive, audio, media, handlers, env, memory };
}

test("keep-alive: the silence is a valid WAV", () => {
  const wav = silentWav(1, 8000);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), "WAVE");
  assert.equal(wav.length, 44 + 16000);
  assert.ok(wav.slice(44).every((byte) => byte === 0));
});

test("keep-alive: on by default on iPhone, off on a computer, and the choice is kept", () => {
  assert.equal(fakeAudioEnv().alive.enabled(), true);
  assert.equal(fakeAudioEnv({ agent: "Mozilla/5.0 (Windows NT 10.0)" }).alive.enabled(), false);
  assert.equal(isAppleMobile({ userAgent: "Mozilla/5.0 (Macintosh)", maxTouchPoints: 5 }), true);
  const { alive, memory } = fakeAudioEnv();
  alive.setEnabled(false);
  assert.equal(memory.get("nuvio.downloads.background"), "0");
  assert.equal(alive.enabled(), false);
  assert.equal(alive.ensure(), false);
});

test("keep-alive: plays in a loop, shows progress on the lock screen, and stops clean", () => {
  const { alive, audio, media } = fakeAudioEnv();
  alive.show({ title: "nada" });
  assert.equal(media.metadata, undefined, "nothing shown before the sound plays");
  assert.equal(alive.ensure(), true);
  assert.equal(audio.loop, true);
  assert.equal(audio.src, "blob:silence");
  assert.equal(audio.paused, false);
  alive.ensure();
  assert.equal(audio.plays, 1, "not started twice");
  alive.show({ title: "Baixando Filme · 40%", artist: "8 MB/s" });
  assert.equal(media.metadata.title, "Baixando Filme · 40%");
  alive.stop();
  assert.equal(audio.paused, true);
  assert.equal(media.metadata, null);
});

test("keep-alive: the lock screen pause and play buttons reach the downloads", () => {
  const { alive, handlers, audio } = fakeAudioEnv();
  const calls = [];
  alive.ensure();
  alive.show(
    { title: "x" },
    { onPause: () => calls.push("pause"), onPlay: () => calls.push("play") }
  );
  handlers.pause();
  assert.equal(audio.paused, true);
  handlers.play();
  assert.deepEqual(calls, ["pause", "play"]);
});

test("keep-alive: stays quiet while the player is open and comes back after", () => {
  const { alive, audio, env } = fakeAudioEnv({ onPlayer: true });
  assert.equal(alive.ensure(), false);
  env.onPlayer = false;
  alive.ensure();
  alive.pauseForPlayer();
  assert.equal(audio.paused, true);
  alive.resumeAfterPlayer();
  assert.equal(audio.paused, false);
});

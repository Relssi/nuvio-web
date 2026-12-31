import assert from "node:assert/strict";
import test from "node:test";
import {
  DownloadError,
  downloadInChunks,
  probeUrl,
  totalFromContentRange
} from "./downloadEngine.js";
import { createDownloadManager } from "./downloadManager.js";
import { forgetRecord, itemKey, loadItems, saveItems, takeDeleted } from "./downloadQueueStore.js";
import { ensureBoundLink, isNoticeSize } from "./boundLink.js";
import { storageError } from "./opfsSink.js";
import {
  SHARE_LIMIT,
  canShareFile,
  refusesDownload,
  safariAddress,
  shareFile,
  vlcAddress
} from "./saveToDevice.js";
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

test("manager: season episodes start in the order they entered the queue", async () => {
  const data = makeData(48 * KB);
  const started = [];
  const { manager } = managerWith(data, {
    resolveUrl: async (item) => {
      started.push(item.context.episode);
      return { status: "success", url: "https://cdn/video.mkv", filename: "video.mkv" };
    }
  });
  const episodes = [1, 2, 3, 4].map(
    (episode) =>
      manager.enqueue(
        request({
          source: { infoHash: `episode-${episode}` },
          context: { season: 1, episode }
        })
      ).item
  );
  await waitFor(() => episodes.every((item) => item.status === "done"), "season finished");
  assert.deepEqual(started, [1, 2, 3, 4]);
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

test("manager: a readable server without range support still stores the complete video locally", async () => {
  const data = makeData(80 * KB);
  const server = {
    fetchImpl: async () =>
      new Response(data, {
        headers: { "content-length": String(data.length), "content-type": "video/mp4" }
      })
  };
  const { manager, sinks } = managerWith(data, { server });
  const { item } = manager.enqueue(request());
  await waitFor(() => ["done", "failed", "native"].includes(item.status), "finished");
  assert.equal(item.status, "done");
  assert.equal(item.storedLocally, true);
  assert.deepEqual(sinks.get(item.fileId).state.bytes, data);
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
  const { item } = manager.enqueue(
    request({ title: "Download", filename: "Homem_Aranha_720p_H264.bin" })
  );
  await waitFor(() => item.status === "done", "done");
  const file = await manager.loadFile(item.id);
  // Without a known title the release name stays, with its real ending (B327).
  assert.equal(file.name, "Homem_Aranha_720p_H264.mp4");
  const titled = managerWith(data, { asBlob: true }).manager;
  const named = titled.enqueue(request({ title: "Homem-Aranha", filename: "x.bin" })).item;
  await waitFor(() => named.status === "done", "titled done");
  assert.equal((await titled.loadFile(named.id)).name, "Homem-Aranha.mp4", "B329: the title wins");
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

import {
  isWatched,
  looksLikeSubtitle,
  pickPlannedOption,
  pickPtBrSubtitle,
  seasonEpisodes,
  srtToVtt,
  subtitleNameFor
} from "./downloadExtras.js";

test("extras: the Brazilian subtitle wins over other Portuguese and other languages", () => {
  const list = [
    { id: "1", lang: "eng", url: "https://s/en" },
    { id: "2", lang: "por", url: "https://s/pt" },
    { id: "3", lang: "pob", url: "https://s/br" },
    { id: "4", lang: "pob" }
  ];
  assert.equal(pickPtBrSubtitle(list).url, "https://s/br");
  assert.equal(pickPtBrSubtitle(list.slice(0, 2)).url, "https://s/pt");
  assert.equal(pickPtBrSubtitle([{ lang: "spa", url: "x" }]), null);
  assert.equal(pickPtBrSubtitle([{ label: "Português (Brasil)", url: "y" }]).url, "y");
});

test("extras: SRT becomes WebVTT and keeps a name players find", () => {
  const srt = "\uFEFF1\r\n00:00:01,500 --> 00:00:03,000\r\nOlá\r\n";
  assert.equal(looksLikeSubtitle(srt), true);
  assert.equal(looksLikeSubtitle("<html>erro</html>"), false);
  const vtt = srtToVtt(srt);
  assert.ok(vtt.startsWith("WEBVTT\n\n1\n00:00:01.500 --> 00:00:03.000\nOlá"));
  assert.equal(srtToVtt("WEBVTT\n\nx"), "WEBVTT\n\nx");
  assert.equal(subtitleNameFor("Serie.S01E02.1080p.mkv"), "Serie.S01E02.1080p.pt-BR.srt");
});

test("extras: watched means marked, played to 90%, or watched in the downloads player", () => {
  const episode = { media: { itemId: "tt1" }, context: { season: 1, episode: 2 } };
  const movie = { media: { itemId: "tt9" }, context: {} };
  assert.equal(isWatched(episode, {}), false);
  assert.equal(
    isWatched(episode, { watched: [{ contentId: "tt1", season: 1, episode: 2 }] }),
    true
  );
  assert.equal(
    isWatched(episode, { watched: [{ contentId: "tt1", season: 1, episode: 3 }] }),
    false,
    "another episode does not count"
  );
  assert.equal(
    isWatched(episode, { watched: [{ contentId: "tt1", season: null, episode: null }] }),
    false,
    "the series entry is not this episode"
  );
  const progress = (positionMs) => [
    { contentId: "tt9", season: null, episode: null, positionMs, durationMs: 100000 }
  ];
  assert.equal(isWatched(movie, { progress: progress(50000) }), false);
  assert.equal(isWatched(movie, { progress: progress(92000) }), true);
  assert.equal(isWatched({ ...movie, watchedAt: 1 }, {}), true);
});

test("extras: a season lists its released episodes in order, and picks follow the filters", () => {
  const episodes = [
    { id: "e3", season: 1, episode: 3, released: "2999-01-01" },
    { id: "e2", season: 1, episode: 2 },
    { id: "e1", season: 1, episode: 1 },
    { id: "x1", season: 2, episode: 1 }
  ];
  assert.deepEqual(
    seasonEpisodes(episodes, 1, Date.parse("2026-12-21")).map((e) => e.id),
    ["e1", "e2"]
  );
  const options = [
    { url: "a", quality: "720p", isPtBr: false },
    { url: "b", quality: "1080p", isPtBr: true },
    { url: "c", quality: "720p", isPtBr: true }
  ];
  assert.equal(pickPlannedOption(options, {}).url, "a");
  assert.equal(pickPlannedOption(options, { ptBr: true }).url, "b");
  assert.equal(pickPlannedOption(options, { ptBr: true, quality: "720p" }).url, "c");
  assert.equal(pickPlannedOption(options, { quality: "4K" }).url, "a", "falls back to lightest");
  assert.equal(pickPlannedOption(options, { quality: "4K", strictQuality: true }), null);
  assert.equal(
    pickPlannedOption(options, { quality: "720p", strictQuality: true, ptBr: true }).url,
    "c"
  );
  assert.equal(pickPlannedOption([], {}), null);
});

test("queue: a season episode is planned once, gets its version later, and frees its subtitle", async () => {
  let planned = null;
  const { manager, removed } = managerWith(new Uint8Array(20 * KB), {
    resolveUrl: async (item) => {
      if (!item.source) {
        planned = item.plan;
        manager.update(item.id, { source: { infoHash: "picked" }, filename: "Serie.S01E02.mkv" });
      }
      return { status: "success", url: "https://cdn/s1e2.mkv" };
    }
  });
  const ask = () =>
    manager.enqueue({
      title: "Série",
      context: { season: 1, episode: 2 },
      media: { itemId: "tt1", videoId: "tt1:1:2" },
      plan: { ptBr: true, quality: null }
    });
  const { item } = ask();
  assert.equal(ask().existed, true, "the same episode is not added twice");
  await waitFor(() => item.status === "done", "planned episode done");
  assert.deepEqual(planned, { ptBr: true, quality: null });
  assert.equal(item.source.infoHash, "picked");
  assert.equal(item.filename, "Serie.S01E02.mkv");
  manager.update(item.id, { captions: { state: "ready", fileId: `${item.id}.srt` } });
  manager.removeCopy(item.id);
  assert.deepEqual(removed.sort(), [`${item.id}.bin`, `${item.id}.srt`].sort());
});

import { rankAlternatives, sourceKey } from "./alternatives.js";

const describeFake = (source) => ({ quality: source.q, isPtBr: Boolean(source.dub) });

test("alternatives: same add-on first, same resolution, dubbed when the first was dubbed", () => {
  const current = { infoHash: "a1", addonName: "Torrentio", q: "1080p", dub: true };
  const streams = [
    current,
    { infoHash: "b1", addonName: "Comet", q: "1080p", dub: true, size: 1 },
    { infoHash: "a2", addonName: "Torrentio", q: "1080p", dub: true, size: 5 },
    { infoHash: "a3", addonName: "Torrentio", q: "720p", dub: true, size: 1 },
    { infoHash: "a4", addonName: "Torrentio", q: "1080p", dub: false, size: 1 },
    { infoHash: "a5", addonName: "Torrentio", q: "1080p", dub: true, size: 2 },
    { infoHash: "c1", addonName: "Comet", q: "1080p", dub: true, size: 3, notReady: true }
  ];
  const { ordered, sameCount } = rankAlternatives(streams, {
    current,
    tried: [sourceKey({ infoHash: "a5" })],
    describe: describeFake,
    sizeOf: (source) => source.size,
    isReady: (source) => !source.notReady
  });
  assert.deepEqual(
    ordered.map((source) => source.infoHash),
    ["a2", "b1"],
    "a5 was tried, a3 is 720p, a4 is not dubbed, c1 is not on TorBox"
  );
  assert.equal(sameCount, 1);
  const planned = rankAlternatives(streams, {
    plan: { ptBr: true, quality: "720p" },
    describe: describeFake
  });
  assert.deepEqual(
    planned.ordered.map((source) => source.infoHash),
    ["a3"]
  );
});

function brokenLinkServer(data, broken) {
  return fakeServer(data, { fail: (url) => broken(url) });
}

const episodeRequest = (n) => ({
  title: "Série",
  source: { infoHash: `ep${n}`, addonName: "Torrentio" },
  context: { season: 1, episode: n },
  media: { itemId: "tt1", videoId: `tt1:1:${n}` }
});

test("switching: an episode in the middle with a dead link takes another source and the season goes on", async () => {
  const data = makeData(64 * KB);
  const server = brokenLinkServer(data, (url) => (url.endsWith("/ep2.mkv") ? 404 : null));
  const asked = [];
  const sinks = new Map();
  const swapped = createDownloadManager({
    storage: { getItem: () => null, setItem() {} },
    isSupported: () => true,
    fetchImpl: server.fetchImpl,
    resolveUrl: async (item) => ({
      status: "success",
      url: `https://cdn/${item.source.infoHash}.mkv`
    }),
    openSink: async (name, { truncateTo }) => {
      const made = sinks.get(name) || memorySink();
      sinks.set(name, made);
      made.state.truncateTo = truncateTo;
      return made.sink;
    },
    removeFile: async () => {},
    readFile: async (name) => sinks.get(name).state.bytes,
    chunkSize: 16 * KB,
    concurrency: 2,
    retryDelayMs: 1,
    findAlternative: async (item, { tried }) => {
      asked.push({ episode: item.context.episode, tried });
      return {
        source: { infoHash: `ep${item.context.episode}b`, addonName: "Torrentio" },
        filename: `Serie.S01E0${item.context.episode}.alt.mkv`,
        sameAddon: true,
        skipped: []
      };
    }
  });
  const items = [1, 2, 3].map((n) => swapped.enqueue(episodeRequest(n)).item);
  await waitFor(() => items.every((item) => ["done", "failed"].includes(item.status)), "season");
  assert.deepEqual(
    items.map((item) => item.status),
    ["done", "done", "done"]
  );
  assert.equal(asked.length, 1, "only the broken episode looked for another source");
  assert.equal(asked[0].episode, 2);
  assert.deepEqual(asked[0].tried, [sourceKey({ infoHash: "ep2", addonName: "Torrentio" })]);
  const second = items[1];
  assert.equal(second.source.infoHash, "ep2b");
  assert.equal(second.filename, "Serie.S01E02.alt.mkv");
  assert.match(second.switchNote, /mesmo addon/);
  assert.deepEqual(
    sinks.get(second.fileId).state.bytes,
    data,
    "the file came whole from the new source"
  );
});

function switchingManager(data, { broken, alternative }) {
  const server = brokenLinkServer(data, broken);
  const sinks = new Map();
  const manager = createDownloadManager({
    storage: { getItem: () => null, setItem() {} },
    isSupported: () => true,
    fetchImpl: server.fetchImpl,
    resolveUrl: async (item) => ({
      status: "success",
      url: `https://cdn/${item.source.infoHash}.mkv`
    }),
    openSink: async (name) => {
      const made = sinks.get(name) || memorySink();
      sinks.set(name, made);
      return made.sink;
    },
    removeFile: async () => {},
    readFile: async (name) => sinks.get(name).state.bytes,
    chunkSize: 16 * KB,
    concurrency: 2,
    retryDelayMs: 1,
    findAlternative: alternative
  });
  return { manager, sinks, server };
}

test("switching: a link that answers with an error page is not downloaded", async () => {
  const data = makeData(32 * KB);
  const page = new TextEncoder().encode("<!DOCTYPE html><html>Erro 500</html>");
  const good = fakeServer(data);
  const fetchImpl = async (url, options = {}) => {
    if (!url.endsWith("/page.mkv")) return good.fetchImpl(url, options);
    const range = options.headers?.Range || "";
    const end = Number(/bytes=\d+-(\d+)/.exec(range)?.[1] ?? page.length - 1);
    return new Response(page.slice(0, Math.min(end, page.length - 1) + 1), {
      status: 206,
      headers: {
        "content-type": "text/html",
        "content-range": `bytes 0-${Math.min(end, page.length - 1)}/${page.length}`
      }
    });
  };
  const sinks = new Map();
  const manager = createDownloadManager({
    storage: { getItem: () => null, setItem() {} },
    isSupported: () => true,
    fetchImpl,
    resolveUrl: async (item) => ({
      status: "success",
      url: `https://cdn/${item.source.infoHash}.mkv`
    }),
    openSink: async (name) => {
      const made = sinks.get(name) || memorySink();
      sinks.set(name, made);
      return made.sink;
    },
    removeFile: async () => {},
    readFile: async (name) => sinks.get(name).state.bytes,
    chunkSize: 16 * KB,
    retryDelayMs: 1,
    findAlternative: async () => ({ source: { infoHash: "good" }, sameAddon: false, skipped: [] })
  });
  const { item } = manager.enqueue({ ...episodeRequest(1), source: { infoHash: "page" } });
  await waitFor(() => ["done", "failed"].includes(item.status), "finished");
  assert.equal(item.status, "done", JSON.stringify(item.error));
  assert.equal(item.source.infoHash, "good");
  assert.match(item.switchNote, /outro addon/);
  assert.deepEqual(sinks.get(item.fileId).state.bytes, data, "the video, not the page");
});

test("switching: a file too small to be a video counts as broken", async () => {
  const data = makeData(8 * KB);
  const strict = createDownloadManager({
    storage: { getItem: () => null, setItem() {} },
    isSupported: () => true,
    fetchImpl: fakeServer(data).fetchImpl,
    resolveUrl: async () => ({ status: "success", url: "https://cdn/tiny.mkv" }),
    openSink: async () => memorySink().sink,
    removeFile: async () => {},
    readFile: async () => data,
    minBytes: 1024 * 1024,
    findAlternative: async () => ({ source: null, skipped: [] })
  });
  const { item } = strict.enqueue(episodeRequest(4));
  await waitFor(() => item.status === "failed", "failed");
  assert.equal(item.error.code, "bad_file");
});

test("switching: when no other dubbed source works, it fails and says so", async () => {
  const data = makeData(32 * KB);
  const { manager } = switchingManager(data, {
    broken: () => 404,
    alternative: async () => ({ source: null, skipped: ["x|"] })
  });
  const { item } = manager.enqueue(episodeRequest(1));
  await waitFor(() => item.status === "failed", "failed");
  assert.equal(item.error.code, "missing");
  assert.match(item.error.message, /Não achei outra fonte/);
  assert.ok(item.tried.includes("x|"));
});

import { friendlyName } from "./downloadExtras.js";

test("names: saved files get the title, not the release name", async () => {
  assert.equal(
    friendlyName({ media: { title: "Homem-Aranha", year: "2002" }, context: {} }),
    "Homem-Aranha (2002)"
  );
  assert.equal(
    friendlyName({
      media: { title: "Star Wars: Andor", episodeTitle: "Kassa / Part 1?" },
      context: { season: 1, episode: 2 }
    }),
    "Star Wars - Andor - S01E02 - Kassa Part 1"
  );
  assert.equal(friendlyName({ title: "Download" }), "", "nothing better than the release name");
  const data = new Uint8Array(64);
  data.set([0x1a, 0x45, 0xdf, 0xa3]);
  const { manager } = managerWith(data, { asBlob: true });
  const { item } = manager.enqueue({
    title: "Série",
    source: { infoHash: "named" },
    filename: "Serie.S01E03.1080p.WEB.x265-GRUPO.mkv",
    context: { season: 1, episode: 3 },
    media: { itemId: "tt1", title: "Série", episodeTitle: "O Fim" }
  });
  await waitFor(() => item.status === "done", "done");
  const file = await manager.loadFile(item.id);
  assert.equal(file.name, "Série - S01E03 - O Fim.mkv");
  assert.equal(
    item.filename,
    "Serie.S01E03.1080p.WEB.x265-GRUPO.mkv",
    "the release name is kept to show"
  );
});

test("names: episode identity is recovered from older download metadata", () => {
  assert.equal(
    friendlyName({
      title: "Série",
      media: { videoId: "tt123:2:7", episodeTitle: "Piloto" },
      filename: "release.mkv"
    }),
    "Série - S02E07 - Piloto"
  );
  assert.equal(
    friendlyName({ title: "Série", subtitle: "T1 E3 · O Fim · 1080p" }),
    "Série - S01E03 - O Fim"
  );
  assert.equal(friendlyName({ title: "Série", subtitle: "T1 E3 · 1080p" }), "Série - S01E03");
});

test("B398: a source that blocks the app is swapped for another add-on", async () => {
  const data = makeData(32 * KB);
  const asked = [];
  const { manager, sinks } = switchingManager(data, {
    broken: (url) => (url.endsWith("/ep1.mkv") ? "throw" : null),
    alternative: async (_item, options) => {
      asked.push(options.avoidAddon);
      return { source: { infoHash: "good" }, sameAddon: false, skipped: [] };
    }
  });
  const { item } = manager.enqueue(episodeRequest(1));
  await waitFor(() => ["done", "failed", "native"].includes(item.status), "finished");
  assert.equal(item.status, "done");
  assert.deepEqual(asked, [true]);
  assert.match(item.switchNote, /não deixa baixar pelo app/);
  assert.deepEqual(sinks.get(item.fileId).state.bytes, data);
});

test("B398: with no other source it still offers the browser, for the chosen source", async () => {
  const data = makeData(32 * KB);
  let calls = 0;
  const { manager } = switchingManager(data, {
    broken: (url) => (url.endsWith("/ep1.mkv") ? "throw" : 404),
    alternative: async () =>
      ++calls === 1
        ? { source: { infoHash: "dead" }, sameAddon: false, skipped: [] }
        : { source: null, skipped: [] }
  });
  const { item } = manager.enqueue(episodeRequest(1));
  await waitFor(() => ["done", "failed", "native"].includes(item.status), "finished");
  assert.equal(item.status, "native");
  assert.equal(item.source.infoHash, "ep1");
  assert.match(item.nativeUrl, /ep1\.mkv$/);
});

test("B398: a file closed by the device is opened again and never gets holes", async () => {
  const data = makeData(96 * KB);
  const made = memorySink();
  let writes = 0;
  let opens = 0;
  const manager = createDownloadManager({
    storage: { getItem: () => null, setItem() {} },
    isSupported: () => true,
    fetchImpl: fakeServer(data).fetchImpl,
    resolveUrl: async () => ({ status: "success", url: "https://cdn/f.mkv" }),
    openSink: async () => {
      opens += 1;
      // The device lost the last part it had said was written.
      if (opens === 2) made.state.bytes = made.state.bytes.slice(0, 16 * KB);
      return {
        ...made.sink,
        size: made.state.bytes.length,
        write: async (offset, bytes) => {
          writes += 1;
          if (writes === 4) throw Object.assign(new Error("closed"), { code: "storage" });
          return made.sink.write(offset, bytes);
        }
      };
    },
    removeFile: async () => {},
    readFile: async () => made.state.bytes,
    chunkSize: 16 * KB,
    concurrency: 1,
    retryDelayMs: 1
  });
  const { item } = manager.enqueue(request());
  await waitFor(() => ["done", "failed"].includes(item.status), "finished");
  assert.equal(item.status, "done", JSON.stringify(item.error));
  assert.equal(opens, 2);
  assert.deepEqual(made.state.bytes, data);
});

test("B398: a storage failure is reported, says so, and continues when the app is back", async () => {
  const data = makeData(32 * KB);
  const made = memorySink();
  let dead = true;
  const problems = [];
  const manager = createDownloadManager({
    storage: { getItem: () => null, setItem() {} },
    isSupported: () => true,
    fetchImpl: fakeServer(data).fetchImpl,
    resolveUrl: async () => ({ status: "success", url: "https://cdn/f.mkv" }),
    openSink: async () => {
      if (dead) throw Object.assign(new Error("InvalidStateError"), { code: "storage" });
      return made.sink;
    },
    removeFile: async () => {},
    readFile: async () => made.state.bytes,
    chunkSize: 16 * KB,
    onProblem: (_item, error) => problems.push(error.code)
  });
  const { item } = manager.enqueue(request());
  await waitFor(() => item.status === "failed", "failed");
  assert.match(item.error.message, /interrompeu a gravação/);
  assert.deepEqual(problems, ["storage"]);
  dead = false;
  manager.resumeInterrupted();
  await waitFor(() => item.status === "done", "done");
});

test("B401: a device that refuses the bytes is told apart as lack of space", async () => {
  const made = memorySink();
  const manager = createDownloadManager({
    storage: { getItem: () => null, setItem() {} },
    isSupported: () => true,
    fetchImpl: fakeServer(makeData(32 * KB)).fetchImpl,
    resolveUrl: async () => ({ status: "success", url: "https://cdn/f.mkv" }),
    openSink: async () => ({
      ...made.sink,
      write: async () => {
        throw storageError("InvalidStateError: Failed to write to file");
      }
    }),
    removeFile: async () => {},
    readFile: async () => made.state.bytes,
    chunkSize: 16 * KB,
    retryDelayMs: 1
  });
  const { item } = manager.enqueue(request());
  await waitFor(() => item.status === "failed", "failed");
  assert.equal(item.error.code, "no_space");
  assert.match(item.error.message, /falta de espaço/);
  manager.resumeInterrupted();
  assert.equal(item.status, "failed");
});

test("B401: the installed iPad app opens the real Safari", () => {
  const navigator = { userAgent: "Mozilla/5.0 (Macintosh)", maxTouchPoints: 5, standalone: true };
  const url = "https://cdn/f.mkv?a=1&b=2";
  assert.equal(safariAddress(url, { navigator }), `x-safari-${url}`);
  assert.equal(safariAddress(url, { navigator: { ...navigator, standalone: false } }), url);
  assert.equal(safariAddress(url, { navigator: { ...navigator, maxTouchPoints: 0 } }), url);
  const vlc = new URL(vlcAddress(url, "Filme (2006).mkv"));
  assert.equal(vlc.searchParams.get("url"), url);
  assert.equal(vlc.searchParams.get("filename"), "Filme (2006).mkv");
});

test("B402: a link tied to another connection is asked for again", async () => {
  const MB = 1024 * 1024;
  const make = (url) => ({
    addonName: "AIO",
    url,
    behaviorHints: { filename: "Filme.2024.mkv" }
  });
  const link = (source) => ({ status: "success", url: source.url });
  const old = make("https://aio.elfhosted.com/old");
  const fresh = make("https://aio.elfhosted.com/new");
  const item = { source: old, sizeBytes: 2000 * MB };
  const sizes = { old: 8 * MB, new: 2000 * MB };
  const fetchImpl = async (url) =>
    new Response("x", {
      status: 206,
      headers: { "content-range": `bytes 0-0/${sizes[url.split("/").pop()]}` }
    });
  let searches = 0;
  const run = (options = {}) =>
    ensureBoundLink(link(old), item, {
      fetchImpl,
      resolve: async (source) => link(source),
      search: async () => {
        searches += 1;
        return [{ ...make("https://x/other"), behaviorHints: { filename: "Outro.mkv" } }, fresh];
      },
      ...options
    });
  assert.equal((await run()).url, fresh.url);
  await assert.rejects(run({ search: async () => [] }), { code: "other_connection" });
  sizes.new = 8 * MB;
  await assert.rejects(run(), { code: "other_connection" });
  sizes.new = sizes.old = 2000 * MB;
  searches = 0;
  assert.equal((await run()).url, old.url);
  assert.equal(searches, 0);
  // Another app opens it: always a new one.
  assert.equal((await run({ renew: true })).url, fresh.url);
  const torbox = { status: "success", url: "https://cdn.torbox.app/f" };
  assert.equal(await ensureBoundLink(torbox, item, { renew: true }), torbox);
  assert.equal(isNoticeSize(300 * MB, 50000 * MB), false);
});

test("B402: a source tied to another connection is swapped for another add-on", async () => {
  const data = makeData(16 * KB);
  const asked = [];
  const manager = createDownloadManager({
    storage: { getItem: () => null, setItem() {} },
    isSupported: () => true,
    fetchImpl: fakeServer(data).fetchImpl,
    resolveUrl: async () => ({ status: "success", url: "https://cdn/f.mkv" }),
    prepareUrl: async (link, item) => {
      if (item.source.infoHash === "h1") throw new DownloadError("other_connection");
      return link;
    },
    findAlternative: async (_item, options) => {
      asked.push(options.avoidAddon);
      return { source: { infoHash: "h2" }, link: { status: "success", url: "https://cdn/g.mkv" } };
    },
    openSink: async () => memorySink().sink,
    removeFile: async () => {},
    readFile: async () => data,
    chunkSize: 16 * KB
  });
  const { item } = manager.enqueue(request({ media: { itemId: "tt1" } }));
  await waitFor(() => ["done", "failed"].includes(item.status), "finished");
  assert.equal(item.status, "done");
  assert.deepEqual(asked, [true]);
});

test("B403: only FenixFlix is marked as refusing downloads", () => {
  assert.equal(refusesDownload({ addonName: "FenixFlix" }), true);
  assert.equal(refusesDownload({}, "https://stream.fenixhub.online/a"), true);
  assert.equal(refusesDownload({ addonName: "FrostStream", url: "https://cdn/f.mp4" }), false);
  assert.equal(refusesDownload({}, "https://notfenixhub.online/a"), false);
  assert.equal(refusesDownload(null), false);
});

test("B400: iPad shares small files only and a closed sheet is not a save", async () => {
  const shared = [];
  const ipad = {
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605",
    maxTouchPoints: 5,
    canShare: () => true,
    share: async ({ files }) => void shared.push(files[0])
  };
  const small = { size: 5 * 1024 * 1024 };
  assert.equal(canShareFile(small, ipad), true);
  assert.equal(canShareFile({ size: SHARE_LIMIT + 1 }, ipad), false);
  assert.equal(canShareFile(small, { ...ipad, maxTouchPoints: 0 }), false);
  assert.equal(await shareFile(small, ipad), true);
  assert.deepEqual(shared, [small]);
  const failing = (name) => ({
    ...ipad,
    share: () => Promise.reject(Object.assign(new Error(name), { name }))
  });
  assert.equal(await shareFile(small, failing("AbortError")), false);
  await assert.rejects(shareFile(small, failing("NotAllowedError")));
});

test("B399: a video deleted on the offline page leaves the list once", () => {
  const memory = new Map();
  const storage = {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: (key) => memory.delete(key)
  };
  saveItems(
    [
      { id: "a", status: "done" },
      { id: "b", status: "done" }
    ],
    storage
  );
  forgetRecord("a", storage);
  assert.deepEqual(
    loadItems(storage).map((item) => item.id),
    ["b"]
  );
  assert.deepEqual(takeDeleted(storage), ["a"]);
  assert.deepEqual(takeDeleted(storage), []);
});

test("B398: taking a finished download off the list keeps its file", async () => {
  const data = makeData(32 * KB);
  const { manager, removed, memory } = managerWith(data);
  const { item } = manager.enqueue(request());
  await waitFor(() => item.status === "done", "done");
  manager.setHidden([item.id], true);
  assert.equal(item.hidden, true);
  assert.equal(loadItems({ getItem: (key) => memory.get(key) })[0].hidden, true);
  assert.deepEqual(removed, []);
  assert.deepEqual(await manager.loadFile(item.id), data);
  manager.setHidden([item.id], false);
  assert.equal(item.hidden, false);
});

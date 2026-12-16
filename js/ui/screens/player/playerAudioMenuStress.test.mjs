import test from "node:test";
import assert from "node:assert/strict";

import { DubAudioSync } from "./dubAudioSync.js";
import {
  announceDubDownload,
  audioColumnMarkup,
  audioRows,
  buildAudioRows,
  chooseAudioRow
} from "./playerAudioMenu.js";
import { DirectDebridResolver } from "../../../core/debrid/directDebridResolver.js";

function createFakeElement(tag = "div") {
  return {
    tagName: tag.toUpperCase(),
    style: {},
    attributes: {},
    children: [],
    muted: false,
    paused: true,
    volume: 1,
    playbackRate: 1,
    readyState: 4,
    duration: 1200,
    currentTime: 10,
    listeners: {},
    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name === "muted") this.muted = true;
    },
    removeAttribute(name) {
      delete this.attributes[name];
      if (name === "muted") this.muted = false;
    },
    addEventListener(name, fn) {
      (this.listeners[name] ||= new Set()).add(fn);
    },
    removeEventListener(name, fn) {
      this.listeners[name]?.delete(fn);
    },
    append(...nodes) {
      this.children.push(...nodes);
    },
    appendChild(node) {
      this.children.push(node);
      if (node) node.isConnected = true;
      return node;
    },
    remove() {},
    pause() {
      this.paused = true;
    },
    play() {
      this.paused = false;
      return Promise.resolve();
    },
    load() {
      queueMicrotask(() => {
        for (const fn of this.listeners.loadedmetadata || []) fn();
        for (const fn of this.listeners.canplay || []) fn();
      });
    }
  };
}

test("DubAudioSync.stop() before becoming active never leaves main video muted", () => {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => createFakeElement(tag),
    body: createFakeElement("body")
  };
  try {
    const main = createFakeElement("video");
    main.muted = false;
    const sync = new DubAudioSync(main);
    sync.mainWasMuted = false;
    sync.dub = createFakeElement("video");
    sync.dub.muted = true;
    sync.active = false;

    sync.stop();
    assert.equal(main.muted, false);
  } finally {
    globalThis.document = prevDoc;
  }
});

test("DubAudioSync.setupGraph() failure does not mute main video before active", async () => {
  const main = createFakeElement("video");
  main.muted = false;
  const sync = new DubAudioSync(main);
  sync.mainWasMuted = false;
  sync.dub = createFakeElement("video");
  sync.dub.muted = true;

  await sync.setupGraph();
  assert.equal(main.muted, false);
  assert.equal(sync.graph, null);
});

test("audioRows never offers slow uncached TorBox downloads and announceDubDownload is silent", () => {
  let toastCalled = false;
  const screen = {
    playerMountToken: 1,
    params: { videoId: "tt123456", itemId: "tt123456", playerTitle: "Test Movie" },
    getCurrentStreamCandidate: () => ({
      id: "orig",
      url: "https://example.com/en.mp4",
      title: "Movie EN"
    }),
    getOrderedStreamCandidates: () => [],
    getAudioEntries: () => [{ label: "English", selected: true }],
    streamCandidates: [],
    showAspectToast: () => {
      toastCalled = true;
    }
  };

  announceDubDownload(screen);
  assert.equal(toastCalled, false);

  const rows = audioRows(screen);
  assert.equal(
    rows.some((r) => r.kind === "download"),
    false
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "track");
});

test("stress: rapid switching between track choices and cancelling loading dub never leaves stale mute or crashes", async () => {
  let appliedTrack = null;
  const screen = {
    playerMountToken: 7,
    audioChoiceToken: null,
    params: { itemId: "tt999", playerTitle: "Test" },
    dubAudio: {
      active: false,
      stopCalled: false,
      stop() {
        this.stopCalled = true;
      }
    },
    dubAudioLoading: {},
    closeSourcesPanel() {},
    applyAudioTrack(idx) {
      appliedTrack = idx;
    },
    showAspectToast() {},
    renderControlButtons() {}
  };

  const rows = buildAudioRows({
    tracks: [
      { label: "English", selected: false, languageText: "en" },
      { label: "Português", selected: true, languageText: "pt-br" }
    ],
    files: [],
    downloads: [],
    sources: [],
    original: "en"
  });

  const markup = audioColumnMarkup(rows);
  assert.match(markup, /data-audio-row="0"/);
  assert.match(markup, /Português/);

  // Rapidly switch between Portuguese track, English track, and fallback empty-track row
  await chooseAudioRow(screen, rows[0]);
  assert.equal(appliedTrack, 1);
  assert.equal(screen.dubAudio, null);
  assert.equal(screen.dubAudioLoading, null);

  await chooseAudioRow(screen, rows[1]);
  assert.equal(appliedTrack, 0);

  await chooseAudioRow(screen, { kind: "track", index: -1, portuguese: false });
  assert.equal(screen.audioIntent.kind, "original");
});

test("DirectDebridResolver.resolveDubbedAudioSource supports direct HTTP/HLS URLs immediately", async () => {
  const res = await DirectDebridResolver.resolveDubbedAudioSource({
    url: "https://cdn.example.com/movie-dub.mp4"
  });
  assert.equal(res.status, "success");
  assert.equal(res.url, "https://cdn.example.com/movie-dub.mp4");
});

test("DubAudioSync.start() with allowManualFallback succeeds locally when WebAudio graph is unavailable (iPhone/non-CORS)", async () => {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => createFakeElement(tag),
    body: createFakeElement("body"),
    addEventListener() {},
    removeEventListener() {}
  };
  try {
    const main = createFakeElement("video");
    main.src = "https://stream.fenixhub.online/movie.mp4";
    main.duration = 7200;
    main.currentTime = 120;
    main.paused = false;
    const primed = createFakeElement("video");
    primed.canPlayType = () => "application/vnd.apple.mpegurl";
    primed.buffered = { length: 1, start: () => 0, end: () => 200 };
    primed.readyState = 4;
    primed.duration = 7200;
    primed.currentTime = 120;
    let lastStatus = "";
    const sync = new DubAudioSync(main);
    const info = await sync.start("https://cdn.example.com/dub.mp4", {
      allowManualFallback: true,
      mediaElement: primed,
      onStatus: (status) => {
        lastStatus = status;
      }
    });
    assert.equal(info.auto, false);
    assert.equal(sync.active, true);
    assert.equal(main.muted, true);
    assert.equal(primed.muted, false);
    assert.equal(lastStatus, "manual-only");
    sync.stop();
    assert.equal(main.muted, false);
  } finally {
    globalThis.document = prevDoc;
  }
});

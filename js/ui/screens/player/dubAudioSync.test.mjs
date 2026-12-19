import test from "node:test";
import assert from "node:assert/strict";
import { durationRatio, planDubCorrection } from "./dubAudioSync.js";

test("durationRatio corrects a 25 fps dub against a 23.976 fps movie", () => {
  const movie = 7200; // 2 h at 23.976 fps
  const palDub = movie * (23.976 / 25); // same film sped up to 25 fps
  const ratio = durationRatio(movie, palDub);
  assert.ok(Math.abs(ratio - 0.95904) < 0.0001);
  assert.equal(durationRatio(7200, 7210), 1); // 10 s apart: same speed
  assert.equal(durationRatio(7200, 5400), 1); // different cut: no guess
  assert.equal(durationRatio(NaN, 7200), 1);
});

test("planDubCorrection moves the picture gently and never the sound", () => {
  // Small drift: leave everything alone.
  assert.deepEqual(planDubCorrection({ drift: 0.05 }), { action: "none" });
  // Dub 0.2 s ahead: the picture speeds up a little (at most 3%).
  const ahead = planDubCorrection({ drift: 0.2 });
  assert.equal(ahead.action, "rate");
  assert.ok(ahead.factor > 1 && ahead.factor <= 1.03);
  // Dub behind: the picture slows down.
  assert.ok(planDubCorrection({ drift: -0.5 }).factor < 1);
  // Not again within a second.
  assert.deepEqual(planDubCorrection({ drift: 0.2, msSinceRateChange: 300 }), { action: "none" });
  // Back near zero while nudging: normal speed.
  assert.deepEqual(planDubCorrection({ drift: 0.02, currentFactor: 1.02, nudging: true }), {
    action: "rate",
    factor: 1,
    nudging: false
  });
  // Far off (a stall): jump.
  assert.deepEqual(planDubCorrection({ drift: 1.4 }), { action: "jump" });
});

test("preloadProgress: percent from loaded seconds, time left from loading speed", async () => {
  const { preloadProgress } = await import("./dubAudioSync.js");
  assert.deepEqual(preloadProgress({ ahead: 0, speed: null }), { percent: 40, etaSeconds: null });
  // 3 of 6 s loaded at 1.5 s of dub per second: 70%, ~2 s left.
  assert.deepEqual(preloadProgress({ ahead: 3, speed: 1.5, msLeft: 20000 }), {
    percent: 70,
    etaSeconds: 2
  });
  // Never more than the time limit left.
  assert.equal(preloadProgress({ ahead: 1, speed: 0.1, msLeft: 4000 }).etaSeconds, 4);
  assert.deepEqual(preloadProgress({ ahead: 20, speed: 2 }), { percent: 100, etaSeconds: 0 });
});

test("a different cut (other duration) is not read as a speed change", () => {
  assert.equal(durationRatio(7200, 7200 * 1.03), 1); // 3% longer: extra scenes
  assert.equal(durationRatio(7200, 7200 + 240), 1); // 4 more minutes of credits
  assert.ok(Math.abs(durationRatio(7200, 7200 * (25 / 23.976)) - 25 / 23.976) < 1e-9);
});

test("dubDurationMatches: another film is refused, cuts and frame rates are kept (B43)", async () => {
  const { dubDurationMatches } = await import("./dubAudioSync.js");
  // Wicker (6350 s) against "A Ladra Solitaria" (5765 s): another film.
  assert.equal(dubDurationMatches(6350, 5765), false);
  assert.equal(dubDurationMatches(6350, 6350 + 120), true); // longer credits
  assert.equal(dubDurationMatches(6350, 6350 * (23.976 / 25)), true); // PAL dub
  assert.equal(dubDurationMatches(6350, NaN), true); // unknown: give it a try
});

test("waiting for the dub ends on repeated fatal errors instead of hanging", async () => {
  const { waitForDubMetadata } = await import("./dubAudioSync.js");
  const video = new EventTarget();
  const Hls = { Events: { ERROR: "e" }, ErrorTypes: { MEDIA_ERROR: "media" } };
  let onError = null;
  let reloads = 0;
  const hls = {
    url: "u",
    on: (_, handler) => (onError = handler),
    loadSource: () => {
      reloads += 1;
      onError("e", { fatal: true, details: "manifestLoadError" });
    }
  };
  const waiting = waitForDubMetadata(video, hls, Hls, 20000);
  onError("e", { fatal: true, details: "manifestLoadError" });
  await assert.rejects(waiting, /manifestLoadError/);
  assert.equal(reloads, 2);
});

test("waiting for the dub succeeds when the metadata arrives", async () => {
  const { waitForDubMetadata } = await import("./dubAudioSync.js");
  const video = new EventTarget();
  const waiting = waitForDubMetadata(video, null, null, 5000);
  video.dispatchEvent(new Event("loadedmetadata"));
  await waiting;
});

test("B87: the dub is heard only once in sync; lost or never found keeps the original", async () => {
  const { DubAudioSync } = await import("./dubAudioSync.js");
  const sync = new DubAudioSync({ muted: false });
  sync.dub = { muted: true };
  sync.graph = {};
  // [movie heard, dub heard]
  const heard = () => [Number(!sync.main.muted), Number(!sync.dub.muted)];
  sync.setStatus("listening");
  assert.deepEqual(heard(), [1, 0]); // searching: original sound
  sync.setStatus("synced");
  assert.equal(sync.heard, false); // matched, but heard only once really aligned (tick)
  sync.setHeard(true);
  assert.deepEqual(heard(), [0, 1]);
  sync.setStatus("listening"); // sync lost
  assert.deepEqual(heard(), [1, 0]);
  sync.setStatus("manual"); // the person nudged it: their choice
  assert.deepEqual(heard(), [0, 1]);
  sync.setStatus("unsure"); // gave up
  assert.deepEqual(heard(), [1, 0]);
});

test("B87: dubs are not synced on iPhone or when the picture's sound cannot be read", async () => {
  const { canAutoSyncDub } = await import("./dubAudioSync.js");
  // No audio engine in node: never.
  assert.equal(canAutoSyncDub({ currentSrc: "blob:x" }), false);
});

test("waitForDubMetadata resolves immediately on ready video, accepts canplay, and reports error codes", async () => {
  const { waitForDubMetadata } = await import("./dubAudioSync.js");
  await waitForDubMetadata({ readyState: 1, duration: 7200 }, null, null, 5000);

  const canPlayVideo = new EventTarget();
  const canPlayPromise = waitForDubMetadata(canPlayVideo, null, null, 5000);
  canPlayVideo.dispatchEvent(new Event("canplay"));
  await canPlayPromise;

  const failingVideo = new EventTarget();
  failingVideo.error = { code: 4, message: "MEDIA_ELEMENT_ERROR: Format error" };
  const failPromise = waitForDubMetadata(failingVideo, null, null, 5000);
  failingVideo.dispatchEvent(new Event("error"));
  await assert.rejects(failPromise, /dub video error \(4: MEDIA_ELEMENT_ERROR: Format error\)/);
});

test("DubAudioSync preloads native HLS on iPhone while the picture is paused", async () => {
  const { DubAudioSync } = await import("./dubAudioSync.js");
  const prevDoc = globalThis.document;
  const prevHls = globalThis.Hls;
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let hlsConstructed = false;
  globalThis.Hls = class FakeHls {
    static isSupported() {
      return true;
    }
    constructor() {
      hlsConstructed = true;
    }
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15"
    }
  });
  const listeners = {};
  const dub = {
    style: {},
    attributes: {},
    muted: false,
    paused: true,
    volume: 1,
    playbackRate: 1,
    readyState: 3,
    duration: 7200,
    currentTime: 10,
    buffered: { length: 1, start: () => 10, end: () => 11 },
    canPlayType: (mime) => (mime === "application/vnd.apple.mpegurl" ? "maybe" : ""),
    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name === "muted") this.muted = true;
    },
    removeAttribute(name) {
      delete this.attributes[name];
      if (name === "muted") this.muted = false;
    },
    addEventListener(name, fn) {
      (listeners[name] ||= new Set()).add(fn);
    },
    removeEventListener(name, fn) {
      listeners[name]?.delete(fn);
    },
    load() {},
    pause() {
      this.paused = true;
    },
    play() {
      this.paused = false;
      return Promise.resolve();
    },
    remove() {}
  };
  globalThis.document = {
    body: { appendChild: (n) => ((n.isConnected = true), n) },
    addEventListener() {},
    removeEventListener() {}
  };
  const main = {
    duration: 7200,
    readyState: 4,
    currentTime: 10,
    playbackRate: 1,
    volume: 1,
    muted: false,
    paused: true,
    addEventListener() {},
    removeEventListener() {}
  };
  const sync = new DubAudioSync(main);
  try {
    const progress = [];
    const starting = sync.start("https://cdn.example/master.m3u8", {
      allowManualFallback: true,
      mediaElement: dub,
      waitForMainPlayback: true,
      onProgress: (state) => progress.push(state)
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.ok(progress.some((state) => state.waitingForPlay));
    assert.equal(sync.active, false);
    main.paused = false;
    const result = await starting;
    assert.equal(hlsConstructed, false);
    assert.equal(dub.src, "https://cdn.example/master.m3u8");
    assert.equal(result.auto, false);
  } finally {
    sync.stop();
    globalThis.document = prevDoc;
    globalThis.Hls = prevHls;
    if (prevNavDesc) Object.defineProperty(globalThis, "navigator", prevNavDesc);
  }
});

test("B304: the server's dub on iPhone never leaves silence and never moves the picture", async () => {
  const { DubAudioSync } = await import("./dubAudioSync.js");
  const ranges = (end) => ({ length: 1, start: () => 0, end: () => end });
  const main = {
    currentTime: 100,
    readyState: 4,
    paused: false,
    seeking: false,
    muted: false,
    playbackRate: 1
  };
  const dub = {
    currentTime: 8.02,
    readyState: 4,
    paused: false,
    seeking: false,
    ended: false,
    muted: false,
    playbackRate: 1,
    duration: Infinity,
    seekable: ranges(20),
    removeAttribute(name) {
      if (name === "muted") this.muted = false;
    },
    play() {
      this.paused = false;
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
    }
  };
  const sync = new DubAudioSync(main);
  Object.assign(sync, {
    dub,
    graph: null,
    active: true,
    aligned: true,
    offset: -92,
    ratio: 1,
    userRate: 1,
    mainWasMuted: false,
    settleUntil: 0,
    autoStatus: "found",
    systemMuted: () => false
  });
  // [movie heard, dub heard]
  const heard = () => [Number(!main.muted), Number(!dub.muted)];
  sync.holdOriginal(true); // as start() does
  assert.deepEqual(heard(), [1, 0]); // the original until the dub is in step
  sync.tick();
  assert.deepEqual(heard(), [0, 1]); // 20 ms off: the dub takes over
  // The server's dub stops at 20 s while the movie goes on to 2:00 (target 28 s).
  main.currentTime = 120;
  sync.smoothDrift = null;
  sync.tick();
  assert.deepEqual(heard(), [1, 0]); // the original comes back, never silence
  assert.equal(main.currentTime, 120); // the picture is not pulled back to the dub
  assert.equal(dub.currentTime, 8.02); // no jump past what the server made
  // The person mutes while the original plays: the choice stays with the dub.
  sync.toggleMute();
  assert.equal(main.muted, true);
  // The server made more: the dub jumps there, then takes over again.
  dub.seekable = ranges(60);
  sync.tick();
  assert.equal(dub.currentTime, 28);
  sync.settleUntil = 0;
  sync.tick();
  assert.deepEqual(heard(), [0, 0]); // in step, and still muted as the person chose
  assert.equal(sync.isMuted(), true);
});

test("B289: on a phone that cannot listen, the dub is not heard until the server measured the delay", async () => {
  const { DubAudioSync } = await import("./dubAudioSync.js");
  const sync = new DubAudioSync();
  sync.requireServer = true;
  sync.graph = null;
  sync.autoOffset = true;
  sync.setStatus("finding");
  assert.equal(sync.heard, false);
  assert.equal(sync.waitingForServerDelay(), true);
  sync.serverAnswered = true;
  sync.setStatus("found");
  assert.equal(sync.heard, true);
  // Without the option nothing changes: the dub is heard while it searches.
  const plain = new DubAudioSync();
  plain.graph = null;
  plain.autoOffset = true;
  plain.setStatus("finding");
  assert.equal(plain.heard, true);
});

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
  assert.deepEqual(planDubCorrection({ drift: 0.08 }), { action: "none" });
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
  // 6 of 10 s loaded at 1.5 s of dub per second: 76%, ~3 s left.
  assert.deepEqual(preloadProgress({ ahead: 6, speed: 1.5, msLeft: 20000 }), {
    percent: 76,
    etaSeconds: 3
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
  const gain = () => ({
    gain: {
      value: -1,
      cancelScheduledValues() {},
      setTargetAtTime(value) {
        this.value = value;
      }
    }
  });
  const sync = new DubAudioSync({});
  sync.graph = { context: { currentTime: 0 }, mainOut: gain(), dubOut: gain() };
  const heard = () => [sync.graph.mainOut.gain.value, sync.graph.dubOut.gain.value];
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

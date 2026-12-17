import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";

const stub = (code) => "data:text/javascript," + encodeURIComponent(code);
registerHooks({
  resolve(spec, ctx, next) {
    if (ctx.parentURL?.includes("dubStartCover.js") && spec.endsWith("playerController.js"))
      return { url: stub("export const PlayerController = {};"), shortCircuit: true };
    return next(spec, ctx);
  }
});
const { startDubCover, COVER_MAX_MS } = await import("./dubStartCover.js");
const { hasNoSound } = await import("./dubAudioSync.js");

function setup() {
  let clock = 0;
  const video = { paused: false, readyState: 4, currentTime: 214, muted: false };
  const controller = {
    video,
    applyStartupAudioGateToVideo() {
      video.muted = Boolean(this.dubCoverMuted);
    }
  };
  const screen = { updateLoadingVisibility() {} };
  const cover = startDubCover(screen, { controller, now: () => clock });
  cover.check();
  return { video, controller, screen, cover, at: (ms) => (clock = ms) };
}
const sync = (over) => ({
  active: true,
  heard: true,
  autoStatus: "found",
  dub: { paused: false, readyState: 4 },
  ...over
});

test("B211: covered and muted until the voice is on, then back to the start", () => {
  const { video, screen, cover } = setup();
  assert.equal(video.muted, true);
  screen.dubAudioLoading = {};
  cover.settle();
  cover.check();
  assert.ok(screen.dubCover);
  screen.dubAudioLoading = null;
  screen.dubAudio = sync({ autoStatus: "finding" });
  video.currentTime = 240;
  cover.check();
  assert.ok(screen.dubCover, "still looking for the delay");
  screen.dubAudio = sync();
  cover.check();
  assert.equal(screen.dubCover, null);
  assert.equal(video.currentTime, 214);
  assert.equal(video.muted, true, "the dub is the one heard");
});

test("B211: nothing to borrow: the film opens with its own sound", () => {
  const { video, screen, cover } = setup();
  cover.settle();
  cover.check();
  assert.equal(screen.dubCover, null);
  assert.equal(video.muted, false);
});

test("B211: a voice that never gets there does not hold the film forever", () => {
  const { screen, cover, at } = setup();
  screen.dubAudioLoading = {};
  at(COVER_MAX_MS + 1);
  cover.check();
  assert.equal(screen.dubCover, null);
});

test("B211: a file with no playable sound track is told apart on Safari", () => {
  const file = "https://cdn.example/filme.mp4";
  assert.equal(hasNoSound({ currentSrc: file, audioTracks: { length: 0 } }), true);
  assert.equal(hasNoSound({ currentSrc: file, audioTracks: { length: 1 } }), false);
  assert.equal(hasNoSound({ currentSrc: file }), false);
  assert.equal(hasNoSound({ currentSrc: "https://a/x.m3u8", audioTracks: { length: 0 } }), false);
  assert.equal(hasNoSound({ webkitAudioDecodedByteCount: 0 }), true);
});

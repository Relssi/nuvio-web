import test from "node:test";
import assert from "node:assert/strict";
import { freshNativeFile, stalledNativeFile } from "./nativeFileRecovery.js";

const old = { addonName: "FenixFlix", name: "1080p", url: "https://stream.fenixhub.online/a" };
const fresh = { ...old, url: "https://stream.fenixhub.online/b" };
const params = { videoId: "tt1:3:5", season: 3, episode: 5 };
const flatten = (items) => items;

test("B317 accepts a new episode URL from a partial response and cancels the outstanding lookup", async () => {
  let signal;
  const found = await freshNativeFile(
    old,
    params,
    (id, options) => {
      assert.equal(id, params.videoId);
      assert.equal(options.forceRefresh, true);
      signal = options.signal;
      options.onChunk([old, { ...fresh, addonName: "Other" }, { ...fresh, name: "720p" }]);
      options.onChunk([fresh]);
      return new Promise(() => {});
    },
    flatten
  );
  assert.equal(found, fresh);
  assert.equal(signal.aborted, true);
});

test("B317 rejects a stale link, a different file and a timed-out request", async () => {
  const same = { ...old, behaviorHints: { filename: "episode.mp4" } };
  assert.equal(await freshNativeFile(same, params, async () => [same, fresh], flatten), null);
  assert.equal(await freshNativeFile(old, params, () => new Promise(() => {}), flatten, 5), null);
});

test("B317 never interrupts resumed, paused or seeking playback", () => {
  const screen = { bufferingActive: true };
  const video = { readyState: 2, currentTime: 2462 };
  assert.ok(stalledNativeFile(screen, video, 2462));
  for (const patch of [
    { paused: true },
    { seeking: true },
    { currentTime: 2463 },
    { readyState: 3 },
    { ended: true },
    { error: { code: 4 } }
  ]) {
    assert.equal(stalledNativeFile(screen, { ...video, ...patch }, 2462), false);
  }
});

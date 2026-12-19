import assert from "node:assert/strict";
import test from "node:test";
import {
  canApplyLatePlaybackResume,
  startPlaybackResumeLookup,
  takePlaybackResumeLookup
} from "./playbackResumeLookup.js";

test("local progress starts immediately without a remote request", () => {
  const progress = { positionMs: 120000 };
  const result = startPlaybackResumeLookup({ getLocalResumeByContentId: () => progress }, "movie");
  assert.deepEqual(result, { progress, id: null });
});

test("remote progress never blocks navigation and is consumed once", async () => {
  let resolve;
  const remote = new Promise((done) => {
    resolve = done;
  });
  const result = startPlaybackResumeLookup({ getResumeByContentId: () => remote }, "movie");
  assert.equal(result.progress, null);
  const lookup = takePlaybackResumeLookup(result.id);
  assert.equal(takePlaybackResumeLookup(result.id), null);
  resolve({ positionMs: 60000 });
  assert.deepEqual(await lookup, { positionMs: 60000 });
});

test("late resume cannot override a seek, another mount or ongoing playback", () => {
  const state = { active: true, userSought: false, currentSeconds: 1, hasRestore: false };
  assert.equal(canApplyLatePlaybackResume(state), true);
  for (const change of [
    { active: false },
    { userSought: true },
    { currentSeconds: 4 },
    { hasRestore: true }
  ]) {
    assert.equal(canApplyLatePlaybackResume({ ...state, ...change }), false);
  }
});

import assert from "node:assert/strict";
import test from "node:test";

const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key)
};
globalThis.window ||= globalThis;
const { lighterQualities, torboxIntro } = await import("./torboxExtras.js");

test("only lighter qualities than the file are offered", () => {
  assert.deepEqual(
    lighterQualities({ videoWidth: 1920 }).map((entry) => entry.label),
    ["720p", "480p"]
  );
  assert.deepEqual(lighterQualities({ videoWidth: 640 }), []);
});

test("an opening starting at zero or too long is not trusted", () => {
  const intro = (start_time, end_time) => torboxIntro({ intro: { start_time, end_time } });
  assert.equal(intro(0, 34), null);
  assert.equal(intro(20, 716), null);
  assert.equal(intro(216.5, 233).endTime, 233);
});

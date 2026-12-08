import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { playSettings } = await import("./oneClickPlay.js");

test("on the website Play starts by itself even with a synced manual setting", () => {
  const synced = { streamAutoPlayMode: "MANUAL", streamAutoPlaySelectedAddons: ["x"] };
  const web = playSettings(synced, true);
  assert.equal(web.streamAutoPlayMode, "FIRST_STREAM");
  assert.deepEqual(web.streamAutoPlaySelectedAddons, []);
  assert.equal(web.streamAutoPlayFallbackOnFailure, true);
});

test("TVs keep their own setting", () => {
  const synced = { streamAutoPlayMode: "MANUAL" };
  assert.equal(playSettings(synced, false), synced);
});

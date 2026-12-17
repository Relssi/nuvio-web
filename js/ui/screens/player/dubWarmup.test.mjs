import assert from "node:assert/strict";
import test from "node:test";

const data = new Map();
globalThis.localStorage = {
  getItem: (key) => (data.has(key) ? data.get(key) : null),
  setItem: (key, value) => data.set(key, String(value)),
  removeItem: (key) => data.delete(key)
};
globalThis.fetch = async () => ({ ok: true, json: async () => ({}) });

const { resetWarmupForTests, warmMovie, warmupPlan } = await import("./dubWarmup.js");
const { recallDubOffset } = await import("./dubOffsetMemory.js");

const picture = {
  url: "https://cdn.example/a",
  name: "Movie 2160p WEB-DL",
  behaviorHints: { filename: "movie.2160p.mkv" }
};
const dub = (n) => ({
  url: `https://addon.example/${n}`,
  name: "Filme 1080p Dublado",
  behaviorHints: { filename: "filme.1080p.dublado.mkv" }
});
const streams = [dub(1), picture, dub(2)];
const resolve = async (stream) => ({ status: "success", url: stream.url });

test("B205: with 4K chosen, the plan is the 4K picture with a dubbed voice", () => {
  const plan = warmupPlan(streams, 2160);
  assert.equal(plan.picture, picture);
  assert.match(plan.voice.name, /Dublado/);
  assert.equal(warmupPlan([dub(1)], 2160), null);
});

test("B205: the delay is stored before Play, trying the next server when one is down", async () => {
  data.clear();
  resetWarmupForTests();
  const asked = [];
  const findOffset = async ({ dubUrl }) => {
    asked.push(dubUrl);
    return dubUrl.endsWith("/2") ? { offset: 1.5, ratio: 1 } : null;
  };
  const search = async () => streams;
  assert.equal(await warmMovie("tt1", { search, resolve, findOffset, quality: 2160 }), "ready");
  assert.deepEqual(asked, ["https://addon.example/1", "https://addon.example/2"]);
  const saved = recallDubOffset(warmupPlan(streams, 2160).key);
  assert.equal(saved.offset, 1.5);
  assert.equal(saved.server, true);
  assert.equal(await warmMovie("tt1", { search, resolve, findOffset, quality: 2160 }), "skipped");
});

test("B205: a film that already has Portuguese opens nothing on TorBox", async () => {
  resetWarmupForTests();
  let resolved = 0;
  const outcome = await warmMovie("tt2", {
    search: async () => [dub(1)],
    resolve: async () => (resolved += 1),
    findOffset: async () => null,
    quality: 0
  });
  assert.equal(outcome, "nothing-to-do");
  assert.equal(resolved, 0);
});

test("B205: Play borrows the voice that was prepared for that picture", async () => {
  const { findDubSources } = await import("./playerDubAudio.js");
  const { dubPairKey, rememberDubOffset } = await import("./dubOffsetMemory.js");
  data.clear();
  const other = {
    url: "https://addon.example/3",
    name: "Filme 1080p Dublado",
    behaviorHints: { filename: "outra.1080p.dublado.mkv" }
  };
  const before = findDubSources(picture, [dub(1), other]);
  const last = before.at(-1);
  rememberDubOffset(dubPairKey(picture, last), { offset: 2, ratio: 1, server: true });
  assert.equal(findDubSources(picture, [dub(1), other])[0], last);
});

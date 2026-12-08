import test from "node:test";
import assert from "node:assert/strict";

const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: (key) => memory.delete(key)
};

const { dubPairKey, judgeDubEstimate, recallDubOffset, rememberDubOffset } =
  await import("./dubOffsetMemory.js");

test("the delay of a movie and its dubbed source is remembered", () => {
  const key = dubPairKey({ infoHash: "aaa" }, { infoHash: "bbb" });
  assert.equal(recallDubOffset(key), null);
  rememberDubOffset(key, { offset: 1.2, ratio: 1, manual: true });
  assert.equal(recallDubOffset(key).offset, 1.2);
  assert.equal(recallDubOffset(key).manual, true);
  assert.equal(dubPairKey({}, { infoHash: "bbb" }), "");
});

test("a big change needs two checks that agree", () => {
  const current = { offset: 1, ratio: 1 };
  assert.equal(judgeDubEstimate({ offset: 1.1, ratio: 1 }, current).accept, true);
  const first = judgeDubEstimate({ offset: 8, ratio: 1 }, current);
  assert.equal(first.accept, false);
  assert.equal(judgeDubEstimate({ offset: -3, ratio: 1 }, current, first.pending).accept, false);
  assert.equal(judgeDubEstimate({ offset: 8.05, ratio: 1 }, current, first.pending).accept, true);
});

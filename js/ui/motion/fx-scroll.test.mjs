import test from "node:test";
import assert from "node:assert/strict";
import { barProgress, heroProgress, nextScrollState, TUNING } from "./fx-scroll.js";

test("barProgress ramps 0..1 over TUNING.barRamp px", () => {
  assert.equal(barProgress(0), 0);
  assert.equal(barProgress(TUNING.barRamp / 2), 0.5);
  assert.equal(barProgress(500), 1);
  assert.equal(barProgress(-20), 0);
  assert.equal(barProgress(NaN), 0);
});

test("heroProgress follows the hero height and tolerates bad input", () => {
  assert.equal(heroProgress(200, 400), 0.5);
  assert.equal(heroProgress(900, 400), 1);
  assert.equal(heroProgress(50, 0), 0);
});

const run = (positions) => {
  let state = null;
  const out = [];
  for (const y of positions) {
    state = nextScrollState(state, y);
    out.push(state.hideChips);
  }
  return out;
};

test("chips stay visible near the top and hide while scrolling down", () => {
  assert.deepEqual(run([0, 5, 30, 55]), [false, false, false, false]);
  assert.deepEqual(run([0, 40, 80, 120, 200]), [false, false, true, true, true]);
});

test("chips return at the first upward move and at the top", () => {
  const states = run([0, 100, 200, 300, 296, 290, 250, 5]);
  assert.deepEqual(states, [false, true, true, true, true, false, false, false]);
});

test("small jitters do not flip the chips", () => {
  const states = run([0, 100, 200, 205, 203, 206, 204]);
  assert.equal(states.at(-1), true);
});

test("scrolled flag and bar track the position", () => {
  const s = nextScrollState(null, TUNING.scrolledAfter + 1);
  assert.equal(s.scrolled, true);
  assert.equal(nextScrollState(null, 0).scrolled, false);
});

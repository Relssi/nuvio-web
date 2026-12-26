import test from "node:test";
import assert from "node:assert/strict";
import { frozenNearEnd } from "./frozenEnding.js";

const run = (current, duration, active = true) => {
  const first = frozenNearEnd(null, { current, duration, active }, 0);
  return frozenNearEnd(first, { current, duration, active }, 11000).frozen;
};

test("a clock stopped two or three minutes before the end counts as the end", () => {
  assert.equal(run(4385, 4494), true);
  assert.equal(run(4304, 4494), true);
});

test("a stall in the middle, a pause or a moving clock do not", () => {
  assert.equal(run(1800, 4494), false);
  assert.equal(run(4385, 4494, false), false);
  const first = frozenNearEnd(null, { current: 4385, duration: 4494, active: true }, 0);
  assert.equal(
    frozenNearEnd(first, { current: 4395, duration: 4494, active: true }, 11000).frozen,
    false
  );
});

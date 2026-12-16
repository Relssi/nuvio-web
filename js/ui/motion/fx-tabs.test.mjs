import test from "node:test";
import assert from "node:assert/strict";
import { tabDirection, skeletonRemainingMs, tabStaggerMs, TAB_TIMING } from "./fx-tabs.js";

test("tabDirection follows the tab order", () => {
  assert.equal(tabDirection(0, 3), "fwd");
  assert.equal(tabDirection(3, 2), "back");
  assert.equal(tabDirection(2, 2), "none");
  assert.equal(tabDirection(-1, 2), "none");
  assert.equal(tabDirection(undefined, 2), "none");
});

test("skeletonRemainingMs keeps the skeleton visible for the minimum", () => {
  assert.equal(skeletonRemainingMs(1000, 1000), TAB_TIMING.skeletonMinMs);
  assert.equal(skeletonRemainingMs(1100, 1000), TAB_TIMING.skeletonMinMs - 100);
  assert.equal(skeletonRemainingMs(2000, 1000), 0);
  assert.equal(skeletonRemainingMs(NaN, 1000), 0);
});

test("tabStaggerMs is small and capped", () => {
  assert.equal(tabStaggerMs(0), 0);
  assert.equal(tabStaggerMs(3), 42);
  assert.equal(tabStaggerMs(40), 120);
  assert.equal(tabStaggerMs(NaN), 0);
});

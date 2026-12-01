import assert from "node:assert/strict";
import test from "node:test";

import { pointerRatio } from "./progressScrub.js";

test("pointer position on the bar becomes 0..1", () => {
  const rect = { left: 20, width: 300 };
  assert.equal(pointerRatio(20, rect), 0);
  assert.equal(pointerRatio(170, rect), 0.5);
  assert.equal(pointerRatio(320, rect), 1);
});

test("sliding past either edge stops at the start or the very end", () => {
  const rect = { left: 20, width: 300 };
  assert.equal(pointerRatio(-50, rect), 0);
  assert.equal(pointerRatio(400, rect), 1);
});

test("a rectangle in unzoomed pixels (wider than the screen) is scaled back", () => {
  // Phone 390px wide, player zoomed to 0.5; the browser reports the bar at
  // 40..740 (unzoomed) while it is drawn at 20..370 on screen.
  const rect = { left: 40, width: 700 };
  const opts = { viewportWidth: 390, zoom: 0.5 };
  assert.equal(pointerRatio(370, rect, opts), 1);
  assert.equal(pointerRatio(195, rect, opts), 0.5);
});

test("a rectangle already in screen pixels is left alone", () => {
  const rect = { left: 20, width: 350 };
  const opts = { viewportWidth: 390, zoom: 0.5 };
  assert.equal(pointerRatio(370, rect, opts), 1);
  assert.equal(pointerRatio(195, rect, opts), 0.5);
});

test("missing or empty rectangles give no position", () => {
  assert.equal(pointerRatio(10, null), null);
  assert.equal(pointerRatio(10, { left: 0, width: 0 }), null);
  assert.equal(pointerRatio(Number.NaN, { left: 0, width: 100 }), null);
});

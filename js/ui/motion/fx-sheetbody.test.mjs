import test from "node:test";
import assert from "node:assert/strict";
import { gridPositions, staggerDelay, revealDelay, SHEETBODY } from "./fx-sheetbody.js";

test("gridPositions groups cards by row and counts columns", () => {
  const boxes = [0, 0, 0, 0, 220, 221, 220, 220].map((top) => ({ top }));
  const pos = gridPositions(boxes);
  assert.deepEqual(pos[0], { row: 0, col: 0 });
  assert.deepEqual(pos[3], { row: 0, col: 3 });
  assert.deepEqual(pos[4], { row: 1, col: 0 });
  assert.deepEqual(pos[7], { row: 1, col: 3 });
});

test("staggerDelay is 110 ms per column and 60 ms per row, capped", () => {
  assert.equal(staggerDelay(0, 0), 0);
  assert.equal(staggerDelay(0, 2), 220);
  assert.equal(staggerDelay(1, 1), 170);
  assert.equal(staggerDelay(50, 50), SHEETBODY.maxStaggerMs);
});

test("revealDelay keeps the dark tile visible first, late posters skip the queue", () => {
  assert.equal(revealDelay({ row: 0, col: 0, batchAgeMs: 0 }), 280);
  assert.equal(revealDelay({ row: 0, col: 1, batchAgeMs: 100 }), 180 + 110);
  assert.equal(revealDelay({ row: 3, col: 3, batchAgeMs: 5000 }), 0);
});

import test from "node:test";
import assert from "node:assert/strict";
import { tileDelayMs, footerDelayMs, totalDurationMs, PROFILEIN_SPEC } from "./fx-profilein.js";

test("tiles start from the right and go left", () => {
  const d = [0, 1, 2, 3, 4, 5].map((i) => tileDelayMs(i, 6));
  assert.equal(d[5], PROFILEIN_SPEC.tileBaseDelayMs);
  assert.equal(d[0], PROFILEIN_SPEC.tileBaseDelayMs + 5 * PROFILEIN_SPEC.tileStaggerMs);
  for (let i = 1; i < d.length; i += 1) assert.ok(d[i] < d[i - 1]);
});

test("stagger is capped and inputs are clamped", () => {
  assert.equal(
    tileDelayMs(0, 30),
    PROFILEIN_SPEC.tileBaseDelayMs + 8 * PROFILEIN_SPEC.tileStaggerMs
  );
  assert.equal(tileDelayMs(0, 0), PROFILEIN_SPEC.tileBaseDelayMs);
  assert.equal(tileDelayMs(-4, 3), tileDelayMs(0, 3));
});

test("footer comes after the tiles and total covers everything", () => {
  assert.ok(footerDelayMs(6) > tileDelayMs(0, 6));
  const total = totalDurationMs(6);
  assert.ok(total >= footerDelayMs(6) + PROFILEIN_SPEC.footerMs);
  assert.ok(total < 1500);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  restGeometry,
  exitDelayMs,
  exitTotalMs,
  shouldGiveUp,
  PROFILEOUT_SPEC
} from "./fx-profileout.js";

test("reference screen: avatar of 58 px ends ~100 px, centred, 31 % down", () => {
  const g = restGeometry(688, 480, { left: 274, top: 392, width: 58, height: 58 });
  assert.ok(Math.abs(g.restSize - 100) < 1);
  assert.equal(g.restX, 344);
  assert.equal(g.restY, 150);
  assert.ok(Math.abs(g.restScale - 1.72) < 0.02);
  assert.equal(g.dx, 344 - 303);
  assert.equal(g.dy, 150 - 421);
  assert.ok(Math.abs(g.ringY - 328) < 1);
  assert.equal(g.ringSize, 52);
});

test("rest size is clamped on big and small avatars", () => {
  assert.equal(
    restGeometry(1920, 1080, { left: 0, top: 0, width: 228, height: 228 }).restSize,
    168
  );
  assert.equal(restGeometry(375, 812, { left: 0, top: 0, width: 20, height: 20 }).restSize, 96);
});

test("ring never overlaps the avatar on a short window", () => {
  const g = restGeometry(900, 300, { left: 0, top: 0, width: 80, height: 80 });
  assert.ok(g.ringY - g.ringSize / 2 >= g.restY + g.restSize / 2 + 24 - 0.5);
});

test("bad input does not throw or give NaN", () => {
  const g = restGeometry(NaN, undefined, null);
  for (const v of Object.values(g)) assert.ok(Number.isFinite(v));
});

test("exit waits for the minimum hold only", () => {
  assert.equal(exitDelayMs(0), PROFILEOUT_SPEC.minHoldMs);
  assert.equal(exitDelayMs(200), PROFILEOUT_SPEC.minHoldMs - 200);
  assert.equal(exitDelayMs(5000), 0);
  assert.equal(exitDelayMs(-10), PROFILEOUT_SPEC.minHoldMs);
});

test("total exit covers the veil lift and the safety net is finite", () => {
  assert.ok(exitTotalMs() >= PROFILEOUT_SPEC.revealDelayMs + PROFILEOUT_SPEC.revealMs);
  assert.equal(shouldGiveUp(PROFILEOUT_SPEC.maxWaitMs), true);
  assert.equal(shouldGiveUp(100), false);
});

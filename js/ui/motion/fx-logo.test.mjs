import test from "node:test";
import assert from "node:assert/strict";
import { buildTimeline, shouldPlayIntro, sweepProgress, cubicBezier, TIMING } from "./fx-logo.js";

test("timeline is ordered and total matches the reference (~2.9 s)", () => {
  const t = buildTimeline();
  assert.ok(t.markIn < t.sweepStart && t.sweepStart < t.sweepEnd);
  assert.ok(t.sweepEnd <= t.fadeStart && t.fadeStart < t.fadeEnd);
  assert.equal(t.total, t.fadeEnd + TIMING.out);
  assert.ok(t.total >= 2700 && t.total <= 3300);
});

test("holdMs is clamped", () => {
  assert.equal(buildTimeline(-5).fadeStart, buildTimeline(0).fadeStart);
  assert.equal(buildTimeline(99999).fadeStart, buildTimeline(4000).fadeStart);
  assert.equal(buildTimeline("x").total, buildTimeline().total);
});

test("shouldPlayIntro gates", () => {
  assert.equal(shouldPlayIntro({}), true);
  assert.equal(shouldPlayIntro({ done: true }), false);
  assert.equal(shouldPlayIntro({ motion: false }), false);
  assert.equal(shouldPlayIntro({ tv: true }), false);
  assert.equal(shouldPlayIntro({ hasDom: false }), false);
});

test("sweep progress is monotonic 0..1", () => {
  const t = buildTimeline();
  assert.equal(sweepProgress(0), 0);
  assert.equal(sweepProgress(t.sweepEnd + 10), 1);
  let prev = 0;
  for (let ms = t.sweepStart; ms <= t.sweepEnd; ms += 50) {
    const p = sweepProgress(ms);
    assert.ok(p >= prev);
    prev = p;
  }
  assert.ok(Math.abs(cubicBezier(0.25, 0.25, 0.75, 0.75, 0.5) - 0.5) < 1e-3);
});

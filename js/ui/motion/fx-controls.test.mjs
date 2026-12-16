import assert from "node:assert/strict";
import test from "node:test";
import {
  CONTROLS_FX,
  staggerDelays,
  enterTotalMs,
  exitPoint,
  shouldInstall
} from "./fx-controls.js";

test("stagger delays grow by the step", () => {
  assert.deepEqual(staggerDelays(3, 24), [0, 24, 48]);
  assert.deepEqual(staggerDelays(0), []);
});

test("enter total covers last group", () => {
  assert.equal(enterTotalMs(2), 24 + CONTROLS_FX.enterMs + 40);
});

test("exit scale matches reference (X from 20,23 to ~80,73 on 688x480)", () => {
  const p = exitPoint(20, 23, 688, 480);
  assert.ok(Math.abs(p.x - 80) < 3);
  assert.ok(p.y > 23);
});

test("shouldInstall refuses TVs and missing root", () => {
  assert.equal(shouldInstall(null), false);
  const tv = { classList: { contains: (c) => c === "tizen-tv" } };
  assert.equal(shouldInstall(tv), false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { HOMEIN_SPEC, totalDurationMs, shouldPlay, cssVars } from "./fx-homein.js";

test("total duration is the end of the last beat and fits the window", () => {
  assert.equal(totalDurationMs(), HOMEIN_SPEC.avatarDelayMs + HOMEIN_SPEC.avatarMs);
  assert.ok(totalDurationMs() < HOMEIN_SPEC.windowMs);
});

test("beats are staged: shell first, pictures later, avatar last", () => {
  assert.ok(HOMEIN_SPEC.shellDelayMs < HOMEIN_SPEC.heroMediaDelayMs);
  assert.ok(HOMEIN_SPEC.heroMediaDelayMs <= HOMEIN_SPEC.postersDelayMs);
  assert.ok(HOMEIN_SPEC.postersDelayMs < HOMEIN_SPEC.avatarDelayMs);
});

test("shouldPlay only inside the arm window and when visible", () => {
  assert.equal(shouldPlay({ armedAt: 1000, now: 2000 }), true);
  assert.equal(shouldPlay({ armedAt: 1000, now: 1000 + HOMEIN_SPEC.armMs + 1 }), false);
  assert.equal(shouldPlay({ armedAt: 1000, now: 2000, hostVisible: false }), false);
  assert.equal(shouldPlay({ armedAt: 3000, now: 2000 }), false);
  assert.equal(shouldPlay({}), false);
  assert.equal(shouldPlay({ armedAt: NaN, now: 5 }), false);
});

test("cssVars mirrors the spec in milliseconds", () => {
  const v = cssVars();
  assert.equal(v["--hin-shell-ms"], "220ms");
  assert.equal(v["--hin-hero-delay"], "90ms");
  assert.equal(v["--hin-avatar-delay"], "420ms");
});

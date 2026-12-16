import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyTarget,
  feedbackAllowed,
  HAPTIC_PATTERNS,
  IOS_TICKS,
  readSettings,
  SOUND_NOTES
} from "./fx-feedback.js";

const node = (matches) => ({
  closest: (selector) => (matches.some((m) => selector.includes(m)) ? {} : null)
});

test("cada tipo de toque tem vibracao e som proprios", () => {
  for (const kind of ["tap", "select", "play", "back", "toggle"]) {
    assert.ok(HAPTIC_PATTERNS[kind].length >= 1, kind);
    assert.ok(IOS_TICKS[kind].length >= 1, kind);
    assert.ok(SOUND_NOTES[kind].length >= 1, kind);
  }
  assert.notDeepEqual(HAPTIC_PATTERNS.play, HAPTIC_PATTERNS.tap);
  assert.ok(HAPTIC_PATTERNS.play.length > HAPTIC_PATTERNS.select.length);
});

test("classifica o toque pelo elemento", () => {
  assert.equal(classifyTarget(node([".home-phone-play"])), "play");
  assert.equal(classifyTarget(node([".nuvio-web-back-btn"])), "back");
  assert.equal(classifyTarget(node([".home-content-card"])), "select");
  assert.equal(classifyTarget(node(['input[type="checkbox"]'])), "toggle");
  assert.equal(classifyTarget(node(["button"])), "tap");
  assert.equal(classifyTarget(node([])), null);
  assert.equal(classifyTarget(null), null);
});

test("configuracoes: ligado por padrao e respeita o que foi salvo", () => {
  const mem = (value) => ({ getItem: () => value });
  assert.deepEqual(readSettings(mem(null)), { haptics: true, sound: true });
  assert.deepEqual(readSettings(mem('{"sound":false}')), { haptics: true, sound: false });
  assert.deepEqual(readSettings(mem("lixo")), { haptics: true, sound: true });
});

test("nao liga na TV", () => {
  const root = (tv) => ({ classList: { contains: (c) => c === tv } });
  assert.equal(feedbackAllowed(root("tizen-tv")), false);
  assert.equal(feedbackAllowed(root("webos-tv")), false);
  assert.equal(feedbackAllowed(root("other")), true);
});

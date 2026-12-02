import assert from "node:assert/strict";
import test from "node:test";

import { shouldShowTour } from "./onboardingTour.js";
import { HELP_ITEMS, STEPS } from "./onboardingSteps.js";

const base = { seen: false, route: "home", dialogOpen: false, isTv: false, active: false };

test("the tour shows on Home for someone who has never seen it", () => {
  assert.equal(shouldShowTour(base), true);
});

test("the tour never shows again after it was seen", () => {
  assert.equal(shouldShowTour({ ...base, seen: true }), false);
});

test("the tour waits for Home and for dialogs to close", () => {
  assert.equal(shouldShowTour({ ...base, route: "profileSelection" }), false);
  assert.equal(shouldShowTour({ ...base, route: "player" }), false);
  assert.equal(shouldShowTour({ ...base, dialogOpen: true }), false);
});

test("the tour does not show on TVs or twice at once", () => {
  assert.equal(shouldShowTour({ ...base, isTv: true }), false);
  assert.equal(shouldShowTour({ ...base, active: true }), false);
});

test("every step has a title, a text and a scene", () => {
  assert.ok(STEPS.length >= 6);
  const ids = new Set();
  for (const step of STEPS) {
    assert.ok(step.title && step.text, `${step.id} needs text`);
    assert.equal(typeof step.scene, "function");
    assert.ok(step.scene().includes('class="sc'), `${step.id} scene draws something`);
    assert.ok(!ids.has(step.id), `${step.id} is repeated`);
    ids.add(step.id);
  }
  assert.ok(
    STEPS.some((step) => step.help),
    "a step lists problems and fixes"
  );
  assert.ok(HELP_ITEMS.length >= 4);
  for (const item of HELP_ITEMS) assert.ok(item.q && item.a);
});

test("the tutorial speaks plainly: no technical words", () => {
  const text = [
    ...STEPS.map((s) => `${s.title} ${s.text}`),
    ...HELP_ITEMS.map((i) => `${i.q} ${i.a}`)
  ]
    .join(" ")
    .toLowerCase();
  for (const word of [
    "torbox",
    "addon",
    "debrid",
    "torrent",
    "api",
    "manifest",
    "supabase",
    "codec"
  ]) {
    assert.ok(!text.includes(word), `"${word}" should not appear in the tutorial`);
  }
});

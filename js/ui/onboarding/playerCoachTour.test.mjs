import assert from "node:assert/strict";
import test from "node:test";

import {
  COACH_STEPS,
  nextVisibleStep,
  placeCoachCard,
  resolveCoachTarget
} from "./playerCoachTour.js";

const viewport = { width: 1000, height: 600 };
const card = { width: 380, height: 220 };

test("the card opens above a button at the bottom of the screen", () => {
  const pos = placeCoachCard({
    rect: { left: 100, top: 520, width: 60, height: 50 },
    card,
    viewport
  });
  assert.equal(pos.side, "above");
  assert.ok(pos.top + card.height < 520);
});

test("the card opens below a button at the top of the screen", () => {
  const pos = placeCoachCard({
    rect: { left: 20, top: 20, width: 50, height: 50 },
    card,
    viewport
  });
  assert.equal(pos.side, "below");
  assert.ok(pos.top > 70);
});

test("the card never leaves the screen sideways", () => {
  const right = placeCoachCard({
    rect: { left: 960, top: 520, width: 40, height: 40 },
    card,
    viewport
  });
  assert.ok(right.left + card.width <= viewport.width);
  const left = placeCoachCard({
    rect: { left: 0, top: 520, width: 40, height: 40 },
    card,
    viewport
  });
  assert.ok(left.left >= 0);
});

test("a step with no target is shown in the middle", () => {
  const pos = placeCoachCard({ rect: null, card, viewport });
  assert.equal(pos.side, "center");
  assert.equal(pos.left, (viewport.width - card.width) / 2);
});

test("steps whose button is missing are skipped, both ways", () => {
  const steps = [{ id: "a" }, { id: "b", sel: ["x"] }, { id: "c", sel: ["y"] }, { id: "d" }];
  const resolve = (step) => step.id === "c";
  assert.equal(nextVisibleStep(steps, 0, 1, resolve), 2);
  assert.equal(nextVisibleStep(steps, 3, -1, resolve), 2);
  assert.equal(nextVisibleStep(steps, 3, 1, resolve), -1);
  assert.equal(nextVisibleStep(steps, 0, -1, resolve), -1);
});

test("a hidden or zero-size element is not a target", () => {
  const make = (rect, hidden) => ({
    closest: () => (hidden ? {} : null),
    getBoundingClientRect: () => rect
  });
  const doc = {
    querySelector: (sel) =>
      ({
        ".hid": make({ width: 10, height: 10 }, true),
        ".zero": make({ width: 0, height: 0 }, false),
        ".ok": make({ width: 10, height: 10, left: 1, top: 1 }, false)
      })[sel] || null
  };
  assert.equal(resolveCoachTarget(doc, [".hid", ".zero", ".none"]), null);
  assert.ok(resolveCoachTarget(doc, [".hid", ".ok"]));
});

test("every step has a title and text, and the last one closes the tour", () => {
  for (const step of COACH_STEPS) {
    assert.ok(step.title && step.text, step.id);
  }
  assert.equal(COACH_STEPS[0].id, "welcome");
  assert.equal(COACH_STEPS.at(-1).done, true);
  const ids = new Set(COACH_STEPS.map((s) => s.id));
  assert.equal(ids.size, COACH_STEPS.length);
});

test("tutorial enxuto: sem o basico e sem guia extra das fontes", () => {
  const ids = COACH_STEPS.map((s) => s.id);
  for (const basic of ["back", "home", "time", "playPause", "volume", "fullscreen"]) {
    assert.ok(!ids.includes(basic), basic);
  }
  const sources = COACH_STEPS.find((s) => s.id === "streamList");
  assert.ok(sources && !sources.openGuide);
});

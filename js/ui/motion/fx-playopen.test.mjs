import test from "node:test";
import assert from "node:assert/strict";
import {
  SPINNER_SPOKES,
  spokeOpacities,
  spokeAngles,
  closeProgress,
  spinnerMarkup,
  closeButtonMarkup
} from "./fx-playopen.js";

test("spoke opacities fade from 1 to the floor", () => {
  const o = spokeOpacities();
  assert.equal(o.length, SPINNER_SPOKES);
  assert.equal(o[0], 1);
  assert.equal(o[o.length - 1], 0.16);
  for (let i = 1; i < o.length; i += 1) assert.ok(o[i] < o[i - 1]);
});

test("spoke angles are evenly spaced", () => {
  assert.deepEqual(spokeAngles(8), [0, 45, 90, 135, 180, 225, 270, 315]);
});

test("close progress is clamped and monotonic", () => {
  assert.equal(closeProgress(-5), 0);
  assert.equal(closeProgress(999), 1);
  assert.ok(closeProgress(100) < closeProgress(150));
  assert.equal(closeProgress(10, 0), 1);
});

test("markup has eight spokes and a labelled close button", () => {
  assert.equal((spinnerMarkup().match(/<i /g) || []).length, 8);
  assert.match(closeButtonMarkup(), /aria-label="Fechar"/);
});

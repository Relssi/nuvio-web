import test from "node:test";
import assert from "node:assert/strict";
import {
  computeSheetTransform,
  buildOpenKeyframes,
  buildCloseKeyframes,
  shouldCloseToCard,
  shouldOpenFromClick,
  isUsableRect,
  SHEET_TIMING
} from "./fx-sheet.js";

const vp = { left: 0, top: 0, width: 688, height: 480 };
const card = { left: 294, top: 175, width: 157, height: 235 };

test("transform covers the viewport and centres it", () => {
  const { x, y, scale } = computeSheetTransform(card, vp);
  assert.ok(scale >= 688 / 157 - 1e-9);
  assert.ok(Math.abs(card.left + x + (card.width * scale) / 2 - 344) < 1e-6);
  assert.ok(Math.abs(card.top + y + (card.height * scale) / 2 - 240) < 1e-6);
});

test("close keyframes are the reverse of open", () => {
  const o = buildOpenKeyframes(card, vp);
  const c = buildCloseKeyframes(card, vp);
  assert.equal(c[0].transform, o[1].transform);
  assert.equal(c[1].transform, o[0].transform);
});

test("close only on back navigation after the sheet was seen", () => {
  assert.equal(shouldCloseToCard("back", {}, 1000, 100), true);
  assert.equal(shouldCloseToCard("forward", {}, 1000, 100), false);
  assert.equal(shouldCloseToCard("back", null, 1000, 100), false);
  assert.equal(shouldCloseToCard("back", {}, 200, 100), false);
});

test("click filter and rect guard", () => {
  const closest = (el, sel) => (sel.includes("button") ? el.btn : el.card);
  assert.equal(shouldOpenFromClick({ card: true }, closest), true);
  assert.equal(shouldOpenFromClick({ card: true, btn: true }, closest), false);
  assert.equal(isUsableRect({ left: 0, width: 10, height: 100 }), false);
  assert.equal(isUsableRect(card), true);
  assert.ok(SHEET_TIMING.openMs > SHEET_TIMING.closeMs);
});

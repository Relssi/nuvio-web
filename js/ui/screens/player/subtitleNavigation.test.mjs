import assert from "node:assert/strict";
import test from "node:test";
import { handleSubtitleOverviewKey } from "./subtitlePanelOverview.js";

test("subtitle arrows follow rows, scroll the panel and restore lost focus", () => {
  const previousDocument = globalThis.document;
  const document = { activeElement: null };
  globalThis.document = document;
  try {
    const nodes = [
      ["a", 0, 0],
      ["b", 100, 0],
      ["c", 0, 40],
      ["d", 100, 40],
      ["e", 0, 80]
    ].map(([key, x, y]) => ({
      dataset: { subtitlePanelFocus: key },
      getClientRects: () => [1],
      getBoundingClientRect: () => ({ left: x, top: y, bottom: y + 20, width: 80, height: 20 }),
      focus() {
        document.activeElement = this;
      }
    }));
    const body = {
      clientHeight: 60,
      scrollTop: 0,
      contains: () => true,
      getBoundingClientRect: () => ({ top: 0, bottom: 60, height: 60 })
    };
    const root = { querySelectorAll: () => nodes, querySelector: () => body };
    const screen = {
      uiRefs: { subtitleDialog: { querySelector: () => root } },
      subtitlePanelFocus: "a"
    };
    const press = (code) =>
      handleSubtitleOverviewKey(
        screen,
        { preventDefault() {}, stopImmediatePropagation() {} },
        code
      );
    press(39);
    assert.equal(document.activeElement, nodes[0]);
    press(39);
    assert.equal(document.activeElement, nodes[1]);
    press(40);
    assert.equal(document.activeElement, nodes[3]);
    press(40);
    assert.equal(document.activeElement, nodes[4]);
    assert.ok(body.scrollTop > 0);
    document.activeElement = null;
    press(38);
    assert.equal(document.activeElement, nodes[4]);
    press(38);
    assert.equal(document.activeElement, nodes[2]);
  } finally {
    globalThis.document = previousDocument;
  }
});

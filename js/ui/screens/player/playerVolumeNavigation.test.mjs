import assert from "node:assert/strict";
import test from "node:test";
import { adjustPlayerVolume } from "./playerVolumeNavigation.js";
import { handleSubtitleOverviewKey, renderSubtitleOverview } from "./subtitlePanelOverview.js";

test("volume arrows unmute, clamp and step consistently", () => {
  const video = { volume: 0.5, muted: true };
  assert.equal(adjustPlayerVolume(video, 1), true);
  assert.deepEqual(video, { volume: 0.05, muted: false });
  adjustPlayerVolume(video, -1);
  assert.deepEqual(video, { volume: 0, muted: true });
  video.volume = 1;
  video.muted = false;
  adjustPlayerVolume(video, 1);
  assert.equal(video.volume, 1);
  assert.equal(adjustPlayerVolume(null, 1), false);
});

test("subtitle overview has no search and arrows move between visible tiles", () => {
  const markup = renderSubtitleOverview(
    {},
    {
      languages: [
        { key: "__off__", label: "Off" },
        { key: "en", label: "English" }
      ],
      selectedKey: "__off__",
      escapeHtml: String,
      escapeAttribute: String,
      t: (_, __, fallback) => fallback
    }
  );
  assert.doesNotMatch(markup, /type="search"/);
  let focused;
  const previousDocument = globalThis.document;
  globalThis.document = { activeElement: null };
  const node = (key, x, y) => ({
    dataset: { subtitlePanelFocus: key },
    getClientRects: () => [1],
    getBoundingClientRect: () => ({ left: x, top: y, width: 20, height: 20, bottom: y + 20 }),
    focus: () => {
      focused = key;
    },
    closest: () => null
  });
  const nodes = [node("quick:__off__", 0, 0), node("language:en", 0, 40)];
  globalThis.document.activeElement = nodes[0];
  const root = { querySelectorAll: () => nodes, querySelector: () => null };
  const screen = {
    uiRefs: { subtitleDialog: { querySelector: () => root } },
    subtitlePanelFocus: "quick:__off__"
  };
  assert.equal(
    handleSubtitleOverviewKey(screen, { preventDefault() {}, stopImmediatePropagation() {} }, 40),
    true
  );
  assert.equal(focused, "language:en");
  assert.equal(screen.subtitlePanelFocus, "language:en");
  globalThis.document = previousDocument;
});

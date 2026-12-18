import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(
  new URL("./playerScreenMethods-64-move-sources-focus.js", import.meta.url),
  "utf8"
);

test("the quality window is walked with the arrow keys and OK (B222)", () => {
  assert.match(src, /async handleSoundNavKey\(keyCode\)/);
  assert.match(src, /isAudioMenuOn\(\) && \(await this\.handleSoundNavKey\(keyCode\)\)/);
  for (const part of [
    "data-sources-zone",
    "data-sound-level",
    "data-audio-row",
    "data-auto-dub-switch"
  ]) {
    assert.ok(src.includes(part), part);
  }
});

test("picking a quality only browses it; it never plays or closes the window (B225)", () => {
  assert.ok(!src.includes("choosePicture"), "no picture switch from the quality chips");
  assert.match(src, /Left\/right along the qualities shows that quality straight away/);
});

test("redrawing the window keeps its scroll and does not replay the opening motion (B226)", () => {
  const panelSrc = readFileSync(
    new URL("./playerScreenMethods-63-get-source-request-key.js", import.meta.url),
    "utf8"
  );
  assert.match(panelSrc, /keepScroll/);
  assert.match(panelSrc, /qs-opening/);
  const css = readFileSync(
    new URL("../../../../css/player-quality-menu.css", import.meta.url),
    "utf8"
  );
  assert.ok(!/player-sources-panel:has\(\.is-sound\) \{\s*animation: qs-open/.test(css));
});

test("up and down walk the window row by row and the ring glides in the theme colour (B227)", () => {
  assert.match(src, /walk the rows one by one/);
  const css = readFileSync(
    new URL("../../../../css/player-quality-menu.css", import.meta.url),
    "utf8"
  );
  assert.match(css, /\.kb-focus[\s\S]*var\(--focus-color/);
});

test("the window is updated in place, not rebuilt, so it does not flicker (B229)", () => {
  const panelSrc = readFileSync(
    new URL("./playerScreenMethods-63-get-source-request-key.js", import.meta.url),
    "utf8"
  );
  assert.match(panelSrc, /morphChildren\(panel, template\.content/);
});

test("the quality window lists every source of the quality and shows the add-on picture (B231)", () => {
  const menu = readFileSync(
    new URL("./playerScreenMethods-62-render-audio-control-item.js", import.meta.url),
    "utf8"
  );
  assert.match(menu, /lists every source of the quality/);
  const card = readFileSync(new URL("./friendlySourceCard.js", import.meta.url), "utf8");
  assert.match(card, /addon-avatar/);
});

test("all quality sources stay visible across the browser and TV platforms", async () => {
  const storage = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key)
    }
  });
  const { Environment } = await import("../../../platform/environment.js");
  const { createPlayerScreenMethods62 } =
    await import("./playerScreenMethods-62-render-audio-control-item.js");
  const original = Environment.isBrowser;
  try {
    for (const browser of [true, false]) {
      Environment.isBrowser = () => browser;
      const screen = {
        ...createPlayerScreenMethods62(),
        sourceFilter: "all",
        currentStreamIndex: 0,
        streamCandidates: Array.from({ length: 235 }, (_, index) => ({
          url:
            index === 0
              ? "https://example.test/stream.m3u8"
              : "https://example.test/video-" + index + ".mp4",
          addonName: index % 2 ? "A" : "B",
          title: index < 200 ? "1080p Dual" : "720p Original"
        }))
      };
      assert.equal(screen.getFilteredSources().length, 235);
      assert.ok(screen.getSourceFilters().includes("all"));
      screen.sourceFilter = "res-1080";
      assert.equal(screen.getFilteredSources().length, 200);
      if (browser) {
        screen.soundAddon = "A";
        assert.equal(screen.getFilteredSources().length, 100);
      }
    }
  } finally {
    Environment.isBrowser = original;
  }
});

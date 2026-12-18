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

test("one source per addon, then four at a time, including previously failed addons", async () => {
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
  const { markBrokenStream, hideBrokenStreams, setBrokenStreamScope } =
    await import("../../../core/streams/brokenStreamStore.js");
  const { flattenStreamGroups } = await import("./playerScreenHelpers-11-flatten-stream-groups.js");
  const original = Environment.isBrowser;
  try {
    for (const browser of [true, false]) {
      Environment.isBrowser = () => browser;
      const screen = {
        ...createPlayerScreenMethods62(),
        sourceFilter: "all",
        currentStreamIndex: 0,
        params: { videoId: "from:1:1", season: 1, episode: 1 },
        streamCandidates: Array.from({ length: 235 }, (_, index) => ({
          url:
            index === 0
              ? "https://example.test/stream.m3u8"
              : "https://example.test/video-" + index + ".mp4",
          addonName: index % 2 ? "A" : "B",
          title: index < 200 ? "1080p Dual" : "720p Original"
        }))
      };
      const fenix = {
        url: "https://example.test/fenix.mp4",
        addonName: "FenixFlix",
        title: "1080p",
        raw: { name: "From Fenix" }
      };
      screen.streamCandidates.push(fenix);
      setBrokenStreamScope(screen.params);
      markBrokenStream(fenix, { sure: true });
      assert.ok(!hideBrokenStreams(screen.streamCandidates, screen.params).includes(fenix));
      assert.equal(screen.getResolutionSources().length, 236);
      assert.deepEqual(
        new Set(screen.getFilteredSources().map((stream) => stream.addonName)),
        new Set(["A", "B", "FenixFlix"])
      );
      assert.ok(screen.getSourceFilters().includes("all"));
      screen.sourceFilter = "res-1080";
      assert.equal(screen.getFilteredSources().length, 3);
      screen.soundAddon = "A";
      assert.equal(screen.getFilteredSources().length, 4);
      screen.sourceVisibleLimit = 8;
      assert.equal(screen.getFilteredSources().length, 8);
      screen.setSourceFilter("res-720");
      assert.equal(screen.getFilteredSources().length, 4);
      screen.sourceFilter = "all";
      screen.soundAddon = "FenixFlix";
      assert.deepEqual(screen.getFilteredSources(), [fenix]);
      const result = {
        status: "success",
        data: [
          { addonName: "FenixFlix", streams: [{ url: fenix.url, name: "From Fenix" }] },
          { addonName: "A", streams: [{ url: "https://example.test/other.m3u8", name: "Other" }] }
        ]
      };
      assert.equal(flattenStreamGroups(result, screen.params, { includeBroken: true }).length, 2);
    }
  } finally {
    Environment.isBrowser = original;
  }
});

test("hosters wrap and the scroll rail follows the source viewport", async () => {
  const css = readFileSync(
    new URL("../../../../css/player-quality-menu.css", import.meta.url),
    "utf8"
  );
  assert.match(css, /#playerSourcesPanel \.addon-chip-row \{[^}]*flex-wrap: wrap/);
  assert.match(
    css,
    /#playerSourcesPanel \.player-sound-sources::-webkit-scrollbar \{[^}]*display: none/
  );
  const { bindSourceScrollRail } = await import("./sourceScrollRail.js");
  const list = {
    scrollTop: 0,
    clientHeight: 200,
    scrollHeight: 800,
    querySelectorAll: () => []
  };
  const classes = new Set();
  const thumb = {
    style: {},
    get offsetHeight() {
      return parseFloat(this.style.height);
    },
    getBoundingClientRect: () => ({ top: 0, height: 50 })
  };
  const rail = {
    clientHeight: 200,
    classList: {
      toggle: (name, value) => (value ? classes.add(name) : classes.delete(name)),
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name)
    },
    querySelector: () => thumb,
    getBoundingClientRect: () => ({ top: 0, height: 200 })
  };
  const panel = {
    querySelector: (selector) => (selector === ".player-sound-sources" ? list : rail)
  };
  bindSourceScrollRail(panel);
  assert.ok(classes.has("is-scrollable"));
  assert.equal(thumb.style.height, "50px");
  list.scrollTop = 300;
  list.onscroll();
  assert.equal(thumb.style.transform, "translateY(75px)");
  rail.onpointerdown({
    button: 0,
    clientY: 175,
    target: rail,
    stopPropagation() {},
    preventDefault() {}
  });
  assert.equal(list.scrollTop, 600);
  rail.onpointerup();
  list.scrollHeight = 200;
  list.onscroll();
  assert.ok(!classes.has("is-scrollable"));
});

test("down from the last host row focuses the first source, even when it is scrolled away", async () => {
  const { createPlayerScreenMethods64 } =
    await import("./playerScreenMethods-64-move-sources-focus.js");
  const scrolls = [];
  const sourceList = { contains: (node) => node.dataset.sourcesZone === "list" };
  const makeNode = (dataset, top, initial = []) => {
    const classes = new Set(initial);
    return {
      dataset,
      classList: {
        add: (...names) => names.forEach((name) => classes.add(name)),
        remove: (...names) => names.forEach((name) => classes.delete(name)),
        contains: (name) => classes.has(name)
      },
      getClientRects: () => [{}],
      getBoundingClientRect: () => ({ top, bottom: top + 36, left: 0, width: 120, height: 36 }),
      closest: (selector) =>
        selector === ".player-sound-sources" && dataset.sourcesZone === "list" ? sourceList : null,
      scrollIntoView: (options) => scrolls.push({ node: dataset, options })
    };
  };
  const rating = makeNode({ addonChip: "Ratings" }, 300, ["kb-focus"]);
  const first = makeNode({ sourcesZone: "list", sourcesIndex: "0", sourceKey: "first" }, 240);
  const second = makeNode({ sourcesZone: "list", sourcesIndex: "1", sourceKey: "second" }, 420);
  const items = [rating, first, second];
  const panel = {
    querySelectorAll(selector) {
      return selector.startsWith(".kb-focus")
        ? items.filter(
            (item) => item.classList.contains("kb-focus") || item.classList.contains("focused")
          )
        : items;
    }
  };
  const screen = {
    ...createPlayerScreenMethods64(),
    uiRefs: { sourcesPanel: panel }
  };
  await screen.handleSoundNavKey(40);
  assert.ok(first.classList.contains("kb-focus"));
  assert.ok(!rating.classList.contains("kb-focus"));
  assert.deepEqual(screen.sourcesFocus, { zone: "list", index: 0, key: "first" });
  assert.equal(scrolls.at(-1).options.behavior, "smooth");
  first.classList.remove("kb-focus");
  screen.reapplySoundNav();
  assert.ok(first.classList.contains("kb-focus"));
  await screen.handleSoundNavKey(40);
  assert.ok(second.classList.contains("kb-focus"));
  assert.ok(!first.classList.contains("kb-focus"));
  assert.equal(scrolls.at(-1).options.behavior, "smooth");
});

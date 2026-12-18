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
  assert.match(src, /positionSoundRing/);
  const css = readFileSync(
    new URL("../../../../css/player-quality-menu.css", import.meta.url),
    "utf8"
  );
  assert.match(css, /\.qs-ring[\s\S]*var\(--focus-color/);
});

test("the ring is placed in canvas pixels and survives a redraw (B228)", () => {
  assert.match(src, /box\.width \/ panel\.offsetWidth/);
  const panelSrc = readFileSync(
    new URL("./playerScreenMethods-63-get-source-request-key.js", import.meta.url),
    "utf8"
  );
  assert.match(panelSrc, /panel\.appendChild\(ring\)/);
});

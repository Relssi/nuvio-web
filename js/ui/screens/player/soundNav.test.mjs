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

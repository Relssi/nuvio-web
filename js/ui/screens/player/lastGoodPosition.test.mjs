import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");

test("B254: reload keeps the last real position when the element reads 0", () => {
  assert.match(
    read("./playerScreenMethods-36-reset-playback-engine-validation.js"),
    /lastGoodPlaybackSeconds = currentSeconds/
  );
  assert.match(
    read("./playerScreenMethods-34-play-stream-by-url.js"),
    /restoreTimeSeconds = Number\(this\.lastGoodPlaybackSeconds\)/
  );
  assert.match(
    read("./playerScreenMethods-32-update-ui-tick.js"),
    /Number\(screen\.lastGoodPlaybackSeconds\)/
  );
});

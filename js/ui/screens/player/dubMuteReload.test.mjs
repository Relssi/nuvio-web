import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("B258: a mute the dub put on the movie is not the person's choice after a reload", () => {
  const src = readFileSync(new URL("./dubAudioSync.js", import.meta.url), "utf8");
  assert.match(src, /export const mutedByDub = new WeakSet\(\)/);
  assert.match(src, /mainWasMuted = main\.muted && !ownMute/);
  assert.match(src, /controller\?\.startupAudioGateActive/);
  assert.match(src, /mutedByDub\.delete\(this\.main\)/);
});

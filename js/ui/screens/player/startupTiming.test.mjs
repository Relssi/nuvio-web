import test from "node:test";
import assert from "node:assert/strict";
import { describeStartupTiming } from "./startupTiming.js";

test("B261: the start time reads stage by stage", () => {
  const text = describeStartupTiming(
    { t0: 1000, mount: 1400, stages: { url: 3400, metadata: 5400, frame: 9400 } },
    ["Torrentio"]
  );
  assert.match(text, /total 8\.4s/);
  assert.match(text, /abrir o player 0\.4s/);
  assert.match(text, /link pronto \+2\.0s/);
  assert.match(text, /duração lida \+2\.0s/);
  assert.match(text, /1º quadro \+4\.0s/);
  assert.match(text, /Torrentio$/);
});

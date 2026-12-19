import test from "node:test";
import assert from "node:assert/strict";
import { describeHlsStartup, describeStartupTiming } from "./startupTiming.js";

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

test("B262: the server's share of the wait is told from the hls.js numbers", () => {
  const text = describeHlsStartup({
    manifest: { wait: 200, total: 400 },
    frag: { wait: 1500, total: 3000 },
    fragBytes: 2 * 1048576
  });
  assert.match(text, /lista 0\.4s \(espera 0\.2s\)/);
  assert.match(text, /1º pedaço 3\.0s \(espera 1\.5s\) 2\.0MB/);
  assert.equal(describeHlsStartup(null), "");
});

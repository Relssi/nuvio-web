import assert from "node:assert/strict";
import test from "node:test";
import { buildStreamRows } from "./playerStreamList.js";

test("every stream is listed, the usable ones first, each saying why not", () => {
  const playing = { url: "https://x/a.mp4", title: "Film 1080p", addonName: "A" };
  const offered = { url: "https://x/b.mp4", title: "Film 720p", addonName: "A" };
  const untried = { url: "https://x/c.mp4", title: "Film 4K", addonName: "B" };
  const failed = { url: "https://x/d.mp4", title: "Film 480p", addonName: "B" };
  const rows = buildStreamRows({
    all: [untried, failed, playing, offered],
    offered: [playing, offered],
    working: [untried, playing, offered],
    playing
  });
  assert.deepEqual(
    rows.map((row) => row.source),
    [playing, offered, untried, failed]
  );
  assert.equal(rows[0].selected, true);
  assert.match(rows[0].detail, /tocando agora/);
  assert.match(rows[2].detail, /não testado/);
  assert.match(rows[3].detail, /falhou antes/);
});

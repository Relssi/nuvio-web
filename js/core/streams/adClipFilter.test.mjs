import test from "node:test";
import assert from "node:assert/strict";
import { isAdClipStream, withoutAdClips } from "./adClipFilter.js";

const MB = 1024 * 1024;

test("B259: tiny movie files are ads, real files and unknown sizes stay", () => {
  assert.equal(isAdClipStream({ behaviorHints: { videoSize: 30 * MB } }, "movie"), true);
  assert.equal(isAdClipStream({ behaviorHints: { videoSize: 2000 * MB } }, "movie"), false);
  assert.equal(isAdClipStream({ title: "sem tamanho" }, "movie"), false);
  assert.equal(isAdClipStream({ title: "💾 45 MB" }, "movie"), true);
});

test("B259: episodes keep small files, only very tiny ones are dropped", () => {
  assert.equal(isAdClipStream({ behaviorHints: { videoSize: 80 * MB } }, "series"), false);
  assert.equal(isAdClipStream({ behaviorHints: { videoSize: 5 * MB } }, "series"), true);
});

test("B259: a group loses only its ad clips", () => {
  const group = {
    addonName: "x",
    streams: [{ behaviorHints: { videoSize: 10 * MB } }, { behaviorHints: { videoSize: 900 * MB } }]
  };
  assert.equal(withoutAdClips(group, "movie").streams.length, 1);
  assert.equal(withoutAdClips({ streams: [] }, "movie").streams.length, 0);
});

test("B268: add-on notices and 3D side-by-side files are not offered", async () => {
  const { withoutAdClips, isNoticeStream, is3dStream } = await import("./adClipFilter.js");
  assert.equal(isNoticeStream({ title: "⚠️ Ratings Addon not configured" }), true);
  assert.equal(isNoticeStream({ title: "Dia Ruim 1080p" }), false);
  assert.equal(
    is3dStream({ title: "O Expresso Polar (2004) 5.1 CH Dublado 1080p [3D HSBS] (By-X).m3u8" }),
    true
  );
  assert.equal(is3dStream({ title: "Hou Hsiao-hsien retrospective 1080p" }), false);
  assert.equal(is3dStream({ title: "Filme 2160p HDR x265" }), false);
  const mixed = {
    streams: [
      { title: "Polar [3D HSBS]" },
      { title: "Polar 1080p" },
      { title: "⚠️ not configured" }
    ]
  };
  assert.deepEqual(
    withoutAdClips(mixed).streams.map((s) => s.title),
    ["Polar 1080p"]
  );
  const only3d = { streams: [{ title: "Polar [3D HSBS]" }] };
  assert.equal(withoutAdClips(only3d).streams.length, 1);
});

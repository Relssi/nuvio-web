import assert from "node:assert/strict";
import test from "node:test";
import { matchingServerSource, mediaProbeIdentity, prepareServerMedia } from "./serverMedia.js";

test("a new AIOStreams link must belong to the same torrent file", () => {
  const hash = "a".repeat(40);
  const stream = { infoHash: hash, fileIdx: 1, behaviorHints: { filename: "movie.mkv" } };
  assert.deepEqual(mediaProbeIdentity(stream), { hash, file: "index:1" });
  const serverStreams = [
    {
      infoHash: hash,
      fileIdx: 0,
      url: "https://cdn.test/different-file",
      behaviorHints: { filename: "movie.mkv" }
    },
    { infoHash: hash, fileIdx: 1, url: "https://cdn.test/same-file" }
  ];
  assert.equal(matchingServerSource(stream, serverStreams), "https://cdn.test/same-file");
  assert.equal(matchingServerSource(stream, serverStreams.slice(0, 1)), "");
});

test("a filename-only match with different available URLs is not assumed to be the same file", () => {
  const stream = { behaviorHints: { filename: "movie.mkv" } };
  assert.equal(
    matchingServerSource(stream, [
      { ...stream, url: "https://cdn.test/first" },
      { ...stream, url: "https://cdn.test/second" }
    ]),
    ""
  );
});

test("the player requests an audio-only URL from its own server", async (t) => {
  const original = globalThis.__NUVIO_SERVER_MEDIA__;
  const location = globalThis.location;
  globalThis.__NUVIO_SERVER_MEDIA__ = true;
  globalThis.location = new URL("https://club.test/");
  t.after(() => {
    globalThis.__NUVIO_SERVER_MEDIA__ = original;
    globalThis.location = location;
  });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/__nuvio_media/start");
    const payload = JSON.parse(init.body);
    assert.equal(payload.mode, "audio");
    assert.equal(payload.url, "https://cdn.test/video.mkv");
    return Response.json({ url: "/t/ticket/master.m3u8", probe: { status: "tagged_portuguese" } });
  });
  const result = await prepareServerMedia("https://cdn.test/video.mkv");
  assert.equal(result.url, "https://club.test/t/ticket/master.m3u8");
  assert.equal(result.probe.status, "tagged_portuguese");
});

import test from "node:test";
import assert from "node:assert/strict";
import { inspectVisibleSources, sourceAudioResult } from "./sourceAudioProbe.js";
import { friendlySourceInfo } from "./friendlySourceCard.js";

test("uses verified file labels instead of release-name language claims", async () => {
  const original = globalThis.fetch;
  let sent;
  globalThis.fetch = async (_url, options) => {
    sent = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({ ok: true, tracks: [{ language: "eng", codec: "aac", channels: 2 }] })
    };
  };
  try {
    const stream = {
      url: "https://fixture.elfhosted.com/file",
      addonBaseUrl: "https://fixture.elfhosted.com/secret",
      behaviorHints: { filename: "episode.mkv" },
      description: "DUAL PT ES"
    };
    let finished;
    const done = new Promise((resolve) => {
      finished = resolve;
    });
    inspectVisibleSources(
      [stream],
      {
        sourcesPanelVisible: true,
        params: { itemType: "series", videoId: "tt1:1:1" },
        scheduleSourcesPanelRender: finished
      },
      { buildStreamUrl: () => "https://fixture.elfhosted.com/secret/stream/series/tt1:1:1.json" }
    );
    await done;
    assert.equal(sent.url, undefined);
    assert.equal(sent.identity.filename, "episode.mkv");
    assert.ok(sourceAudioResult(stream));
    const info = friendlySourceInfo(stream);
    assert.equal(info.portuguese, false);
    assert.deepEqual(info.chips, ["EN"]);
    assert.match(info.audio, /etiqueta do arquivo/);
    assert.match(info.technical.join(" "), /aac/);
  } finally {
    globalThis.fetch = original;
  }
});

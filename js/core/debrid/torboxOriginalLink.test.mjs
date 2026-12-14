import assert from "node:assert/strict";
import test from "node:test";
import { torboxOriginalLink } from "./directDebridResolver.js";

const api = {
  torboxListCloudItems: async () => ({
    ok: true,
    data: { data: [{ id: 7, files: [{ id: 2, name: "x/Fall.mkv", size: 10 }] }] }
  }),
  torboxRequestDownloadLink: async (_key, torrentId, fileId) => ({
    ok: true,
    data: { data: `https://cdn/${torrentId}/${fileId}` }
  })
};

test("a converted stream downloads the original file", async () => {
  const stream = { url: "https://cdn/a.m3u8", torboxStreamMeta: { torrentId: 1, fileId: 3 } };
  const result = await torboxOriginalLink(stream, { api, apiKey: "k" });
  assert.equal(result.url, "https://cdn/1/3");
});

test("a ready link from an add-on is looked up in TorBox", async () => {
  const stream = { url: "https://addon/resolve/Fall.mkv", behaviorHints: { filename: "Fall.mkv" } };
  const result = await torboxOriginalLink(stream, { api, apiKey: "k" });
  assert.equal(result.url, "https://cdn/7/2");
  assert.equal(result.filename, "Fall.mkv");
});

test("without TorBox the usual way is kept", async () => {
  assert.equal(await torboxOriginalLink({ url: "https://a/b.mp4" }, { api, apiKey: "" }), null);
});

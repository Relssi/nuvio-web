import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { isOffered, needsProbe } = await import("./playableSources.js");

const direct = { url: "https://files.example/a" };
const torrent = { url: "https://cdn.example/b", infoHash: "abc" };

test("only direct file links are opened before being offered", () => {
  assert.equal(needsProbe(direct), true);
  assert.equal(needsProbe(torrent), false);
  assert.equal(needsProbe({ url: "https://x.example/v.m3u8" }), false);
  assert.equal(needsProbe({ infoHash: "abc" }), false);
});

test("a direct link is offered once it opened, or while it is playing", () => {
  assert.equal(isOffered(direct, "", new Map()), false);
  assert.equal(isOffered(direct, "", new Map([[direct.url, "broken"]])), false);
  assert.equal(isOffered(direct, "", new Map([[direct.url, "ok"]])), true);
  assert.equal(isOffered(direct, direct.url, new Map()), true);
});

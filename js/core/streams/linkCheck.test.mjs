import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { judgeLinkResponse, pickSourcesToTest } = await import("./linkCheck.js");

test("only a sure failure counts as broken", () => {
  assert.equal(judgeLinkResponse(404), "broken");
  assert.equal(judgeLinkResponse(200, "text/html; charset=utf-8"), "broken");
  assert.equal(judgeLinkResponse(206, "video/x-matroska"), "ok");
  // Blocked or busy servers may still play for the person.
  for (const status of [401, 403, 429, 500, 502, 503]) {
    assert.equal(judgeLinkResponse(status, "text/html"), "unknown", String(status));
  }
});

test("tests the first two of each group, up to the limit", () => {
  const of = (name) => ({ name });
  const list = [of("a 1080p"), of("b 1080p"), of("c 1080p"), of("d 2160p"), of("e 720p")];
  assert.deepEqual(
    pickSourcesToTest(list).map((stream) => stream.name[0]),
    ["a", "b", "d", "e"]
  );
  assert.equal(pickSourcesToTest(list, { max: 1 }).length, 1);
});

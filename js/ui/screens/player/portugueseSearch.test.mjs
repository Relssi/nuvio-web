import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { sourcesToCheck } = await import("./portugueseSearch.js");

const cached = (name, infoHash) => ({ name, infoHash, debridCacheStatus: { state: "CACHED" } });
const plain = cached("Show S01E01 1080p WEB", "a");
const netflix = cached("Show S01E01 1080p NF WEB-DL", "b");
const multi = cached("Show S01E01 1080p MULTi", "c");
const other = cached("Show S01E01 720p MULTi", "d");
const notReady = { name: "Show 1080p MULTi", infoHash: "e" };

test("asks TorBox about ready sources of the resolution, likely ones first", () => {
  const list = [plain, netflix, multi, other, notReady];
  assert.deepEqual(
    sourcesToCheck(list, "res-1080", () => null),
    [multi, netflix, plain]
  );
});

test("sources already answered are not asked again", () => {
  assert.deepEqual(
    sourcesToCheck([plain, multi], "res-1080", (stream) => (stream === multi ? false : null)),
    [plain]
  );
});

test("searches the resolution playing first, then the others", async () => {
  const { searchOrder } = await import("./portugueseSearch.js");
  const list = [other, plain, { name: "Show 2160p", infoHash: "f" }];
  assert.deepEqual(searchOrder(list, plain), ["res-1080", "res-2160", "res-720"]);
});

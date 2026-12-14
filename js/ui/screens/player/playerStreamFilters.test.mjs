import assert from "node:assert/strict";
import test from "node:test";
import { applyFilters, filterGroups, sizeInGb, streamTags } from "./playerStreamFilters.js";

const row = (title, addonName = "A", extra = {}) => ({
  source: { url: "https://x/" + title, title, addonName, ...extra }
});
const big = row("Film 2160p HDR HEVC DDP5.1 WEB-DL 💾 18,5 GB");
const small = row("Film 1080p x264 AAC BluRay 💾 2.1 GB", "B");
const unsized = row("Film 720p", "B");

test("tags and size are read from what the add-on wrote", () => {
  assert.deepEqual(
    [streamTags(big.source).quality, streamTags(big.source).picture, streamTags(big.source).sound],
    ["4K", "HDR", "Dolby / DTS"]
  );
  assert.equal(streamTags(small.source).origin, "Blu-ray");
  assert.equal(sizeInGb(big.source), 18.5);
});

test("filters combine, sort by size and keep a choice with no match visible", () => {
  const rows = [big, small, unsized];
  assert.deepEqual(applyFilters(rows, { addon: "B", size: "3" }), [small]);
  assert.deepEqual(applyFilters(rows, { sort: "small" }), [small, big, unsized]);
  assert.deepEqual(applyFilters(rows, { sort: "big" }), [big, small, unsized]);
  assert.deepEqual(applyFilters(rows, { codec: "AV1" }), []);
  const codec = filterGroups(rows, { codec: "AV1" }).find((group) => group.id === "codec");
  assert.ok(codec.options.some((option) => option.value === "AV1" && option.selected));
  assert.equal(filterGroups([small], {}).length, 0);
});

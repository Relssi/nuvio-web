import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const {
  presentStreamCategories,
  sortStreamsByCategory,
  streamCategoryHeader,
  streamCategoryId,
  streamCategoryLabel
} = await import("./streamCategories.js");

const english4k = { name: "Movie 2160p WEB-DL" };
const dubbed1080 = { name: "Filme 1080p Dublado" };
const dubbed4k = { name: "Filme 4K PT-BR" };
const old = { name: "Movie 480p" };

test("sources are grouped by quality and dubbing", () => {
  assert.equal(streamCategoryLabel(streamCategoryId(dubbed4k)), "4K Dublado");
  assert.equal(streamCategoryLabel(streamCategoryId(english4k)), "4K");
  assert.equal(streamCategoryLabel(streamCategoryId(old)), "Outras");
});

test("dubbed come first and only existing categories are offered", () => {
  const list = [old, english4k, dubbed1080, dubbed4k];
  assert.deepEqual(sortStreamsByCategory(list), [dubbed4k, dubbed1080, english4k, old]);
  assert.deepEqual(presentStreamCategories(list).map(streamCategoryLabel), [
    "4K Dublado",
    "1080p Dublado",
    "4K",
    "Outras"
  ]);
});

test("a title appears only where the category changes", () => {
  assert.equal(streamCategoryHeader(dubbed4k, null), "4K Dublado");
  assert.equal(streamCategoryHeader(dubbed4k, dubbed4k), "");
  assert.equal(streamCategoryHeader(english4k, dubbed4k), "4K");
});

test("plays dubbed 1080p by itself, before 4K", async () => {
  const { orderStreamsForAutoPlay } = await import("./streamCategories.js");
  assert.deepEqual(orderStreamsForAutoPlay([old, english4k, dubbed4k, dubbed1080]), [
    dubbed1080,
    dubbed4k,
    english4k,
    old
  ]);
});

test("a source announcing only a foreign language is the last choice", async () => {
  const { isForeignOnly, orderStreamsForAutoPlay } = await import("./streamCategories.js");
  const japanese = { name: "Show 1080p JPN" };
  assert.equal(isForeignOnly(japanese), true);
  assert.equal(isForeignOnly({ name: "Show 1080p 🇯🇵 / 🇬🇧" }), false);
  assert.equal(isForeignOnly({ name: "Show 1080p" }), false);
  assert.deepEqual(orderStreamsForAutoPlay([japanese, old]), [old, japanese]);
});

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

test("addon order mode keeps the incoming order and omits category headings", async (t) => {
  const { PlayerSettingsStore } = await import("../../data/local/playerSettingsStore.js");
  const { orderStreamsForAutoPlay } = await import("./streamCategories.js");
  t.mock.method(PlayerSettingsStore, "get", () => ({ streamPreserveAddonOrder: true }));
  const list = [old, english4k, dubbed1080];
  assert.deepEqual(sortStreamsByCategory(list), list);
  assert.deepEqual(orderStreamsForAutoPlay(list), list);
  assert.equal(streamCategoryHeader(english4k, old), "");
});

test("sources are grouped by quality and dubbing", () => {
  assert.equal(streamCategoryLabel(streamCategoryId(dubbed4k)), "4K Dublado");
  assert.equal(streamCategoryLabel(streamCategoryId(english4k)), "4K Original");
  assert.equal(streamCategoryLabel(streamCategoryId(old)), "Outras originais");
});

test("dubbed come first and only existing categories are offered", () => {
  const list = [old, english4k, dubbed1080, dubbed4k];
  assert.deepEqual(sortStreamsByCategory(list), [dubbed4k, dubbed1080, english4k, old]);
  assert.deepEqual(presentStreamCategories(list).map(streamCategoryLabel), [
    "4K Dublado",
    "1080p Dublado",
    "4K Original",
    "Outras originais"
  ]);
});

test("a title appears only where the category changes", () => {
  assert.equal(streamCategoryHeader(dubbed4k, null), "4K Dublado");
  assert.equal(streamCategoryHeader(dubbed4k, dubbed4k), "");
  assert.equal(streamCategoryHeader(english4k, dubbed4k), "4K Original");
});

test("smart play prioritizes 4K and prefers Portuguese at equal resolution", async () => {
  const { orderStreamsForAutoPlay } = await import("./streamCategories.js");
  assert.deepEqual(orderStreamsForAutoPlay([old, english4k, dubbed4k, dubbed1080]), [
    dubbed4k,
    english4k,
    dubbed1080,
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

test("dubbed in any quality comes before English, then other languages last", () => {
  const dubbed720 = { name: "Filme 720p Dublado" };
  const english1080 = { name: "Movie 1080p" };
  const english720 = { name: "Movie 720p" };
  const japanese4k = { name: "Show 2160p JPN" };
  const list = [japanese4k, english720, english1080, dubbed720, dubbed4k, english4k];
  assert.deepEqual(sortStreamsByCategory(list), [
    dubbed4k,
    dubbed720,
    english4k,
    english1080,
    english720,
    japanese4k
  ]);
  assert.equal(streamCategoryLabel(streamCategoryId(japanese4k)), "Outros idiomas");
});

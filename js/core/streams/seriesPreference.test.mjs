import test from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key)
};

// Smart Play is on by default since 4864f140 and picks the best picture first. These
// tests describe the classic order (dubbed first), so they turn Smart Play off.
store.set("nuvioSmartPlay", "0");

const { loadSeriesChoice, orderForSeries, saveSeriesChoice } =
  await import("./seriesPreference.js");

const original4k = { name: "Show 2160p WEB-DL", addonName: "A" };
const original1080 = { name: "Show 1080p WEB-DL", addonName: "A" };
const dubbed720 = { name: "Show 720p Dublado", addonName: "B" };
const dubbed1080 = { name: "Show 1080p Dublado", addonName: "B" };
const all = [original4k, original1080, dubbed720, dubbed1080];

test("the choice is remembered per series", () => {
  saveSeriesChoice("tt1", { audio: "original" });
  saveSeriesChoice("tt1", { resolution: "2160" });
  assert.equal(loadSeriesChoice("tt1").audio, "original");
  assert.equal(loadSeriesChoice("tt1").resolution, "2160");
  assert.equal(loadSeriesChoice("tt2"), null);
});

test("without a choice the next episode starts dubbed, not the add-on's first", () => {
  assert.equal(orderForSeries(all, null)[0], dubbed1080);
});

test("the next episode stays on the same add-on", () => {
  const otherAddon = { name: "Show 1080p Dublado", addonName: "C" };
  const streams = [otherAddon, ...all];
  assert.equal(orderForSeries(streams, { addon: "B" })[0], dubbed1080);
  assert.equal(orderForSeries(streams, { addon: "C" })[0], otherAddon);
  // Even when only another add-on has it dubbed (B105).
  assert.equal(orderForSeries(streams, { addon: "A" })[0].addonName, "A");
});

test("sound and quality chosen before come first", async () => {
  const { resolutionId } = await import("./playerQualityMenu.js");
  const choice = { audio: "original", resolution: resolutionId(original4k) };
  assert.equal(orderForSeries(all, choice)[0], original4k);
  assert.equal(
    orderForSeries(all, { audio: "pt", resolution: resolutionId(dubbed720) })[0],
    dubbed720
  );
});

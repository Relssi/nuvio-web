import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";

const stub = (code) => "data:text/javascript," + encodeURIComponent(code);
const stubs = {
  "autoDubEnabled.js": `export const AUTO_DUB_ENABLED = true;`,
  "smartPlay.js": `export const isSmartPlayOn = () => true; export const automaticQuality = () => 2160;
    export const chooseQuality = () => {}; export const chosenQuality = () => 0;
    export const summarizeQualities = () => [];`,
  "localDebridAvailabilityService.js": `export const LocalDebridAvailabilityService = {
    annotateCachedAvailability: async (g) => g };`,
  "directDebridResolver.js": `export const DirectDebridResolver = {};`,
  "streamRepository.js": `export const streamRepository = {
    getStreamsFromAllAddons: async () => ({ status: "success", data: [] }) };`,
  "streamScreenHelpers-02-flatten-streams.js": `export const flattenStreams = () => [{}];`,
  "streamOrdering.js": `export const prefersPortugueseAudio = () => true;`,
  "playerDubAudio.js": `export const findDubSources = () => [];`,
  "environment.js": `export const Environment = { isBrowser: () => true };`,
  "dubWarmup.js": `export const installDubWarmup = () => {};
    export const prepareTitle = () => new Promise((done) => { globalThis.__ready = done; });`
};
registerHooks({
  resolve(spec, ctx, next) {
    const base = spec.split("/").pop();
    if (ctx.parentURL?.includes("smartPlayDetail.js") && stubs[base])
      return { url: stub(stubs[base]), shortCircuit: true };
    return next(spec, ctx);
  }
});
let shown = "";
globalThis.document = {
  addEventListener() {},
  querySelector: () => (shown ? { querySelector: () => null } : null),
  querySelectorAll: (selector) =>
    selector === "[data-smart-play]" && shown
      ? [{ dataset: { smartPlay: shown }, getClientRects: () => [1], querySelector: () => null }]
      : []
};
const { smartPlayMarkup, holdPlay } = await import("./smartPlayDetail.js");

test("B208: Play pressed while preparing opens by itself when ready, unless the page was left", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const flush = async () => {
    for (let i = 0; i < 60; i++) await Promise.resolve();
  };
  let played = 0;
  const open = async (id) => {
    shown = id;
    smartPlayMarkup({ id, isSeries: false });
    t.mock.timers.tick(700);
    await flush();
  };
  await open("tt1");
  assert.equal(
    holdPlay("tt1", () => played++),
    true
  );
  assert.equal(played, 0);
  globalThis.__ready("ready");
  await flush();
  assert.equal(played, 1);
  assert.equal(
    holdPlay("tt1", () => played++),
    false
  );

  await open("tt2");
  holdPlay("tt2", () => played++);
  shown = "";
  globalThis.__ready("ready");
  await flush();
  assert.equal(played, 1);
});

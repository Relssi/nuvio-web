import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";

const stub = (code) => "data:text/javascript," + encodeURIComponent(code);
const stubs = {
  "streamOrdering.js": `export const prefersPortugueseAudio = () => true;`,
  "environment.js": `export const Environment = { isBrowser: () => true };`,
  "dubWarmup.js": `export const installDubWarmup = () => { globalThis.__probes++; };
    export const prepareTitle = async () => { globalThis.__probes++; };`,
  "smartPlay.js": `export const isSmartPlayOn = () => true; export const automaticQuality = () => 1080;
    export const chooseQuality = () => {}; export const chosenQuality = () => 0;
    export const summarizeQualities = () => [];`,
  "localDebridAvailabilityService.js": `export const LocalDebridAvailabilityService = {
    annotateCachedAvailability: async (g) => { globalThis.__checks++; return g; } };`,
  "directDebridResolver.js": `export const DirectDebridResolver = {
    probePreferredAudio: async () => { globalThis.__probes++; } };`,
  "streamRepository.js": `export const streamRepository = {
    getStreamsFromAllAddons: async () => ({ status: "success", data: [] }) };`,
  "streamScreenHelpers-02-flatten-streams.js": `export const flattenStreams = () =>
    Array.from({ length: 12 }, (_, i) => ({ infoHash: "h" + i, debridCacheStatus: { state: "CACHED" } }));`
};
registerHooks({
  resolve(spec, ctx, next) {
    const base = spec.split("/").pop();
    if (ctx.parentURL?.includes("smartPlayDetail.js") && stubs[base])
      return { url: stub(stubs[base]), shortCircuit: true };
    return next(spec, ctx);
  }
});
globalThis.__probes = 0;
globalThis.__checks = 0;
let id = "";
globalThis.document = {
  addEventListener() {},
  querySelectorAll: () => [{ dataset: { smartPlay: id }, getClientRects: () => [1] }]
};
const { smartPlayMarkup, isPlayGated } = await import("./smartPlayDetail.js");

test("abrir a página do filme procura e confere o cache, sem sondar o TorBox", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (let n = 0; n < 10; n++) {
    id = "tt" + n;
    smartPlayMarkup({ id, isSeries: false });
    assert.equal(isPlayGated(id), false);
    t.mock.timers.tick(700);
    for (let i = 0; i < 40; i++) await Promise.resolve();
  }
  assert.equal(globalThis.__checks, 10);
  assert.equal(globalThis.__probes, 0);
});

import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";

const stub = (code) => "data:text/javascript," + encodeURIComponent(code);
const M = "streamScreenMethods-05-maybe-auto-resume-stream.js";
const stubs = {
  "streamScreen.js": `const g = globalThis.__internals;
    export const Router = g.Router, DirectDebridResolver = g.DirectDebridResolver,
      WebOsEngineFsResolver = g.DirectDebridResolver, TizenStreamingServerResolver = g.DirectDebridResolver,
      addonRepository = g.addonRepository, PlayerSettingsStore = g.PlayerSettingsStore,
      StreamPreferencesStore = g.StreamPreferencesStore, selectAutoPlayStream = g.selectAutoPlayStream,
      isAutoPlayEffectivelyEnabled = () => true, buildStreamResumeIdentity = (s) => s.id,
      t = null, clamp = null, escapeHtml = null, streamMergeKey = (s) => s.id,
      getStreamHeadline = null, getOrderedFilterNames = null, sortStreamsByAddonOrder = null;`,
  "oneClickPlay.js": `export const playSettings = () => ({ streamAutoPlayMode: "FIRST_STREAM" });`,
  "streamLinkCacheStore.js": `export const activeStreamLinkProfile = () => "1";
    export const StreamLinkCacheStore = { getValid: () => globalThis.__cached };`,
  "streamLinkReuse.js": `export const cachedStreamLinkCandidate = (c) => c;`
};
registerHooks({
  resolve(spec, ctx, next) {
    const base = spec.split("/").pop();
    if (ctx.parentURL?.includes(M) && stubs[base])
      return { url: stub(stubs[base]), shortCircuit: true };
    // The website prefers dubbing by default (B83).
    if (ctx.parentURL?.includes("streamOrdering") && base === "environment.js")
      return {
        url: stub("export const Environment = { isBrowser: () => true };"),
        shortCircuit: true
      };
    return next(spec, ctx);
  }
});
const data = new Map();
globalThis.localStorage = {
  getItem: (k) => (data.has(k) ? data.get(k) : null),
  setItem: (k, v) => data.set(k, String(v)),
  removeItem: (k) => data.delete(k)
};
globalThis.__internals = {
  Router: { getCurrent: () => "stream" },
  DirectDebridResolver: { canResolveStream: () => true },
  addonRepository: { getCachedInstalledAddons: () => [] },
  PlayerSettingsStore: { get: () => ({ streamReuseLastLinkEnabled: true }) },
  StreamPreferencesStore: {
    getValid: () => ({ streamId: "old" }),
    getLatestForContent: () => null
  },
  selectAutoPlayStream: (streams) => streams[0]
};
const smart = await import("../../../core/streams/smartPlay.js");
const { createStreamScreenMethods05 } = await import(`./${M}`);

const s = (id, name) => ({ id, name, behaviorHints: { filename: name } });
function screen(streams) {
  const played = [];
  return {
    ...createStreamScreenMethods05(),
    played,
    params: { itemId: "tt1", continueWatchingBackHome: true },
    streamLinkCacheProfileId: "1",
    loadToken: 1,
    autoPlaySelectionReady: true,
    streams,
    getFilteredStreams() {
      return this.streams;
    },
    requestRender() {},
    playStream: (id) => played.push(id)
  };
}
function on() {
  smart.applySmartPlayLink("?teste=1");
  smart.setSmartPlayTitle({ itemType: "movie" });
  smart.chooseQuality(2160, "tt1");
}

test("link guardado de outra qualidade não é reutilizado", () => {
  on();
  globalThis.__cached = s("old", "Filme 1080p");
  assert.equal(screen([]).tryResumeCachedStreamLink(), false);
  smart.applySmartPlayLink("?teste=0");
  assert.equal(screen([]).tryResumeCachedStreamLink(), true);
});

test("fonte lembrada de outra qualidade não é reutilizada", () => {
  on();
  const view = screen([s("old", "Filme 1080p")]);
  view.maybeAutoResumeStream();
  assert.deepEqual(view.played, []);
  assert.equal(view.autoResumeUiActive, false);
  smart.applySmartPlayLink("?teste=0");
  const off = screen([s("old", "Filme 1080p")]);
  off.maybeAutoResumeStream();
  assert.deepEqual(off.played, ["old"]);
});

test("espera o 4K escolhido enquanto os add-ons respondem, até um teto", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  on();
  const view = screen([s("a", "Filme 1080p")]);
  view.maybeAutoPlayStream();
  assert.deepEqual(view.played, []);
  view.streams = [s("b", "Filme 2160p Dublado"), ...view.streams];
  view.maybeAutoPlayStream();
  assert.deepEqual(view.played, ["b"]);

  const late = screen([s("a", "Filme 1080p")]);
  late.maybeAutoPlayStream();
  t.mock.timers.tick(7000);
  assert.deepEqual(late.played, ["a"]);

  smart.applySmartPlayLink("?teste=0");
  const off = screen([s("a", "Filme 1080p")]);
  off.maybeAutoPlayStream();
  assert.deepEqual(off.played, ["a"]);
});

test("qualidade tocada em outro filme não troca a fonte de quem está sendo retomado", () => {
  on();
  smart.chooseQuality(2160, "ttOutro");
  globalThis.__cached = s("old", "Filme 1080p");
  assert.equal(screen([]).tryResumeCachedStreamLink(), true);
  const view = screen([s("old", "Filme 1080p")]);
  view.maybeAutoResumeStream();
  assert.deepEqual(view.played, ["old"]);
  smart.chooseQuality(0);
  smart.applySmartPlayLink("?teste=0");
});

for (const state of ["CHECKING", "NOT_CACHED", "UNKNOWN"]) {
  test(`4K que não pode tocar (${state}) não cancela a espera pelo 4K pronto`, (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    on();
    const off = { ...s("off", "Filme 2160p Dublado"), debridCacheStatus: { state } };
    const view = screen([s("a", "Filme 1080p Dublado"), off]);
    view.maybeAutoPlayStream();
    assert.deepEqual(view.played, []);
    view.streams = [s("b", "Filme 2160p Dublado"), ...view.streams];
    view.maybeAutoPlayStream();
    assert.deepEqual(view.played, ["b"]);
    smart.applySmartPlayLink("?teste=0");
  });

  test(`dublada que não pode tocar (${state}) não cancela a espera pelo addon PT`, (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    on();
    smart.chooseQuality(0);
    const off = { ...s("off", "Filme 1080p Dublado"), debridCacheStatus: { state } };
    const view = screen([s("en", "Movie 1080p WEB-DL"), off]);
    view.maybeAutoPlayStream();
    assert.deepEqual(view.played, []);
    view.cancelAutoPlaySelectionWait();
    smart.applySmartPlayLink("?teste=0");
  });
}

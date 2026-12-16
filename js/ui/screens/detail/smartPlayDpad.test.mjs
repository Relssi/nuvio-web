// The quality chips on the movie page are reachable with the remote's arrows.
import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";

const M = "metaDetailsScreenMethods-25-handle-movie-dpad.js";
registerHooks({
  resolve(spec, ctx, next) {
    if (ctx.parentURL?.includes(M) && spec.includes("metaDetailsScreenContext"))
      return {
        url: "data:text/javascript,export const isSeriesDetailMeta = () => false;",
        shortCircuit: true
      };
    return next(spec, ctx);
  }
});
const { createMetaDetailsScreenMethods25 } = await import(`./${M}`);

for (const withSynopsis of [true, false]) {
  test(`setas chegam nos botões de qualidade (sinopse focável: ${withSynopsis})`, () => {
    const n = (id) => ({ id });
    const actions = [n("play"), n("lista")];
    const tabs = [n("tab")];
    const chips = [n("4K"), n("1080p"), n("720p")];
    const synopsis = withSynopsis ? n("sinopse") : null;
    let focused = actions[0];
    const screen = {
      ...createMetaDetailsScreenMethods25(),
      meta: {},
      container: {
        querySelector: (q) => (q.startsWith(".focusable") ? focused : synopsis),
        querySelectorAll: () => chips
      },
      getDetailFocusLists: () => ({
        actions,
        insightTabs: tabs,
        castCards: [],
        moreLikeCards: [],
        commentModes: [],
        commentCards: [],
        companyTracks: [],
        companyCards: []
      }),
      getRememberedRailIndex: () => 0,
      getActivePreviewRailKey: () => "",
      getActiveInsightTabIndex: () => 0,
      focusInList(list, i) {
        focused = list[Math.max(0, Math.min(i, list.length - 1))];
        return true;
      }
    };
    const press = (keyCode) => {
      screen.handleMovieDpad({ keyCode, preventDefault() {} });
      return focused.id;
    };
    assert.equal(press(40), "4K");
    assert.equal(press(39), "1080p");
    assert.equal(press(39), "720p");
    assert.equal(press(37), "1080p");
    assert.equal(press(38), "play");
    assert.equal(press(40), "4K");
    assert.equal(press(40), withSynopsis ? "sinopse" : "tab");
    if (withSynopsis) assert.equal(press(40), "tab");
    assert.equal(press(38), withSynopsis ? "sinopse" : "4K");
  });
}

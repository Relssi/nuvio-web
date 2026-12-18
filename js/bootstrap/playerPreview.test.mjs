import test from "node:test";
import assert from "node:assert/strict";
import { openPlayerPreview } from "./playerPreview.js";

test("preview waits for profile addons before refreshing the playing movie", async () => {
  let ready;
  const pull = new Promise((resolve) => {
    ready = resolve;
  });
  const calls = [];
  const screen = {
    playerMountToken: 1,
    openSourcesPanel(options) {
      assert.deepEqual(options, { skipReload: true });
    },
    renderSourcesPanel() {},
    reloadSources(options) {
      calls.push(options);
      this.streamCandidates.push({ addonName: "A" }, { addonName: "A" }, { addonName: "B" });
    },
    showAspectToast(message) {
      calls.push(message);
    }
  };
  let route = "home";
  const router = {
    getCurrent: () => route,
    getCurrentScreen: () => screen,
    navigate(name, params) {
      route = name;
      screen.params = params;
      screen.streamCandidates = params.streamCandidates;
    }
  };
  const library = { pull: () => pull, getLastPullStatus: () => ({ state: "ok", count: 5 }) };
  const pending = openPlayerPreview(router, library);
  await Promise.resolve();
  assert.equal(route, "player");
  assert.equal(screen.params.playerPreview, true);
  assert.equal(screen.params.videoId, "tt1254207");
  assert.equal(screen.params.itemType, "movie");
  assert.deepEqual(calls, []);
  ready();
  await pending;
  assert.deepEqual(calls[0], { forceRefresh: true });
  assert.match(calls[1], /5.*2 com fontes/);
  assert.match(screen.previewAddonStatus, /5.*2 com fontes/);
  assert.equal(screen.params.streamUrl, screen.streamCandidates[0].url);
});

test("preview leaves login and profile selection alone", async () => {
  await openPlayerPreview({ getCurrent: () => "profileSelection" }, {});
});

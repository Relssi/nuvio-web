import assert from "node:assert/strict";
import test from "node:test";
import { sameEpisodeProvider, loadEpisodeProviderStreams } from "./episodeProvider.js";

const storage = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key)
  }
});

const { createPlayerScreenMethods66 } =
  await import("./playerScreenMethods-66-get-filtered-episode-panel-streams.js");
const { createPlayerScreenMethods67 } =
  await import("./playerScreenMethods-67-render-episode-streams-view.js");
const { createPlayerScreenMethods26 } =
  await import("./playerScreenMethods-26-copy-subtitle-cue-presentation.js");
const { createPlayerScreenMethods28 } =
  await import("./playerScreenMethods-28-unbind-video-events.js");
const { createPlayerScreenMethods65 } =
  await import("./playerScreenMethods-65-render-parental-guide-overlay.js");
const { createPlayerScreenMethods68 } = await import("./playerScreenMethods-68-load-subtitles.js");
const { PlayerController, Router } = await import("./playerScreenContext.js");

test("season menu navigates and selects the matching episode without changing playback", () => {
  const screen = {
    ...createPlayerScreenMethods65(),
    ...createPlayerScreenMethods66(),
    episodePanelVisible: true,
    episodePanelMode: "episodes",
    episodePanelSeason: 1,
    episodePanelIndex: 0,
    episodes: [
      { season: 1, episode: 1 },
      { season: 2, episode: 1 }
    ],
    params: { season: 1, episode: 1 },
    renderEpisodePanel() {}
  };
  screen.toggleEpisodeSeasonMenu();
  assert.equal(screen.episodeSeasonMenuOpen, true);
  screen.handleEpisodePanelKey({ keyCode: 40 });
  screen.handleEpisodePanelKey({ keyCode: 13 });
  assert.equal(screen.episodeSeasonMenuOpen, false);
  assert.equal(screen.episodePanelSeason, 2);
  assert.equal(screen.episodePanelIndex, 1);
  assert.equal(screen.episodePanelFocusZone, "episodes");
  assert.equal(screen.params.season, 1);
});

test("previous control selects the prior episode with the current provider or restarts the first", () => {
  const calls = [];
  const screen = {
    ...createPlayerScreenMethods68(),
    episodes: [
      { season: 1, episode: 1 },
      { season: 1, episode: 2 }
    ],
    isEpisodePanelCurrentEpisode: (episode) => episode.episode === 2,
    playEpisodeFromPanel: (...args) => calls.push(args),
    userSeekTo: (seconds) => calls.push(seconds)
  };
  screen.performControlAction("playPreviousEpisode");
  assert.deepEqual(calls, [[null, { episodeIndex: 0, fromControl: true }]]);
  screen.isEpisodePanelCurrentEpisode = (episode) => episode.episode === 1;
  screen.performControlAction("playPreviousEpisode");
  assert.equal(calls[1], 0);
});

test("episode control is available for series and never for movies", () => {
  const screen = {
    ...createPlayerScreenMethods28(),
    params: { itemType: "series" },
    getPlaybackControlPaused: () => false,
    getPlayerUiState: () => ({ episodesAll: [{ id: "s1e1" }] }),
    resolveNextEpisodeInfo: () => null,
    hasSubtitleTracksAvailable: () => false,
    hasAudioTracksAvailable: () => false
  };
  const hasEpisodes = () =>
    screen.getControlDefinitions().some((control) => control.action === "episodes");
  const actions = screen.getControlDefinitions().map((control) => control.action);
  assert.ok(actions.includes("source"));
  assert.ok(!actions.includes("streamList"));
  assert.equal(hasEpisodes(), true);
  screen.params.itemType = "movie";
  assert.equal(hasEpisodes(), false);
  screen.params.itemType = "tv";
  assert.equal(hasEpisodes(), true);
  screen.getPlayerUiState = () => ({ episodesAll: [] });
  assert.equal(hasEpisodes(), false);
});

test("episode rail leaves player controls visible while other modals still block them", () => {
  const classes = () => {
    const values = new Set();
    return {
      contains: (name) => values.has(name),
      toggle: (name, enabled) => (enabled ? values.add(name) : values.delete(name))
    };
  };
  const modalBackdrop = { classList: classes() };
  const controlsOverlay = { classList: classes() };
  const screen = {
    ...createPlayerScreenMethods26(),
    uiRefs: { modalBackdrop, controlsOverlay },
    episodePanelVisible: true,
    episodePanelMode: "episodes"
  };
  screen.updateModalBackdrop();
  assert.equal(modalBackdrop.classList.contains("hidden"), false);
  assert.equal(controlsOverlay.classList.contains("modal-blocked"), false);
  screen.audioDialogVisible = true;
  screen.updateModalBackdrop();
  assert.equal(controlsOverlay.classList.contains("modal-blocked"), true);
  screen.audioDialogVisible = false;
  screen.episodePanelMode = "streams";
  screen.updateModalBackdrop();
  assert.equal(controlsOverlay.classList.contains("modal-blocked"), true);
});

test("provider matching preserves stable IDs and falls back to the addon label", () => {
  assert.ok(
    sameEpisodeProvider(
      { addonId: "fenix", addonName: "FenixFlix" },
      { addonId: "fenix", addonName: "Fenix" }
    )
  );
  assert.equal(
    sameEpisodeProvider(
      { addonId: "fenix", addonName: "Host" },
      { addonId: "other", addonName: "Host" }
    ),
    false
  );
  assert.ok(sameEpisodeProvider({ addonName: "FenixFlix" }, { addonName: "fenixflix" }));
  assert.equal(
    sameEpisodeProvider(
      { sourceProviderId: "common", addonName: "FenixFlix" },
      { sourceProviderId: "common", addonName: "Meteor" }
    ),
    false
  );
  assert.equal(sameEpisodeProvider({ addonName: "FenixFlix" }, { addonName: "Meteor" }), false);
});

test("horizontal episode selection walks within the season and selects on release without opening hoster options", () => {
  const moves = [];
  const screen = {
    ...createPlayerScreenMethods66(),
    episodePanelVisible: true,
    episodePanelMode: "episodes",
    episodePanelFocusZone: "episodes",
    getEpisodePanelSeasons: () => [1, 2],
    moveEpisodePanel: (delta) => moves.push(delta),
    renderEpisodePanel() {}
  };
  screen.handleEpisodePanelKey({ keyCode: 39 });
  screen.handleEpisodePanelKey({ keyCode: 37 });
  assert.deepEqual(moves, [1, -1]);
  screen.handleEpisodePanelKey({ keyCode: 13 });
  assert.equal(screen.episodePanelPendingSelect, true);
  screen.handleEpisodePanelKey({ keyCode: 38 });
  assert.equal(screen.episodePanelFocusZone, "seasons");
});

test("episode picker plays directly with the previous addon and never offers another when it has no streams", async () => {
  const current = { addonId: "fenix", addonName: "FenixFlix", id: "previous" };
  const same = {
    addonId: "fenix",
    addonName: "FenixFlix",
    id: "next-fenix",
    url: "https://example.test/next"
  };
  const other = {
    addonId: "meteor",
    addonName: "Meteor",
    id: "next-meteor",
    url: "https://example.test/other"
  };
  let result = [other, same];
  let navigation = null;
  const messages = [];
  const originalNavigate = Router.navigate;
  const originalFlush = PlayerController.flushCurrentProgress;
  const originalPush = PlayerController.pushProgressIfDue;
  try {
    Router.navigate = async (route, params) => {
      navigation = { route, params };
    };
    PlayerController.flushCurrentProgress = async () => {};
    PlayerController.pushProgressIfDue = async () => {};
    const screen = {
      ...createPlayerScreenMethods67(),
      params: { itemType: "series", videoId: "s1e1", season: 1, episode: 1 },
      episodes: [
        { id: "s1e1", season: 1, episode: 1 },
        { id: "s1e2", season: 1, episode: 2 }
      ],
      episodePanelIndex: 1,
      episodePanelMode: "episodes",
      episodePanelVisible: true,
      playerMountToken: 1,
      isEpisodePanelCurrentEpisode: (episode) => episode.id === "s1e1",
      getCurrentStreamCandidate: () => current,
      getPlaybackSourceContext: (stream) => stream,
      getPlayableStreamsForVideo: async () => result,
      selectNextEpisodeStreamByAutoPlayPolicy: async (candidates) => candidates[0],
      getNextEpisodeInSequence: () => null,
      releaseCurrentEngineFsStreamBestEffort() {},
      buildDetailRouteParamsFromPlayer: () => ({}),
      setEpisodeAutoPlaySearching() {},
      showAspectToast: (message) => messages.push(message),
      openEpisodeStreamsView: () => assert.fail("episode picker must not open a hoster chooser")
    };
    await screen.playEpisodeFromPanel();
    assert.equal(navigation.route, "player");
    assert.equal(navigation.params.preferredStreamId, "next-fenix");
    assert.deepEqual(navigation.params.streamCandidates, [same]);
    assert.equal(navigation.params.autoPlayNav, true);
    navigation = null;
    result = [other];
    await screen.playEpisodeFromPanel();
    assert.equal(navigation, null);
    assert.match(messages.at(-1), /FenixFlix/);
  } finally {
    Router.navigate = originalNavigate;
    PlayerController.flushCurrentProgress = originalFlush;
    PlayerController.pushProgressIfDue = originalPush;
  }
});

test("next episode ignores other hosters even when they answer before the current provider", async () => {
  const { createPlayerScreenMethods23 } =
    await import("./playerScreenMethods-23-maybe-autoplay-next-episode.js");
  const { addonRepository } = await import("./playerScreenContext.js");
  const original = addonRepository.getInstalledAddons;
  addonRepository.getInstalledAddons = async () => [];
  try {
    const different = { addonName: "Meteor", id: "other" };
    const matching = { addonName: "FenixFlix", id: "same" };
    const screen = {
      ...createPlayerScreenMethods23(),
      getPlaybackSourceContext: (stream) => stream,
      getCurrentStreamBingeGroup: () => "",
      selectNextEpisodeStreamByAutoPlayPolicy: async (items) => items[0] || null,
      async getPlayableStreamsForVideo(_id, _type, { onChunk }) {
        onChunk([different]);
        await Promise.resolve();
        onChunk([different, matching]);
        return [different, matching];
      }
    };
    const result = await screen.resolveNextEpisodeStreamByAutoPlayPolicy(
      { videoId: "s1e2", season: 1, episode: 2 },
      "series",
      { streamAutoPlayMode: "FIRST_STREAM" },
      { addonName: "FenixFlix" }
    );
    assert.equal(result.selectedStream, matching);
    assert.deepEqual(result.streamItems, [matching]);
  } finally {
    addonRepository.getInstalledAddons = original;
  }
});

test("manual selection starts on the first ready response from the current host", async () => {
  const same = { addonName: "FenixFlix", id: "same" };
  const other = { addonName: "Meteor", id: "other" };
  let finish;
  const screen = {
    getPlaybackSourceContext: (stream) => stream,
    getPlayableStreamsForVideo(_id, _type, { onChunk }) {
      onChunk([other]);
      onChunk([other, same]);
      return new Promise((resolve) => {
        finish = resolve;
      });
    }
  };
  try {
    const result = await loadEpisodeProviderStreams(screen, { id: "ep2" }, "series", {
      addonName: "FenixFlix"
    });
    assert.deepEqual(result, [same]);
  } finally {
    finish([other, same]);
  }
});

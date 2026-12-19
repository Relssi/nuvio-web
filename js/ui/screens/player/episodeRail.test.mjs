import assert from "node:assert/strict";
import test from "node:test";
import { sameEpisodeProvider, loadEpisodeProviderStreams } from "./episodeProvider.js";
import { episodePanelKey, playerNavigationKeyCode } from "./episodePanelKeys.js";
import { animateEpisodeSeasonChange } from "./episodeSeasonMotion.js";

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

test("keyboard and TV remote keys share navigation actions", () => {
  for (const [event, expected] of [
    [{ key: "ArrowLeft" }, "left"],
    [{ key: "Down" }, "down"],
    [{ keyName: "Return" }, "select"],
    [{ keyCode: 21 }, "left"],
    [{ keyCode: 20 }, "down"],
    [{ keyCode: 23 }, "select"],
    [{ which: 66 }, "select"],
    [{ key: "constructor" }, null]
  ])
    assert.equal(episodePanelKey(event), expected);
  assert.equal(playerNavigationKeyCode({ key: "ArrowRight", keyCode: 0 }), 39);
  assert.equal(playerNavigationKeyCode({ keyName: "Return" }), 13);
  assert.equal(playerNavigationKeyCode({ keyCode: 415 }), 415);
});

test("remote can reach every episode header action and return to the rail", () => {
  const screen = {
    ...createPlayerScreenMethods65(),
    ...createPlayerScreenMethods66(),
    episodePanelVisible: true,
    episodePanelMode: "episodes",
    episodePanelFocusZone: "episodes",
    episodePanelSeason: 1,
    episodePanelIndex: 1,
    episodes: [
      { season: 1, episode: 1 },
      { season: 1, episode: 2 },
      { season: 1, episode: 3 },
      { season: 2, episode: 1 }
    ],
    params: { season: 1, episode: 2 },
    renderEpisodePanel() {},
    hideEpisodePanel() {
      this.episodePanelVisible = false;
    }
  };
  const key = (event) => screen.handleEpisodePanelKey(event);
  key({ key: "ArrowUp" });
  assert.equal(screen.episodePanelFocusZone, "seasons");
  key({ keyCode: 22 });
  assert.equal(screen.episodePanelFocusZone, "previous");
  key({ keyCode: 22 });
  assert.equal(screen.episodePanelFocusZone, "next");
  key({ keyCode: 22 });
  assert.equal(screen.episodePanelFocusZone, "close");
  key({ keyCode: 20 });
  assert.equal(screen.episodePanelFocusZone, "episodes");
  key({ keyCode: 21 });
  assert.equal(screen.episodePanelIndex, 0);
  key({ keyCode: 19 });
  key({ keyName: "Return" });
  assert.equal(screen.episodeSeasonMenuOpen, true);
  key({ keyCode: 20 });
  assert.equal(screen.episodePanelSeason, 1);
  key({ keyCode: 23 });
  assert.equal(screen.episodePanelSeason, 2);
  assert.equal(screen.episodePanelIndex, 3);
  assert.equal(screen.episodePanelFocusZone, "seasons");
  assert.equal(screen.params.season, 1);
  key({ keyCode: 20 });
  key({ keyCode: 19 });
  key({ keyCode: 22 });
  assert.equal(screen.episodePanelFocusZone, "close");
  key({ keyCode: 23 });
  assert.equal(screen.episodePanelVisible, false);
});

test("down from the episode rail closes it and restores focus to the episode control", () => {
  const calls = [];
  const screen = {
    ...createPlayerScreenMethods65(),
    ...createPlayerScreenMethods66(),
    episodePanelVisible: true,
    episodePanelMode: "episodes",
    episodePanelFocusZone: "episodes",
    episodePanelSeason: 1,
    episodePanelIndex: 0,
    episodes: [
      { season: 1, episode: 1 },
      { season: 2, episode: 1 }
    ],
    hideEpisodePanel() {
      this.episodePanelVisible = false;
    },
    getControlDefinitions: () => [{ action: "playPause" }, { action: "episodes" }],
    syncControlFocusDom: () => calls.push("focus")
  };
  screen.handleEpisodePanelKey({ key: "ArrowDown" });
  assert.equal(screen.episodePanelVisible, false);
  assert.equal(screen.controlFocusZone, "buttons");
  assert.equal(screen.controlFocusIndex, 1);
  assert.equal(screen.episodePanelExitDownHeld, true);
  assert.deepEqual(calls, ["focus"]);
});

test("down leaves the season menu at its end without changing the season", () => {
  const screen = {
    ...createPlayerScreenMethods65(),
    ...createPlayerScreenMethods66(),
    episodePanelVisible: true,
    episodePanelMode: "episodes",
    episodeSeasonMenuOpen: true,
    episodeSeasonMenuIndex: 1,
    episodePanelSeason: 1,
    episodes: [{ season: 1 }, { season: 2 }],
    renderEpisodePanel() {}
  };
  screen.handleEpisodePanelKey({ keyCode: 40 });
  assert.equal(screen.episodeSeasonMenuOpen, false);
  assert.equal(screen.episodePanelFocusZone, "episodes");
  assert.equal(screen.episodePanelSeason, 1);
});

test("episode select activates on release and ignores repeated select", async () => {
  const { createPlayerScreenMethods72 } = await import("./playerScreenMethods-72-on-key-up.js");
  const calls = [];
  const screen = {
    ...createPlayerScreenMethods66(),
    ...createPlayerScreenMethods72(),
    episodePanelVisible: true,
    episodePanelMode: "episodes",
    episodePanelFocusZone: "episodes",
    getEpisodePanelEntries: () => [{ index: 0 }],
    getEpisodePanelSeasons: () => [],
    scheduleEpisodePanelLongPress: () => calls.push("timer"),
    clearEpisodePanelLongPressTimer: () => calls.push("clear"),
    playEpisodeFromPanel: () => calls.push("play")
  };
  screen.handleEpisodePanelKey({ key: "Enter" });
  screen.handleEpisodePanelKey({ key: "Enter", repeat: true });
  screen.onKeyUp({ keyCode: 23 });
  assert.deepEqual(calls, ["timer", "clear", "play"]);
  screen.onKeyUp({ keyCode: 39 });
  assert.deepEqual(calls, ["timer", "clear", "play"]);
});

test("season motion follows direction, limits stagger and respects reduced motion", () => {
  const calls = [];
  const element = () => ({
    animate(frames, options) {
      calls.push({ frames, options });
      return {
        cancel() {
          calls.push("cancel");
        }
      };
    }
  });
  const label = element();
  const cards = Array.from({ length: 15 }, element);
  const panel = { querySelector: () => label, querySelectorAll: () => cards };
  animateEpisodeSeasonChange(panel, -1, true);
  assert.equal(calls.length, 0);
  animateEpisodeSeasonChange(panel, -1);
  assert.equal(calls.length, 13);
  assert.equal(calls[1].frames[0].transform, "translateX(-14px)");
  animateEpisodeSeasonChange(panel, 1);
  assert.equal(calls.filter((entry) => entry === "cancel").length, 13);
});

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
  assert.equal(screen.episodePanelFocusZone, "seasons");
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

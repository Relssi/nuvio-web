// Regressoes dos controles do player e da navegacao entre episodios.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const load = async (f, n) =>
  (await import(`./playerScreenMethods-${f}.js`))[`createPlayerScreenMethods${n}`]();
const m21 = await load("21-resolve-next-episode-info", "21");
const m22 = await load("22-should-show-next-episode-card", "22");
const m24 = await load("24-open-next-episode-stream-picker", "24");
const m28 = await load("28-unbind-video-events", "28");
const m32 = await load("32-update-ui-tick", "32");
const m60 = await load("60-get-audio-entries", "60");
const m69 = await load("69-sync-pointer-focus", "69");
const m71 = await load("71-on-key-down", "71");
const m72 = await load("72-on-key-up", "72");
const m76 = await load("76-chapters-panel", "76");
const { episodeResumeParams } = await import("./episodeResume.js");
const { exitBrowserFullscreen } = await import("./browserFullscreen.js");
const { PlayerController } = await import("../../../core/player/playerController.js");
const { Router } = await import("../../navigation/router.js");
const { CastManager } = await import("../../../core/cast/castManager.js");
const { Environment } = await import("../../../platform/environment.js");
const no = () => {};
const ev = (keyCode) => ({
  keyCode,
  preventDefault: no,
  stopPropagation: no,
  stopImmediatePropagation: no
});
const keys = () => ({
  isStartupErrorVisible: () => false,
  isPostPlayVisible: () => false,
  isPostPlayLoading: () => false,
  isExternalFrameMode: () => false,
  isLivePlayback: () => false,
  resolveMediaAction: () => null,
  schedulePauseOverlay: no,
  resetControlsAutoHide: no,
  renderControlButtons: no
});

test("S com Episodios aberto fecha o painel antes de abrir Legendas", async () => {
  const s = {
    ...m71,
    ...keys(),
    episodePanelVisible: true,
    handleEpisodePanelKey: () => false,
    handleEpisodePanelKeyDown: () => false,
    hideEpisodePanel() {
      this.episodePanelVisible = false;
    },
    openSubtitleDialog() {
      this.subtitleDialogVisible = true;
    },
    getEpisodePanelSeasons: () => [1],
    getEpisodePanelEntries: () => [],
    isDialogOpen: () => true
  };
  await s.onKeyDown(ev(83));
  assert.equal(s.subtitleDialogVisible, true);
  assert.equal(s.episodePanelVisible, false);
});

test("Audio fecha o painel de Episodios", () => {
  let hidden = false;
  const s = {
    ...m60,
    episodePanelVisible: true,
    hideEpisodePanel: () => (hidden = true),
    cancelSeekPreview: no,
    syncTrackState: no,
    applyAudioAmplification: no,
    getAudioEntries: () => [{}],
    setControlsVisible: no,
    renderSubtitleDialog: no,
    renderAudioDialog: no,
    renderSpeedDialog: no,
    renderSourcesPanel: no,
    updateModalBackdrop: no
  };
  s.openAudioDialog();
  assert.equal(hidden, true);
});

test("navegador usa somente a engrenagem para selecionar o audio", async (t) => {
  const originalIsBrowser = Environment.isBrowser;
  t.after(() => {
    Environment.isBrowser = originalIsBrowser;
  });
  const controls = {
    ...m28,
    getPlaybackControlPaused: () => false,
    getPlayerUiState: () => ({}),
    resolveNextEpisodeInfo: () => null,
    hasSubtitleTracksAvailable: () => false,
    hasAudioTracksAvailable: () => true
  };
  Environment.isBrowser = () => false;
  assert.ok(controls.getControlDefinitions().some((control) => control.action === "audioTrack"));
  Environment.isBrowser = () => true;
  const actions = controls.getControlDefinitions().map((control) => control.action);
  assert.ok(actions.includes("source"));
  assert.ok(!actions.includes("audioTrack"));
  const screen = {
    ...m71,
    ...keys(),
    handleSourcesPanelKey: async () => false,
    openSourcesPanel() {
      this.sourcesPanelVisible = true;
    },
    closeSourcesPanel() {
      this.sourcesPanelVisible = false;
    },
    openAudioDialog: () => assert.fail("não deve abrir o menu de áudio duplicado")
  };
  await screen.onKeyDown(ev(84));
  assert.equal(screen.sourcesPanelVisible, true);
  await screen.onKeyDown(ev(84));
  assert.equal(screen.sourcesPanelVisible, false);
});

test("'ainda esta ai?': clique na imagem nao da play; play externo vale como continuar", () => {
  let toggled = 0;
  let continued = 0;
  const s = {
    ...m69,
    ...keys(),
    stillWatchingPromptVisible: true,
    isDialogOpen: () => false,
    togglePause: () => toggled++
  };
  assert.equal(s.onPointerSurfaceActivate({ closest: () => null }), true);
  assert.equal(toggled, 0);
  const t = {
    ...m32,
    ...keys(),
    stillWatchingPromptVisible: true,
    onStillWatchingContinue: () => continued++
  };
  t.togglePause();
  assert.equal(continued, 1);
});

test("barra e capitulos respeitam a trava da party e publicam o salto", () => {
  const calls = [];
  let allow = false;
  const s = {
    ...m69,
    ...m76,
    ...keys(),
    isSeekBarAvailable: () => true,
    getPlaybackDurationSeconds: () => 1000,
    closeChaptersPanel: no,
    seekPlaybackSeconds: (x) => calls.push(`seek:${x}`),
    partyUserSeekTarget: (ms) => (allow ? ms : null),
    publishPartyPlayback: ({ positionMs }) => calls.push(`pub:${positionMs}`),
    playerChapters: [{ startMs: 0 }, { startMs: 90000 }],
    chaptersFocusIndex: 1,
    getPlaybackCurrentSeconds: () => 10
  };
  s.seekProgressToRatio(0.5);
  s.activateChaptersFocus();
  s.skipPlayerChapter(true);
  assert.deepEqual(calls, []);
  allow = true;
  s.seekProgressToRatio(0.5);
  s.activateChaptersFocus();
  s.skipPlayerChapter(true);
  assert.deepEqual(calls, [
    "seek:500",
    "pub:500000",
    "seek:90",
    "pub:90000",
    "seek:90",
    "pub:90000"
  ]);
});

test("segurar a seta, mexer o mouse e soltar aplica o salto", () => {
  const seeks = [];
  const s = {
    ...m32,
    ...m72,
    ...keys(),
    controlsVisible: false,
    controlFocusZone: "buttons",
    isDialogOpen: () => false,
    isSeekBarAvailable: () => true,
    getPlaybackCurrentSeconds: () => 100,
    getPlaybackDurationSeconds: () => 1000,
    renderSeekOverlay: no,
    suppressControlsForHiddenSeek: no,
    seekPlaybackSeconds: (x) => seeks.push(x)
  };
  PlayerController.video = {};
  s.beginSeekPreview(1, false, true);
  s.controlsVisible = true;
  s.onKeyUp(ev(39));
  clearTimeout(s.seekOverlayTimer);
  assert.equal(seeks.length, 1);
  assert.equal(s.seekPreviewSeconds, null);
  assert.equal(s.seekPreviewAwaitingRelease, false);
});

async function tvCast(screen, payload) {
  const h = {};
  globalThis.EventSource = class {
    addEventListener(n, f) {
      h[n] = f;
    }
    close() {}
  };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: true, code: "ABCD" }) });
  globalThis.document = {
    getElementById: () => ({ paused: false, addEventListener: no, removeEventListener: no })
  };
  CastManager.init({
    Router: { getCurrent: () => "player", getCurrentScreen: () => screen },
    getAccountId: async () => "x"
  });
  await CastManager.startTvMode();
  h.cast({ data: JSON.stringify({ type: "cmd", payload }) });
  await CastManager.disconnect();
  delete globalThis.document;
}

test("salto pelo celular passa por userSeekTo", async () => {
  const calls = [];
  await tvCast(
    {
      togglePause: no,
      getPlaybackControlPaused: () => false,
      getPlaybackCurrentSeconds: () => 100,
      getPlaybackDurationSeconds: () => 1000,
      seekPlaybackSeconds: () => calls.push("direto"),
      userSeekTo: (s) => calls.push(s)
    },
    { cmd: "seekDelta", value: 30 }
  );
  assert.deepEqual(calls, [130]);
});

test("'episodio anterior' nao altera o proximo episodio", async () => {
  let options = null;
  const screen = {
    episodes: [1, 2, 3].map((e) => ({ id: `e${e}`, season: 1, episode: e })),
    params: { nextEpisodeVideoId: "e3" },
    resolveCurrentEpisodeEntry() {
      return this.episodes[1];
    },
    playNextEpisode: async (o) => ((options = o), false)
  };
  await tvCast(screen, { cmd: "prevEpisode" });
  assert.equal(options.targetVideoId, "e1");
  assert.equal(screen.params.nextEpisodeVideoId, "e3");

  const s = {
    ...m21,
    ...m24,
    hasEpisodeAired: () => true,
    episodes: screen.episodes,
    params: { itemType: "series", itemId: "tt1", videoId: "e2", season: 1, episode: 2 }
  };
  assert.equal(s.resolveEpisodeLaunchTarget("e1").videoId, "e1");
  assert.equal(s.resolveNextEpisodeInfo().videoId, "e3");
});

test("troca de episodio leva o ponto onde a pessoa parou", async () => {
  const repo = {
    getResumeByContentId: async (id, target) => {
      assert.deepEqual([id, target], ["tt1", { videoId: "e5", season: 1, episode: 5 }]);
      return { positionMs: 1800000, durationMs: 3000000 };
    }
  };
  assert.deepEqual(
    await episodeResumeParams("tt1", { videoId: "e5", season: 1, episode: 5 }, repo),
    {
      resumePositionMs: 1800000,
      resumeProgressPercent: null,
      resumeDurationMs: 3000000
    }
  );
  for (const f of ["24-open-next-episode-stream-picker", "67-render-episode-streams-view"]) {
    const src = readFileSync(new URL(`./playerScreenMethods-${f}.js`, import.meta.url), "utf8");
    assert.match(src, /\.\.\.resumeParams,/);
  }
});

for (const [label, state] of [
  ["pausado", { paused: true }],
  ["com painel aberto", { panel: true }]
]) {
  test(`contagem do proximo episodio espera ${label}`, async (t) => {
    const realTimeout = globalThis.setTimeout;
    const realCurrent = Router.getCurrent;
    let waits = 0;
    let renders = 0;
    const s = {
      ...m22,
      nextEpisodeLaunching: true,
      nextEpisodeLaunchToken: 1,
      isDialogOpen() {
        return Boolean(this.panel);
      },
      renderNextEpisodeCard() {
        if (++renders === 2) Object.assign(this, state);
      }
    };
    Router.getCurrent = () => "player";
    globalThis.setTimeout = (fn) => {
      if (++waits === 40) {
        assert.equal(renders, 2);
        Object.assign(s, { paused: false, panel: false });
      }
      return setImmediate(fn);
    };
    t.after(() => {
      globalThis.setTimeout = realTimeout;
      Router.getCurrent = realCurrent;
    });
    assert.equal(await s.runNextEpisodeCountdown(1, {}), true);
    assert.ok(waits > 40);
  });
}

test("Enter no cartao durante a contagem adianta", async () => {
  globalThis.document = { activeElement: null };
  const s = {
    ...m71,
    ...keys(),
    controlsVisible: false,
    controlFocusZone: "nextEpisode",
    nextEpisodeSkipCountdown: false,
    isDialogOpen: () => false,
    isSkipIntroButtonFocusable: () => false,
    isNextEpisodeCardFocusable: () => true,
    playNextEpisode: async () => false
  };
  await s.onKeyDown(ev(13));
  delete globalThis.document;
  assert.equal(s.nextEpisodeSkipCountdown, true);
});

test("sair pelo cartao dos creditos salva o episodio como concluido", async (t) => {
  const calls = [];
  const saved = {
    flushProgress: PlayerController.flushProgress,
    flushCurrentProgress: PlayerController.flushCurrentProgress,
    createProgressContext: PlayerController.createProgressContext
  };
  t.after(() => Object.assign(PlayerController, saved));
  Object.assign(PlayerController, {
    flushProgress: async (p, d) => calls.push([p, d]),
    flushCurrentProgress: async () => calls.push("atual"),
    createProgressContext: () => ({})
  });
  let reached = true;
  const s = {
    ...m24,
    getPlaybackDurationSeconds: () => 3000,
    getPlaybackCurrentSeconds: () => 2620,
    getNextEpisodeCardThresholdReached: () => reached
  };
  await s.flushBeforeNextEpisode();
  reached = false;
  await s.flushBeforeNextEpisode();
  assert.deepEqual(calls, [[3000000, 3000000], "atual"]);
});

function progress() {
  const saved = [];
  const internals = {
    watchProgressRepository: { saveProgress: async (e) => saved.push(e.positionMs) },
    watchedItemsRepository: { mark: async () => {} },
    watchedSeriesReconciliationService: { isSeriesType: () => false },
    isShortPlaceholderDuration: () => false,
    WATCH_PROGRESS_UNKNOWN_DURATION_PERCENT: 1,
    MIN_PROGRESS_SYNC_DURATION_MS: 10000
  };
  const src = readFileSync(
    new URL("../../../core/player/playerControllerMethods-20-flush-progress.js", import.meta.url),
    "utf8"
  )
    .replace(/^import .*$/gm, "")
    .replace(/^export /gm, "");
  const c = vm.runInNewContext(`${src}\ncreatePlayerControllerMethods20()`, { internals });
  Object.assign(c, {
    recordProgressSnapshot: no,
    buildProgressSnapshotKey: () => "k",
    pushProgressIfDue: async () => true
  });
  return {
    c,
    saved,
    ctx: { itemId: "tt1", itemType: "series", progressSession: { completedKeys: new Set() } }
  };
}

test("conclusao por arrastar a barra se desfaz ao voltar para o meio", async () => {
  const { c, saved, ctx } = progress();
  c.lastProgressSeekAt = Date.now();
  await c.flushProgress(2850000, 3000000, false, ctx);
  await c.flushProgress(360000, 3000000, false, ctx);
  assert.deepEqual(saved, [3000000, 360000]);
});

test("conclusao assistindo continua valendo ao voltar", async () => {
  const { c, saved, ctx } = progress();
  await c.flushProgress(2850000, 3000000, false, ctx);
  await c.flushProgress(360000, 3000000, false, ctx);
  assert.deepEqual(saved, [3000000]);
});

test("historico: player -> player com replace mantem a rota de baixo", async () => {
  const realWindow = globalThis.window;
  let state = { route: "player", previousRoute: "stream" };
  globalThis.window = {
    history: {
      get state() {
        return state;
      },
      pushState(s) {
        state = s;
      },
      replaceState(s) {
        state = s;
      }
    }
  };
  const saved = { ...Router };
  try {
    Object.assign(Router, {
      routes: { ...Router.routes, player: { async mount() {}, cleanup() {} } },
      current: "player",
      currentParams: {},
      historyInitialized: true,
      captureCurrentRouteState: no,
      persistWebOsResumeRoute: no,
      resolveNavigationContext: () => ({})
    });
    await Router.navigate("player", { episode: 2 }, { replaceHistory: true });
    assert.equal(state.previousRoute, "stream");
  } finally {
    Object.assign(Router, saved);
    globalThis.window = realWindow;
  }
});

test("sair do player devolve a tela cheia", () => {
  let exited = 0;
  globalThis.document = { fullscreenElement: {}, exitFullscreen: () => void exited++ };
  exitBrowserFullscreen();
  globalThis.document.fullscreenElement = null;
  exitBrowserFullscreen();
  delete globalThis.document;
  assert.equal(exited, 1);
});

test("Chrome na TV mostra o botão de tela cheia", (t) => {
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const oldDocument = globalThis.document;
  const originalIsBrowser = Environment.isBrowser;
  t.after(() => {
    if (oldNavigator) Object.defineProperty(globalThis, "navigator", oldNavigator);
    else delete globalThis.navigator;
    globalThis.document = oldDocument;
    Environment.isBrowser = originalIsBrowser;
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent: "Mozilla/5.0 Android TV Chrome/120" }
  });
  globalThis.document = { documentElement: { dataset: { layout: "tv" } } };
  Environment.isBrowser = () => true;
  const controls = {
    ...m28,
    getPlaybackControlPaused: () => false,
    getPlayerUiState: () => ({}),
    resolveNextEpisodeInfo: () => null,
    hasSubtitleTracksAvailable: () => false,
    hasAudioTracksAvailable: () => false
  };
  const actions = controls.getControlDefinitions().map((control) => control.action);
  assert.ok(actions.includes("fullscreen"));
  assert.ok(!actions.includes("muteToggle"));
});

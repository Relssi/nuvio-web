import test, { mock } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage ??= {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k)
};
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.document ??= {
  addEventListener() {},
  documentElement: { addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} } },
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ style: {}, classList: { add() {} }, getContext: () => null }),
  head: { appendChild() {} },
  body: {}
};

const { PlayerScreen } = await import("./playerScreen.js");
const { PlayerController } = await import("../../../core/player/playerController.js");
const { createPlayerVideoLifecycleHandlers } = await import("./playerVideoLifecycleHandlers.js");
const { readProblems, clearProblems } = await import("../../../core/diagnostics/problemLog.js");

function make(overrides = {}) {
  const screen = Object.create(PlayerScreen);
  return Object.assign(screen, {
    playerRouteActive: true,
    playerMountToken: 1,
    pendingPlaybackRestore: null,
    startupAudioGateActive: false,
    hasPresentedPlaybackFrame: true,
    startupPlaybackHasAdvanced: true,
    seekLoading: false,
    getPlaybackCurrentSeconds: () => 600,
    getPlaybackDurationSeconds: () => 7200,
    isStartupErrorVisible: () => false,
    updateLoadingVisibility() {},
    ...overrides
  });
}

async function withController(patch, run) {
  const previous = {};
  for (const key of Object.keys(patch)) previous[key] = PlayerController[key];
  Object.assign(PlayerController, patch);
  try {
    return await run();
  } finally {
    Object.assign(PlayerController, previous);
  }
}

test("a repeated waiting event preserves the initial buffering deadline", () => {
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000000 });
  try {
    let scheduled = 0;
    const screen = make({
      bufferingActive: false,
      playbackStallTimer: null,
      playbackEngineValidated: true,
      sourcesPanelVisible: false,
      isSeekOverlaySuppressingControls: () => false,
      dismissPauseOverlay() {},
      scheduleBufferingSpinnerRefresh() {},
      updateUiTick() {},
      schedulePlaybackStallGuard() {
        scheduled += 1;
        this.playbackStallTimer = 1;
      }
    });
    const { onWaiting } = createPlayerVideoLifecycleHandlers.call(screen, {}, () => false);
    onWaiting();
    const firstProgressAt = screen.lastPlaybackProgressAt;
    mock.timers.tick(4000);
    onWaiting();
    assert.equal(scheduled, 1);
    assert.equal(screen.lastPlaybackProgressAt, firstProgressAt);
  } finally {
    mock.timers.reset();
  }
});

test("on the website a rebuffer waits long enough for a slow connection (B216)", async () => {
  await withController(
    { playbackEngine: "hls.js", currentPlaybackIsLive: false, isLivePlaybackItemType: () => false },
    () => {
      assert.equal(make().getPlaybackStallTimeoutMs({ startup: false }), 45000);
    }
  );
  await withController({ playbackEngine: "native-file" }, () => {
    assert.equal(make().getPlaybackStallTimeoutMs({ startup: false }), 45000);
  });
});

test("recovered buffering records the source and throughput without its playback URL", async () => {
  mock.timers.enable({ apis: ["Date"], now: 1000000 });
  clearProblems();
  try {
    await withController(
      {
        playbackEngine: "hls.js",
        hlsInstance: {
          bandwidthEstimate: 5000000,
          currentLevel: 0,
          levels: [{ bitrate: 9000000 }]
        },
        video: { currentTime: 600, videoHeight: 1080, networkState: 2, readyState: 3 },
        getBufferedTimeSeconds: () => 601
      },
      () => {
        const candidate = { addonName: "Addon Teste", url: "https://example.test/private-token" };
        const screen = make({
          streamCandidates: [candidate],
          getCurrentStreamCandidate: () => candidate
        });
        screen.recordPlaybackStall({ recovered: true, startedAt: 996000 });
        const entry = readProblems()[0];
        assert.match(entry.detail, /Addon Teste.*buffer 1\.0s.*conexão 5\.0 Mbps.*vídeo 9\.0 Mbps/);
        assert.doesNotMatch(entry.detail, /private-token/);
      }
    );
  } finally {
    clearProblems();
    mock.timers.reset();
  }
});

test("finishing a same-source recovery keeps the film out of the startup state", () => {
  const screen = make();
  const restore = (screen.pendingPlaybackRestore = { paused: false });
  screen.finalizePendingPlaybackRestore(restore);
  assert.equal(screen.startupPlaybackHasAdvanced, true);
});

test("playStreamByUrl with preservePlaybackRecoveryState keeps startupPlaybackHasAdvanced", async () => {
  const stop = new Error("stop after the state reset");
  for (const [preserve, expected] of [
    [true, true],
    [false, false]
  ]) {
    let seen = null;
    const noop = () => {};
    const screen = make({
      streamCandidates: [],
      isActiveMountToken: () => true,
      getPlaybackSourceContext: () => null,
      getEngineFsStateForStream: () => null,
      isSameEngineFsState: () => true,
      isCurrentSourceLikelyMkv: () => false,
      isCurrentSourceLikelyHls: () => false,
      resetPlaybackEngineValidation: noop,
      clearStartupError: noop,
      updateLoadingVisibility() {
        seen ??= this.startupPlaybackHasAdvanced;
        throw stop;
      }
    });
    await screen
      .playStreamByUrl("https://cdn.example/a.mp4", { preservePlaybackRecoveryState: preserve })
      .catch(noop);
    assert.equal(seen, expected);
  }
});

test("a source chosen in one film is dropped once another player mount is open", async () => {
  let token = null;
  const screen = make({
    playerMountToken: 7,
    isActiveMountToken(value) {
      token = value;
      return false;
    }
  });
  await screen.playStreamCandidate({ id: "slow" });
  assert.equal(token, 7);
});

test("a paused restore opens the gate without resuming and drops the startup logo", async () => {
  const gate = [];
  await withController(
    { pause() {}, setStartupAudioGate: (active, opts) => gate.push([active, opts.resume]) },
    () => {
      let presented = 0;
      const screen = make({
        startupAudioGateActive: true,
        hasPresentedPlaybackFrame: false,
        startupPlaybackHasAdvanced: false,
        presentStartedPlayback: () => (presented += 1)
      });
      const restore = (screen.pendingPlaybackRestore = { paused: true });
      // An early gate release while the paused restore is pending must not resume either.
      screen.releaseStartupAudioGate();
      screen.startupAudioGateActive = true;
      screen.finalizePendingPlaybackRestore(restore);
      assert.deepEqual(gate, [
        [false, false],
        [false, false]
      ]);
      assert.equal(presented, 1);
      assert.equal(screen.paused, true);
      assert.equal(screen.isStartupLogoDismissReady(), true);
    }
  );
});

test("a resume seek that never lands is given up after the deadline", () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000000 });
  try {
    let seeks = 0;
    const screen = make({
      getPlaybackCurrentSeconds: () => 0,
      isTizenAvPlaySeekActive: () => false,
      seekPlaybackSeconds: () => ((seeks += 1), true),
      clearSeekLoading() {},
      scheduleLoadingCompletionCheck() {}
    });
    screen.pendingPlaybackRestore = { timeSeconds: 2400, paused: false, attempts: 0 };
    screen.attemptPendingPlaybackRestore();
    mock.timers.tick(9000);
    assert.ok(screen.pendingPlaybackRestore);
    mock.timers.tick(1500);
    assert.equal(screen.pendingPlaybackRestore, null);
    assert.equal(seeks, 1);
  } finally {
    mock.timers.reset();
  }
});

test("a blocked autoplay is reported by the controller and leaves a paused player", async () => {
  const events = [];
  const video = {
    paused: true,
    play: () => Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" }))
  };
  const warn = console.warn;
  console.warn = () => {};
  try {
    await withController(
      {
        video,
        isPlaying: false,
        isUsingAvPlay: () => false,
        syncPlaybackKeepAwake() {},
        emitVideoEvent: (name) => events.push(name)
      },
      async () => {
        PlayerController.resumeNativePlaybackAfterStartupGate();
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(PlayerController.isPlaying, false);
      }
    );
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(events, ["autoplayblocked"]);

  const noop = () => {};
  let controls = null;
  const screen = make({
    loadingVisible: true,
    paused: false,
    hasPresentedPlaybackFrame: false,
    startupPlaybackHasAdvanced: false,
    episodeAutoPlaySearching: false,
    clearLoadingCompletionTimer: noop,
    clearPlaybackStallGuard: noop,
    updateMediaSessionPlaybackState: noop,
    renderControlButtons: noop,
    showAspectToast: noop,
    setControlsVisible: (value) => (controls = value)
  });
  createPlayerVideoLifecycleHandlers.call(screen, video, () => false).onAutoplayBlocked();
  assert.equal(screen.paused, true);
  assert.equal(screen.isStartupLoadingVisible(), false);
  assert.equal(controls, true);
});

test("timeupdate with a frozen clock does not count as progress for the spinner", () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000000 });
  try {
    let clock = 600;
    const screen = make({
      bufferingActive: true,
      loadingVisible: false,
      parentalGuideShown: true,
      episodeAutoPlaySearching: false,
      bufferingSpinnerBaselineSeconds: 600,
      lastPlaybackProgressAt: Date.now(),
      getPlaybackCurrentSeconds: () => clock,
      isExternalFrameMode: () => false,
      beginPlaybackEngineValidation() {},
      recordPlaybackEngineValidationProgress() {},
      updatePlaybackEngineValidation() {}
    });
    for (let i = 0; i < 3; i += 1) {
      mock.timers.tick(1000);
      screen.markPlaybackProgress();
    }
    assert.equal(screen.isBufferingSpinnerVisible(), true);
    clock = 601;
    screen.markPlaybackProgress();
    assert.equal(screen.isBufferingSpinnerVisible(), false);
    screen.clearBufferingSpinnerTimer();
  } finally {
    mock.timers.reset();
  }
});

test("B317 refreshes a stalled direct file early without resetting the final deadline", async () => {
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000000 });
  try {
    await withController({ playbackEngine: "native-file" }, () => {
      const calls = [];
      const screen = make({
        activePlaybackUrl: "https://stream.fenixhub.online/a",
        bufferingActive: true,
        isExternalFrameMode: () => false,
        recoverNativeFile: (position) => calls.push(position)
      });
      screen.schedulePlaybackStallGuard();
      const original = screen.playbackStallTimer;
      mock.timers.tick(13999);
      assert.deepEqual(calls, []);
      mock.timers.tick(1);
      assert.deepEqual(calls, [600]);
      assert.equal(screen.playbackStallTimer, original);
      screen.schedulePlaybackStallGuard();
      screen.clearPlaybackStallGuard();
      mock.timers.tick(15000);
      assert.deepEqual(calls, [600]);
    });
  } finally {
    mock.timers.reset();
  }
});

test("B317 carries the stalled position to the replacement, ignoring stale requests", async () => {
  const old = { addonName: "FenixFlix", url: "https://stream.fenixhub.online/a" };
  const fresh = { ...old, url: "https://stream.fenixhub.online/b" };
  const video = { currentTime: 2462, readyState: 2 };
  await withController({ playbackEngine: "native-file", video }, async () => {
    const starts = [];
    const screen = make({
      params: { videoId: "tt1:2:3" },
      activePlaybackUrl: old.url,
      streamCandidates: [old],
      sourceSwitchToken: 3,
      isActiveMountToken: () => true,
      isLivePlayback: () => false,
      bufferingActive: true,
      getCurrentStreamCandidate: () => old,
      nativeRefresh: { mount: 1, token: 3, url: old.url, lookup: Promise.resolve(fresh) },
      playStreamCandidate: (next, options) => starts.push({ next, options })
    });
    const stale = screen.recoverNativeFile(2462);
    screen.sourceSwitchToken = 4;
    await stale;
    assert.equal(starts.length, 0);
    screen.sourceSwitchToken = 3;
    await screen.recoverNativeFile(2462);
    assert.equal(starts.length, 1);
    assert.equal(starts[0].next, fresh);
    assert.equal(starts[0].options.preservePendingRestore, true);
    assert.equal(screen.pendingPlaybackRestore.timeSeconds, 2462);
  });
});

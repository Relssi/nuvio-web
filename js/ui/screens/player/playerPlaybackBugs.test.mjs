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

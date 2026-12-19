import assert from "node:assert/strict";
import test from "node:test";
import { createLoadingPresentation } from "./loadingPresentation.js";

function clock() {
  let now = 0;
  let nextId = 0;
  const timers = new Map();
  return {
    schedule(fn, delay) {
      const id = ++nextId;
      timers.set(id, { at: now + delay, fn });
      return id;
    },
    cancel(id) {
      timers.delete(id);
    },
    advance(ms) {
      const end = now + ms;
      while (true) {
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].fn();
      }
      now = end;
    },
    get pending() {
      return timers.size;
    }
  };
}

test("startup stays visible across brief play and waiting events", () => {
  const time = clock();
  const gate = createLoadingPresentation(time);
  const update = (requested, hasPlayed = false) =>
    gate.update({ startupRequested: requested, loadingRequested: requested, hasPlayed });
  assert.deepEqual(update(true), { startup: true, switching: false });
  update(false, true);
  time.advance(180);
  assert.equal(update(true, true).startup, true);
  time.advance(500);
  assert.equal(update(true, true).startup, true);
  update(false, true);
  time.advance(300);
  assert.equal(update(false, true).startup, false);
});

test("source and audio reloads never restore artwork after the first frame", () => {
  const time = clock();
  const gate = createLoadingPresentation(time);
  const update = (requested) =>
    gate.update({ startupRequested: requested, loadingRequested: requested, hasPlayed: true });
  assert.deepEqual(update(false), { startup: false, switching: false });
  update(true);
  time.advance(500);
  assert.deepEqual(update(false), { startup: false, switching: false });
  time.advance(1000);
  assert.deepEqual(update(true), { startup: false, switching: false });
  time.advance(700);
  assert.deepEqual(update(true), { startup: false, switching: true });
  update(false);
  time.advance(100);
  update(true);
  time.advance(200);
  assert.equal(update(true).switching, true);
  update(false);
  time.advance(150);
  assert.equal(update(false).switching, false);
});

test("reset cancels callbacks and allows a fresh video's startup cover", () => {
  const time = clock();
  let changes = 0;
  const gate = createLoadingPresentation({ ...time, onChange: () => changes++ });
  gate.update({ startupRequested: true, loadingRequested: true, hasPlayed: false });
  gate.update({ startupRequested: false, loadingRequested: false, hasPlayed: true });
  gate.reset();
  time.advance(2000);
  assert.equal(changes, 0);
  assert.equal(
    gate.update({ startupRequested: true, loadingRequested: true, hasPlayed: false }).startup,
    true
  );
});

test("player renders only the compact indicator during a later reload", async () => {
  globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
  const { createPlayerScreenMethods31 } =
    await import("./playerScreenMethods-31-seek-playback-seconds.js");
  const time = clock();
  const classList = () => {
    const classes = new Set();
    return {
      add: (key) => classes.add(key),
      remove: (key) => classes.delete(key),
      contains: (key) => classes.has(key),
      toggle(key, enabled) {
        if (enabled) classes.add(key);
        else classes.delete(key);
      }
    };
  };
  const overlay = { classList: classList() };
  const spinner = { classList: classList() };
  const noop = () => {};
  const screen = {
    ...createPlayerScreenMethods31(),
    uiRefs: { loadingOverlay: overlay, bufferingSpinner: spinner },
    loading: true,
    loadingVisible: true,
    hasPresentedPlaybackFrame: false,
    startupPlaybackHasAdvanced: false,
    isStartupLoadingVisible() {
      return this.loading;
    },
    isStartupErrorVisible: () => false,
    isExternalFrameMode: () => false,
    isBufferingForPauseOverlay: () => false,
    isBufferingSpinnerVisible: () => false,
    isStartupGateReleaseReady: () => false,
    isSeekOverlaySuppressingControls: () => false,
    dismissPauseOverlay: noop,
    renderSkipIntroButton: noop,
    renderNextEpisodeCard: noop,
    renderControlButtons: noop,
    clearBufferingSpinnerTimer: noop,
    setLoadingLogoFillTarget: noop,
    syncLoadingOverlayStatus: noop,
    cancelSeekPreview: noop,
    schedulePauseOverlay: noop
  };
  screen.loadingPresentation = createLoadingPresentation({
    ...time,
    onChange: () => screen.updateLoadingVisibility()
  });
  screen.updateLoadingVisibility();
  assert.equal(overlay.classList.contains("hidden"), false);
  screen.hasPresentedPlaybackFrame = true;
  screen.startupPlaybackHasAdvanced = true;
  screen.loading = false;
  screen.loadingVisible = false;
  screen.updateLoadingVisibility();
  time.advance(300);
  assert.equal(overlay.classList.contains("hidden"), true);
  screen.hasPresentedPlaybackFrame = false;
  screen.startupPlaybackHasAdvanced = false;
  screen.loading = true;
  screen.loadingVisible = true;
  screen.updateLoadingVisibility();
  time.advance(700);
  assert.equal(overlay.classList.contains("hidden"), true);
  assert.equal(spinner.classList.contains("hidden"), false);
  screen.loading = false;
  screen.loadingVisible = false;
  screen.updateLoadingVisibility();
  time.advance(150);
  assert.equal(spinner.classList.contains("hidden"), true);
  screen.hasPresentedPlaybackFrame = true;
  screen.startupPlaybackHasAdvanced = true;
  screen.dubCover = {};
  screen.updateLoadingVisibility();
  time.advance(700);
  assert.equal(overlay.classList.contains("hidden"), true);
  assert.equal(spinner.classList.contains("hidden"), false);
});

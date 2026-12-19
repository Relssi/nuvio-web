import assert from "node:assert/strict";
import test from "node:test";
import {
  isMobilePictureInPictureDevice,
  supportsPictureInPicture,
  togglePictureInPicture,
  isPictureInPictureActive
} from "./playerPictureInPicture.js";
import { bindSubtitleOverview } from "./subtitlePanelOverview.js";

test("standard PiP enters and exits, and propagates browser rejection", async () => {
  const calls = [];
  const doc = {
    pictureInPictureEnabled: true,
    exitPictureInPicture: async () => calls.push("exit")
  };
  const video = { requestPictureInPicture: async () => calls.push("enter") };
  assert.equal(supportsPictureInPicture(video, doc), true);
  await togglePictureInPicture(video, doc);
  doc.pictureInPictureElement = video;
  assert.equal(isPictureInPictureActive(video, doc), true);
  await togglePictureInPicture(video, doc);
  assert.deepEqual(calls, ["enter", "exit"]);
  doc.pictureInPictureElement = null;
  video.requestPictureInPicture = async () => {
    throw new Error("denied");
  };
  await assert.rejects(togglePictureInPicture(video, doc), /denied/);
});

test("iOS WebKit presentation mode and unsupported devices", async () => {
  const video = {
    webkitPresentationMode: "inline",
    webkitSupportsPresentationMode: (mode) => mode === "picture-in-picture",
    webkitSetPresentationMode(mode) {
      this.webkitPresentationMode = mode;
    }
  };
  const doc = {};
  assert.equal(supportsPictureInPicture(video, doc), true);
  await togglePictureInPicture(video, doc);
  assert.equal(isPictureInPictureActive(video, doc), true);
  await togglePictureInPicture(video, doc);
  assert.equal(video.webkitPresentationMode, "inline");
  assert.equal(supportsPictureInPicture({ disablePictureInPicture: true }, doc), false);
  await assert.rejects(togglePictureInPicture({}, doc), /unavailable/);
});

test("touch/click off uses built-in entries even while addon tab is loading", () => {
  const input = {};
  const root = { querySelector: () => input, querySelectorAll: () => [] };
  const dialog = {
    querySelector: (selector) => (selector === ".subtitle-overview" ? root : null),
    querySelectorAll: () => []
  };
  const calls = [];
  const off = { id: "subtitle-off", hlsSubtitleTrackIndex: -1 };
  const screen = {
    subtitleDialogTab: "addons",
    getSubtitleEntries(tab) {
      assert.equal(tab, "builtIn");
      return [off];
    },
    applySubtitleEntry(entry) {
      calls.push(entry);
    },
    rememberSubtitleTrackSelection(selection) {
      calls.push(selection.sourceType);
    },
    renderSubtitleDialog() {}
  };
  bindSubtitleOverview(screen, dialog);
  root.onclick({ target: { closest: () => ({ dataset: { subtitlePanelLanguage: "__off__" } }) } });
  assert.deepEqual(calls, [off, "off"]);
});

globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
const { createPlayerScreenMethods54 } =
  await import("./playerScreenMethods-54-apply-subtitle-entry.js");
const { PlayerController } = await import("./playerScreenContext.js");

test("off clears every active subtitle backend and invalidates pending addon work", () => {
  const calls = [];
  const replacements = {
    getAvPlaySubtitleTracks: () => [{}],
    getDashTextTracks: () => [{}],
    getHlsSubtitleTracks: () => [{}],
    setAvPlaySubtitleTrack: (i) => calls.push(["avplay", i]),
    setDashTextTrack: (i) => calls.push(["dash", i]),
    setHlsSubtitleTrack: (i) => calls.push(["hls", i]),
    setNativeTextTrack: (i) => calls.push(["native", i])
  };
  const originals = Object.fromEntries(
    Object.keys(replacements).map((key) => [key, PlayerController[key]])
  );
  Object.assign(PlayerController, replacements);
  const tracks = [{ mode: "showing" }, { mode: "hidden" }];
  const noop = () => {};
  const screen = {
    ...createPlayerScreenMethods54(),
    subtitleSelectionToken: 7,
    selectedAddonSubtitleId: "addon",
    selectedManifestSubtitleTrackId: "manifest",
    getActiveSubtitleSelectionKey: () => "addon",
    getTextTracks: () => tracks,
    resetAutomaticSubtitleSyncState: noop,
    disableEmbeddedSubtitleSelection: noop,
    clearMountedExternalSubtitleTracks: noop,
    clearHtmlSubtitleOverlay: noop,
    destroyAssSubtitleRenderer: noop,
    applyManifestTrackSelection: (selection) => calls.push(["manifest", selection.subtitleTrackId]),
    resetSubtitleDelayAfterSelectionChange: noop,
    invalidateTrackDialogCaches: noop,
    refreshSubtitleCueStyles: noop,
    renderControlButtons: noop,
    renderSubtitleDialog: noop
  };
  try {
    screen.applySubtitleEntry({ id: "subtitle-off", trackIndex: -1 });
    assert.deepEqual(calls, [
      ["avplay", -1],
      ["dash", -1],
      ["hls", -1],
      ["native", -1],
      ["manifest", null]
    ]);
    assert.equal(screen.subtitleSelectionToken, 8);
    assert.equal(screen.selectedAddonSubtitleId, null);
    assert.ok(tracks.every((track) => track.mode === "disabled"));
  } finally {
    Object.assign(PlayerController, originals);
  }
});

test("webOS does not reselect a track after subtitles are turned off", async (t) => {
  const { createPlayerControllerMethods15 } =
    await import("../../../core/player/playerControllerMethods-15-set-playback-rate.js");
  const { Platform } = await import("../../../platform/index.js");
  t.mock.method(Platform, "isWebOS", () => true);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const commands = [];
  const controller = {
    ...createPlayerControllerMethods15(),
    video: { textTracks: [{ mode: "disabled" }] },
    nativeMediaId: "media",
    isUsingNativePlayback: () => true,
    syncNativeMediaId: () => "media",
    applyWebOsSubtitleFontSize() {},
    requestWebOsMediaCommand: async (name, payload) => {
      commands.push([name, payload]);
    }
  };
  controller.setNativeTextTrack(0);
  controller.setNativeTextTrack(-1);
  t.mock.timers.tick(400);
  assert.equal(
    commands.some(([name]) => name === "selectTrack"),
    false
  );
  assert.equal(commands.at(-1)[1].enable, false);
  assert.equal(controller.video.textTracks[0].mode, "disabled");
});

test("mobile detection includes desktop-mode iPad and Android tablets", () => {
  assert.equal(isMobilePictureInPictureDevice({ userAgent: "Android Tablet" }), true);
  assert.equal(isMobilePictureInPictureDevice({ platform: "MacIntel", maxTouchPoints: 5 }), true);
  assert.equal(isMobilePictureInPictureDevice({ platform: "MacIntel", maxTouchPoints: 0 }), false);
});

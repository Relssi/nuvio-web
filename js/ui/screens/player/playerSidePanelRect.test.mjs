import assert from "node:assert/strict";
import test from "node:test";
import { syncSidePanelNativeRect } from "./playerSidePanelRect.js";

test("native video reserves panel space once and restores its original rectangle", () => {
  const calls = [];
  const original = { x: 0, y: 0, width: 1920, height: 1080 };
  const controller = {
    isUsingAvPlay: () => true,
    getAvPlayViewportSize: () => ({ width: 1920, height: 1080 }),
    avplayDisplayRect: original,
    avplayDisplayMethod: "PLAYER_DISPLAY_MODE_FULL_SCREEN",
    setAvPlayDisplayRect: (...args) => calls.push(args)
  };
  const screen = {
    container: { clientWidth: 1440 },
    uiRefs: { subtitleDialog: { offsetWidth: 432 } }
  };
  syncSidePanelNativeRect(screen, controller, true);
  syncSidePanelNativeRect(screen, controller, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0].width, 1328);
  syncSidePanelNativeRect(screen, controller, false);
  assert.deepEqual(calls[1], [original, "PLAYER_DISPLAY_MODE_FULL_SCREEN", { honorRect: true }]);
  assert.equal(screen.sidePanelNativeRect, null);
});

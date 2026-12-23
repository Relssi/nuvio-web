import test from "node:test";
import assert from "node:assert/strict";
import { requestTvFullscreen, showFullscreenConfirmation } from "./castFullscreen.js";

test("requests fullscreen and reports denied or unsupported requests", async () => {
  assert.equal(await requestTvFullscreen({ fullscreenElement: {} }), true);
  assert.equal(await requestTvFullscreen({ documentElement: {} }), false);
  assert.equal(
    await requestTvFullscreen({
      documentElement: {
        requestFullscreen: async () => {
          throw Error("activation required");
        }
      }
    }),
    false
  );
  let entered = false;
  const doc = {
    documentElement: {
      requestFullscreen: async () => {
        entered = true;
      }
    }
  };
  assert.equal(await requestTvFullscreen(doc), true);
  assert.equal(entered, true);
});

test("TV confirmation retries from the actual button click", async () => {
  let listener;
  let focused = false;
  let removed = false;
  let result;
  const button = {
    setAttribute() {},
    addEventListener(_type, fn) {
      listener = fn;
    },
    focus() {
      focused = true;
    },
    remove() {
      removed = true;
    }
  };
  const doc = {
    querySelector: () => null,
    createElement: () => button,
    body: { appendChild() {} },
    documentElement: { requestFullscreen: async () => {} }
  };
  showFullscreenConfirmation((success) => {
    result = success;
  }, doc);
  assert.equal(focused, true);
  assert.match(button.textContent, /pressione OK/i);
  await listener();
  assert.equal(removed, true);
  assert.equal(result, true);
});
